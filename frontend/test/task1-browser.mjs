import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = new URL(process.env.ASTRAK_BROWSER_ORIGIN || 'http://127.0.0.1:4179');
assert.equal(origin.hostname, '127.0.0.1', 'Use a disposable loopback database for this browser test.');
const { passwords } = JSON.parse(await readFile(process.env.ASTRAK_BROWSER_CREDENTIALS, 'utf8'));
const browser = await chromium.launch(process.env.ASTRAK_CHROME_CHANNEL ? { channel: process.env.ASTRAK_CHROME_CHANNEL } : {});
const code = `TASK1-${randomUUID().slice(0, 8)}`;
const evidence = [];

async function login(role, viewport) {
  const page = await browser.newPage({ viewport: viewport || { width: 1366, height: 900 } });
  page.setDefaultTimeout(15_000);
  await page.goto(new URL('/login', origin).href);
  const email = `${role}@example.test`;
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(passwords[email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  return page;
}

const go = (page, path) => page.goto(new URL(path, origin).href);
const api = (page, path) => page.evaluate(async path => {
  const response = await fetch('/api/v1' + path);
  return { status: response.status, body: await response.json() };
}, path);

async function write(page, path, action, expected = 201, method = 'POST') {
  const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1' + path && r.request().method() === method);
  await action();
  const result = await response;
  const payload = await result.json();
  assert.equal(result.status(), expected, JSON.stringify(payload.error));
  return payload.data;
}

async function choose(page, within, label, search, option, keyboard = false) {
  await within.getByRole('combobox', { name: label, exact: true }).click();
  const input = page.getByRole('combobox', { name: `Search ${label.toLowerCase()}`, exact: true });
  await input.fill(search);
  const result = page.getByRole('option', { name: option });
  await result.waitFor();
  if (keyboard) await input.press('Enter');
  else await result.click();
  await input.waitFor({ state: 'hidden' });
}

async function contrast(link) {
  const [foreground, background] = await link.evaluate(node => {
    const style = getComputedStyle(node);
    return [style.color, style.backgroundColor];
  });
  const luminance = value => {
    const rgb = value.match(/[0-9.]+/g).slice(0, 3).map(Number).map(v => v / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
  assert.ok((values[1] + 0.05) / (values[0] + 0.05) >= 4.5, `${foreground} over ${background}`);
}

try {
  const admin = await login('admin');
  const errors = [];
  admin.on('pageerror', error => errors.push(error.message));
  const sidebar = admin.locator('.sidebar-desktop');
  for (const theme of ['light', 'dark']) {
    await admin.locator(`html[data-theme="${theme}"]`).waitFor();
    await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click();
    const bounds = await sidebar.evaluate(node => {
      const box = node.querySelector('.sidebar-header').getBoundingClientRect();
      const logo = node.querySelector('.brand-logo').getBoundingClientRect();
      const toggle = node.querySelector('.sidebar-controls button').getBoundingClientRect();
      return { centered: Math.abs((box.left + box.right) / 2 - (logo.left + logo.right) / 2), separate: logo.bottom <= toggle.top };
    });
    assert.ok(bounds.centered <= 1 && bounds.separate);
    assert.equal(await sidebar.getByText('Astrak', { exact: true }).count(), 0);
    await sidebar.getByRole('button', { name: 'Expand sidebar' }).click();
    assert.equal(await admin.getByRole('button', { name: 'Open navigation' }).count(), 0);
    const preventive = admin.getByRole('link', { name: '250h Preventive Status', exact: true });
    await contrast(preventive);
    await preventive.hover();
    await admin.waitForTimeout(180);
    await contrast(preventive);
    await admin.mouse.down();
    await contrast(preventive);
    await admin.mouse.move(0, 0);
    await admin.mouse.up();
    await admin.keyboard.press('Tab');
    await preventive.focus();
    assert.equal(await preventive.evaluate(node => node.matches(':focus-visible')), true);
    await preventive.press('Enter');
    await admin.waitForURL('**/maintenance');
    await go(admin, '/dashboard');
    await admin.getByRole('button', { name: 'Toggle color theme' }).click();
  }
  const mobile = await login('admin', { width: 390, height: 844 });
  const opener = mobile.getByRole('button', { name: 'Open navigation' });
  await opener.click();
  const nav = mobile.getByRole('dialog', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Equipment Master' }).click();
  await mobile.waitForURL('**/equipment');
  await nav.waitFor({ state: 'hidden' });
  await mobile.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Open navigation');
  await mobile.close();
  evidence.push('Desktop and mobile navigation, logo geometry, dashboard contrast, focus and navigation');

  const projects = (await api(admin, '/projects')).body.data;
  const site = (await api(admin, '/sites')).body.data.find(row => row.code === 'SYNTH-S1');
  const project = projects.find(row => row.id === site.projectId);
  await go(admin, '/equipment');
  const register = admin.getByRole('button', { name: 'Register Equipment' });
  await register.click();
  let form = admin.getByRole('dialog', { name: 'Register Equipment' });
  await form.getByLabel('Equipment code', { exact: true }).fill(code);
  await form.getByLabel('Equipment name', { exact: true }).fill(code + ' Plant');
  await form.getByLabel('Specifications (JSON object)').fill('[]');
  await form.getByRole('button', { name: 'Save Equipment' }).click();
  await form.getByRole('alert').getByText(/must be a JSON object/).waitFor();
  await form.getByLabel('Specifications (JSON object)').fill('{}');
  await form.getByLabel('Project', { exact: true }).selectOption(project.id);
  await form.getByLabel('Site', { exact: true }).selectOption(site.id);
  const asset = await write(admin, '/equipment', () => form.getByRole('button', { name: 'Save Equipment' }).click());
  await form.waitFor({ state: 'hidden' });
  assert.equal((await api(admin, `/equipment/${asset.id}`)).body.data.equipmentCode, code);
  await register.click();
  form = admin.getByRole('dialog', { name: 'Register Equipment' });
  await form.getByLabel('Equipment code', { exact: true }).fill(code);
  await form.getByLabel('Equipment name', { exact: true }).fill('Duplicate equipment');
  await write(admin, '/equipment', () => form.getByRole('button', { name: 'Save Equipment' }).click(), 409);
  await form.getByRole('alert').waitFor();
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  const search = admin.getByRole('textbox', { name: 'Search equipment registry' });
  const filtered = admin.waitForResponse(r => r.url().includes('/api/v1/equipment?') && new URL(r.url()).searchParams.get('q') === code);
  await search.fill(code);
  assert.equal((await filtered).status(), 200);
  await admin.getByRole('row').filter({ hasText: code + ' Plant' }).waitFor();
  const refresh = admin.waitForResponse(r => r.url().includes('/api/v1/equipment?') && new URL(r.url()).searchParams.get('q') === code);
  await admin.getByRole('button', { name: 'Refresh', exact: true }).click();
  assert.equal((await refresh).status(), 200);
  assert.equal(await search.inputValue(), code);
  await admin.getByRole('tab', { name: 'Equipment Status and Availability' }).click();
  const statusPanel = admin.getByRole('tabpanel', { name: 'Equipment Status and Availability' });
  await statusPanel.getByRole('columnheader', { name: 'Preventive Threshold' }).waitFor();
  assert.equal(await admin.locator('main table:visible').count(), 1);
  await statusPanel.getByLabel('Availability', { exact: true }).selectOption('available');
  await admin.getByRole('tab', { name: 'Equipment Registry' }).click();
  assert.equal(await search.inputValue(), code);
  await admin.getByRole('tab', { name: 'Equipment Status and Availability' }).click();
  assert.equal(await statusPanel.getByLabel('Availability', { exact: true }).inputValue(), 'available');
  await admin.getByRole('tab', { name: 'Equipment Registry' }).click();
  await admin.getByRole('row').filter({ hasText: code + ' Plant' }).getByRole('link', { name: 'Attachments' }).click();
  await admin.waitForURL(`**/attachments?equipmentId=${asset.id}`);
  await admin.getByText('No attachments found.').waitFor();
  await go(admin, `/equipment?equipmentId=${asset.id}`);
  const detail = admin.getByRole('dialog');
  await detail.getByRole('tab', { name: 'Availability' }).click();
  const date = new Date().toISOString().slice(0, 10);
  await detail.getByLabel('From', { exact: true }).fill(date);
  await detail.getByLabel('Through', { exact: true }).fill(date);
  await detail.getByRole('button', { name: 'Check Availability' }).click();
  await detail.getByText('Availability Result').waitFor();
  await detail.getByText('Available', { exact: true }).waitFor();
  await detail.getByRole('button', { name: 'Close panel' }).click();
  await detail.waitFor({ state: 'hidden' });
  evidence.push('Equipment registration, duplicate validation, refresh, tab state, date availability and scoped attachments');

  await admin.locator('.sidebar-desktop').getByRole('link', { name: 'Requirements & Allocations' }).click();
  await admin.getByRole('tab', { name: 'Equipment Requirements' }).click();
  await admin.waitForURL('**/allocations?tab=requirements');
  await admin.getByRole('heading', { name: 'Equipment Requirement Planning' }).waitFor();
  await admin.getByRole('tab', { name: 'Equipment Allocations' }).click();
  await admin.waitForURL('**/allocations?tab=allocations');
  const requirements = (await api(admin, '/requirements')).body.data;
  if (requirements.length) {
    const id = requirements[0].id;
    await go(admin, `/requirements?requirementId=${id}`);
    await admin.waitForURL(url => url.pathname === '/allocations' && url.searchParams.get('requirementId') === id);
    await admin.getByRole('heading', { name: 'Related requirement' }).waitFor();
  }
  evidence.push('Combined workspace and URL-based tab selection');

  await go(admin, '/movements');
  await admin.getByRole('button', { name: 'Request Movement', exact: true }).click();
  let dialog = admin.getByRole('dialog');
  await choose(admin, dialog, 'Equipment', code, new RegExp(code), true);
  await choose(admin, dialog, 'Destination project', project.code, new RegExp(project.code));
  await choose(admin, dialog, 'Destination site', site.code, new RegExp(site.code));
  await dialog.getByRole('combobox', { name: 'Destination project', exact: true }).click();
  await admin.getByRole('option', { name: 'Pool without project' }).click();
  assert.equal(await dialog.getByRole('combobox', { name: 'Destination site' }).isDisabled(), true);
  await choose(admin, dialog, 'Destination project', project.code, new RegExp(project.code));
  await dialog.getByRole('combobox', { name: 'Destination site' }).getByText('Project pool').waitFor();
  await dialog.getByRole('textbox', { name: /Reason/ }).fill(code + ' movement');
  const movement = await write(admin, '/movements', () => dialog.getByRole('button', { name: 'Request Movement', exact: true }).click());
  await dialog.waitFor({ state: 'hidden' });
  for (const text of [code, code + ' Plant', site.name, project.name, 'Requested']) {
    const searchResponse = admin.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/movements' &&
      new URL(r.url()).searchParams.get('q') === text);
    await admin.getByRole('searchbox', { name: 'Search movement logs' }).fill(text);
    const response = await searchResponse;
    const body = await response.json();
    assert.equal(response.status(), 200, JSON.stringify(body.error));
    assert.ok(body.data.some(row => row.id === movement.id), text);
    await admin.getByRole('row').filter({ hasText: code + ' movement' }).waitFor();
  }
  const searchPage = (await api(admin, `/movements?q=${code}&pageSize=1`)).body;
  assert.equal(searchPage.meta.total, 1);
  await go(admin, `/movements?movementId=${movement.id}`);
  await admin.getByRole('row').filter({ hasText: code + ' movement' }).waitFor();
  await admin.getByRole('row').filter({ hasText: code + ' movement' }).getByRole('button', { name: 'Cancel' }).click();
  const cancel = admin.getByRole('alertdialog');
  await cancel.getByRole('textbox', { name: /Cancellation Reason/ }).fill('Return to operational testing.');
  await write(admin, `/movements/${movement.id}/cancel`, () => cancel.getByRole('button', { name: 'Cancel Movement', exact: true }).click(), 200);
  evidence.push('Keyboard movement lookup, dependent site clearing, persisted request, pagination, scoped location search and movement deep link');

  const supervisor = await login('supervisor');
  const engineer = await login('engineer');
  await go(supervisor, `/operating-hours?equipmentId=${asset.id}`);
  await supervisor.getByRole('button', { name: 'Submit Reading', exact: true }).click();
  dialog = supervisor.getByRole('dialog', { name: 'Submit Operating Reading' });
  await dialog.getByLabel('Cumulative operating hours').fill('42');
  const reading = await write(supervisor, `/equipment/${asset.id}/hour-readings`, () => dialog.getByRole('button', { name: 'Submit Reading', exact: true }).click());
  await go(engineer, `/operating-hours?equipmentId=${asset.id}`);
  await write(engineer, `/hour-readings/${reading.id}/verify`, () => engineer.getByRole('button', { name: 'Verify', exact: true }).click(), 200);

  await go(admin, '/operating-hours?tab=corrections');
  await choose(admin, admin.getByRole('tabpanel'), 'Equipment', code, new RegExp(code));
  await admin.getByRole('button', { name: 'New correction' }).click();
  dialog = admin.getByRole('dialog', { name: 'New reading correction' });
  await dialog.getByLabel('Original reading').selectOption(reading.id);
  await dialog.getByText('42h', { exact: true }).waitFor();
  await dialog.getByLabel('Corrected operating hours').fill('45');
  await dialog.getByLabel('Reason', { exact: true }).fill(code + ' calibration correction');
  const correction = await write(admin, `/hour-readings/${reading.id}/corrections`, () => dialog.getByRole('button', { name: 'Submit correction' }).click());
  await admin.getByRole('row').filter({ hasText: code + ' calibration correction' }).waitFor();
  await go(engineer, `/operating-hours?equipmentId=${asset.id}`);
  await write(engineer, `/hour-readings/${correction.id}/verify`, () => engineer.getByRole('row').filter({ hasText: code + ' calibration correction' }).getByRole('button', { name: 'Verify', exact: true }).click(), 200);
  const history = (await api(admin, `/equipment/${asset.id}/hour-readings`)).body.data;
  assert.equal(history.find(row => row.id === reading.id).submittedHours, 42);
  assert.equal(history.find(row => row.id === reading.id).status, 'SUPERSEDED');
  assert.equal(history.find(row => row.id === correction.id).status, 'VERIFIED');

  await admin.getByRole('tab', { name: 'Meter Events' }).click();
  await choose(admin, admin.getByRole('tabpanel'), 'Equipment', code, new RegExp(code));
  await admin.getByRole('button', { name: 'New meter event' }).click();
  dialog = admin.getByRole('dialog', { name: 'New meter event' });
  await dialog.getByLabel('Event type').selectOption('REPLACEMENT');
  await dialog.getByLabel('Old meter reading').fill('45');
  await dialog.getByLabel('New meter reading').fill('0');
  await dialog.getByLabel('Event date and time').fill(new Date(Date.now() - 60_000).toISOString().slice(0, 16));
  await dialog.getByLabel('Reason', { exact: true }).fill(code + ' meter replacement');
  const meter = await write(admin, `/equipment/${asset.id}/meter-events`, () => dialog.getByRole('button', { name: 'Record event' }).click());
  assert.equal(meter.kind, 'REPLACEMENT');
  assert.equal((await api(admin, `/equipment/${asset.id}`)).body.data.latestVerifiedHours, 45);

  await go(admin, `/equipment?equipmentId=${asset.id}`);
  dialog = admin.getByRole('dialog');
  await dialog.getByText('Decommission equipment', { exact: true }).click();
  await dialog.getByLabel('Reason', { exact: true }).fill('Retire regression test unit.');
  await dialog.getByLabel(`Type ${code} to confirm`).fill(code);
  await write(admin, `/equipment/${asset.id}/decommission`, () => dialog.getByRole('button', { name: 'Confirm decommission', exact: true }).click(), 200);
  await go(supervisor, `/operating-hours?equipmentId=${asset.id}`);
  await supervisor.getByRole('row').filter({ hasText: code + ' calibration correction' }).waitFor();
  assert.equal(await supervisor.getByLabel('Equipment history').inputValue(), 'decommissioned');
  assert.equal(await supervisor.getByRole('button', { name: 'Submit Reading', exact: true }).count(), 0);
  await go(supervisor, '/operating-hours');
  await supervisor.getByLabel('Equipment history').selectOption('decommissioned');
  await choose(supervisor, supervisor.getByRole('tabpanel'), 'Target Equipment Unit', code, new RegExp(code));
  await supervisor.getByRole('row').filter({ hasText: code + ' calibration correction' }).waitFor();
  await go(admin, '/operating-hours?tab=meter-events');
  await admin.getByRole('combobox', { name: 'Equipment', exact: true }).click();
  await admin.getByRole('combobox', { name: 'Search equipment' }).fill(code);
  await admin.getByText('No matching results.').waitFor();
  const management = await login('management');
  await go(management, '/equipment');
  await management.getByRole('heading', { name: 'Equipment Master Inventory' }).waitFor();
  assert.equal(await management.getByRole('button', { name: 'Register Equipment', exact: true }).count(), 0);
  assert.equal((await api(management, '/movements/equipment-options')).status, 403);
  await go(management, '/operating-hours?tab=corrections');
  await management.getByRole('tab', { name: 'Operating Hour Readings' }).waitFor();
  assert.equal(await management.getByRole('tab', { name: 'Reading Corrections' }).count(), 0);
  assert.deepEqual(errors, []);
  evidence.push('Reading submission, independent correction verification, physical meter event, retired history and role restrictions');
  console.log(JSON.stringify({ evidence, equipmentId: asset.id, movementId: movement.id, correctionId: correction.id, meterEventId: meter.id }, null, 2));
} finally {
  await browser.close();
}
