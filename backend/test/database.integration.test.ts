import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { env } from '../src/config/env.js';
import { sha256 } from '../src/auth/crypto.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';

const databaseIntegrationEnabled = process.env.ASTRAK_DB_INTEGRATION === 'true';
if (databaseIntegrationEnabled) {
  if (process.env.NODE_ENV === 'production') throw new Error('Database smoke tests are disabled in production.');
  if (!process.env.ASTRAK_SEED_PASSWORD || process.env.ASTRAK_SEED_PASSWORD.length < 12) {
    throw new Error('Set a synthetic ASTRAK_SEED_PASSWORD of at least 12 characters.');
  }
  const configuredDatabaseUrl = new URL(process.env.DATABASE_URL ?? '');
  const configuredDatabaseName = decodeURIComponent(configuredDatabaseUrl.pathname.replace(/^\/+/, ''));
  if (!['127.0.0.1', 'localhost', '::1'].includes(configuredDatabaseUrl.hostname) || !/(test|smoke)/i.test(configuredDatabaseName)) {
    throw new Error('Database smoke tests require a loopback PostgreSQL database whose name includes "test" or "smoke".');
  }
}

const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const equipmentId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const outsideEquipmentId = '99999999-9999-4999-8999-999999999999';
const verifierId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const outsideProjectId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const outsideSiteId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const db = new PrismaClient();
const repository = new PrismaAstrakRepository(db);
const workOrders = new PrismaWorkOrderRepository(db);
const app = createApp({ repository, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
const password = process.env.ASTRAK_SEED_PASSWORD!;
let engineerCookie = '';
let engineerCsrf = '';
let verifierCookie = '';
let verifierCsrf = '';
let managerCookie = '';
let managerCsrf = '';
let directorCookie = '';
let directorCsrf = '';
let suffix = '';

async function login(email: string) {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
  const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
  const session = await request(app).get('/api/v1/auth/session').set('Cookie', cookie);
  expect(session.status).toBe(200);
  return { cookie, csrf: session.body.data.csrfToken as string };
}

beforeAll(async () => {
  suffix = `db-smoke-${Date.now()}`;
  await db.$connect();
  await db.$queryRaw`SELECT 1`;
  await db.auditEvent.deleteMany({ where: { resourceType: 'HOUR_READING', resourceId: { in: (await db.hourReading.findMany({ where: { idempotencyKey: { startsWith: 'db-smoke-' } }, select: { id: true } })).map((row) => row.id) } } });
  await db.hourReading.deleteMany({ where: { idempotencyKey: { startsWith: 'db-smoke-' } } });
  await db.equipment.update({ where: { id: equipmentId }, data: { latestVerifiedHours: 1847 } });
  await db.auditEvent.deleteMany({ where: { requestId: { startsWith: 'db-smoke-' } } });
  await db.userSite.deleteMany({ where: { siteId: outsideSiteId } });
  await db.site.deleteMany({ where: { id: outsideSiteId } });
  await db.userProject.deleteMany({ where: { projectId: outsideProjectId } });
  await db.project.deleteMany({ where: { id: outsideProjectId } });
  await db.userSite.deleteMany({ where: { userId: verifierId } });
  await db.userProject.deleteMany({ where: { userId: verifierId } });
  await db.session.deleteMany({ where: { userId: verifierId } });
  await db.user.deleteMany({ where: { id: verifierId } });

  await db.project.create({ data: { id: outsideProjectId, code: 'DB-OUTSIDE', name: 'Synthetic out-of-scope project', status: 'ACTIVE' } });
  await db.equipment.upsert({ where: { id: outsideEquipmentId }, update: { currentProjectId: outsideProjectId, currentSiteId: null }, create: { id: outsideEquipmentId, equipmentCode: 'DB-OUTSIDE-EQ', name: 'Synthetic out-of-scope equipment', currentProjectId: outsideProjectId, currentStatus: 'AVAILABLE', latestVerifiedHours: 50, lastMaintenanceHours: 0 } });
  await db.site.create({ data: { id: outsideSiteId, projectId, code: 'DB-OUTSIDE-SITE', name: 'Synthetic unassigned site', status: 'ACTIVE' } });
  const hash = await argon2.hash(password);
  await db.user.create({ data: { id: verifierId, fullName: 'Synthetic independent verifier', email: 'db-verifier@example.test', passwordHash: hash, role: 'MAINTENANCE_ENGINEER', status: 'ACTIVE', projectAccess: { create: { projectId } }, siteAccess: { create: { siteId } } } });
  const engineer = await login('engineer@example.test');
  engineerCookie = engineer.cookie;
  engineerCsrf = engineer.csrf;
  const verifier = await login('db-verifier@example.test');
  verifierCookie = verifier.cookie;
  verifierCsrf = verifier.csrf;
  const manager = await login('manager@example.test');
  managerCookie = manager.cookie;
  managerCsrf = manager.csrf;
  const director = await login('director@example.test');
  directorCookie = director.cookie;
  directorCsrf = director.csrf;
});

afterAll(async () => {
  const workOrderRows = await db.workOrder.findMany({ where: { reason: { startsWith: 'db-smoke-work-order-' } }, select: { id: true } });
  const workOrderIds = workOrderRows.map((row) => row.id);
  const taskRows = await db.workOrderTask.findMany({ where: { workOrderId: { in: workOrderIds } }, select: { id: true } });
  await db.auditEvent.deleteMany({ where: { resourceId: { in: [...workOrderIds, ...taskRows.map((row) => row.id)] } } });
  await db.workOrderTask.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
  await db.workOrderPart.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
  await db.workOrder.deleteMany({ where: { id: { in: workOrderIds } } });
  await db.equipment.update({ where: { id: equipmentId }, data: { latestVerifiedHours: 1847, lastMaintenanceHours: 1650 } });
  const readings = await db.hourReading.findMany({ where: { idempotencyKey: { startsWith: 'db-smoke-' } }, select: { id: true } });
  if (readings.length) await db.auditEvent.deleteMany({ where: { resourceType: 'HOUR_READING', resourceId: { in: readings.map((row) => row.id) } } });
  await db.hourReading.deleteMany({ where: { idempotencyKey: { startsWith: 'db-smoke-' } } });
  await db.auditEvent.deleteMany({ where: { requestId: { startsWith: 'db-smoke-' } } });
  await db.equipment.update({ where: { id: equipmentId }, data: { latestVerifiedHours: 1847 } });
  const syntheticUsers = await db.user.findMany({ where: { email: { endsWith: '@example.test' } }, select: { id: true } });
  await db.session.deleteMany({ where: { userId: { in: syntheticUsers.map((user) => user.id) } } });
  await db.session.deleteMany({ where: { userId: verifierId } });
  await db.userSite.deleteMany({ where: { userId: verifierId } });
  await db.userProject.deleteMany({ where: { userId: verifierId } });
  await db.user.deleteMany({ where: { id: verifierId } });
  await db.site.deleteMany({ where: { id: outsideSiteId } });
  await db.project.deleteMany({ where: { id: outsideProjectId } });
  await db.equipment.deleteMany({ where: { id: outsideEquipmentId } });
  await db.$disconnect();
});

const databaseDescribe = databaseIntegrationEnabled ? describe : describe.skip;
databaseDescribe('Prisma-backed Astrak smoke tests (synthetic local database)', () => {
  it('connects, authenticates with a server-side session, and enforces project/site scope', async () => {
    const ready = await request(app).get('/api/v1/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('ready');

    const sessionRow = await db.session.findFirst({ where: { user: { email: 'engineer@example.test' } } });
    expect(sessionRow).not.toBeNull();
    expect(sessionRow?.idHash).not.toBe(engineerCookie.split('=')[1]);
    const cookieAttrs = (await request(app).post('/api/v1/auth/login').send({ email: 'engineer@example.test', password })).headers['set-cookie']?.[0] ?? '';
    expect(cookieAttrs).toContain('HttpOnly');
    expect(cookieAttrs).toContain('SameSite=Lax');
    expect(cookieAttrs).toContain('Path=/api/v1');

    const logoutSession = await login('engineer@example.test');
    const logout = await request(app).post('/api/v1/auth/logout').set('Cookie', logoutSession.cookie).set('X-CSRF-Token', logoutSession.csrf);
    expect(logout.status).toBe(204);
    const rawSessionId = logoutSession.cookie.slice(logoutSession.cookie.indexOf('=') + 1);
    expect((await db.session.findUniqueOrThrow({ where: { idHash: sha256(rawSessionId) } })).revokedAt).not.toBeNull();
    expect((await request(app).get('/api/v1/auth/session').set('Cookie', logoutSession.cookie)).status).toBe(401);

    const managerList = await request(app).get('/api/v1/projects').set('Cookie', managerCookie);
    expect(managerList.status).toBe(200);
    expect(managerList.body.data.map((project: { id: string }) => project.id)).toContain(projectId);
    expect(managerList.body.data.map((project: { id: string }) => project.id)).not.toContain(outsideProjectId);
    const outside = await request(app).get(`/api/v1/projects/${outsideProjectId}`).set('Cookie', managerCookie);
    expect(outside.status).toBe(404);

    const siteList = await request(app).get('/api/v1/sites').set('Cookie', engineerCookie);
    expect(siteList.status).toBe(200);
    expect(siteList.body.data.map((site: { id: string }) => site.id)).toEqual([siteId]);
    expect(app.get('trust proxy')).toBe(env.TRUST_PROXY);
  });

  it('restricts credentialed CORS to configured trusted origins', async () => {
    const allowed = await request(app).options('/api/v1/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');
    expect(allowed.status).toBe(204);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const rejected = await request(app).get('/api/v1/health/live').set('Origin', 'https://untrusted.example');
    expect(rejected.status).toBe(403);
    expect(rejected.body.error.code).toBe('FORBIDDEN');
  });

  it('requires CSRF and verifies readings with transactional official-hours and audit updates', async () => {
    const noCsrf = await request(app).post(`/api/v1/equipment/${equipmentId}/hour-readings`).set('Cookie', engineerCookie).send({ readAt: '2026-10-10T09:00:00Z', submittedHours: 1848, source: 'MANUAL', idempotencyKey: `${suffix}-no-csrf` });
    expect(noCsrf.status).toBe(403);

    const body = { readAt: '2026-10-10T09:00:00Z', submittedHours: 1848, projectId, siteId, source: 'MANUAL', idempotencyKey: `${suffix}-1848` };
    const submitted = await request(app).post(`/api/v1/equipment/${equipmentId}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(body);
    expect(submitted.status).toBe(201);
    const readingId = submitted.body.data.id as string;
    expect(submitted.body.data.status).toBe('SUBMITTED');
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).latestVerifiedHours)).toBe(1847);

    const duplicate = await request(app).post(`/api/v1/equipment/${equipmentId}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(body);
    expect(duplicate.status).toBe(201);
    expect(duplicate.body.data.id).toBe(readingId);
    expect(await db.hourReading.count({ where: { idempotencyKey: body.idempotencyKey } })).toBe(1);
    expect(await db.auditEvent.count({ where: { resourceId: readingId, action: 'OPERATING_HOURS_READING_SUBMITTED' } })).toBe(1);

    const selfVerify = await request(app).post(`/api/v1/hour-readings/${readingId}/verify`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({ decision: 'VERIFY' });
    expect(selfVerify.status).toBe(403);
    expect((await db.hourReading.findUniqueOrThrow({ where: { id: readingId } })).status).toBe('SUBMITTED');

    await expect(repository.verifyReading(readingId, verifierId, 'VERIFY', { role: 'MAINTENANCE_ENGINEER', projectIds: [projectId], siteIds: [siteId] }, null, 'x'.repeat(101))).rejects.toThrow();
    expect((await db.hourReading.findUniqueOrThrow({ where: { id: readingId } })).status).toBe('SUBMITTED');
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).latestVerifiedHours)).toBe(1847);
    expect(await db.auditEvent.count({ where: { resourceId: readingId, action: 'OPERATING_HOURS_READING_VERIFIED' } })).toBe(0);

    const verified = await request(app).post(`/api/v1/hour-readings/${readingId}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send({ decision: 'VERIFY' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe('VERIFIED');
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).latestVerifiedHours)).toBe(1848);
    expect(await db.auditEvent.count({ where: { resourceId: readingId, action: 'OPERATING_HOURS_READING_VERIFIED' } })).toBe(1);

    const dueBody = { ...body, readAt: '2026-10-10T10:00:00Z', submittedHours: 1900, idempotencyKey: `${suffix}-1900` };
    const dueReading = await request(app).post(`/api/v1/equipment/${equipmentId}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(dueBody);
    expect(dueReading.status).toBe(201);
    const dueVerified = await request(app).post(`/api/v1/hour-readings/${dueReading.body.data.id}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send({ decision: 'VERIFY' });
    expect(dueVerified.status).toBe(200);
    const maintenance = await request(app).get(`/api/v1/equipment/${equipmentId}/maintenance`).set('Cookie', engineerCookie);
    expect(maintenance.status).toBe(200);
    expect(maintenance.body.data.maintenanceSummary).toMatchObject({ currentVerifiedHours: 1900, nextThreshold: 1900, alertLevel: 'DUE' });
  });

  it('rolls a reading submission back when its audit insert fails inside the transaction', async () => {
    const key = `${suffix}-rollback`;
    await expect(repository.createReading({
      equipmentId, readAt: new Date('2026-10-10T11:00:00Z'), submittedHours: 1901, projectId, siteId,
      submittedById: (await db.user.findUniqueOrThrow({ where: { email: 'engineer@example.test' } })).id,
      source: 'MANUAL', remarks: null, idempotencyKey: key, requestId: 'x'.repeat(101),
    })).rejects.toThrow();
    expect(await db.hourReading.count({ where: { idempotencyKey: key } })).toBe(0);
  });

  it('implements scoped work-order and task workflows with verified-hour and atomic audit safeguards', async () => {
    const unverifiedKey = `${suffix}-work-order-unverified`;
    const unverified = await request(app).post(`/api/v1/equipment/${equipmentId}/hour-readings`)
      .set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ readAt: '2026-10-11T12:00:00Z', submittedHours: 1901, projectId, siteId, source: 'MANUAL', idempotencyKey: unverifiedKey });
    expect(unverified.status).toBe(201);
    expect(unverified.body.data.status).toBe('SUBMITTED');
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).latestVerifiedHours)).toBe(1900);

    const invalidBody = await request(app).post('/api/v1/work-orders').set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ equipmentId, type: 'UNKNOWN', reason: '' });
    expect(invalidBody.status).toBe(400);
    expect(invalidBody.body.error.code).toBe('VALIDATION_ERROR');
    const noCsrf = await request(app).post('/api/v1/work-orders').set('Cookie', engineerCookie).send({ equipmentId, type: 'PREVENTIVE', reason: `${suffix}-work-order-no-csrf` });
    expect(noCsrf.status).toBe(403);
    const noPermission = await request(app).post('/api/v1/work-orders').set('Cookie', managerCookie).set('X-CSRF-Token', managerCsrf)
      .send({ equipmentId, type: 'PREVENTIVE', reason: `${suffix}-work-order-manager-denied` });
    expect(noPermission.status).toBe(403);

    const created = await request(app).post('/api/v1/work-orders').set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ equipmentId, type: 'PREVENTIVE', reason: `db-smoke-work-order-${suffix}-primary`, safetyHold: true });
    expect(created.status).toBe(201);
    const workOrderId = created.body.data.id as string;
    expect(created.body.data.status).toBe('OPEN');
    expect(created.body.data.safetyHold).toBe(true);
    const listed = await request(app).get(`/api/v1/work-orders?equipmentId=${equipmentId}&page=1&pageSize=10`).set('Cookie', managerCookie);
    expect(listed.status).toBe(200);
    expect(listed.body.data.some((item: { id: string }) => item.id === workOrderId)).toBe(true);

    const task = await request(app).post(`/api/v1/work-orders/${workOrderId}/tasks`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({ description: 'Synthetic inspection checklist' });
    expect(task.status).toBe(201);
    expect(task.body.data.status).toBe('PENDING');
    const started = await request(app).post(`/api/v1/work-orders/${workOrderId}/start`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({});
    expect(started.status).toBe(200);
    expect(started.body.data.status).toBe('IN_PROGRESS');

    const incomplete = await request(app).post(`/api/v1/work-orders/${workOrderId}/complete`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ maintenanceHours: 1900, workPerformed: 'Synthetic maintenance' });
    expect(incomplete.status).toBe(422);
    const completedTask = await request(app).patch(`/api/v1/work-orders/${workOrderId}/tasks/${task.body.data.id}`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ status: 'COMPLETED', finding: 'No additional faults found.' });
    expect(completedTask.status).toBe(200);

    const unverifiedMeter = await request(app).post(`/api/v1/work-orders/${workOrderId}/complete`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ maintenanceHours: 1901, workPerformed: 'Synthetic maintenance' });
    expect(unverifiedMeter.status).toBe(422);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).latestVerifiedHours)).toBe(1900);
    expect((await db.hourReading.findUniqueOrThrow({ where: { id: unverified.body.data.id } })).status).toBe('SUBMITTED');

    const complete = await request(app).post(`/api/v1/work-orders/${workOrderId}/complete`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ maintenanceHours: 1900, workPerformed: 'Synthetic maintenance', parts: [{ name: 'Synthetic filter', quantity: 1, unit: 'each' }] });
    expect(complete.status).toBe(200);
    expect(complete.body.data.status).toBe('AWAITING_VERIFICATION');
    expect(complete.body.data.nextMaintenanceThreshold).toBe(2150);
    expect((await request(app).post(`/api/v1/work-orders/${workOrderId}/start`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({})).status).toBe(409);
    expect((await request(app).patch(`/api/v1/work-orders/${workOrderId}/tasks/${task.body.data.id}`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({ status: 'IN_PROGRESS' })).status).toBe(409);

    const detail = await request(app).get(`/api/v1/work-orders/${workOrderId}`).set('Cookie', managerCookie);
    expect(detail.status).toBe(200);
    expect(detail.body.data.tasks).toHaveLength(1);
    expect(detail.body.data.hourReadings.some((reading: { status: string }) => reading.status === 'SUBMITTED')).toBe(true);
    expect(detail.body.data.attachments).toEqual([]);

    await expect(workOrders.verify({ id: verifierId, role: 'MAINTENANCE_ENGINEER', status: 'ACTIVE', permissions: [], projectIds: [projectId], siteIds: [siteId] }, workOrderId, 'VERIFY', null, 'x'.repeat(101))).rejects.toThrow();
    expect((await db.workOrder.findUniqueOrThrow({ where: { id: workOrderId } })).status).toBe('AWAITING_VERIFICATION');
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).lastMaintenanceHours)).toBe(1650);

    const verify = () => request(app).post(`/api/v1/work-orders/${workOrderId}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send({ decision: 'VERIFY' });
    const verifyResults = await Promise.all([verify(), verify()]);
    expect(verifyResults.map((response) => response.status).sort()).toEqual([200, 409]);
    const finalWorkOrder = await db.workOrder.findUniqueOrThrow({ where: { id: workOrderId }, include: { parts: true } });
    expect(finalWorkOrder.status).toBe('COMPLETED');
    expect(finalWorkOrder.safetyHold).toBe(false);
    expect(Number(finalWorkOrder.maintenanceHours)).toBe(1900);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).latestVerifiedHours)).toBe(1900);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).lastMaintenanceHours)).toBe(1900);
    const maintenance = await request(app).get(`/api/v1/equipment/${equipmentId}/maintenance`).set('Cookie', engineerCookie);
    expect(maintenance.body.data.maintenanceSummary).toMatchObject({ currentVerifiedHours: 1900, lastMaintenanceHours: 1900, nextThreshold: 2150, maintenanceInProgress: false });
    expect(maintenance.body.data.items.some((item: { id: string }) => item.id === workOrderId)).toBe(true);

    const actions = ['WORK_ORDER_CREATED', 'WORK_ORDER_STARTED', 'WORK_ORDER_COMPLETION_SUBMITTED', 'WORK_ORDER_COMPLETION_VERIFIED'];
    for (const action of actions) expect(await db.auditEvent.count({ where: { resourceId: workOrderId, action } })).toBe(1);
    expect(await db.auditEvent.count({ where: { resourceId: task.body.data.id, action: 'WORK_ORDER_TASK_CREATED' } })).toBe(1);
    expect(await db.auditEvent.count({ where: { resourceId: task.body.data.id, action: 'WORK_ORDER_TASK_UPDATED' } })).toBe(1);

    const foreign = await request(app).post('/api/v1/work-orders').set('Cookie', directorCookie).set('X-CSRF-Token', directorCsrf)
      .send({ equipmentId: outsideEquipmentId, type: 'INSPECTION', reason: `db-smoke-work-order-${suffix}-outside` });
    expect(foreign.status).toBe(201);
    expect((await request(app).get(`/api/v1/work-orders/${foreign.body.data.id}`).set('Cookie', managerCookie)).status).toBe(404);
    const filteredForeign = await request(app).get(`/api/v1/work-orders?projectId=${outsideProjectId}`).set('Cookie', managerCookie);
    expect(filteredForeign.status).toBe(200);
    expect(filteredForeign.body.data).toHaveLength(0);

    const engineer = await db.user.findUniqueOrThrow({ where: { email: 'engineer@example.test' } });
    await expect(workOrders.create({ id: engineer.id, role: 'MAINTENANCE_ENGINEER', status: 'ACTIVE', permissions: [], projectIds: [projectId], siteIds: [siteId] }, {
      equipmentId, type: 'PREVENTIVE', reason: `db-smoke-work-order-${suffix}-audit-rollback`, scheduledAt: null, safetyHold: false, remarks: null,
    }, 'x'.repeat(101))).rejects.toThrow();
    expect(await db.workOrder.count({ where: { reason: `db-smoke-work-order-${suffix}-audit-rollback` } })).toBe(0);
  });

  it('serializes concurrent work-order starts and records a single transition audit', async () => {
    const created = await request(app).post('/api/v1/work-orders').set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ equipmentId, type: 'INSPECTION', reason: `db-smoke-work-order-${suffix}-concurrent-start` });
    expect(created.status).toBe(201);
    const start = () => request(app).post(`/api/v1/work-orders/${created.body.data.id}/start`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({});
    const results = await Promise.all([start(), start()]);
    expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await db.auditEvent.count({ where: { resourceId: created.body.data.id, action: 'WORK_ORDER_STARTED' } })).toBe(1);

    const workOrderId = created.body.data.id as string;
    const completion = { maintenanceHours: 1900, workPerformed: 'Synthetic inspection completed' };
    expect((await request(app).post(`/api/v1/work-orders/${workOrderId}/complete`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(completion)).status).toBe(200);
    const rejected = await request(app).post(`/api/v1/work-orders/${workOrderId}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send({ decision: 'REJECT', reason: 'Synthetic rework required.' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('IN_PROGRESS');
    expect(rejected.body.data.verifiedById).toBeNull();
    expect((await request(app).post(`/api/v1/work-orders/${workOrderId}/complete`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(completion)).body.data.status).toBe('AWAITING_VERIFICATION');
    const reverified = await request(app).post(`/api/v1/work-orders/${workOrderId}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send({ decision: 'VERIFY' });
    expect(reverified.status).toBe(200);
    expect(reverified.body.data.status).toBe('COMPLETED');
    expect(await db.auditEvent.count({ where: { resourceId: workOrderId, action: 'WORK_ORDER_COMPLETION_REJECTED' } })).toBe(1);
  });

  it('requires a non-empty rejection reason and leaves invalid requests unchanged', async () => {
    const equipment = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId }, select: { latestVerifiedHours: true, lastMaintenanceHours: true } });
    expect(equipment.latestVerifiedHours).not.toBeNull();
    const created = await request(app).post('/api/v1/work-orders').set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ equipmentId, type: 'INSPECTION', reason: `db-smoke-work-order-${suffix}-reject-reason`, remarks: 'Original remarks' });
    expect(created.status).toBe(201);
    const workOrderId = created.body.data.id as string;
    expect((await request(app).post(`/api/v1/work-orders/${workOrderId}/start`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({})).status).toBe(200);
    const completion = await request(app).post(`/api/v1/work-orders/${workOrderId}/complete`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf)
      .send({ maintenanceHours: Number(equipment.latestVerifiedHours), workPerformed: 'Synthetic work completed' });
    expect(completion.status).toBe(200);
    expect(completion.body.data.status).toBe('AWAITING_VERIFICATION');

    const auditCountBefore = await db.auditEvent.count({ where: { resourceId: workOrderId, action: 'WORK_ORDER_COMPLETION_REJECTED' } });
    const invalidBodies = [
      { decision: 'REJECT' },
      { decision: 'REJECT', reason: '' },
      { decision: 'REJECT', reason: ' \t\n ' },
    ];
    for (const body of invalidBodies) {
      const response = await request(app).post(`/api/v1/work-orders/${workOrderId}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send(body);
      expect(response.status).toBe(400);
      expect(response.body.error).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(response.body.error.requestId).toBeDefined();
      const unchanged = await db.workOrder.findUniqueOrThrow({ where: { id: workOrderId } });
      expect(unchanged.status).toBe('AWAITING_VERIFICATION');
      expect(unchanged.remarks).toBe('Original remarks');
      expect(await db.auditEvent.count({ where: { resourceId: workOrderId, action: 'WORK_ORDER_COMPLETION_REJECTED' } })).toBe(auditCountBefore);
    }

    const reason = 'Synthetic rework required.';
    const rejected = await request(app).post(`/api/v1/work-orders/${workOrderId}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf)
      .send({ decision: 'REJECT', reason: `  ${reason}  ` });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data).toMatchObject({ status: 'IN_PROGRESS', remarks: reason });
    const events = await db.auditEvent.findMany({ where: { resourceId: workOrderId, action: 'WORK_ORDER_COMPLETION_REJECTED' } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ reason, outcome: 'REJECT' });
    const equipmentAfter = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId }, select: { latestVerifiedHours: true, lastMaintenanceHours: true } });
    expect(equipmentAfter.latestVerifiedHours).toEqual(equipment.latestVerifiedHours);
    expect(equipmentAfter.lastMaintenanceHours).toEqual(equipment.lastMaintenanceHours);
  });

  it('returns the original outcome for concurrent retries with the same idempotency key', async () => {
    const body = { readAt: '2026-10-10T12:00:00Z', submittedHours: 1901, projectId, siteId, source: 'MANUAL', idempotencyKey: `${suffix}-concurrent` };
    const send = () => request(app).post(`/api/v1/equipment/${equipmentId}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(body);
    const [first, retry] = await Promise.all([send(), send()]);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(201);
    expect(first.body.data.id).toBe(retry.body.data.id);
    expect(await db.hourReading.count({ where: { idempotencyKey: body.idempotencyKey } })).toBe(1);
  });

  it('limits repeated login attempts by IP and normalized email', async () => {
    const email = `${suffix}@example.test`;
    let lastStatus = 0;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await request(app).post('/api/v1/auth/login').send({ email, password: 'incorrect synthetic password' });
      lastStatus = response.status;
      if (attempt < 10) expect(response.status).toBe(401);
    }
    expect(lastStatus).toBe(429);
  });

  it('returns the standard API error envelope when the general API limit is exceeded', async () => {
    const limitedApp = createApp({ repository, databaseReady: async () => undefined, logger: pino({ level: 'silent' }) });
    for (let attempt = 0; attempt < env.RATE_LIMIT_MAX; attempt += 1) {
      expect((await request(limitedApp).get('/api/v1/health/live')).status).toBe(200);
    }
    const limited = await request(limitedApp).get('/api/v1/health/live');
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatchObject({ code: 'RATE_LIMITED' });
    expect(limited.body.error.requestId).toBeTruthy();
  });
});
