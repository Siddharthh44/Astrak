import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials, projects } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { hostedOrigin } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const page = await browser.newPage();
page.setDefaultTimeout(40_000);
const evidence = [];
const revision = process.env.ASTRAK_BROWSER_REVISION;
const evidencePath = process.env.ASTRAK_BROWSER_EVIDENCE;
assert.ok(revision && evidencePath);
const project = projects[0].project;
const site = projects[0].sites[0];
const waitFor = (path, condition = (_p: URLSearchParams) => true) => page.waitForResponse(r => {
  const url = new URL(r.url());
  return url.pathname === '/api/v1' + path && r.ok() && condition(url.searchParams);
});
async function batch(ids, fixture, expectedBehavior, work) {
  if (process.env.ASTRAK_AUDIT_REPORT_ONLY === '1' && !ids.includes(296)) return;
  try {
    const outcome = await work();
    for (const id of ids) evidence.push({ uiId: 'UI-' + id, role: 'Administrator', requiredResourceState: 'Scoped hosted data',
      requiredFixture: fixture, expectedBehavior, executedTest: 'test-hosted-release-audit-report.mts',
      deploymentRevision: revision, finalClassification: 'PASS_BROWSER', ...outcome });
    await writeFile(evidencePath, JSON.stringify(evidence, null, 2));
  } catch (error) {
    console.error(ids.join(', '), error.message);
    process.exitCode = 1;
  }
}
try {
  const actor = admins[1];
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  await batch([355, 356], 'Audit history with multiple pages', 'Next and Previous change the audit result page', async () => {
    await page.goto(hostedOrigin + '/admin/audit');
    const initial = await page.locator('main tbody tr').first().innerText();
    const response = waitFor('/audit-events', p => p.get('page') === '2');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    assert.equal((await (await response).json()).meta.page, 2);
    await page.getByText(/Page 2 of /).waitFor();
    assert.notEqual(await page.locator('main tbody tr').first().innerText(), initial);
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await page.getByText(/Page 1 of /).waitFor();
    assert.equal(await page.locator('main tbody tr').first().innerText(), initial);
    return { observedResult: 'Next loaded page 2 and Previous restored page 1', apiEvidence: 'GET /audit-events with page=2 and page=1' };
  });
  await batch([351, 352, 353, 354], 'Persisted audit event for an asset assigned to a review site', 'Submit every audit filter and open the resulting event details', async () => {
    const resources = await db.equipment.findMany({ where: { currentProjectId: project.id, currentSiteId: site.id }, select: { id: true } });
    const event = await db.auditEvent.findFirstOrThrow({ where: { resourceId: { in: resources.map(({ id }) => id) },
      resourceType: { equals: 'equipment', mode: 'insensitive' }, actorId: { not: null } }, orderBy: { occurredAt: 'desc' } });
    const day = new Date(event.occurredAt.getTime() + 19800000).toISOString().slice(0, 10);
    const form = page.locator('main form');
    for (const [label, value] of [
      ['Action', event.action], ['User ID', event.actorId], ['Resource type', event.resourceType], ['Resource ID', event.resourceId],
      ['Project ID', project.id], ['Site ID', site.id], ['From', day], ['Through', day],
    ]) await form.getByLabel(label, { exact: true }).fill(value);
    const response = waitFor('/audit-events', p => p.get('resourceId') === event.resourceId &&
      p.get('actorId') === event.actorId && p.get('action') === event.action && p.get('resourceType') === event.resourceType &&
      p.get('projectId') === project.id && p.get('siteId') === site.id && p.has('from') && p.has('to'));
    await form.getByRole('button', { name: 'Search', exact: true }).click();
    const body = await (await response).json();
    const index = body.data.findIndex(({ id }) => id === event.id);
    assert.ok(index >= 0, 'Filtered audit page must contain fixture event.');
    const detail = waitFor('/audit-events/' + event.id);
    await page.locator('main tbody tr').nth(index).getByRole('button', { name: event.action, exact: true }).click();
    assert.equal((await (await detail).json()).data.id, event.id);
    await page.locator('main pre').filter({ hasText: event.id }).waitFor();
    return { observedResult: 'All eight filters were transmitted, and the selected event opened with persisted details',
      apiEvidence: 'GET /audit-events and /audit-events/:id', databaseEvidence: 'Audit event by persisted resource, actor, scope and day' };
  });
  await batch([296, 297, 299], 'Authorized project and site with verified operating readings', 'Choose report type, both business dates, and site filter', async () => {
    await page.goto(hostedOrigin + '/reports');
    const form = page.locator('main form');
    const day = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    const start = new Date(Date.now() + 19800000 - 40 * 86400000).toISOString().slice(0, 10);
    await form.getByLabel('Report Type').selectOption('UTILIZATION');
    await form.getByRole('combobox', { name: 'Project', exact: true }).selectOption(project.id);
    await form.getByRole('combobox', { name: 'Site', exact: true }).selectOption(site.id);
    await form.getByLabel('From', { exact: true }).fill(start);
    await form.getByLabel('Through', { exact: true }).fill(day);
    const response = waitFor('/reports', p => p.get('type') === 'UTILIZATION' && p.get('projectId') === project.id && p.get('siteId') === site.id && p.get('from') === start && p.get('through') === day);
    await form.getByRole('button', { name: 'Apply Filters' }).click();
    const { meta } = await (await response).json();
    return { observedResult: `Utilization applied both dates and the selected site; API returned ${meta.total} rows`,
      apiEvidence: 'GET /reports?type=UTILIZATION with from, through, projectId and siteId' };
  });
} finally {
  await browser.close();
  await db.$disconnect();
}
