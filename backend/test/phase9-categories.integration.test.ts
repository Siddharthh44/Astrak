import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { createAITools } from '../src/ai/tools.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();

if (!integrationEnabled) {
  describe.skip('Phase 9 categories PostgreSQL behavior (opt-in)', () => {
    it('requires guarded local database mode', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const db = new PrismaClient();
  const repository = new PrismaAstrakRepository(db);
  const workOrders = new PrismaWorkOrderRepository(db);
  const app = createApp({ repository, db, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
  const categoryIds: string[] = [];
  const equipmentIds: string[] = [];
  const requirementIds: string[] = [];
  const allocationIds: string[] = [];
  const requestIds: string[] = [];
  const sessionHashes: string[] = [];
  let admin = { cookie: '', csrf: '', id: '' };
  let manager = { cookie: '', csrf: '', id: '' };

  async function login(email: string) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    sessionHashes.push(sha256(cookie.split('=').slice(1).join('=')));
    if (response.body.meta?.requestId) requestIds.push(response.body.meta.requestId);
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    return { cookie, csrf: response.body.data.csrfToken as string, id: user.id };
  }

  function track(response: request.Response) {
    const id = response.body.meta?.requestId ?? response.body.error?.requestId;
    if (id) requestIds.push(id);
    return response;
  }

  beforeAll(async () => {
    await db.$connect();
    admin = await login('admin@example.test');
    manager = await login('manager@example.test');
  });

  afterAll(async () => {
    try {
      if (allocationIds.length) await db.allocation.deleteMany({ where: { id: { in: allocationIds } } });
      if (requirementIds.length) await db.requirement.deleteMany({ where: { id: { in: requirementIds } } });
      if (equipmentIds.length) await db.equipment.deleteMany({ where: { id: { in: equipmentIds } } });
      if (categoryIds.length) await db.equipmentCategory.deleteMany({ where: { id: { in: categoryIds } } });
      if (requestIds.length) await db.auditEvent.deleteMany({ where: { requestId: { in: requestIds } } });
      if (sessionHashes.length) await db.session.deleteMany({ where: { idHash: { in: sessionHashes } } });
    } finally { await db.$disconnect(); }
  });

  it('creates and filters categories, validates equipment references, and rejects mismatched requirement allocations', async () => {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    async function createCategory(code: string) {
      const response = track(await request(app).post('/api/v1/equipment-categories').set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ code, name: `Phase 9 ${code}` }));
      expect(response.status).toBe(201);
      categoryIds.push(response.body.data.id);
      return response.body.data.id as string;
    }
    const matchingCategoryId = await createCategory(`P9A${suffix}`);
    const otherCategoryId = await createCategory(`P9B${suffix}`);

    const categories = track(await request(app).get('/api/v1/equipment-categories?active=true').set('Cookie', manager.cookie));
    expect(categories.status).toBe(200);
    expect(categories.body.data.some((row: { id: string }) => row.id === matchingCategoryId)).toBe(true);

    const invalid = track(await request(app).post('/api/v1/equipment').set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ equipmentCode: `P9BAD${suffix}`, name: 'Phase 9 invalid category', categoryId: randomUUID(), currentStatus: 'AVAILABLE' }));
    expect(invalid.status).toBe(404);

    const equipment = track(await request(app).post('/api/v1/equipment').set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ equipmentCode: `P9EQ${suffix}`, name: 'Phase 9 category equipment', categoryId: matchingCategoryId, type: 'Excavator', specifications: { capacity: 10 }, currentStatus: 'AVAILABLE', currentProjectId: projectId, currentSiteId: siteId }));
    expect(equipment.status).toBe(201);
    equipmentIds.push(equipment.body.data.id);
    expect(equipment.body.data.categoryId).toBe(matchingCategoryId);

    const filtered = track(await request(app).get(`/api/v1/equipment?categoryId=${matchingCategoryId}`).set('Cookie', manager.cookie));
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.some((row: { id: string }) => row.id === equipment.body.data.id)).toBe(true);
    const otherFiltered = track(await request(app).get(`/api/v1/equipment?categoryId=${otherCategoryId}`).set('Cookie', manager.cookie));
    expect(otherFiltered.status).toBe(200);
    expect(otherFiltered.body.data.some((row: { id: string }) => row.id === equipment.body.data.id)).toBe(false);

    const requirement = await db.requirement.create({ data: { projectId, siteId, requestedById: manager.id, categoryId: otherCategoryId, equipmentType: 'Excavator', specifications: { capacity: 10 }, quantity: 1, requiredFrom: new Date('2027-01-01'), requiredThrough: new Date('2027-01-02'), priority: 'NORMAL', justification: 'Phase 9 matching regression', status: 'APPROVED' } });
    requirementIds.push(requirement.id);
    const body = { equipmentId: equipment.body.data.id, projectId, siteId, requirementId: requirement.id, plannedDeploymentDate: '2027-01-01', expectedReleaseDate: '2027-01-02', responsibleUserIds: [], reason: 'Phase 9 matching regression' };
    const mismatch = track(await request(app).post('/api/v1/allocations').set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send(body));
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.details?.some((detail: { code: string }) => detail.code === 'REQUIREMENT_MISMATCH')).toBe(true);

    await db.requirement.update({ where: { id: requirement.id }, data: { categoryId: matchingCategoryId } });
    const accepted = track(await request(app).post('/api/v1/allocations').set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send(body));
    expect(accepted.status).toBe(201);
    allocationIds.push(accepted.body.data.id);

    const candidateTool = createAITools({ repository, db, workOrders }).find((tool) => tool.name === 'requirements.allocation-candidates');
    expect(candidateTool).toBeDefined();
    const candidates = await candidateTool!.execute({ requirementId: requirement.id, candidateLimit: 20 }, manager.id, new AbortController().signal, { projectId, siteId });
    expect(candidates.some((row) => row.type === 'EQUIPMENT' && row.id === equipment.body.data.id)).toBe(true);

    const deactivated = track(await request(app).patch(`/api/v1/equipment-categories/${otherCategoryId}`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ active: false }));
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.active).toBe(false);
    const inactiveList = track(await request(app).get('/api/v1/equipment-categories?active=false').set('Cookie', manager.cookie));
    expect(inactiveList.status).toBe(200);
    expect(inactiveList.body.data.some((row: { id: string }) => row.id === otherCategoryId)).toBe(true);
  });
}
