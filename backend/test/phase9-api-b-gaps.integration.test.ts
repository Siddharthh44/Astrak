import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();

if (!integrationEnabled) {
  describe.skip('Phase 9 Class B HTTP verification (opt-in)', () => {
    it('requires the guarded regression database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  describe('Phase 9 Class B mounted HTTP operations', () => {
    const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const db = new PrismaClient();
    const repository = new PrismaAstrakRepository(db);
    const app = createApp({ db, repository, workOrders: new PrismaWorkOrderRepository(db), databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
    const equipmentId = randomUUID();
    const hiddenProjectId = randomUUID();
    const hiddenEquipmentId = randomUUID();
    const hiddenMovementId = randomUUID();
    const requirementIds: string[] = [];
    const allocationIds: string[] = [];
    const movementIds: string[] = [];
    const sessionHashes: string[] = [];
    const responseSamples: { path: string; method: string; status: number; body: unknown }[] = [];
    let manager = { cookie: '', csrf: '', id: '' };

    beforeAll(async () => {
      await db.$connect();
      const login = await request(app).post('/api/v1/auth/login').send({ email: 'manager@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
      expect(login.status).toBe(200);
      const cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      sessionHashes.push(sha256(cookie.split('=').slice(1).join('=')));
      const user = await db.user.findUniqueOrThrow({ where: { email: 'manager@example.test' } });
      manager = { cookie, csrf: login.body.data.csrfToken, id: user.id };
      await db.equipment.create({ data: { id: equipmentId, equipmentCode: `B-GAP-${equipmentId.slice(0, 12)}`, name: 'Synthetic Class B verification equipment', type: 'Excavator', currentProjectId: projectId, currentSiteId: siteId, currentStatus: 'AVAILABLE', latestVerifiedHours: 100, lastMaintenanceHours: 0 } });
      await db.project.create({ data: { id: hiddenProjectId, code: `HIDDEN-${hiddenProjectId.slice(0, 8)}`, name: 'Out of scope API fixture' } });
      await db.equipment.create({ data: { id: hiddenEquipmentId, equipmentCode: `HIDDEN-${hiddenEquipmentId.slice(0, 8)}`, name: 'Out of scope API equipment', currentProjectId: hiddenProjectId, currentStatus: 'AVAILABLE' } });
      await db.movement.create({ data: { id: hiddenMovementId, equipmentId: hiddenEquipmentId, fromLocation: { kind: 'POOL', projectId: hiddenProjectId, siteId: null, label: null }, toLocation: { kind: 'POOL', projectId: hiddenProjectId, siteId: null, label: 'Hidden destination' }, reason: 'Scope fixture', requestedById: user.id } });
    });

    afterAll(async () => {
      try {
        const ids = [...requirementIds, ...allocationIds, ...movementIds, equipmentId, hiddenMovementId, hiddenEquipmentId, hiddenProjectId];
        await db.notification.deleteMany({ where: { resourceId: { in: ids } } });
        await db.notificationOutbox.deleteMany({ where: { resourceId: { in: ids } } });
        await db.auditEvent.deleteMany({ where: { resourceId: { in: ids } } });
        await db.movement.deleteMany({ where: { id: hiddenMovementId } });
        if (movementIds.length) await db.movement.deleteMany({ where: { id: { in: movementIds } } });
        if (allocationIds.length) await db.allocation.deleteMany({ where: { id: { in: allocationIds } } });
        if (requirementIds.length) await db.requirement.deleteMany({ where: { id: { in: requirementIds } } });
        await db.equipment.deleteMany({ where: { id: equipmentId } });
        await db.equipment.deleteMany({ where: { id: hiddenEquipmentId } });
        await db.project.deleteMany({ where: { id: hiddenProjectId } });
        if (sessionHashes.length) await db.session.deleteMany({ where: { idHash: { in: sessionHashes } } });
      } finally { await db.$disconnect(); }
    });

    it('reads scoped maintenance, breakdown, requirement and report lists with their documented envelopes', async () => {
      const paths = [
        { url: `/equipment/${equipmentId}/timeline?page=1&pageSize=5`, operation: '/equipment/{equipmentId}/timeline' },
        { url: `/equipment/${equipmentId}/maintenance?page=1&pageSize=5`, operation: '/equipment/{equipmentId}/maintenance' },
        { url: '/maintenance/overview?page=1&pageSize=5', operation: '/maintenance/overview' },
        { url: '/breakdowns?page=1&pageSize=5', operation: '/breakdowns' },
        { url: '/requirements?page=1&pageSize=5', operation: '/requirements' },
        { url: `/reports?type=EQUIPMENT_INVENTORY&projectId=${projectId}&page=1&pageSize=5`, operation: '/reports' },
      ];
      for (const entry of paths) {
        const response = await request(app).get(`/api/v1${entry.url}`).set('Cookie', manager.cookie);
        expect(response.status, `${entry.url}: ${JSON.stringify(response.body)}`).toBe(200);
        expect(response.body).toHaveProperty('data');
        expect(response.body.meta).toMatchObject({ requestId: expect.any(String), page: 1, pageSize: 5 });
        responseSamples.push({ path: entry.operation, method: 'get', status: response.status, body: response.body });
        const denied = await request(app).get(`/api/v1${entry.url}`);
        expect(denied.status).toBe(401);
        expect(denied.body.error).toMatchObject({ requestId: expect.any(String) });
      }
      for (const route of [`/equipment/${hiddenEquipmentId}/timeline`, `/equipment/${hiddenEquipmentId}/maintenance`]) {
        const hidden = await request(app).get(`/api/v1${route}`).set('Cookie', manager.cookie);
        expect(hidden.status).toBe(404);
        expect(hidden.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
      }
      expect((await request(app).get(`/api/v1/equipment/${equipmentId}/timeline?sort=invalid`).set('Cookie', manager.cookie)).status).toBe(400);
      expect((await request(app).get(`/api/v1/equipment/${equipmentId}/maintenance?pageSize=101`).set('Cookie', manager.cookie)).status).toBe(400);
      const inventory = await request(app).get(`/api/v1/reports?type=EQUIPMENT_INVENTORY&projectId=${projectId}`).set('Cookie', manager.cookie);
      responseSamples.push({ path: '/reports', method: 'get', status: inventory.status, body: inventory.body });
      expect(inventory.body.data.type).toBe('EQUIPMENT_INVENTORY');
      expect(inventory.body.data.rows.some((row: { id: string }) => row.id === equipmentId)).toBe(true);
      const invalid = await request(app).get('/api/v1/reports').set('Cookie', manager.cookie);
      expect(invalid.status).toBe(400);
      expect(invalid.body.error).toMatchObject({ code: 'VALIDATION_ERROR', requestId: expect.any(String) });
      const passwordBefore = await db.user.findUniqueOrThrow({ where: { id: manager.id }, select: { passwordHash: true, updatedAt: true } });
      const unknownEmail = await request(app).post('/api/v1/auth/password/forgot').send({ email: 'unknown-api-verification@example.test' });
      const knownEmail = await request(app).post('/api/v1/auth/password/forgot').send({ email: 'manager@example.test' });
      const reset = await request(app).post('/api/v1/auth/password/reset').send({ token: randomUUID(), newPassword: 'Synthetic-Only-Password-123!' });
      expect(unknownEmail.status).toBe(404);
      expect(knownEmail.status).toBe(404);
      expect(reset.status).toBe(404);
      expect(unknownEmail.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
      expect(knownEmail.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
      expect(knownEmail.body.error.code).toBe(unknownEmail.body.error.code);
      expect(reset.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: expect.any(String) });
      responseSamples.push({ path: '/auth/password/forgot', method: 'post', status: unknownEmail.status, body: unknownEmail.body });
      responseSamples.push({ path: '/auth/password/forgot', method: 'post', status: knownEmail.status, body: knownEmail.body });
      responseSamples.push({ path: '/auth/password/reset', method: 'post', status: reset.status, body: reset.body });
      const passwordAfter = await db.user.findUniqueOrThrow({ where: { id: manager.id }, select: { passwordHash: true, updatedAt: true } });
      expect(passwordAfter).toEqual(passwordBefore);
    });

    it('edits a draft requirement and exposes scoped availability, paging and stale-version rejection', async () => {
      const created = await request(app).post('/api/v1/requirements').set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ projectId, siteId, equipmentType: 'Excavator', specifications: { bucketCubicMetres: 1.5 }, quantity: 1, requiredFrom: '2027-01-15', requiredThrough: '2027-01-20', priority: 'NORMAL', justification: 'Synthetic Class B verification' });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = created.body.data.id as string;
      requirementIds.push(id);
      const noCsrf = await request(app).patch(`/api/v1/requirements/${id}`).set('Cookie', manager.cookie).send({ expectedVersion: 1, justification: 'Updated justification' });
      expect(noCsrf.status).toBe(403);
      const patched = await request(app).patch(`/api/v1/requirements/${id}`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ expectedVersion: 1, justification: 'Updated justification' });
      expect(patched.status, JSON.stringify(patched.body)).toBe(200);
      expect(patched.body.data).toMatchObject({ id, justification: 'Updated justification', version: 2 });
      responseSamples.push({ path: '/requirements/{requirementId}', method: 'patch', status: patched.status, body: patched.body });
      const stale = await request(app).patch(`/api/v1/requirements/${id}`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ expectedVersion: 1, justification: 'Stale edit' });
      expect(stale.status).toBe(409);
      const availability = await request(app).get(`/api/v1/requirements/${id}/availability`).set('Cookie', manager.cookie);
      expect(availability.status, JSON.stringify(availability.body)).toBe(200);
      expect(availability.body.data).toMatchObject({ requirementId: id, blockingReasons: expect.any(Array), commitments: expect.any(Array) });
      responseSamples.push({ path: '/requirements/{requirementId}/availability', method: 'get', status: availability.status, body: availability.body });
      const list = await request(app).get(`/api/v1/requirements?projectId=${projectId}&page=1&pageSize=100`).set('Cookie', manager.cookie);
      expect(list.status).toBe(200);
      expect(list.body.data.some((row: { id: string }) => row.id === id)).toBe(true);
      responseSamples.push({ path: '/requirements', method: 'get', status: list.status, body: list.body });
      expect((await request(app).get(`/api/v1/requirements/${id}/availability`)).status).toBe(401);
      expect((await request(app).get(`/api/v1/requirements/${randomUUID()}/availability`).set('Cookie', manager.cookie)).status).toBe(404);
    });

    it('reads, edits and cancels an allocation draft and reads a scoped movement detail', async () => {
      const created = await request(app).post('/api/v1/allocations').set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ equipmentId, projectId, siteId, plannedDeploymentDate: '2027-02-01', expectedReleaseDate: '2027-02-05', responsibleUserIds: [], reason: 'Synthetic Class B verification' });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = created.body.data.id as string;
      allocationIds.push(id);
      const detail = await request(app).get(`/api/v1/allocations/${id}`).set('Cookie', manager.cookie);
      expect(detail.status).toBe(200);
      expect(detail.body.data).toMatchObject({ id, equipmentId, status: 'DRAFT' });
      responseSamples.push({ path: '/allocations/{allocationId}', method: 'get', status: detail.status, body: detail.body });
      const noCsrf = await request(app).patch(`/api/v1/allocations/${id}/draft`).set('Cookie', manager.cookie).send({ reason: 'Edited draft' });
      expect(noCsrf.status).toBe(403);
      const edited = await request(app).patch(`/api/v1/allocations/${id}/draft`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ reason: 'Edited draft' });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      expect(edited.body.data).toMatchObject({ id, version: 2, reason: 'Edited draft' });
      responseSamples.push({ path: '/allocations/{allocationId}/draft', method: 'patch', status: edited.status, body: edited.body });
      const cancelled = await request(app).post(`/api/v1/allocations/${id}/cancel`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ reason: 'Synthetic cleanup' });
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
      expect(cancelled.body.data.status).toBe('CANCELLED');
      responseSamples.push({ path: '/allocations/{allocationId}/cancel', method: 'post', status: cancelled.status, body: cancelled.body });
      expect((await request(app).post(`/api/v1/allocations/${id}/cancel`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ reason: 'Repeated transition' })).status).toBe(409);

      const movementId = randomUUID();
      movementIds.push(movementId);
      const from = { kind: 'SITE', projectId, siteId, label: null };
      const to = { kind: 'POOL', projectId, siteId: null, label: 'Synthetic pool' };
      await db.movement.create({ data: { id: movementId, equipmentId, fromLocation: from, toLocation: to, reason: 'Synthetic detail fixture', requestedById: manager.id } });
      const movement = await request(app).get(`/api/v1/movements/${movementId}`).set('Cookie', manager.cookie);
      expect(movement.status, JSON.stringify(movement.body)).toBe(200);
      expect(movement.body.data).toMatchObject({ id: movementId, equipmentId, status: 'REQUESTED', from, to });
      responseSamples.push({ path: '/movements/{movementId}', method: 'get', status: movement.status, body: movement.body });
      expect((await request(app).get(`/api/v1/movements/${movementId}`)).status).toBe(401);
      expect((await request(app).get(`/api/v1/movements/${randomUUID()}`).set('Cookie', manager.cookie)).status).toBe(404);
      expect((await request(app).get(`/api/v1/movements/${hiddenMovementId}`).set('Cookie', manager.cookie)).status).toBe(404);
      const validation = spawnSync('python', ['test/helpers/verify-openapi.py'], { input: JSON.stringify(responseSamples), encoding: 'utf8' });
      expect(validation.status, `${validation.stderr}\n${validation.stdout}`).toBe(0);
    });
  });
}
