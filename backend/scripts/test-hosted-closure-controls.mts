import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { parse } from 'csv-parse/sync';
import { unzipSync, strFromU8 } from 'fflate';
import { admins, directors, engineers, projects, demoCredentials } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { hostedOrigin as origin } from './hosted-review-client.js';

assert.match(origin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/, 'Use a staged review candidate.');
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const evidence = [];
const project = projects[0].project;
const fixtureDay = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const future = new Date(Date.now() + 19800000 + 86400000).toISOString().slice(0, 10);

function responseFor(page, path, predicate = () => true, method = 'GET') {
  return page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.origin === origin && url.pathname === '/api/v1' + path && response.request().method() === method && predicate(url.searchParams);
  }, { timeout: 45000 });
}

async function body(response) {
  assert.equal(response.status(), 200, 'Expected successful scoped API read');
  return response.json();
}

async function open(page, path) {
  await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
}

async function signIn(actor, options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(40000);
  await open(page, '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  const login = responseFor(page, '/auth/login', undefined, 'POST');
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  assert.equal((await body(await login)).data.user.id, actor.id);
  await page.waitForURL('**/dashboard');
  await page.locator('.app-topbar').waitFor();
  return page;
}

async function check(ids, role, label, expected, fn) {
  const entry = { ids, role, label, expected, environment: origin };
  evidence.push(entry);
  try {
    Object.assign(entry, await fn());
    entry.status = 'PASS_BROWSER';
  } catch (error) {
    entry.status = 'FAILED';
    entry.observed = error.message.split('\n').slice(0, 7).join('\n');
    process.exitCode = 1;
  }
  console.log(JSON.stringify({ label, status: entry.status, observed: entry.observed }));
  if (process.env.ASTRAK_BROWSER_EVIDENCE) {
    await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2));
  }
}

const forms = { admin: 'ADMINISTRATOR', director: 'PROJECT_DIRECTOR', engineer: 'MAINTENANCE_ENGINEER' };
try {
  const [admin, director, engineer] = await Promise.all([
    signIn(admins[0], { acceptDownloads: true }), signIn(directors[0]), signIn(engineers[0]),
  ]);

  await check(['UI-380', 'UI-381', 'UI-383', 'UI-385', 'UI-386', 'UI-379'], forms.admin, 'Desktop navigation and theme', 'Theme toggles and persists after reload. Sidebar opens, collapses and expands. Profile, notifications and brand links change routes.', async () => {
    const theme = await admin.evaluate(() => document.documentElement.dataset.theme);
    await admin.getByRole('button', { name: 'Toggle color theme' }).click();
    await admin.waitForFunction(previous => document.documentElement.dataset.theme !== previous, theme);
    await admin.reload();
    await admin.waitForFunction(previous => document.documentElement.dataset.theme !== previous, theme);
    await admin.getByRole('button', { name: 'Toggle color theme' }).click();
    const sidebar = admin.locator('.app-sidebar');
    await admin.getByRole('button', { name: 'Collapse sidebar' }).click();
    assert.match(await sidebar.getAttribute('class'), /collapsed/);
    await admin.getByRole('button', { name: 'Expand sidebar' }).click();
    assert.doesNotMatch(await sidebar.getAttribute('class'), /collapsed/);
    const group = sidebar.getByRole('button', { name: 'Fleet & Assets' });
    await group.click();
    assert.equal(await sidebar.getByRole('link', { name: 'Equipment Master' }).count(), 0);
    await group.click();
    await sidebar.getByRole('link', { name: 'Equipment Master' }).waitFor();
    await sidebar.getByRole('link', { name: 'My Profile' }).click();
    await admin.waitForURL('**/profile');
    await admin.locator('.app-topbar a[href="/profile"]').click();
    await admin.waitForURL('**/profile');
    await admin.locator('.app-topbar a[href="/notifications"]').click();
    await admin.waitForURL('**/notifications');
    await sidebar.locator('.sidebar-brand').click();
    await admin.waitForURL('**/dashboard');
    return { observed: 'Theme persisted across reload, both sidebar controls responded, and each destination loaded.' };
  });

  await check(['UI-384'], forms.admin, 'Mobile navigation', 'Hamburger opens navigation. Selecting a route closes it.', async () => {
    await admin.setViewportSize({ width: 400, height: 810 });
    try {
      await admin.getByRole('button', { name: 'Toggle Navigation' }).click();
      const bar = admin.locator('.app-sidebar.mobile-open');
      await bar.waitFor();
      await bar.getByRole('link', { name: 'Projects', exact: true }).click();
      await admin.waitForURL('**/projects');
      await bar.waitFor({ state: 'hidden' });
      return { observed: 'Mobile sidebar opened and closed after navigating to Projects.' };
    } finally {
      await admin.setViewportSize({ width: 1280, height: 800 });
    }
  });

  const filters = [
    ['UI-358', 'Unread', 'status', 'UNREAD'],
    ['UI-358', 'Read', 'status', 'READ'],
    ['UI-359', 'Maintenance', 'category', 'MAINTENANCE'],
    ['UI-359', 'Overdue Maintenance', 'category', 'OVERDUE_MAINTENANCE'],
    ['UI-359', 'Allocations', 'category', 'ALLOCATION'],
    ['UI-359', 'Requirements', 'category', 'REQUIREMENT'],
  ];
  await open(director, '/notifications');
  const defaultNotifications = await director.evaluate(async () => {
    const response = await fetch('/api/v1/notifications?page=1&pageSize=20');
    if (!response.ok) throw new Error('Unfiltered notifications returned ' + response.status);
    return response.json();
  });
  for (const [id, label, key, value] of filters) {
    await check([], forms.director, label, 'Activate the tab, send the matching filter, and display only the corresponding notification set.', async () => {
      const response = responseFor(director, '/notifications', params => params.get(key) === value);
      const tab = director.getByRole('tab', { name: label, exact: true });
      await tab.click();
      const result = await body(await response);
      assert.equal(await tab.getAttribute('aria-selected'), 'true');
      const expectedPrefix = value === 'OVERDUE_MAINTENANCE' ? 'MAINTENANCE_OVERDUE' : value + '_';
      assert.ok(result.data.every(row => key === 'status' ? row.status === value : row.kind.startsWith(expectedPrefix)));
      if (result.meta.total === 0) await director.getByText(/No (unread notifications|overdue maintenance alerts|notifications found)/i).waitFor();
      return { observed: `Filter matched ${result.meta.total} records.`, endpoint: 'GET /notifications' };
    });
  }
  await check(['UI-358', 'UI-359', 'UI-079'], forms.director, 'All Notifications and All Types', 'Clear both filters and activate their tabs.', async () => {
    await director.getByRole('tab', { name: 'All Notifications', exact: true }).click();
    await director.getByRole('tab', { name: 'All Types', exact: true }).click();
    assert.equal(await director.getByRole('tab', { name: 'All Notifications', exact: true }).getAttribute('aria-selected'), 'true');
    assert.equal(await director.getByRole('tab', { name: 'All Types', exact: true }).getAttribute('aria-selected'), 'true');
    if (defaultNotifications.data.length) {
      await director.locator('article').filter({ hasText: defaultNotifications.data[0].title }).first().waitFor();
    } else {
      await director.getByText('No notifications found', { exact: true }).waitFor();
    }
    return { observed: `Both filters cleared and the unfiltered list reappeared. Unfiltered API total was ${defaultNotifications.meta.total}.`, endpoint: 'GET /notifications' };
  });

  await check(['UI-227', 'UI-228', 'UI-235'], forms.engineer, 'Maintenance view tabs and threshold filter', 'Work orders and fleet thresholds switch panels. Filtering thresholds leaves upcoming, due and overdue equipment.', async () => {
    await open(engineer, '/maintenance');
    const orders = engineer.getByRole('button', { name: /Active Maintenance Work Orders/ });
    const registry = engineer.getByRole('button', { name: 'Fleet Maintenance Threshold Registry' });
    await registry.click();
    const alerts = engineer.getByRole('checkbox', { name: /Show upcoming, due, or overdue/ });
    await alerts.waitFor();
    await alerts.check();
    assert.ok(await alerts.isChecked());
    await orders.click();
    await alerts.waitFor({ state: 'hidden' });
    await registry.click();
    assert.ok(await alerts.isChecked());
    return { observed: 'Tabs switched content, and the active threshold filter persisted across tab switches.' };
  });

  await check(['UI-304','UI-305','UI-306','UI-307','UI-308','UI-309'], forms.admin, 'All four scoped analytics types', 'Selected date and project values are sent to each analytics endpoint with its expected parameter shape.', async () => {
    await open(admin, '/analytics');
    const select = admin.getByRole('combobox', { name: 'Analysis View' });
    await admin.getByLabel('From', { exact: true }).fill(fixtureDay);
    await admin.getByLabel('Through', { exact: true }).fill(future);
    await admin.getByRole('combobox', { name: 'Project', exact: true }).selectOption(project.id);
    const match = params => params.get('projectId') === project.id;
    const scoped = responseFor(admin, '/analytics/utilization', params => match(params) && params.get('from') === fixtureDay && params.get('through') === future);
    await admin.getByRole('button', { name: 'Apply Filters' }).click();
    assert.ok((await body(await scoped)).data);
    for (const type of ['idle', 'availability', 'demand']) {
      const response = responseFor(admin, '/analytics/' + type, params => match(params) && (type === 'idle' ? params.get('asOf') === future : params.get('from') === fixtureDay && params.get('through') === future));
      await select.selectOption(type);
      assert.ok((await body(await response)).data);
    }
    return { observed: 'Utilization, idle, forward availability and demand all returned scoped results for the selected dates.', endpoint: 'GET /analytics/{type}' };
  });

  await check(['UI-293','UI-294','UI-295','UI-298','UI-300'], forms.admin, 'Filtered report exports in CSV, XLSX and PDF', 'Preview and exports use the selected project. Downloaded bytes match each requested format and inventory reconciles to Neon.', async () => {
    await open(admin, '/reports');
    await admin.getByRole('combobox', { name: 'Project', exact: true }).selectOption(project.id);
    const preview = responseFor(admin, '/reports', params => params.get('projectId') === project.id);
    await admin.getByRole('button', { name: 'Apply Filters' }).click();
    const previewBody = await body(await preview);
    const rows = await db.equipment.findMany({ where: { currentProjectId: project.id }, select: { equipmentCode: true } });
    assert.equal(previewBody.meta.total, rows.length);
    const format = admin.getByRole('combobox', { name: 'Export format' }).or(admin.locator('select').filter({ has: admin.locator('option', { hasText: /^CSV$/ }) }));
    for (const fileType of ['CSV', 'XLSX', 'PDF']) {
      await format.selectOption(fileType);
      const downloadEvent = admin.waitForEvent('download', { timeout: 60000 });
      const exportRequest = responseFor(admin, '/report-exports', undefined, 'POST');
      await admin.getByRole('button', { name: 'Export', exact: true }).click();
      const exportResponse = await exportRequest;
      assert.equal(exportResponse.status(), 200);
      assert.equal(exportResponse.request().postDataJSON().filters.projectId, project.id);
      const download = await downloadEvent;
      assert.ok(download.suggestedFilename().endsWith('.' + fileType.toLowerCase()));
      const bytes = await readFile(await download.path());
      if (fileType === 'CSV') {
        assert.equal(parse(bytes, { columns: true }).length, rows.length);
        for (const row of rows) assert.ok(bytes.includes(row.equipmentCode));
      } else if (fileType === 'XLSX') {
        const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
        assert.equal((xml.match(/<row\b/g) || []).length - 1, rows.length);
      } else assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    }
    return { observed: `All three files downloaded. Preview and CSV/XLSX rows reconcile to ${rows.length} Neon equipment records.`, endpoint: 'GET /reports, POST /report-exports', persistence: 'Count and CSV equipment codes matched a guarded Neon read.' };
  });
} finally {
  await browser.close();
  await db.$disconnect();
}
