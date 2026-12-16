import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { parse } from 'csv-parse/sync';
import { admins, directors, projects, demoCredentials } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { expectStatus, hostedOrigin, hostedSession, runHostedJob } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const author = admins[0];
const other = directors[0];
const projectId = projects[0].project.id;
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(author.email);
  await page.locator('input[type=password]').fill(passwords[author.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  const session = await page.evaluate(async () => (await (await fetch('/api/v1/auth/session')).json()).data.user);
  assert.equal(session.id, author.id, 'Hosted session is bound to the verified Neon fixture.');

  await page.goto(hostedOrigin + '/reports');
  await page.getByRole('combobox', { name: 'Project', exact: true }).selectOption(projectId);
  const preview = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/v1/reports' && url.searchParams.get('projectId') === projectId;
  });
  await page.getByRole('button', { name: 'Apply Filters' }).click();
  assert.equal((await preview).status(), 200);
  await page.getByRole('checkbox', { name: 'Run in background' }).check();
  const response = page.waitForResponse(r => r.url().endsWith('/api/v1/report-exports') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const queued = await response;
  assert.equal(queued.status(), 202);
  const { data: job } = await queued.json();
  assert.equal(job.status, 'QUEUED');
  assert.equal((await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } })).ownerId, author.id);
  await page.waitForURL(url => url.searchParams.get('exportId') === job.id);
  await page.reload();

  const unauthorised = await hostedSession(other, passwords);
  await expectStatus(await unauthorised.call('/report-exports/' + job.id + '/download'), 404, 'Second authorized user requesting an unrelated export');
  await runHostedJob();
  const downloadButton = page.getByRole('button', { name: 'Download Export', exact: true });
  await downloadButton.waitFor({ timeout: 90000 });
  const completed = await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(completed.status, 'COMPLETED');
  assert.ok(completed.sizeBytes);
  const downloadEvent = page.waitForEvent('download');
  await downloadButton.click();
  const output = await downloadEvent;
  const bytes = await readFile((await output.path())!);
  assert.equal(bytes.length, completed.sizeBytes);
  const rows = await db.equipment.count({ where: { currentProjectId: projectId } });
  assert.equal(parse(bytes, { columns: true }).length, rows);
  console.log(JSON.stringify({ jobId: job.id, statuses: ['QUEUED', 'COMPLETED'], rows, reloadRecovered: true, unrelatedUserDenied: true }));
} finally {
  await browser.close();
  await db.$disconnect();
}
