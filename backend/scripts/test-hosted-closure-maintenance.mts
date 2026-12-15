import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, engineers, supervisors, projects, demoCredentials } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { hostedOrigin, hostedSession, runHostedJob } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const code = 'CLOSE-PM-' + randomUUID().slice(0, 8);
const scope = projects[1];
const site = scope.sites[0];
const report = [];
const admin = await hostedSession(admins[0], passwords);
let asset;

const localDateTime = hoursAgo => {
  const time = new Date(Date.now() - hoursAgo * 3600000);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

async function pageFor(actor) {
  const page = await browser.newPage();
  page.setDefaultTimeout(65000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  assert.equal((await read(page, '/auth/session')).user.id, actor.id);
  return page;
}

async function read(page, path) {
  return page.evaluate(async route => {
    const response = await fetch('/api/v1' + route);
    if (!response.ok) throw new Error('Scoped API read returned ' + response.status);
    return (await response.json()).data;
  }, path);
}

async function action(page, path, method, trigger, status = 200) {
  const waiting = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1' + path && r.request().method() === method);
  const [response] = await Promise.all([waiting, trigger()]);
  const payload = await response.json();
  assert.equal(response.status(), status, payload.error ? JSON.stringify(payload.error) : path);
  return payload.data;
}

async function submitHours(supervisor, engineer, value, time, reject = false) {
  const route = '/operating-hours?equipmentId=' + asset.id;
  await supervisor.goto(hostedOrigin + route);
  await supervisor.getByRole('button', { name: 'Submit Reading', exact: true }).click();
  const form = supervisor.locator('form').filter({ has: supervisor.getByRole('button', { name: 'Submit Reading', exact: true }) });
  await form.locator('input[type=number]').fill(String(value));
  await form.locator('input[type=datetime-local]').fill(time);
  const created = await action(supervisor, '/equipment/' + asset.id + '/hour-readings', 'POST', () => form.getByRole('button', { name: 'Submit Reading', exact: true }).click(), 201);
  const pending = await db.hourReading.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(pending.status, 'SUBMITTED');
  assert.notEqual(Number((await db.equipment.findUniqueOrThrow({ where: { id: asset.id } })).latestVerifiedHours), value);
  await engineer.goto(hostedOrigin + route);
  const verify = engineer.getByRole('button', { name: reject ? 'Reject' : 'Verify', exact: true });
  if (reject) {
    await verify.click();
    await engineer.getByPlaceholder(/Meter reading exceeds/).fill('Reject the deliberately excluded synthetic reading.');
    await action(engineer, '/hour-readings/' + created.id + '/verify', 'POST', () => engineer.getByRole('button', { name: 'Confirm Rejection' }).click());
  } else {
    await action(engineer, '/hour-readings/' + created.id + '/verify', 'POST', () => verify.click());
    assert.equal(Number((await db.equipment.findUniqueOrThrow({ where: { id: asset.id } })).latestVerifiedHours), value);
  }
  return created.id;
}

async function preventive(engineer, reviewer, reason, hours, withParts) {
  const route = '/maintenance?equipmentId=' + asset.id;
  await engineer.goto(hostedOrigin + route);
  await engineer.getByRole('button', { name: 'Create Work Order', exact: true }).click();
  const create = engineer.locator('form').filter({ has: engineer.getByRole('button', { name: 'Create Work Order', exact: true }) });
  await create.locator('select').first().selectOption(asset.id);
  await create.getByPlaceholder('Describe the work needed').fill(reason);
  if (withParts) await create.getByRole('checkbox', { name: 'Safety hold' }).check();
  const order = await action(engineer, '/work-orders', 'POST', () => create.getByRole('button', { name: 'Create Work Order', exact: true }).click(), 201);
  const path = '/work-orders/' + order.id;
  const row = engineer.getByRole('row').filter({ hasText: reason });
  await action(engineer, path + '/start', 'POST', () => row.getByRole('button', { name: 'Start', exact: true }).click());

  if (withParts) {
    const day = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    const available = await read(engineer, '/equipment/' + asset.id + '/availability?from=' + day + '&through=' + day);
    assert.equal(available.confirmedAvailability, false);
    await engineer.getByRole('combobox', { name: /^Work order/ }).selectOption(order.id);
    await engineer.getByPlaceholder('Task description').fill('Inspect the protective guard');
    const task = await action(engineer, path + '/tasks', 'POST', () => engineer.getByRole('button', { name: 'Add task', exact: true }).click(), 201);
    const detail = await read(engineer, path);
    const selected = detail.tasks.find(row => row.description === 'Inspect the protective guard');
    assert.ok(selected?.id || task.id);
    await action(engineer, path + '/tasks/' + selected.id, 'PATCH',
      () => engineer.getByRole('combobox', { name: 'Status for Inspect the protective guard' }).selectOption('COMPLETED'));
  }
  await row.getByRole('button', { name: 'Submit Done', exact: true }).click();
  const form = engineer.locator('form').filter({ has: engineer.getByRole('button', { name: 'Submit for Verification' }) });
  await form.locator('input[type=number]').first().fill(String(hours));
  await form.locator('textarea').fill('Synthetic preventive service performed under the closure test.');
  if (withParts) {
    await form.getByRole('button', { name: 'Add part', exact: true }).click();
    await form.getByLabel('Part name', { exact: true }).fill('Review filter cartridge');
    await form.getByLabel('Quantity', { exact: true }).fill('2');
    await form.getByLabel('Unit', { exact: true }).fill('piece');
  }
  await action(engineer, path + '/complete', 'POST', () => form.getByRole('button', { name: 'Submit for Verification' }).click());
  const submitted = await db.workOrder.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(submitted.status, 'AWAITING_VERIFICATION');
  if (withParts) {
    const part = await db.workOrderPart.findFirstOrThrow({ where: { workOrderId: order.id, name: 'Review filter cartridge' } });
    assert.equal(Number(part.quantity), 2);
  }
  await reviewer.goto(hostedOrigin + route);
  await action(reviewer, path + '/verify', 'POST', () => reviewer.getByRole('row').filter({ hasText: reason }).getByRole('button', { name: 'Verify', exact: true }).click());
  const verified = await db.workOrder.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(verified.status, 'COMPLETED');
  assert.equal(verified.verifiedById, engineers[2].id);
  assert.equal(verified.safetyHold, false);
  const saved = await read(engineer, '/equipment/' + asset.id);
  assert.equal(saved.lastMaintenanceHours, hours);
  assert.equal(saved.nextMaintenanceThreshold, hours + 250);
  return order.id;
}

try {
  asset = (await admin.json('/equipment', { method: 'POST', status: 201, body: {
    equipmentCode: code, name: 'Synthetic closure preventive asset', type: 'Review utility',
    currentProjectId: scope.project.id, currentSiteId: site.id, maintenanceIntervalHours: 250,
  } })).data;
  const [supervisor, engineer, reviewer] = await Promise.all([pageFor(supervisors[1]), pageFor(engineers[0]), pageFor(engineers[2])]);

  await submitHours(supervisor, engineer, 100, localDateTime(96));
  await preventive(engineer, reviewer, code + ' initial baseline', 100, false);
  report.push('First verified reading and independently verified work order established a 100-hour baseline.');
  console.log(report.at(-1));

  await submitHours(supervisor, engineer, 351, localDateTime(2));
  const overdue = await read(engineer, '/equipment/' + asset.id);
  assert.equal(overdue.maintenanceSummary.alertLevel, 'OVERDUE');
  assert.equal(overdue.nextMaintenanceThreshold, 350);
  const notices = await db.notificationOutbox.findMany({ where: { resourceId: asset.id, kind: 'MAINTENANCE_OVERDUE' }, select: { id: true, recipientId: true } });
  assert.ok(notices.some(row => row.recipientId === engineers[0].id));
  report.push('Verified reading crossed 350 hours, classified the asset overdue and generated a scoped notification outbox row.');
  console.log(report.at(-1));

  await preventive(engineer, reviewer, code + ' follow-up service', 351, true);
  const restored = await read(engineer, '/equipment/' + asset.id);
  assert.equal(restored.maintenanceSummary.alertLevel, 'NORMAL');
  report.push('Browser saved a part and completed a task. Independent verification advanced the baseline to 351 and the next threshold to 601.');
  console.log(report.at(-1));

  const rejected = await submitHours(supervisor, engineer, 354, localDateTime(0.25), true);
  assert.equal((await db.hourReading.findUniqueOrThrow({ where: { id: rejected } })).status, 'REJECTED');
  assert.equal(Number((await db.equipment.findUniqueOrThrow({ where: { id: asset.id } })).latestVerifiedHours), 351);
  report.push('A separate browser reading was rejected and official hours stayed at 351.');
  console.log(report.at(-1));

  const worker = await runHostedJob('/internal/notifications/process');
  console.log(JSON.stringify({ schedulerProcessed: worker.processed, fixtureNotifications: notices.length }));
} finally {
  if (asset) {
    const dbAsset = await db.equipment.findUnique({ where: { id: asset.id } });
    if (dbAsset?.equipmentCode === code) {
      const archived = await admin.call('/equipment/' + asset.id + '/decommission', { method: 'POST', body: {
        effectiveAt: new Date().toISOString(), reason: 'Retire the disposable preventive closure fixture.', confirmationCode: code,
      } });
      console.log('Preventive fixture archival status', archived.status);
    }
  }
  console.log(JSON.stringify({ report }));
  await browser.close();
  await db.$disconnect();
}
