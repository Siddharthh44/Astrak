import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { connectReview } from './review-target.js';
import { hostedOrigin, hostedSession } from './hosted-review-client.js';
import { admins, demoCredentials, engineers, projects, supervisors } from './review-fixtures.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const [owner, supervisor, engineer] = await Promise.all([
  hostedSession(admins[1], passwords), hostedSession(supervisors[1], passwords), hostedSession(engineers[0], passwords),
]);
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const scope = projects[1];
const prefix = 'RELEASE-PM-' + randomUUID().slice(0, 8);
let asset;
try {
  asset = (await owner.json('/equipment', { method: 'POST', status: 201, body: {
    equipmentCode: prefix, name: 'Disposable schedule verification asset', type: 'Review utility',
    currentProjectId: scope.project.id, currentSiteId: scope.sites[0].id, maintenanceIntervalHours: 250,
  } })).data;
  console.log(JSON.stringify({ fixture: prefix, assetId: asset.id }));
  const reading = (await supervisor.json('/equipment/' + asset.id + '/hour-readings', {
    method: 'POST', status: 201, body: {
      source: 'MANUAL', idempotencyKey: prefix, submittedHours: 100, readAt: new Date(Date.now() - 3600000).toISOString(),
      projectId: scope.project.id, siteId: scope.sites[0].id,
    },
  })).data;
  await engineer.json('/hour-readings/' + reading.id + '/verify', { method: 'POST', body: { decision: 'VERIFY' } });
  const before = await db.equipment.findUniqueOrThrow({ where: { id: asset.id } });
  const page = await browser.newPage();
  page.setDefaultTimeout(45_000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(admins[1].email);
  await page.locator('input[type=password]').fill(passwords[admins[1].email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  await page.goto(hostedOrigin + '/maintenance?equipmentId=' + asset.id);
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Maintenance overview and schedules' }) });
  await section.getByText('Backend maintenance overview', { exact: true }).click();
  await section.locator('details[open] pre').waitFor();
  await section.getByRole('combobox', { name: /^Equipment/ }).selectOption(asset.id);
  await section.getByText(/Interval: 250 h/).waitFor();
  const form = section.locator('form').filter({ has: page.getByRole('button', { name: 'Save schedule', exact: true }) });
  const schedulePath = '/equipment/' + asset.id + '/maintenance-schedule';
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 19800000 + 86400000).toISOString().slice(0, 10);
  for (const [day, interval, upcoming] of [[today, 200, 20], [tomorrow, 325, 45]]) {
    await form.getByLabel('Interval hours').fill(String(interval));
    await form.getByLabel('Upcoming band hours').fill(String(upcoming));
    await form.getByLabel('Effective date').fill(day);
    await form.getByLabel('Reason', { exact: true }).fill(prefix + ' effective schedule ' + day);
    const result = page.waitForResponse(r => r.request().method() === 'PATCH' && new URL(r.url()).pathname === '/api/v1' + schedulePath);
    await form.getByRole('button', { name: 'Save schedule' }).click();
    const response = await result;
    assert.ok(response.ok(), JSON.stringify((await response.json()).error));
    await section.getByText(/Interval: 200 h · Upcoming band: 20 h/).waitFor();
  }
  const saved = await db.maintenanceSchedule.findMany({ where: { equipmentId: asset.id }, orderBy: { effectiveFrom: 'asc' } });
  assert.deepEqual(saved.slice(-2).map(row => [row.effectiveFrom.toISOString().slice(0, 10), Number(row.intervalHours)]), [[today, 200], [tomorrow, 325]]);
  const current = await engineer.json(schedulePath);
  assert.equal(current.data.intervalHours, 200);
  const after = await db.equipment.findUniqueOrThrow({ where: { id: asset.id } });
  assert.equal(String(after.lastMaintenanceHours), String(before.lastMaintenanceHours));
  assert.equal(String(after.latestVerifiedHours), '100');
  const data = { assetId: asset.id, fixture: prefix, currentDate: today, currentInterval: 200, futureDate: tomorrow,
    futureInterval: 325, currentUpcomingBand: 20, baselinePreserved: true, latestVerifiedHours: 100 };
  console.log(JSON.stringify(data));
  if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(data, null, 2));
} finally {
  try {
    if (asset) {
      const retired = await owner.call('/equipment/' + asset.id + '/decommission', { method: 'POST', body: {
        effectiveAt: new Date().toISOString(), reason: 'Retire disposable schedule acceptance fixture.', confirmationCode: prefix,
      } });
      console.log('Fixture retirement HTTP ' + retired.status);
    }
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
