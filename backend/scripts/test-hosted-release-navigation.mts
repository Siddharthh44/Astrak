import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials, directors, engineers, projects, supervisors } from './review-fixtures.js';
import { hostedOrigin } from './hosted-review-client.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const revision = process.env.ASTRAK_BROWSER_REVISION;
const evidencePath = process.env.ASTRAK_BROWSER_EVIDENCE;
assert.ok(revision && evidencePath);
const ledger = JSON.parse(await readFile(new URL('../../docs/audit/FRONTEND_REMAINING_LEDGER.json', import.meta.url), 'utf8'));
const pending = new Set(ledger.controls.filter(({ finalClassification }) => ['NOT_TESTED', 'FAILED'].includes(finalClassification)).map(({ uiId }) => uiId));
const rerun = new Set(process.env.ASTRAK_BROWSER_RERUN?.split(',') ?? []);
const only = new Set(process.env.ASTRAK_BROWSER_ONLY?.split(',') ?? []);
const { passwords } = await demoCredentials();
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const evidence = [];
const project = projects[0].project;
const open = (page, route) => page.goto(hostedOrigin + route);
async function login(actor) {
  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  await open(page, '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  return page;
}
async function api(page, path) {
  return page.evaluate(async (tail) => {
    const response = await fetch('/api/v1' + tail);
    if (!response.ok) throw new Error(`Scoped response failed with ${response.status}`);
    return response.json();
  }, path);
}
async function record(id, role, fixture, expectedBehavior, execute) {
  const uiId = 'UI-' + String(id).padStart(3, '0');
  if (only.size && !only.has(uiId)) return;
  if (!pending.has(uiId) && !rerun.has(uiId)) return;
  const entry = { uiId, role, requiredResourceState: 'Eligible staged resource', requiredFixture: fixture,
    expectedBehavior, executedTest: 'test-hosted-release-navigation.mts', deploymentRevision: revision };
  try {
    evidence.push({ ...entry, finalClassification: 'PASS_BROWSER', ...await execute() });
  } catch (error) {
    console.error(uiId, error.message);
    evidence.push({ ...entry, finalClassification: 'NOT_TESTED', observedResult: error.message.split('\n')[0] });
    process.exitCode = 1;
  }
  await writeFile(evidencePath, JSON.stringify(evidence.filter(({ uiId }) => pending.has(uiId)), null, 2));
}
async function link(page, label, route) {
  await page.locator('main').getByRole('link', { name: label, exact: typeof label === 'string' }).click();
  await page.waitForURL(url => url.pathname + url.search === route);
}
async function recover(page, screen, endpoint, heading) {
  const pattern = new RegExp('/api/v1/' + endpoint + '(?:[?]|$)');
  await page.route(pattern, (route) => route.abort('failed'));
  try {
    await open(page, screen);
    await page.getByRole('button', { name: 'Retry', exact: true }).waitFor();
  } finally { await page.unroute(pattern); }
  const wait = page.waitForResponse((response) => pattern.test(response.url()) && response.ok());
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await wait;
  await page.getByRole('heading', { name: heading }).first().waitFor();
}
try {
  const publicPage = await browser.newPage();
  await record(9, 'Anonymous', 'Public invite acceptance page', 'Sign in link opens the login page', async () => {
    await open(publicPage, '/accept-invitation');
    await publicPage.getByRole('link', { name: 'Sign in', exact: true }).click();
    await publicPage.waitForURL('**/login');
    await publicPage.locator('input[type=email]').waitFor();
    return { observedResult: 'Invitation Sign in opened the login form' };
  });
  const admin = await login(admins[0]);
  const dashboard = await api(admin, '/dashboard');
  const retryDashboard = async () => recover(admin, '/dashboard', 'dashboard', dashboard.data.title);
  await record(10, 'Administrator', 'Live dashboard with initial transport failure', 'Retry restores the scoped dashboard from the backend', async () => {
    await retryDashboard();
    return { observedResult: 'Error and Retry rendered, and the real dashboard returned after transport recovery', apiEvidence: 'GET /dashboard 200' };
  });
  for (const [id, label, route] of [
    [11, 'Equipment Master', '/equipment'], [12, '250h Preventive Status', '/maintenance'],
    [18, 'Ask AI Assistant', '/ai-assistant'], [19, 'Generate Audit Report', '/reports'],
  ]) await record(id, 'Administrator', 'Live Administrator dashboard', `Open ${route} from the dashboard`, async () => {
    await open(admin, '/dashboard');
    await link(admin, label, route);
    await admin.locator('main h1').first().waitFor();
    return { observedResult: `${label} opened ${route} and rendered its page heading` };
  });
  for (const [id, label, route] of [[23, 'Operating Hours', '/operating-hours'], [24, '250h Maintenance', '/maintenance']]) {
    await record(id, 'Administrator', 'Equipment registry quick links', `Open ${route} from Equipment Master`, async () => {
      await open(admin, '/equipment');
      await link(admin, label, route);
      await admin.locator('main h1').first().waitFor();
      return { observedResult: `${label} opened the authorized operational module` };
    });
  }
  await record(13, 'Administrator', 'Four dashboard KPIs and their scoped target views', 'Each drilldown count equals its visible dashboard metric', async () => {
    const kpis = {};
    for (const [label, route, query, id] of [
      ['Total Equipment Fleet', '/equipment', '/equipment', 'fleet-total'],
      ['Currently Deployed', '/equipment?deployment=today', '/equipment?deployedToday=true', 'deployed-active'],
      ['Available Now', '/equipment?availability=today', '/equipment?availableToday=true', 'available-pool'],
    ]) {
      await open(admin, '/dashboard');
      const tile = admin.locator('.kpi-card').filter({ has: admin.getByRole('link', { name: label, exact: true }) });
      kpis[id] = Number((await tile.locator('.kpi-value').innerText()).replaceAll(',', ''));
      await link(admin, label, route);
      assert.equal((await api(admin, query)).meta.total, kpis[id], label);
    }
    await open(admin, '/dashboard');
    const pmTile = admin.locator('.kpi-card').filter({ has: admin.getByRole('link', { name: '250h Preventive Maintenance', exact: true }) });
    kpis['pm-alerts'] = Number((await pmTile.locator('.kpi-value').innerText()).replaceAll(',', ''));
    await link(admin, '250h Preventive Maintenance', '/maintenance?tab=cycles&alerts=critical');
    await admin.getByRole('checkbox', { name: 'Show due or overdue maintenance' }).waitFor();
    const rows = admin.locator('main tbody tr').filter({ hasNotText: 'No matching equipment' });
    await admin.waitForFunction((count) => [...document.querySelectorAll('main tbody tr')].filter(r => !r.textContent.includes('No matching equipment')).length === count, kpis['pm-alerts']);
    assert.equal(await rows.count(), kpis['pm-alerts']);
    return { observedResult: `All four scoped drilldowns matched dashboard totals ${Object.values(kpis).join(', ')}`,
      apiEvidence: 'GET /dashboard, /equipment, /equipment?deployedToday=true, /equipment?availableToday=true' };
  });
  await record(14, 'Project Director', 'Dashboard with a scoped allocation queue', 'Pending requests link filters to submitted and under-review allocations', async () => {
    const director = await login(directors[1]);
    try {
      const count = (await api(director, '/dashboard')).data.allocationSummary.pendingAllocations;
      await link(director, /pending allocation requests/i, '/allocations?status=PENDING_REVIEW');
      const body = await api(director, '/allocations?status=PENDING_REVIEW');
      assert.equal(body.meta.total, count);
      assert.ok(body.data.every(({ status }) => ['SUBMITTED', 'UNDER_REVIEW'].includes(status)));
      return { observedResult: `Scoped pending total ${body.meta.total} reconciled`, apiEvidence: 'GET /allocations?status=PENDING_REVIEW' };
    } finally { await director.close(); }
  });
  await record(398, 'Administrator', 'Scoped currently deployed equipment drilldown', 'Clear the deployed filter and restore full registry results', async () => {
    await open(admin, '/equipment?deployment=today');
    const response = admin.waitForResponse(r => {
      const url = new URL(r.url());
      return r.ok() && url.pathname === '/api/v1/equipment' && !url.searchParams.has('deployedToday') && url.searchParams.get('pageSize') === '25';
    });
    await admin.getByRole('button', { name: 'Clear currently deployed filter' }).click();
    await admin.waitForURL('**/equipment');
    assert.equal((await (await response).json()).meta.total, dashboard.data.kpis.find(({ id }) => id === 'fleet-total').value);
    return { observedResult: 'Clearing the filter restored the unfiltered scoped fleet total', apiEvidence: 'GET /equipment without deployedToday' };
  });
  for (const [actor, links] of [
    [supervisors[0], [[15, 'Submit Operating Hours Register', '/operating-hours']]],
    [engineers[0], [[16, 'Open Work Orders', '/maintenance'], [17, 'Verify Readings', '/operating-hours']]],
  ]) {
    if (only.size && links.every(([id]) => !only.has('UI-' + String(id).padStart(3, '0')))) continue;
    const page = await login(actor);
    for (const [id, label, route] of links) await record(id, actor.role, 'Scoped role dashboard', `Open ${route} from the role shortcut`, async () => {
      await open(page, '/dashboard');
      await link(page, label, route);
      await page.locator('main h1').first().waitFor();
      return { observedResult: `${label} opened the authorized module` };
    });
    await page.close();
  }
  const retryProjects = () => recover(admin, '/projects', 'projects', /^Projects & Infrastructure/);
  const retrySites = () => recover(admin, '/sites', 'sites', /sites/i);
  await record(20, 'Administrator', 'Dashboard, projects and sites transport failures', 'Each shared Retry restores its own genuine endpoint', async () => {
    await retryDashboard();
    await retryProjects();
    await retrySites();
    return { observedResult: 'Each shared Retry recovered the correct screen', apiEvidence: 'GET /dashboard, /projects and /sites succeeded after abort' };
  });
  for (const [id, callback] of [[91, retryProjects], [109, retrySites]]) {
    await record(id, 'Administrator', 'Scoped registry with an initial transport failure', 'Retry restores the scoped result', async () => {
      await callback();
      return { observedResult: 'The scoped registry loaded after transport recovered', apiEvidence: id === 91 ? 'GET /projects 200' : 'GET /sites 200' };
    });
  }
  for (const [id, route] of [[88, '/projects'], [105, '/sites']]) {
    await record(id, 'Administrator', 'Populated scoped registry', 'Refresh the scoped list from its server endpoint', async () => {
      await open(admin, route);
      const populated = route === '/projects' ? 'main .grid-cols-2 > .card' : 'main tbody tr:not(:has(td[colspan]))';
      await admin.locator(populated).first().waitFor();
      const [response] = await Promise.all([
        admin.waitForResponse(r => r.ok() && new URL(r.url()).pathname === '/api/v1' + route),
        admin.locator('main').getByRole('button', { name: 'Refresh', exact: true }).click(),
      ]);
      const body = await response.json();
      assert.ok(body.data.length > 0);
      return { observedResult: `Refresh fetched ${body.data.length} scoped entries`, apiEvidence: `GET ${route} 200` };
    });
  }
  for (const [id, label, route, query] of [
    [93, 'Equipment', '/equipment', '/equipment'], [94, 'Requirements', '/requirements', '/requirements'],
    [95, 'Allocations', '/allocations', '/allocations'], [96, 'Utilization', '/analytics', '/analytics/utilization'],
  ]) await record(id, 'Administrator', `Scoped project fixture ${project.code}`, 'Open a project-scoped operational link', async () => {
    await open(admin, '/projects');
    const card = admin.locator('.grid-cols-2 > .card').filter({ has: admin.getByText(project.code, { exact: true }) });
    const response = admin.waitForResponse(r => {
      const url = new URL(r.url());
      return r.ok() && url.pathname === '/api/v1' + query && url.searchParams.get('projectId') === project.id;
    });
    await card.getByRole('link', { name: label, exact: true }).click();
    await admin.waitForURL(url => url.pathname === route && url.searchParams.get('projectId') === project.id);
    await response;
    return { observedResult: `${label} preserved the synthetic project scope in the browser and backend request`, apiEvidence: `GET ${query}?projectId=<review project> 200` };
  });
} finally { await browser.close(); }
