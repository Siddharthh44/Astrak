import { admins, management } from './review-fixtures.js';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { hostedOrigin as origin } from './hosted-review-client.js';
import { demoCredentials, projects, categories } from './review-fixtures.js';
import { connectReview } from './review-target.js';

assert.match(origin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const evidence = [];
const project = projects[0].project;
const site = projects[0].sites[0];

async function login(actor) {
  const page = await browser.newPage();
  page.setDefaultTimeout(35000);
  await page.goto(origin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  const session = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  assert.equal((await (await session).json()).data.user.id, actor.id);
  await page.waitForURL('**/dashboard');
  return page;
}

async function get(page, resource, params, trigger) {
  const expected = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.origin === origin && url.pathname === '/api/v1/' + resource &&
      r.request().method() === 'GET' && Object.entries(params).every(([key, val]) => url.searchParams.get(key) === val);
  });
  const [response] = await Promise.all([expected, trigger()]);
  assert.equal(response.status(), 200);
  return response.json();
}

async function check(id, label, fn) {
  try {
    const observed = await fn();
    evidence.push({ id, label, status: 'PASS_BROWSER', observed });
    console.log(id, label, observed);
  } catch (error) {
    evidence.push({ id, label, status: 'FAILED', observed: error.message.split('\n')[0] });
    console.error(id, label, error.message.split('\n')[0]);
    process.exitCode = 1;
  }
  if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2));
}

try {
  const admin = await login(admins[0]);
  const filters = (page, name) => page.getByRole('combobox', { name, exact: true });
  const main = admin.locator('main');
  await admin.goto(origin + '/equipment');
  for (const [id, label, key, value, field] of [
    ['UI-026', 'Operational status', 'status', 'AVAILABLE', 'currentStatus'],
    ['UI-027', 'Project', 'projectId', project.id, 'currentProjectId'],
    ['UI-028', 'Site', 'siteId', site.id, 'currentSiteId'],
    ['UI-029', 'Category', 'categoryId', categories[0].id, 'categoryId'],
    ['UI-030', 'Sort by', 'sort', 'name', null],
    ['UI-031', 'Order', 'order', 'desc', null],
  ]) {
    await check(id, label, async () => {
      const result = await get(admin, 'equipment', { [key]: value, pageSize: '25', page: '1' }, () => filters(admin, label).selectOption(value));
      if (field) assert.ok(result.data.every(row => row[field] === value));
      return `Scoped API received ${key} and returned ${result.meta.total} filtered results.`;
    });
  }
  await admin.goto(origin + '/projects');
  await check('UI-089', 'Search projects', async () => {
    const field = admin.getByRole('textbox', { name: 'Search projects' });
    await field.fill(project.code);
    await main.getByText(project.code, { exact: true }).waitFor();
    await field.fill('closure no project matches');
    await main.getByText('No matching projects', { exact: true }).waitFor();
    await field.clear();
    return 'Matched a persisted project code, then showed the empty state for a nonexistent query.';
  });
  await check('UI-090', 'Project status', async () => {
    const search = main.getByRole('textbox', { name: 'Search projects' });
    const card = main.locator('.grid-cols-2 > .card').filter({ has: admin.getByText(project.code, { exact: true }) });
    const saved = await db.project.findUniqueOrThrow({ where: { id: project.id }, select: { status: true } });
    const excludedStatus = saved.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED';
    await search.fill(project.code);
    await card.waitFor();
    await main.locator('.filter-bar').getByRole('combobox', { name: 'Status', exact: true }).selectOption(excludedStatus);
    await card.waitFor({ state: 'hidden' });
    await main.locator('.filter-bar').getByRole('combobox', { name: 'Status', exact: true }).selectOption(saved.status);
    await card.waitFor();
    await search.clear();
    return `${excludedStatus} hid the fixture and the persisted ${saved.status} status restored it.`;
  });

  await admin.goto(origin + '/sites');
  await check('UI-106', 'Search sites', async () => {
    const field = admin.getByRole('textbox', { name: 'Search sites' });
    await field.fill(site.code);
    await main.getByText(site.code, { exact: true }).waitFor();
    await field.fill('closure no site matches');
    await main.getByText('No matching sites', { exact: true }).waitFor();
    await field.clear();
    return 'Matched a persisted site code and rendered the empty state on an absent match.';
  });
  await check('UI-107', 'Site project filter', async () => {
    await main.locator('.filter-bar').getByRole('combobox', { name: 'Project', exact: true }).selectOption(project.id);
    const rows = main.getByRole('row');
    await main.getByText(site.code, { exact: true }).waitFor();
    assert.ok((await rows.count()) > 1);
    assert.ok((await rows.allTextContents()).slice(1).every(row => row.includes(project.name)));
    return 'Every resulting site row belonged to the selected project.';
  });
  await check('UI-108', 'Site status', async () => {
    const status = main.locator('.filter-bar').getByRole('combobox', { name: 'Status', exact: true });
    await status.selectOption('CLOSED');
    await main.getByText(site.code, { exact: true }).waitFor({ state: 'hidden' });
    await status.selectOption('ACTIVE');
    await main.getByText(site.code, { exact: true }).waitFor();
    return 'Closed hid the active site and Active restored it.';
  });

  await admin.goto(origin + '/requirements');
  for (const [id, label, key, value, field] of [
    ['UI-112', 'Project', 'projectId', project.id, 'projectId'],
    ['UI-113', 'Site', 'siteId', site.id, 'siteId'],
    ['UI-114', 'Status', 'status', 'SUBMITTED', 'status'],
    ['UI-115', 'Priority', 'priority', 'HIGH', 'priority'],
  ]) {
    await check(id, label, async () => {
      const group = admin.getByRole('region', { name: 'Requirement filters' });
      const result = await get(admin, 'requirements', { [key]: value }, () => group.getByRole('combobox', {name:label,exact:true}).selectOption(value));
      assert.ok(result.data.every(row => row[field] === value));
      return `The configured ${key} filter returned ${result.meta.total} matching requirements.`;
    });
  }
  await admin.goto(origin + '/allocations');
  for (const [id, label, key, value] of [
    ['UI-141','Status','status','RELEASED'],
    ['UI-142','Project','projectId',project.id],
    ['UI-143','Site','siteId',site.id],
  ]) {
    await check(id, label, async () => {
      const result = await get(admin, 'allocations', { [key]: value }, () => filters(admin, label).selectOption(value));
      assert.ok(result.data.every(row => row[key] === value));
      return `The configured ${key} filter returned ${result.meta.total} matching allocations.`;
    });
  }
  await check('UI-138 UI-139 UI-140', 'Search request reason', async () => {
    const search = 'no closure allocations match';
    await admin.getByRole('textbox', { name: 'Search request reason' }).fill(search);
    const result = await get(admin, 'allocations', { q: search }, () => admin.getByRole('button', { name: 'Search', exact: true }).click());
    assert.equal(result.meta.total, 0);
    await main.getByText('No allocations found.', { exact: true }).waitFor();
    return 'Submitting the typed reason queried the backend and displayed the no-match state.';
  });
  await admin.goto(origin + '/movements');
  await check('UI-174', 'Movement status', async () => {
    const result = await get(admin, 'movements', { status: 'RECEIVED' }, () => filters(admin, 'Status').selectOption('RECEIVED'));
    assert.ok(result.data.every(row => row.status === 'RECEIVED'));
    return `The scoped server filter returned ${result.meta.total} received movements.`;
  });
  const manager = await login(management);
  await manager.goto(origin + '/admin/users');
  await check('UI-391', 'Return to Dashboard', async () => {
    await manager.getByRole('heading', { name: /Insufficient Permissions/ }).waitFor();
    await manager.getByRole('link', { name: 'Return to Dashboard' }).click();
    await manager.waitForURL('**/dashboard');
    return 'Management was denied administration and the return link opened the dashboard.';
  });
} finally {
  await browser.close();
  await db.$disconnect();
}
