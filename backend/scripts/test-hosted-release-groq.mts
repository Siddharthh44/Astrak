import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import { admins, demoCredentials, directors, engineers, managers, projects } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { hostedOrigin, hostedSession } from './hosted-review-client.js';
import { resolveMaintenanceSchedules } from '../src/maintenance/schedule.js';
import { calculateMaintenanceSummary } from '../src/readings/maintenance.js';

assert.match(hostedOrigin, /^https:\/\/astrak-review-[a-z0-9]+-siddharth-mugadur-s-projects\.vercel\.app$/);
const { db } = await connectReview('runtime');
const { passwords } = await demoCredentials();
const browser = await chromium.launch({ channel: process.env.ASTRAK_CHROME_CHANNEL || 'chrome' });
const evidence = [];
const save = async (result) => {
  evidence.push(result);
  console.log(JSON.stringify(result));
  if (process.env.ASTRAK_BROWSER_EVIDENCE) await writeFile(process.env.ASTRAK_BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2));
};
const endpoint = '/ai/operations-assistant';
const project = projects[0].project;
const previousFailure = 'Explain the urgency of one overdue preventive maintenance record using the verified hours in my authorized project ' + project.name + '.';
const remainingOnly = process.env.ASTRAK_GROQ_REMAINING_ONLY === '1';

async function persist(payload, actor, tool) {
  assert.equal(payload.provider.alias, 'groq');
  const logged = await db.aiInteraction.findUniqueOrThrow({ where: { id: payload.interactionId } });
  assert.equal(logged.requestedById, actor.id);
  assert.equal(logged.providerAlias, 'groq');
  const audit = await db.auditEvent.findFirstOrThrow({ where: { resourceId: logged.id, resourceType: 'AI_INTERACTION', action: 'ai.interaction' } });
  assert.ok(audit.metadata?.toolNames?.includes(tool));
  return { interactionId: logged.id, references: logged.inputRecordRefs, answer: payload.answer };
}

async function maintenanceMatches(refs, status, projectId?) {
  const ids = (refs ?? []).filter(({ type }) => type === 'EQUIPMENT').map(({ id }) => id);
  const rows = await db.equipment.findMany({ where: { id: { in: ids } } });
  assert.equal(rows.length, ids.length);
  if (projectId) assert.ok(rows.every((row) => row.currentProjectId === projectId));
  const schedules = await resolveMaintenanceSchedules(db, rows);
  for (const row of rows) {
    const schedule = schedules.get(row.id)!;
    const state = calculateMaintenanceSummary({ ...row,
      latestVerifiedHours: row.latestVerifiedHours == null ? null : Number(row.latestVerifiedHours),
      lastMaintenanceHours: row.lastMaintenanceHours == null ? null : Number(row.lastMaintenanceHours),
      maintenanceIntervalHours: schedule.intervalHours, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours,
    });
    assert.equal(state.alertLevel, status);
  }
  return rows.length;
}

try {
  if (!remainingOnly) {
  const admin = admins[0];
  const page = await browser.newPage();
  page.setDefaultTimeout(45_000);
  await page.goto(hostedOrigin + '/login');
  await page.locator('input[type=email]').fill(admin.email);
  await page.locator('input[type=password]').fill(passwords[admin.email]);
  await page.getByRole('button', { name: 'Sign In to Astrak' }).click();
  await page.waitForURL('**/dashboard');
  await page.goto(hostedOrigin + '/ai-assistant');
  const transport = '**/api/v1/ai/operations-assistant';
  const prompt = page.getByPlaceholder(/Ask about equipment availability/);
  await page.route(transport, (route) => route.abort('failed'));
  await prompt.fill(previousFailure);
  await page.getByRole('button', { name: 'Run Query', exact: true }).click();
  await page.getByRole('button', { name: 'Retry', exact: true }).waitFor();
  await prompt.fill('Edited draft that must remain unsent');
  await page.unroute(transport);
  const responding = page.waitForResponse((response) => response.url().endsWith(endpoint) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  const retry = await responding;
  assert.equal(retry.request().postDataJSON().question, previousFailure);
  const payload = await retry.json();
  assert.equal(retry.status(), 200, JSON.stringify(payload.error));
  const row = await persist(payload.data, admin, 'maintenance.search');
  const references = await maintenanceMatches(row.references, 'OVERDUE', project.id);
  assert.ok(references > 0);
  await page.getByText(/verified operational records/).last().waitFor();
  await save({ control: 'UI-319', interactionId: row.interactionId, references, provider: 'groq', unchangedPrompt: true });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { await browser.close(); }

try {
  for (const [actor, question, status, tool] of [
    [managers[0], 'Which equipment is overdue for maintenance?', 'OVERDUE', 'maintenance.search'],
    [engineers[0], 'List overdue equipment with verified hours and next service threshold.', 'OVERDUE', 'maintenance.search'],
    [managers[0], 'Which equipment is approaching preventive maintenance?', 'UPCOMING', 'maintenance.search'],
    [directors[0], 'Which project has the highest number of overdue assets?', 'OVERDUE', 'maintenance.search'],
    [engineers[0], 'Which maintenance work orders require verification?', 'AWAITING_VERIFICATION', 'maintenance.verification-queue'],
  ]) {
    if (remainingOnly && status !== 'AWAITING_VERIFICATION') continue;
    try {
      const session = await hostedSession(actor, passwords);
      const reply = await session.json(endpoint, { method: 'POST', body: { question } });
      const row = await persist(reply.data, actor, tool);
      let references;
      if (status === 'AWAITING_VERIFICATION') {
        const ids = (row.references ?? []).filter(({ type }) => type === 'WORK_ORDER').map(({ id }) => id);
        references = await db.workOrder.count({ where: { id: { in: ids }, status } });
        assert.equal(references, ids.length);
      } else {
        references = await maintenanceMatches(row.references, status, actor.role === 'PROJECT_MANAGER' ? project.id : undefined);
      }
      await save({ question, provider: 'groq', references, interactionId: row.interactionId });
    } catch (error) {
      await save({ question, failure: error.message.split('\n')[0] });
      process.exitCode = 1;
    }
  }
  const manager = managers[0];
  const requirement = await db.requirement.findFirstOrThrow({ where: { projectId: project.id, status: 'APPROVED' }, orderBy: { createdAt: 'desc' } });
  const session = await hostedSession(manager, passwords);
  const recommendation = await session.json('/requirements/' + requirement.id + '/allocation-recommendations', {
    method: 'POST', body: { candidateLimit: 4 },
  });
  const row = await persist(recommendation.data, manager, 'requirements.allocation-candidates');
  assert.ok(row.references.some(({ id, type }) => id === requirement.id && type === 'REQUIREMENT'));
  await save({ question: 'Recommend available equipment for an authorized requirement', provider: 'groq', interactionId: row.interactionId, references: row.references.length });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { await db.$disconnect(); }
