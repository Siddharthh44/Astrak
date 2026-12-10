import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();

if (!integrationEnabled) {
  describe.skip('Phase 9 equipment timeline PostgreSQL behavior (opt-in)', () => {
    it('requires the guarded regression database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  describe('Phase 9 equipment timeline PostgreSQL behavior', () => {
    const db = new PrismaClient();
    const app = createApp({ db, repository: new PrismaAstrakRepository(db), databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
    const equipmentId = randomUUID();
    const allocationId = randomUUID();
    const eventIds = [randomUUID(), randomUUID(), randomUUID()];
    const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    let cookie = '';
    let sessionHash = '';

    beforeAll(async () => {
      await db.$connect();
      const user = await db.user.findUniqueOrThrow({ where: { email: 'manager@example.test' } });
      await db.equipment.create({ data: { id: equipmentId, equipmentCode: `TL-${equipmentId.slice(0, 12)}`, name: 'Synthetic timeline equipment', currentProjectId: projectId, currentSiteId: siteId, currentStatus: 'AVAILABLE' } });
      await db.allocation.create({ data: { id: allocationId, equipmentId, projectId, siteId, requestedById: user.id, responsibleUserIds: [], plannedDeploymentDate: new Date('2027-01-15'), reason: 'Synthetic timeline fixture' } });
      await db.auditEvent.createMany({ data: [
        { id: eventIds[0]!, actorId: user.id, actorType: 'USER', action: 'EQUIPMENT_CREATED', resourceType: 'EQUIPMENT', resourceId: equipmentId, requestId: `timeline-${equipmentId}`, occurredAt: new Date('2026-12-01T10:00:00Z'), outcome: 'SUCCESS' },
        { id: eventIds[1]!, actorId: user.id, actorType: 'USER', action: 'allocation.create', resourceType: 'allocation', resourceId: allocationId, requestId: `timeline-${equipmentId}`, occurredAt: new Date('2026-12-02T10:00:00Z'), outcome: 'SUCCESS' },
        { id: eventIds[2]!, actorId: user.id, actorType: 'USER', action: 'EQUIPMENT_UPDATED', resourceType: 'EQUIPMENT', resourceId: randomUUID(), requestId: `timeline-${equipmentId}`, occurredAt: new Date('2026-12-03T10:00:00Z'), outcome: 'SUCCESS' },
      ] });
      const login = await request(app).post('/api/v1/auth/login').send({ email: 'manager@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
      expect(login.status).toBe(200);
      cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      sessionHash = sha256(cookie.split('=').slice(1).join('='));
    });

    afterAll(async () => {
      try {
        await db.auditEvent.deleteMany({ where: { id: { in: eventIds } } });
        await db.allocation.deleteMany({ where: { id: allocationId } });
        await db.equipment.deleteMany({ where: { id: equipmentId } });
        if (sessionHash) await db.session.deleteMany({ where: { idHash: sessionHash } });
      } finally { await db.$disconnect(); }
    });

    it('returns only related lifecycle events with stable pagination, filters, scope and OpenAPI shape', async () => {
      const path = `/api/v1/equipment/${equipmentId}/timeline`;
      expect((await request(app).get(path)).status).toBe(401);
      expect((await request(app).get(`/api/v1/equipment/${randomUUID()}/timeline`).set('Cookie', cookie)).status).toBe(404);
      const all = await request(app).get(`${path}?page=1&pageSize=10&sort=occurredAt&order=asc`).set('Cookie', cookie);
      expect(all.status, JSON.stringify(all.body)).toBe(200);
      expect(all.body.data).toHaveLength(2);
      expect(all.body.data.map((row: { id: string }) => row.id)).toEqual(eventIds.slice(0, 2));
      expect(all.body.data[1]).toMatchObject({ equipmentId, eventType: 'allocation.create', sourceRecord: { type: 'ALLOCATION', id: allocationId }, responsibleUserId: null, notes: null });
      expect(all.body.meta).toMatchObject({ page: 1, pageSize: 10, total: 2, totalPages: 1 });
      const filtered = await request(app).get(`${path}?eventType=allocation.create&from=2026-12-02T10:00:00Z&to=2026-12-02T10:00:00Z`).set('Cookie', cookie);
      expect(filtered.status).toBe(200);
      expect(filtered.body.data.map((row: { id: string }) => row.id)).toEqual([eventIds[1]]);
      const page2 = await request(app).get(`${path}?page=2&pageSize=1&sort=occurredAt&order=asc`).set('Cookie', cookie);
      expect(page2.status).toBe(200);
      expect(page2.body.data.map((row: { id: string }) => row.id)).toEqual([eventIds[1]]);
      const bad = await request(app).get(`${path}?pageSize=101`).set('Cookie', cookie);
      expect(bad.status).toBe(400);
      const verifier = spawnSync('python', ['test/helpers/verify-openapi.py'], { input: JSON.stringify([{ method: 'get', path: '/equipment/{equipmentId}/timeline', status: 200, body: all.body }]), encoding: 'utf8', timeout: 30_000 });
      expect(verifier.status, verifier.stdout + verifier.stderr.replace(/\n/g, ' ')).toBe(0);
    });
  });
}
