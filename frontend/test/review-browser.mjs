import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = new URL(process.env.ASTRAK_BROWSER_ORIGIN || 'https://astrak-review.vercel.app');
if (!(origin.protocol === 'https:' && /^astrak-review(?:-[a-z0-9]+-siddharth-mugadur-s-projects)?\.vercel\.app$/.test(origin.hostname)) &&
    !(origin.hostname === '127.0.0.1' && origin.protocol === 'http:')) {
  throw new Error('Use an Astrak review deployment or a loopback test instance.');
}
const credentialsPath = process.env.ASTRAK_BROWSER_CREDENTIALS;
assert.ok(credentialsPath, 'Set ASTRAK_BROWSER_CREDENTIALS to the local review credentials file.');
const { passwords } = JSON.parse(await readFile(credentialsPath, 'utf8'));
const roles = {
  admin: 'ADMINISTRATOR',
  director: 'PROJECT_DIRECTOR',
  manager: 'PROJECT_MANAGER',
  supervisor: 'SITE_SUPERVISOR',
  engineer: 'MAINTENANCE_ENGINEER',
  management: 'MANAGEMENT',
};
const routes = [
  '/dashboard', '/equipment', '/projects', '/sites', '/requirements', '/allocations', '/movements',
  '/operating-hours', '/maintenance', '/repairs', '/reports', '/analytics', '/ai-assistant',
  '/admin/users', '/admin/audit', '/notifications', '/profile', '/attachments', '/admin/imports',
];
const selectedRoles = process.env.ASTRAK_BROWSER_ROLES?.split(',') || Object.keys(roles);
const checkFullRoutes = process.env.ASTRAK_BROWSER_SMOKE !== '1';
const results = [];
const browser = await chromium.launch(process.env.ASTRAK_CHROME_CHANNEL ? { channel: process.env.ASTRAK_CHROME_CHANNEL } : {});

const url = path => new URL(path, origin).href;

async function login(page, role, returnPath = '/dashboard') {
  const email = origin.hostname === '127.0.0.1' ? `${role}@example.test` : `review-${role}@astrak.example.test`;
  assert.ok(passwords[email], `Missing local credential for ${role}`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(passwords[email]);
  const response = page.waitForResponse(r => r.url().endsWith('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  const auth = await response;
  assert.equal(auth.status(), 200, `${role} login`);
  assert.equal((await auth.json()).data.user.role, roles[role]);
  await page.waitForURL(url(returnPath));
  await page.locator('.app-topbar').waitFor();
}

async function inspectRoutes(page) {
  const result = [];
  const sidebar = page.locator('.sidebar-nav');
  const links = await sidebar.locator('a.nav-item').evaluateAll(anchors => anchors.map(anchor => new URL(anchor.href).pathname));
  const targets = checkFullRoutes ? routes : ['/dashboard', '/profile', '/admin/users'];
  const statuses = [];
  const record = response => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/api/v1/') && response.status() >= 400) statuses.push([response.status(), path]);
  };
  page.on('response', record);
  try {
    for (const path of targets) {
      statuses.length = 0;
      if (links.includes(path)) {
        await sidebar.locator(`a[href="${path}"]`).click();
        await page.waitForURL(url(path));
      } else {
        await page.goto(url(path));
        await page.locator('.app-topbar').waitFor();
      }
      const main = page.locator('main');
      await main.getByRole('heading').first().waitFor({ timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      const body = await main.innerText();
      assert.doesNotMatch(body, /Session service unavailable|Too many session verification requests/);
      if (path === '/admin/users' && !links.includes(path)) assert.match(body, /Insufficient Permissions/);
      assert.deepEqual(statuses, [], `Unexpected API responses on ${path}`);
      const controls = await main.locator('button:visible,a:visible,input:visible,select:visible,textarea:visible,summary:visible,[role=tab]:visible')
        .evaluateAll(elements => Array.from(new Set(elements.map(element => [
          element.tagName,
          element.getAttribute('aria-label') || element.innerText?.trim().split('\n')[0] ||
            element.labels?.[0]?.innerText?.trim().split('\n')[0] || element.getAttribute('placeholder') || element.getAttribute('type') || '',
        ].join(' ')))));
      result.push({ path, linked: links.includes(path), denied: /Insufficient Permissions|Attachment access is unavailable/.test(body), controls, statuses: [...statuses] });
    }
  } finally {
    page.off('response', record);
  }
  return result;
}

async function adminFlows(page, context) {
  const tests = [];
  await page.goto(url('/dashboard'));
  const available = page.getByRole('link', { name: 'Available Now' });
  await available.waitFor();
  const dashboard = await available.locator('..').locator('..').locator('.kpi-value').innerText();
  const fleetResponse = page.waitForResponse(r => r.url().includes('/api/v1/equipment?') && new URL(r.url()).searchParams.get('availableToday') === 'true');
  await available.click();
  assert.equal((await (await fleetResponse).json()).meta.total, Number(dashboard.replaceAll(',', '')));
  assert.ok(await page.getByRole('checkbox', { name: 'Available today' }).isChecked());
  tests.push('Dashboard Available Now and filtered equipment total agree');
  const allFleetResponse = page.waitForResponse(r => r.url().includes('/api/v1/equipment?') && !new URL(r.url()).searchParams.has('availableToday'));
  await page.getByRole('checkbox', { name: 'Available today' }).uncheck();
  const allFleet = (await (await allFleetResponse).json()).meta;
  const list = page.getByRole('navigation', { name: 'Equipment pages' });
  const next = list.getByRole('button', { name: 'Next' });
  await next.waitFor();
  await list.getByText(/Page 1 of/).waitFor();
  if (allFleet.totalPages > 1) {
    await next.click();
    await list.getByText(/Page 2 of/).waitFor();
    await list.getByRole('button', { name: 'Previous' }).click();
    await list.getByText(/Page 1 of/).waitFor();
    tests.push('Equipment pagination');
  }
  const sample = await page.evaluate(async () => {
    const response = await fetch('/api/v1/equipment?pageSize=1');
    return (await response.json()).data[0];
  });
  await page.goto(url(`/equipment?equipmentId=${sample.id}`));
  await page.getByRole('heading', { name: `${sample.equipmentCode} — ${sample.name}` }).waitFor();
  await page.getByRole('tab', { name: 'Availability', exact: true }).click();
  await page.getByText('From', { exact: true }).waitFor();
  await page.getByRole('tab', { name: /^Timeline/ }).click();
  tests.push('Equipment details, availability and timeline tabs through a direct link');

  await page.goto(url('/reports'));
  await page.getByRole('heading', { name: 'Operational Reports & Export' }).waitFor();
  const projectFilter = page.getByRole('combobox', { name: /^Project/ });
  const projectOption = projectFilter.locator('option[value]:not([value=""])').first();
  await projectOption.waitFor({ state: 'attached' });
  const projectId = await projectOption.getAttribute('value');
  await projectFilter.selectOption(projectId);
  const previewResponse = page.waitForResponse(r => {
    const target = new URL(r.url());
    return target.pathname === '/api/v1/reports' && target.searchParams.get('projectId') === projectId;
  });
  await page.getByRole('button', { name: 'Apply Filters' }).click();
  assert.equal((await previewResponse).status(), 200);
  const exportButton = page.getByRole('button', { name: /Export/ }).first();
  const downloadPromise = page.waitForEvent('download', { timeout: 45_000 });
  await exportButton.click();
  const file = await downloadPromise;
  assert.match(file.suggestedFilename(), /\.csv$/);
  assert.equal(await file.failure(), null);
  tests.push('Project-filtered report preview and CSV browser download');

  await page.goto(url('/profile'));
  const name = page.getByRole('textbox', { name: 'Full name' });
  const original = await name.inputValue();
  const second = await context.newPage();
  await second.goto(url('/profile'));
  await second.getByRole('textbox', { name: 'Full name' }).waitFor();
  const saveName = async (value) => {
    await name.fill(value);
    const response = page.waitForResponse(r => r.url().endsWith('/api/v1/me') && r.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Save name' }).click();
    assert.equal((await response).status(), 200);
    await page.getByText('Profile updated.', { exact: true }).waitFor();
  };
  try {
    await saveName(`${original} (audit)`);
    await second.reload();
    await second.getByRole('textbox', { name: 'Full name' }).waitFor();
    assert.equal(await second.getByRole('textbox', { name: 'Full name' }).inputValue(), `${original} (audit)`);
  } finally {
    await saveName(original);
    await second.close();
  }
  tests.push('Two tabs share a valid CSRF token and profile updates survive reload');
  return tests;
}

try {
  const publicPage = await browser.newPage();
  await publicPage.goto(url('/equipment'));
  await publicPage.waitForURL(url('/login'));
  await publicPage.goto(url('/accept-invitation'));
  await publicPage.getByRole('heading', { name: 'Accept invitation' }).waitFor();
  await publicPage.close();

  for (const role of selectedRoles) {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    page.setDefaultTimeout(40_000);
    const result = { role, routes: [], checks: [], pageErrors: [] };
    results.push(result);
    page.on('pageerror', error => result.pageErrors.push(error.message));
    try {
      await page.goto(url('/login'));
      await login(page, role);
      result.routes = await inspectRoutes(page);
      if (role === 'admin' && process.env.ASTRAK_BROWSER_MUTATIONS === '1') {
        result.checks = await adminFlows(page, context);
        const logout = page.getByRole('button', { name: /logout|sign out/i });
        await logout.click();
        await page.waitForURL(url('/login'));
        await login(page, 'management', '/profile');
        await page.goto(url('/admin/users'));
        await page.getByRole('heading', { name: /Insufficient Permissions/ }).waitFor();
        assert.equal(await page.getByText(/User & Access Administration/).count(), 0);
        result.checks.push('Administrator logout followed by Management login in the same browser context');
      }
      assert.deepEqual(result.pageErrors, []);
    } catch (error) {
      result.failure = error.message;
      process.exitCode = 1;
    } finally {
      await context.close();
      if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(results, null, 2));
      console.log(JSON.stringify({ role, routes: result.routes.length, checks: result.checks.length, pageErrors: result.pageErrors.length, failure: result.failure }));
    }
  }
} finally {
  await browser.close();
}
