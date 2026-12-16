import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { createAITools } from '../src/ai/tools.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();

if (!integrationEnabled) {
  describe.skip('Phase 8 AI PostgreSQL behavior (opt-in)', () => {
    it('is disabled without the guarded local database mode', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const db = new PrismaClient();
  const repository = new PrismaAstrakRepository(db);
  const workOrders = new PrismaWorkOrderRepository(db);
  const app = createApp({ repository, db, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
  const requestIds: string[] = [];
  const sessionHashes: string[] = [];
  let engineer = { cookie: '', csrf: '', id: '' };
  let manager = { cookie: '', csrf: '', id: '' };
  let administrator = { cookie: '', csrf: '', id: '' };

  async function login(email: string) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const token = cookie.split('=').slice(1).join('=');
    sessionHashes.push(sha256(token));
    if (response.body.meta?.requestId) requestIds.push(response.body.meta.requestId);
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    return { cookie, csrf: response.body.data.csrfToken as string, id: user.id };
  }

  beforeAll(async () => {
    await db.$connect();
    engineer = await login('engineer@example.test');
    manager = await login('manager@example.test');
    administrator = await login('admin@example.test');
  });

  afterAll(async () => {
    try {
      if (requestIds.length) {
        await db.auditEvent.deleteMany({ where: { requestId: { in: requestIds } } });
        await db.aiInteraction.deleteMany({ where: { requestId: { in: requestIds } } });
      }
      if (sessionHashes.length) await db.session.deleteMany({ where: { idHash: { in: sessionHashes } } });
    } finally { await db.$disconnect(); }
  });

  it('reads scoped real tool data, fails closed without providers, and keeps interaction history owner scoped', async () => {
    const actor = await repository.findUserById(engineer.id);
    expect(actor).not.toBeNull();
    const equipmentSearch = createAITools({ repository, db, workOrders }).find((item) => item.name === 'equipment.search');
    expect(equipmentSearch).toBeDefined();
    const toolRows = await equipmentSearch!.execute({ projectId, siteId, limit: 5 }, engineer.id, new AbortController().signal, { projectId, siteId });
    expect(toolRows.length).toBeGreaterThan(0);
    expect(toolRows.every((row) => row.type === 'EQUIPMENT' && typeof row.facts.equipmentCode === 'string')).toBe(true);
    expect(toolRows.some((row) => 'serialNumber' in row.facts || 'assetTag' in row.facts)).toBe(false);
    await expect(equipmentSearch!.execute({ projectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', limit: 5 }, engineer.id, new AbortController().signal, { projectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' })).rejects.toMatchObject({ status: 404 });

    const startedAt = Date.now();
    const noCsrf = await request(app).post('/api/v1/ai/operations-assistant').set('Cookie', engineer.cookie).send({ question: 'Summarize scoped equipment.' });
    expect(noCsrf.status).toBe(403);
    const unavailable = await request(app).post('/api/v1/ai/operations-assistant').set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({ question: 'Summarize scoped equipment.', projectId, siteId });
    expect(unavailable.status).toBe(503);
    expect(unavailable.body.error.code).toBe('AI_PROVIDERS_UNAVAILABLE');
    if (unavailable.body.error.requestId) requestIds.push(unavailable.body.error.requestId);
    const missingWorkOrder = await request(app).post('/api/v1/ai/maintenance-summaries').set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({ question: 'Summarize maintenance.' });
    expect(missingWorkOrder.status).toBe(422);
    expect(missingWorkOrder.body.error.code).toBe('AI_SOURCE_REQUIRED');
    if (missingWorkOrder.body.error.requestId) requestIds.push(missingWorkOrder.body.error.requestId);
    const unsupportedAttachment = await request(app).post('/api/v1/ai/maintenance-summaries').set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({ attachmentIds: ['dddddddd-dddd-4ddd-8ddd-dddddddddddd'] });
    expect(unsupportedAttachment.status).toBe(501);
    expect(unsupportedAttachment.body.error.code).toBe('UNSUPPORTED_FEATURE');
    if (unsupportedAttachment.body.error.requestId) requestIds.push(unsupportedAttachment.body.error.requestId);
    const list = await request(app).get('/api/v1/ai/interactions?task=operations-assistant&status=PROVIDERS_UNAVAILABLE&page=1&pageSize=25').set('Cookie', engineer.cookie);
    expect(list.status).toBe(200);
    const interaction = list.body.data.find((row: any) => row.createdAt && Date.parse(row.createdAt) >= startedAt);
    expect(interaction).toMatchObject({ requestedById: engineer.id, task: 'operations-assistant', status: 'PROVIDERS_UNAVAILABLE', providerAlias: null, inputRecordRefs: [], output: null });
    expect(interaction).not.toHaveProperty('question');
    const detail = await request(app).get(`/api/v1/ai/interactions/${interaction.id}`).set('Cookie', engineer.cookie);
    expect(detail.status).toBe(200);
    const crossOwner = await request(app).get(`/api/v1/ai/interactions/${interaction.id}`).set('Cookie', manager.cookie);
    expect(crossOwner.status).toBe(404);
    const managerList = await request(app).get('/api/v1/ai/interactions?task=operations-assistant&status=PROVIDERS_UNAVAILABLE').set('Cookie', manager.cookie);
    expect(managerList.status).toBe(200);
    expect(managerList.body.data.some((row: any) => row.id === interaction.id)).toBe(false);
    const settings = await request(app).get('/api/v1/settings/ai').set('Cookie', administrator.cookie);
    expect(settings.status).toBe(200);
    expect(settings.body.data.enabled).toBe(false);
    if (settings.body.meta?.requestId) requestIds.push(settings.body.meta.requestId);
    const providerStatus = await request(app).get('/api/v1/ai/provider-status').set('Cookie', administrator.cookie);
    expect(providerStatus.status).toBe(200);
    expect(providerStatus.body.data.configurationStatus).toBe('AI_DISABLED');
    expect(providerStatus.body.data.providers.every((provider: { status: string }) => provider.status === 'AI_DISABLED')).toBe(true);
    if (providerStatus.body.meta?.requestId) requestIds.push(providerStatus.body.meta.requestId);
    const rejectedSettings = await request(app).patch('/api/v1/settings/ai').set('Cookie', administrator.cookie).set('X-CSRF-Token', administrator.csrf).send({
      enabled: true, primaryProvider: 'unapproved-test-alias', fallbackOrder: [], timeoutMs: 1000, maxRetries: 0,
    });
    expect(rejectedSettings.status).toBe(422);
    expect(rejectedSettings.body.error.code).toBe('AI_CONFIGURATION_REJECTED');
    if (rejectedSettings.body.error.requestId) requestIds.push(rejectedSettings.body.error.requestId);

    const samples = [
      { method: 'post', path: '/ai/operations-assistant', status: unavailable.status, body: unavailable.body },
      { method: 'post', path: '/ai/maintenance-summaries', status: missingWorkOrder.status, body: missingWorkOrder.body },
      { method: 'post', path: '/ai/maintenance-summaries', status: unsupportedAttachment.status, body: unsupportedAttachment.body },
      { method: 'get', path: '/ai/interactions', status: list.status, body: list.body },
      { method: 'get', path: '/ai/interactions/{interactionId}', status: detail.status, body: detail.body },
      { method: 'get', path: '/ai/interactions/{interactionId}', status: crossOwner.status, body: crossOwner.body },
      { method: 'get', path: '/settings/ai', status: settings.status, body: settings.body },
      { method: 'patch', path: '/settings/ai', status: rejectedSettings.status, body: rejectedSettings.body },
      { method: 'get', path: '/ai/provider-status', status: providerStatus.status, body: providerStatus.body },
    ];
    const contract = spawnSync('python', ['test/helpers/verify-openapi.py'], { input: JSON.stringify(samples), encoding: 'utf8', timeout: 30_000 });
    expect(contract.status, `${contract.stdout} ${contract.stderr}`).toBe(0);
  }, 30_000);
}
