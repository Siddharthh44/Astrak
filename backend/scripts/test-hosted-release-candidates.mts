import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { connectReview } from './review-target.js';
import { hostedOrigin, hostedSession } from './hosted-review-client.js';
import { admins, demoCredentials, managers, projects } from './review-fixtures.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const admin = await hostedSession(admins[1], passwords);
const actor = managers[0];
const manager = await hostedSession(actor, passwords);
const project = projects[0].project;
const candidates = [];
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
let manifest;
try {
  const list = (await manager.json('/requirements?status=APPROVED&pageSize=20&projectId=' + project.id)).data;
  const seed = list.find(row => row.equipmentType && row.siteId && row.categoryId && row.requiredThrough);
  assert.ok(seed, 'A scoped approved demand with category and site is needed.');
  const requirement = await db.requirement.findUniqueOrThrow({ where: { id: seed.id } });
  for (const matching of [true, false]) {
    const code = '00-REL-CAND-' + randomUUID().slice(0, 8);
    const { data } = await admin.json('/equipment', { method: 'POST', status: 201, body: {
      equipmentCode: code, name: 'Disposable candidate verification asset',
      type: matching ? requirement.equipmentType : 'Deliberately mismatched equipment type',
      categoryId: requirement.categoryId, specifications: requirement.specifications,
      currentProjectId: requirement.projectId, currentSiteId: requirement.siteId, currentStatus: 'AVAILABLE',
    } });
    candidates.push({ id: data.id, code });
  }
  const page = await browser.newPage();
  page.setDefaultTimeout(45_000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(actor.email);
  await page.locator('input[type=password]').fill(passwords[actor.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  await page.goto(hostedOrigin + '/requirements?projectId=' + project.id);
  await page.getByRole('region', { name: 'Requirement filters' }).getByRole('combobox', { name: 'Status', exact: true }).selectOption('APPROVED');
  const row = page.locator('main tbody tr').nth(list.findIndex(({ id }) => id === requirement.id));
  assert.ok((await row.innerText()).includes(requirement.equipmentType));
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/requirements/' + requirement.id + '/allocation-recommendations')),
    row.getByRole('button', { name: 'Find candidates' }).click(),
  ]);
  const body = await response.json();
  assert.equal(response.status(), 200, JSON.stringify(body.error));
  assert.equal(body.data.provider.alias, 'groq');
  await page.getByRole('heading', { name: 'Candidate recommendations' }).waitFor();
  const trace = await db.aiInteraction.findUniqueOrThrow({ where: { id: body.data.interactionId } });
  const ids = trace.inputRecordRefs.map(({ id }) => id);
  assert.ok(ids.includes(candidates[0].id), 'The matching available asset must be in scoped evidence.');
  assert.ok(!ids.includes(candidates[1].id), 'The mismatched asset must be excluded.');
  assert.equal(await db.allocation.count({ where: { equipmentId: { in: candidates.map(({ id }) => id) } } }), 0);
  manifest = { interactionId: trace.id, requirementId: requirement.id, included: candidates[0].id, excluded: candidates[1].id, noAllocations: true };
  console.log(JSON.stringify(manifest));
} finally {
  try {
    const retired = [];
    for (const { id, code } of candidates) {
      const result = await admin.call('/equipment/' + id + '/decommission', { method: 'POST', body: {
        effectiveAt: new Date().toISOString(), reason: 'Retire disposable candidate verification equipment.', confirmationCode: code,
      } });
      retired.push({ id, code, status: result.status });
    }
    if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify({ ...manifest, retired }, null, 2));
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
