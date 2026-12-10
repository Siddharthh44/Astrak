import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 9 movement PostgreSQL HTTP acceptance', () => {
    it('requires the approved guarded regression database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  const db = new PrismaClient();
  const app = createApp({ repository: new PrismaAstrakRepository(db), db, databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const fromSiteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const toSiteId = randomUUID(), equipmentId = randomUUID();
  const movementIds: string[] = [], sessionHashes: string[] = [];
  let manager: { cookie: string; csrf: string }, director: { cookie: string; csrf: string }, supervisor: { cookie: string; csrf: string };
  const from = { kind: 'SITE', projectId, siteId: fromSiteId, label: null };
  const to = { kind: 'SITE', projectId, siteId: toSiteId, label: null };

  async function login(email: string) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    sessionHashes.push(sha256(cookie.split('=').slice(1).join('=')));
    return { cookie, csrf: response.body.data.csrfToken as string };
  }
  beforeAll(async () => {
    await db.$connect();
    await db.site.create({ data: { id: toSiteId, projectId, code: `MOV-${toSiteId.slice(0, 8)}`, name: 'Synthetic transfer destination', status: 'ACTIVE' } });
    await db.equipment.create({ data: { id: equipmentId, equipmentCode: `MOV-${equipmentId.slice(0, 12)}`, name: 'Synthetic transfer unit', currentProjectId: projectId, currentSiteId: fromSiteId, currentStatus: 'AVAILABLE' } });
    manager = await login('manager@example.test');
    director = await login('director@example.test');
    supervisor = await login('supervisor@example.test');
  });
  afterAll(async () => {
    try {
      await db.notification.deleteMany({ where: { resourceType: 'MOVEMENT', resourceId: { in: movementIds } } });
      await db.notificationOutbox.deleteMany({ where: { resourceType: 'MOVEMENT', resourceId: { in: movementIds } } });
      await db.auditEvent.deleteMany({ where: { resourceType: 'MOVEMENT', resourceId: { in: movementIds } } });
      await db.movement.deleteMany({ where: { id: { in: movementIds } } });
      await db.equipment.deleteMany({ where: { id: equipmentId } });
      await db.site.deleteMany({ where: { id: toSiteId } });
      await db.session.deleteMany({ where: { idHash: { in: sessionHashes } } });
    } finally { await db.$disconnect(); }
  });

  it('transfers only after approval and receipt, preserves snapshots, and denies out-of-scope receipt', async () => {
    const created = await request(app).post('/api/v1/movements').set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ equipmentId, from, to, reason: 'Move synthetic unit to the second site.' });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    movementIds.push(id);
    expect(created.body.data).toMatchObject({ status: 'REQUESTED', version: 1, from, to });
    expect((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).currentSiteId).toBe(fromSiteId);

    const unauthorizedApproval = await request(app).post(`/api/v1/movements/${id}/approve`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ expectedVersion: 1 });
    expect(unauthorizedApproval.status).toBe(403);
    const approved = await request(app).post(`/api/v1/movements/${id}/approve`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 1 });
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ status: 'APPROVED', version: 2 });
    const staleDispatch = await request(app).post(`/api/v1/movements/${id}/dispatch`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 1 });
    expect(staleDispatch.status).toBe(409);
    const dispatched = await request(app).post(`/api/v1/movements/${id}/dispatch`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 2 });
    expect(dispatched.status).toBe(200);
    expect(dispatched.body.data).toMatchObject({ status: 'IN_TRANSIT', version: 3 });
    const inTransit = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
    expect(inTransit).toMatchObject({ currentStatus: 'IN_TRANSPORT', currentSiteId: fromSiteId });
    const deniedReceipt = await request(app).post(`/api/v1/movements/${id}/receive`).set('Cookie', supervisor.cookie).set('X-CSRF-Token', supervisor.csrf).send({ expectedVersion: 3 });
    expect(deniedReceipt.status).toBe(404);
    const received = await request(app).post(`/api/v1/movements/${id}/receive`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 3 });
    expect(received.status).toBe(200);
    expect(received.body.data).toMatchObject({ status: 'RECEIVED', version: 4, from, to });
    expect(await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).toMatchObject({ currentStatus: 'AVAILABLE', currentSiteId: toSiteId });
    const history = await request(app).get(`/api/v1/movements?equipmentId=${equipmentId}&pageSize=10`).set('Cookie', manager.cookie);
    expect(history.status).toBe(200);
    expect(history.body.data.some((item: any) => item.id === id && item.from.siteId === fromSiteId && item.to.siteId === toSiteId)).toBe(true);
    const repeated = await request(app).post(`/api/v1/movements/${id}/receive`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 4 });
    expect(repeated.status).toBe(409);

    const returnRequest = await request(app).post('/api/v1/movements').set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ equipmentId, from: to, to: from, reason: 'Request a return transfer.' });
    expect(returnRequest.status).toBe(201);
    const returnId = returnRequest.body.data.id as string;
    movementIds.push(returnId);
    const selfApproval = await request(app).post(`/api/v1/movements/${returnId}/approve`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 1 });
    expect(selfApproval.status).toBe(403);
    const cancelled = await request(app).post(`/api/v1/movements/${returnId}/cancel`).set('Cookie', director.cookie).set('X-CSRF-Token', director.csrf).send({ expectedVersion: 1, reason: 'Return transfer no longer needed.' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
  }, 30_000);
}
