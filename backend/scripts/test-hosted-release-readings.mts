import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials, engineers, projects, supervisors } from './review-fixtures.js';
import { hostedOrigin, hostedSession } from './hosted-review-client.js';
import { connectReview } from './review-target.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const admin = await hostedSession(admins[1], passwords);
const reviewer = await hostedSession(engineers[0], passwords);
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const site = projects[1].sites[0];
const code = 'REL-READ-' + randomUUID().slice(0, 8);
const output = process.env.ASTRAK_BROWSER_EVIDENCE;
const revision = process.env.ASTRAK_BROWSER_REVISION;
assert.ok(output && revision);
const evidence = [];
let asset;
let reading;
async function mark(ids, role, observedResult, apiEvidence?, databaseEvidence?) {
  for (const id of ids) evidence.push({ uiId: 'UI-' + id, role, requiredResourceState: 'Disposable scoped equipment and reading history',
    requiredFixture: code, expectedBehavior: 'Control applies only to the selected reading or its scoped equipment',
    executedTest: 'test-hosted-release-readings.mts', observedResult, apiEvidence, databaseEvidence,
    deploymentRevision: revision, finalClassification: 'PASS_BROWSER' });
  await writeFile(output, JSON.stringify(evidence, null, 2));
}
async function login(actor) {
  const page = await browser.newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  return page;
}
try {
  asset = (await admin.json('/equipment', { method: 'POST', status: 201, body: {
    equipmentCode: code, name: 'Disposable operating-hours control', type: 'Review utility',
    currentProjectId: site.projectId, currentSiteId: site.id,
  } })).data;
  const supervisor = await login(supervisors[1]);
  const route = hostedOrigin + '/operating-hours?equipmentId=' + asset.id;
  const equipmentPattern = /\/api\/v1\/equipment\?/;
  await supervisor.route(equipmentPattern, r => r.abort('failed'));
  await supervisor.goto(route);
  const retry = supervisor.getByRole('button', { name: 'Retry', exact: true });
  await retry.waitFor();
  await supervisor.unroute(equipmentPattern);
  const [recovered] = await Promise.all([
    supervisor.waitForResponse(r => equipmentPattern.test(r.url()) && r.ok()),
    retry.click(),
  ]);
  assert.ok((await recovered.json()).data.some(({ id }) => id === asset.id));
  await mark([192], 'Site Supervisor', 'Equipment-load Retry recovered the true scoped fleet after a controlled transport abort', 'GET /equipment 200');
  await supervisor.goto(hostedOrigin + '/operating-hours');
  const selector = supervisor.locator('main .card').filter({ hasText: 'Target Equipment Unit:' }).locator('select');
  const readPath = '/api/v1/equipment/' + asset.id + '/hour-readings';
  const [, selectResponse] = await Promise.all([
    selector.selectOption(asset.id),
    supervisor.waitForResponse(r => r.url().includes(readPath) && r.ok()),
  ]);
  assert.equal((await selectResponse.json()).data.length, 0);
  await mark([193], 'Site Supervisor', 'Choosing the fixture switched the displayed list to the selected asset', 'GET /equipment/:id/hour-readings 200');
  const form = supervisor.locator('form').filter({ has: supervisor.getByRole('button', { name: 'Submit Reading', exact: true }) });
  await supervisor.getByRole('button', { name: 'Submit First Reading', exact: true }).click();
  const equipment = form.locator('input[type=text]');
  assert.ok(await equipment.isDisabled());
  assert.match(await equipment.inputValue(), new RegExp(code));
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  await form.waitFor({ state: 'hidden' });
  assert.equal(await db.hourReading.count({ where: { equipmentId: asset.id } }), 0);
  await mark([194, 199, 204], 'Site Supervisor', 'Empty-state action opened a form bound to the selected read-only equipment. Cancel closed it without writing a reading.',
    null, 'Fixture still has zero readings after cancellation');
  await supervisor.getByRole('button', { name: 'Submit First Reading', exact: true }).click();
  await form.locator('input[type=number]').fill('125');
  await form.locator('select').selectOption('TELEMETRY');
  await form.getByPlaceholder(/Optional shift notes/).fill('Synthetic telemetry acceptance note');
  const [saved] = await Promise.all([
    supervisor.waitForResponse(r => r.url().includes(readPath) && r.request().method() === 'POST'),
    form.getByRole('button', { name: 'Submit Reading', exact: true }).click(),
  ]);
  assert.equal(saved.status(), 201);
  reading = (await saved.json()).data.id;
  const row = await db.hourReading.findUniqueOrThrow({ where: { id: reading } });
  assert.equal(row.source, 'TELEMETRY');
  assert.equal(row.remarks, 'Synthetic telemetry acceptance note');
  assert.equal(row.status, 'SUBMITTED');
  await mark([202, 203], 'Site Supervisor', 'The selected source and typed remark persisted on the pending 125-hour reading',
    'POST /equipment/:id/hour-readings 201', 'Neon recorded TELEMETRY source, synthetic remark and SUBMITTED status');
  const success = supervisor.locator('main .card').filter({ hasText: 'Operating hour reading submitted successfully.' });
  await success.getByRole('button').click();
  await success.waitFor({ state: 'hidden' });
  await mark([190], 'Site Supervisor', 'Dismissed the saved-reading success message while preserving the reading');
  const [refresh] = await Promise.all([
    supervisor.waitForResponse(r => r.url().includes(readPath) && r.request().method() === 'GET' && r.ok()),
    supervisor.getByTitle('Refresh readings list').click(),
  ]);
  assert.ok((await refresh.json()).data.some(({ id }) => id === reading));
  await mark([188], 'Site Supervisor', 'Refresh reloaded the current equipment and its persisted reading', 'GET /equipment/:id/hour-readings 200');
  const engineer = await login(engineers[0]);
  await engineer.goto(route);
  await engineer.getByRole('button', { name: 'Reject', exact: true }).click();
  const reject = engineer.locator('form').filter({ has: engineer.getByRole('button', { name: 'Confirm Rejection' }) });
  await reject.getByRole('button', { name: 'Cancel', exact: true }).click();
  await reject.waitFor({ state: 'hidden' });
  assert.equal((await db.hourReading.findUniqueOrThrow({ where: { id: reading } })).status, 'SUBMITTED');
  await mark([208], 'Maintenance Engineer', 'Cancelling rejection closed its form and left the reading pending',
    null, 'Reading remains SUBMITTED after Cancel');
} finally {
  try {
    if (reading) {
      const retired = await reviewer.call('/hour-readings/' + reading + '/verify', {
        method: 'POST', body: { decision: 'REJECT', reason: 'Retire the disposable reading acceptance fixture.' },
      });
      console.log(JSON.stringify({ reading, retirement: retired.status }));
    }
    if (asset) {
      const retired = await admin.call('/equipment/' + asset.id + '/decommission', {
        method: 'POST', body: { effectiveAt: new Date().toISOString(), reason: 'Retire disposable reading control equipment.', confirmationCode: code },
      });
      console.log(JSON.stringify({ fixture: code, equipment: asset.id, retirement: retired.status }));
    }
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
