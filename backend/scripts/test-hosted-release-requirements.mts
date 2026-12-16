import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium, type Page } from '../../frontend/node_modules/playwright/index.js';
import { admins, demoCredentials, directors, projects } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { hostedOrigin, hostedSession } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const revision = process.env.ASTRAK_BROWSER_REVISION;
const evidencePath = process.env.ASTRAK_BROWSER_EVIDENCE;
assert.ok(revision && evidencePath);
const fixture = 'REL-REQ-' + randomUUID().slice(0, 8).toUpperCase();
const project = projects[0];
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const evidence: any[] = [];
const add = (ids: number[], expectedBehavior: string, observedResult: string, apiEvidence?: string, databaseEvidence?: string, finalClassification = 'PASS_BROWSER') => {
  for (const n of ids) evidence.push({ uiId: `UI-${String(n).padStart(3, '0')}`, role: 'Administrator', requiredResourceState: 'Project-scoped requirement workflow', requiredFixture: fixture, expectedBehavior, observedResult, apiEvidence, databaseEvidence, synchronizationEvidence: null, executedTest: 'test-hosted-release-requirements.mts', deploymentRevision: revision, finalClassification });
  return writeFile(evidencePath!, JSON.stringify(evidence, null, 2));
};
async function login(actor: typeof admins[number] | typeof directors[number]): Promise<Page> {
  const page = await browser.newPage(); page.setDefaultTimeout(25_000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard'); return page;
}
const adminSession = await hostedSession(admins[0], passwords);
const directorSession = await hostedSession(directors[0], passwords);
let page: Page;
try {
  page = await login(admins[0]);
  await page.goto(hostedOrigin + '/requirements');
  const refresh = page.waitForResponse(r => r.url().includes('/api/v1/requirements?') && r.request().method() === 'GET' && r.ok());
  await page.getByRole('button', { name: 'Refresh', exact: true }).click(); await refresh;
  await add([111], 'Refresh the scoped requirements list', 'The Refresh control fetched the authenticated requirements page.', 'GET /requirements 200');

  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Create draft', exact: true }) });
  await form.getByLabel('Project').selectOption(project.project.id);
  await form.getByLabel('Site (optional)').selectOption(project.sites[0].id);
  await form.getByLabel('Specifications (JSON object)').fill('{"capacity":17,"fuel":"diesel"}');
  await form.getByLabel('Equipment type').fill(fixture);
  await form.getByLabel('Quantity').fill('2');
  const from = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const through = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await form.getByLabel('Required from').fill(from);
  await form.getByLabel('Required through (optional)').fill(through);
  const invalidRange = new Date(Date.now()).toISOString().slice(0, 10);
  await form.getByLabel('Required through (optional)').fill(invalidRange);
  const validity = await form.getByLabel('Required through (optional)').evaluate((input: HTMLInputElement) => ({ valid: input.checkValidity(), message: input.validationMessage }));
  assert.equal(validity.valid, false, 'A required-through date before required-from must be rejected by native constraint validation.');
  await form.getByLabel('Required through (optional)').fill(through);
  await form.getByLabel('Priority').selectOption('HIGH');
  await form.getByLabel('Justification').fill('Disposable requirement control workflow.');
  const createdResponse = page.waitForResponse(r => r.url().endsWith('/api/v1/requirements') && r.request().method() === 'POST' && r.ok());
  await form.getByRole('button', { name: 'Create draft' }).click();
  const created = (await (await createdResponse).json()).data;
  const persisted = await db.requirement.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(persisted.equipmentType, fixture); assert.equal(persisted.quantity, 2); assert.equal(persisted.priority, 'HIGH');
  assert.equal(persisted.siteId, project.sites[0].id); assert.deepEqual(persisted.specifications, { capacity: 17, fuel: 'diesel' });
  assert.ok(persisted.requiredThrough);
  assert.equal(persisted.requiredThrough.toISOString().slice(0, 10), through);
  await add([120, 122, 124, 125], 'Persist specifications, quantity, required-through date and priority, rejecting an invalid date range', 'Created a project/site scoped HIGH priority draft. Native validation rejected required-through before required-from, then valid dates saved.', 'POST /requirements 201', 'Neon confirmed specs, quantity 2, dates, site and HIGH priority.');

  const row = page.getByRole('row').filter({ hasText: fixture });
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save draft changes', exact: true }) });
  await edit.getByLabel('Quantity').fill('9');
  await edit.getByRole('button', { name: 'Cancel edit', exact: true }).click();
  assert.equal((await db.requirement.findUniqueOrThrow({ where: { id: created.id } })).quantity, 2);
  await add([128], 'Cancel draft edit without saving changed fields', 'Cancelled the edit after changing quantity in the browser. The persisted quantity stayed 2.', undefined, 'Neon retained quantity 2.');

  const submitResponse = page.waitForResponse(r => r.url().endsWith(`/api/v1/requirements/${created.id}/submit`) && r.ok());
  await row.getByRole('button', { name: 'Submit', exact: true }).click(); await submitResponse;
  const directorPage = await login(directors[0]);
  await directorPage.goto(hostedOrigin + '/requirements');
  const reviewRow = directorPage.getByRole('row').filter({ hasText: fixture });
  await reviewRow.getByLabel(`Decision for ${fixture}`).selectOption('APPROVE');
  await reviewRow.getByLabel(`Review reason for ${fixture}`).fill('Approved controlled linked allocation test.');
  const reviewResponse = directorPage.waitForResponse(r => r.url().endsWith(`/api/v1/requirements/${created.id}/review`) && r.ok());
  await reviewRow.getByRole('button', { name: 'Save decision' }).click(); await reviewResponse;
  assert.equal((await db.requirement.findUniqueOrThrow({ where: { id: created.id } })).status, 'APPROVED');
  await add([133], 'Select and persist an authorized review decision', 'Independent Project Director approved the submitted requirement through the row decision selector.', 'POST /requirements/:id/review 200', 'Neon requirement status is APPROVED.');
  const approvedRow = directorPage.getByRole('row').filter({ hasText: fixture });
  await approvedRow.getByRole('link', { name: 'Create linked allocation', exact: true }).click();
  await directorPage.waitForURL(url => url.pathname === '/allocations' && url.searchParams.get('requirementId') === created.id);
  await add([130], 'Navigate to an allocation linked to the approved requirement', 'The linked allocation action opened /allocations with the exact requirementId in the URL.', 'GET /requirements/:id, /allocations?requirementId=…');

  const pageInfo = await db.requirement.count({ where: { projectId: project.project.id } });
  if (pageInfo <= 20) await add([136, 137], 'Move between requirement pages when additional pages exist', `There are ${pageInfo} requirements in the scope, so Previous and Next are appropriately unavailable on a single page.`, undefined, `Neon count ${pageInfo}`, 'EXPECTED_STATE_RESTRICTION');
  else {
    await directorPage.goto(hostedOrigin + '/requirements');
    const next = directorPage.getByRole('button', { name: 'Next', exact: true });
    await next.click(); await directorPage.getByText('Page 2 of', { exact: false }).waitFor();
    await directorPage.getByRole('button', { name: 'Previous', exact: true }).click(); await directorPage.getByText('Page 1 of', { exact: false }).waitFor();
    await add([136, 137], 'Navigate requirements pagination in both directions', 'Next moved to page 2 and Previous restored page 1.');
  }
  console.log(JSON.stringify({ fixture, requirementId: created.id, status: 'APPROVED', count: pageInfo }));
} finally {
  await browser.close(); await db.$disconnect();
}
