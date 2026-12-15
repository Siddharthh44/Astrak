import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { hostedOrigin, hostedSession } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const actor = admins[0];
const cleanup = await hostedSession(actor, passwords);
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const page = await browser.newPage();
page.setDefaultTimeout(30_000);
const code = 'REL-EQ-' + randomUUID().slice(0, 8).toUpperCase();
const revision = process.env.ASTRAK_BROWSER_REVISION;
const evidencePath = process.env.ASTRAK_BROWSER_EVIDENCE;
assert.ok(revision && evidencePath);
const evidence = [];
let asset;
let category;
function response(path, method = 'GET', query = (_params) => true) {
  return page.waitForResponse((r) => {
    const url = new URL(r.url());
    return r.ok() && url.pathname === '/api/v1' + path && r.request().method() === method && query(url.searchParams);
  });
}
async function mark(ids, expectedBehavior, observedResult, apiEvidence?, databaseEvidence?) {
  for (const n of ids) evidence.push({ uiId: 'UI-' + String(n).padStart(3, '0'), role: 'Administrator',
    requiredResourceState: 'Scoped equipment registry', requiredFixture: code, expectedBehavior, observedResult,
    executedTest: 'test-hosted-release-equipment.mts', deploymentRevision: revision, apiEvidence, databaseEvidence,
    finalClassification: 'PASS_BROWSER' });
  await writeFile(evidencePath, JSON.stringify(evidence, null, 2));
}
try {
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  if (process.env.ASTRAK_EQUIPMENT_CATEGORY_ONLY !== '1') {
  await page.goto(hostedOrigin + '/equipment');
  const refreshed = response('/equipment', 'GET', p => p.get('pageSize') === '25');
  await page.getByTitle('Refresh fleet registry').click();
  await refreshed;
  await mark([22], 'Refresh the live equipment registry', 'The browser requested and received a fresh equipment page', 'GET /equipment 200');
  await page.getByRole('button', { name: 'Register Equipment' }).click();
  await page.getByPlaceholder('Equipment code', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByPlaceholder('Equipment code', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(await db.equipment.count({ where: { equipmentCode: code } }), 0);
  await mark([39], 'Close equipment creation without persisting the draft', 'Cancel closed the draft form', null, 'No row with the draft fixture code');
  await page.getByRole('button', { name: 'Register Equipment' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save Equipment' }) });
  await form.getByPlaceholder('Equipment code', { exact: true }).fill(code);
  await form.getByPlaceholder('Equipment name', { exact: true }).fill('Disposable release control asset');
  await form.getByPlaceholder('Equipment type', { exact: true }).fill('QA utility');
  await form.locator('textarea').fill('{"capacity":12,"tag":"release"}');
  await form.locator('select').first().selectOption('IDLE');
  await form.getByPlaceholder('Maintenance interval (hours)').fill('310');
  const creating = response('/equipment', 'POST');
  await form.getByRole('button', { name: 'Save Equipment' }).click();
  asset = (await (await creating).json()).data;
  const saved = await db.equipment.findUniqueOrThrow({ where: { id: asset.id } });
  assert.deepEqual(saved.specifications, { capacity: 12, tag: 'release' });
  assert.equal(saved.currentStatus, 'IDLE');
  assert.equal(Number(saved.maintenanceIntervalHours), 310);
  await mark([43, 45, 48], 'Persist specifications, initial state and interval on equipment creation',
    'Browser saved scalar specs, IDLE initial status and a 310-hour interval', 'POST /equipment 201',
    'Neon verified JSON fields, state and interval for the disposable equipment');
  for (const [id, label, path] of [[34, 'Allocation history', '/allocations'], [35, 'Hours', '/operating-hours'], [36, 'PM', '/maintenance']]) {
    await page.goto(hostedOrigin + '/equipment');
    await page.getByPlaceholder(/Search by equipment/).fill(code);
    const row = page.getByRole('row').filter({ hasText: code }).filter({ has: page.getByRole('link', { name: label, exact: true }) });
    await row.getByRole('link', { name: label, exact: true }).click();
    await page.waitForURL(url => url.pathname === path && url.searchParams.get('equipmentId') === asset.id);
    await mark([id], 'Open the chosen equipment history with the selected resource ID', `${label} opened the correct equipment-scoped view`);
  }
  }
  await page.goto(hostedOrigin + '/equipment');
  const ops = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Categories, Details & Availability' }) });
  await ops.getByRole('textbox', { name: 'New Category Code' }).fill(code);
  await ops.getByRole('textbox', { name: 'Category Name' }).fill('Disposable acceptance category');
  const pending = response('/equipment-categories', 'POST');
  await ops.getByRole('button', { name: 'Create Category' }).click();
  category = (await (await pending).json()).data;
  assert.equal((await db.equipmentCategory.findUniqueOrThrow({ where: { id: category.id } })).code, code);
  await mark([57, 58, 59, 60], 'Save a unique category through the registry form', 'New category code and name appeared in Neon', 'POST /equipment-categories 201', 'Scoped temporary category verified');
  const filtered = response('/equipment', 'GET', p => p.get('categoryId') === category.id);
  await ops.getByRole('combobox', { name: /Category Filter/ }).selectOption(category.id);
  assert.equal((await (await filtered).json()).meta.total, 0);
  await ops.getByText('No equipment in this category', { exact: true }).waitFor();
  await mark([56], 'Filter the detail registry by category', 'Empty synthetic category returned zero equipment and displayed its empty state', 'GET /equipment filtered by category');
} finally {
  try {
    if (category) {
      const retired = await cleanup.call('/equipment-categories/' + category.id, { method: 'PATCH', body: { active: false } });
      console.log(JSON.stringify({ fixture: code, category: category.id, retirement: retired.status }));
    }
    if (asset) {
      const retired = await cleanup.call('/equipment/' + asset.id + '/decommission', { method: 'POST', body: {
        effectiveAt: new Date().toISOString(), reason: 'Retire disposable control verification asset.', confirmationCode: code,
      } });
      console.log(JSON.stringify({ fixture: code, equipment: asset.id, retirement: retired.status }));
    }
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
