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
import { readDatabaseTestConfig } from './helpers/database-safety.js';

/**
 * Destructive Prisma-backed tests are strictly opt-in.
 *
 * The gate is evaluated once, before any Prisma client, app, or lifecycle hook is
 * constructed. When it is not enabled, the suite is `describe.skip` AND no
 * beforeAll/afterAll hooks are registered, so `npm test` never connects to a
 * database. When it is enabled, the target URL is validated (loopback host +
 * test/smoke database name) before a client is created, so a non-loopback or
 * production URL cannot be reached even if the flag is set incorrectly.
 */
const { integrationEnabled, skipReason } = readDatabaseTestConfig();

if (!integrationEnabled) {
  describe.skip('Prisma-backed Astrak smoke tests (opt-in: set ASTRAK_DB_INTEGRATION=true)', () => {
    it('is disabled by default', () => {
      expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION|NODE_ENV|ASTRAK_SEED_PASSWORD|DATABASE_URL/);
    });
  });
} else {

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
  await db.notification.deleteMany({ where: { recipientId: verifierId } });
  await db.notificationOutbox.deleteMany({ where: { recipientId: verifierId } });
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
  await db.notification.deleteMany({ where: { recipientId: verifierId } });
  await db.notificationOutbox.deleteMany({ where: { recipientId: verifierId } });
  await db.user.deleteMany({ where: { id: verifierId } });
  await db.site.deleteMany({ where: { id: outsideSiteId } });
  await db.project.deleteMany({ where: { id: outsideProjectId } });
  await db.equipment.deleteMany({ where: { id: outsideEquipmentId } });
  await db.$disconnect();
});

describe('Prisma-backed Astrak smoke tests (synthetic local database)', () => {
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

    // §4 assigns Director maintenance oversight/read; fixture creation uses admin.
    const fixtureAdmin = await login('admin@example.test');
    const foreign = await request(app).post('/api/v1/work-orders').set('Cookie', fixtureAdmin.cookie).set('X-CSRF-Token', fixtureAdmin.csrf)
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

describe('Phase 2 database-backed regression tests (real Prisma + PostgreSQL)', () => {
  const phase2App = createApp({ repository, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
  const createdEquipmentIds: string[] = [];
  const createdSiteIds: string[] = [];
  const createdProjectIds: string[] = [];
  let adminCookie = '';
  let adminCsrf = '';
  let p2EngineerCookie = '';
  let p2ManagerCookie = '';
  let p2ManagerCsrf = '';
  let p2DirectorCookie = '';
  let p2DirectorCsrf = '';

  async function loginPhase2(email: string) {
    const response = await request(phase2App).post('/api/v1/auth/login').send({ email, password });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const session = await request(phase2App).get('/api/v1/auth/session').set('Cookie', cookie);
    expect(session.status).toBe(200);
    return { cookie, csrf: session.body.data.csrfToken as string };
  }

  beforeAll(async () => {
    const admin = await loginPhase2('admin@example.test');
    adminCookie = admin.cookie;
    adminCsrf = admin.csrf;
    const eng = await loginPhase2('engineer@example.test');
    p2EngineerCookie = eng.cookie;
    const mgr = await loginPhase2('manager@example.test');
    p2ManagerCookie = mgr.cookie;
    p2ManagerCsrf = mgr.csrf;
    const dir = await loginPhase2('director@example.test');
    p2DirectorCookie = dir.cookie;
    p2DirectorCsrf = dir.csrf;
  });

  afterAll(async () => {
    if (createdEquipmentIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'EQUIPMENT', resourceId: { in: createdEquipmentIds } } });
      await db.equipment.deleteMany({ where: { id: { in: createdEquipmentIds } } });
    }
    if (createdSiteIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'SITE', resourceId: { in: createdSiteIds } } });
      await db.userSite.deleteMany({ where: { siteId: { in: createdSiteIds } } });
      await db.site.deleteMany({ where: { id: { in: createdSiteIds } } });
    }
    if (createdProjectIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'PROJECT', resourceId: { in: createdProjectIds } } });
      await db.userProject.deleteMany({ where: { projectId: { in: createdProjectIds } } });
      await db.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }
  });

  it('persists and retrieves all twelve extended equipment fields and supports nullable/partial PATCH', async () => {
    const code = `DB-EXT-${Date.now()}`;
    const serial = `SN-${Date.now()}-A`;
    const tag = `AT-${Date.now()}-A`;
    const payload = {
      equipmentCode: code,
      name: 'PostgreSQL Extended Excavator',
      type: 'EXCAVATOR',
      manufacturer: 'Caterpillar',
      make: 'CAT',
      model: '336D',
      serialNumber: serial,
      assetTag: tag,
      ownershipType: 'OWNED',
      capacity: { value: 36, unit: 'TONNE' },
      specifications: { boomLengthM: 12.5, turbo: true, notes: null },
      acquiredOn: '2021-04-12',
      currentStatus: 'AVAILABLE',
      currentProjectId: projectId,
      currentSiteId: siteId,
      maintenanceIntervalHours: 250,
      responsibleDepartment: 'Heavy Plant',
      remarks: 'Persisted in real PostgreSQL',
    };

    const created = await request(phase2App)
      .post('/api/v1/equipment')
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send(payload);
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    createdEquipmentIds.push(id);

    expect(created.body.data).toMatchObject({
      ...payload,
      acquiredOn: '2021-04-12',
    });

    const row = await db.equipment.findUniqueOrThrow({ where: { id } });
    expect(row.type).toBe('EXCAVATOR');
    expect(row.manufacturer).toBe('Caterpillar');
    expect(row.make).toBe('CAT');
    expect(row.model).toBe('336D');
    expect(row.serialNumber).toBe(serial);
    expect(row.assetTag).toBe(tag);
    expect(row.ownershipType).toBe('OWNED');
    expect(row.capacity).toEqual({ value: 36, unit: 'TONNE' });
    expect(row.specifications).toEqual({ boomLengthM: 12.5, turbo: true, notes: null });
    expect(row.acquiredOn?.toISOString().slice(0, 10)).toBe('2021-04-12');
    expect(row.responsibleDepartment).toBe('Heavy Plant');
    expect(row.remarks).toBe('Persisted in real PostgreSQL');

    const detail = await request(phase2App).get(`/api/v1/equipment/${id}`).set('Cookie', p2DirectorCookie);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      ...payload,
      acquiredOn: '2021-04-12',
    });

    const patched = await request(phase2App)
      .patch(`/api/v1/equipment/${id}`)
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({
        manufacturer: 'Komatsu',
        capacity: null,
        acquiredOn: '2022-09-01',
        remarks: null,
      });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({
      equipmentCode: code,
      manufacturer: 'Komatsu',
      capacity: null,
      acquiredOn: '2022-09-01',
      remarks: null,
      serialNumber: serial,
      assetTag: tag,
    });

    const createAudit = await db.auditEvent.findMany({ where: { resourceType: 'EQUIPMENT', resourceId: id, action: 'EQUIPMENT_CREATED' } });
    const updateAudit = await db.auditEvent.findMany({ where: { resourceType: 'EQUIPMENT', resourceId: id, action: 'EQUIPMENT_UPDATED' } });
    expect(createAudit).toHaveLength(1);
    expect(updateAudit).toHaveLength(1);
    expect(updateAudit[0]?.before).toMatchObject({ manufacturer: 'Caterpillar', acquiredOn: '2021-04-12' });
    expect(updateAudit[0]?.after).toMatchObject({ manufacturer: 'Komatsu', acquiredOn: '2022-09-01', capacity: null, remarks: null });
  });

  it('allows multiple equipment records with null serialNumber and assetTag while enforcing non-null uniqueness in PostgreSQL', async () => {
    const ts = Date.now();
    const min1 = await request(phase2App).post('/api/v1/equipment').set('Cookie', p2DirectorCookie).set('X-CSRF-Token', p2DirectorCsrf).send({
      equipmentCode: `DB-NULL-1-${ts}`,
      name: 'Minimal Nullable 1',
      currentProjectId: projectId,
    });
    const min2 = await request(phase2App).post('/api/v1/equipment').set('Cookie', p2DirectorCookie).set('X-CSRF-Token', p2DirectorCsrf).send({
      equipmentCode: `DB-NULL-2-${ts}`,
      name: 'Minimal Nullable 2',
      currentProjectId: projectId,
    });
    expect(min1.status).toBe(201);
    expect(min2.status).toBe(201);
    createdEquipmentIds.push(min1.body.data.id, min2.body.data.id);
    expect(min1.body.data.serialNumber).toBeNull();
    expect(min1.body.data.assetTag).toBeNull();

    const first = await request(phase2App).post('/api/v1/equipment').set('Cookie', p2DirectorCookie).set('X-CSRF-Token', p2DirectorCsrf).send({
      equipmentCode: `DB-UNIQ-1-${ts}`,
      name: 'Unique Primary',
      serialNumber: `SN-UNIQ-${ts}`,
      assetTag: `AT-UNIQ-${ts}`,
      currentProjectId: projectId,
    });
    expect(first.status).toBe(201);
    createdEquipmentIds.push(first.body.data.id);

    const dupCode = await request(phase2App).post('/api/v1/equipment').set('Cookie', p2DirectorCookie).set('X-CSRF-Token', p2DirectorCsrf).send({
      equipmentCode: `DB-UNIQ-1-${ts}`,
      name: 'Duplicate Code',
      currentProjectId: projectId,
    });
    expect(dupCode.status).toBe(409);
    expect(dupCode.body.error.code).toBe('DUPLICATE_EQUIPMENT_CODE');

    const dupSerial = await request(phase2App).post('/api/v1/equipment').set('Cookie', p2DirectorCookie).set('X-CSRF-Token', p2DirectorCsrf).send({
      equipmentCode: `DB-UNIQ-2-${ts}`,
      name: 'Duplicate Serial',
      serialNumber: `SN-UNIQ-${ts}`,
      currentProjectId: projectId,
    });
    expect(dupSerial.status).toBe(409);
    expect(dupSerial.body.error.code).toBe('DUPLICATE_SERIAL_NUMBER');

    const dupAsset = await request(phase2App).post('/api/v1/equipment').set('Cookie', p2DirectorCookie).set('X-CSRF-Token', p2DirectorCsrf).send({
      equipmentCode: `DB-UNIQ-3-${ts}`,
      name: 'Duplicate Asset',
      assetTag: `AT-UNIQ-${ts}`,
      currentProjectId: projectId,
    });
    expect(dupAsset.status).toBe(409);
    expect(dupAsset.body.error.code).toBe('DUPLICATE_ASSET_TAG');

    // Direct PostgreSQL unique constraint check on serial_number and asset_tag
    await expect(db.equipment.create({
      data: { equipmentCode: `DB-RAW-SN-${ts}`, name: 'Raw Serial Dup', serialNumber: `SN-UNIQ-${ts}` },
    })).rejects.toThrow();
    await expect(db.equipment.create({
      data: { equipmentCode: `DB-RAW-AT-${ts}`, name: 'Raw Asset Dup', assetTag: `AT-UNIQ-${ts}` },
    })).rejects.toThrow();

    // Also reject duplicate serialNumber via PATCH
    const patchDup = await request(phase2App)
      .patch(`/api/v1/equipment/${min1.body.data.id}`)
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({ serialNumber: `SN-UNIQ-${ts}` });
    expect(patchDup.status).toBe(409);
    expect(patchDup.body.error.code).toBe('DUPLICATE_SERIAL_NUMBER');
  });

  it('protects immutable/lifecycle equipment fields on PATCH and enforces scope', async () => {
    const beforeRow = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
    for (const forbiddenBody of [
      { currentStatus: 'DECOMMISSIONED' },
      { latestVerifiedHours: 9999 },
      { lastMaintenanceHours: 9999 },
      { equipmentCode: 'HACKED-CODE' },
      { unknownField: 'bad' },
    ]) {
      const res = await request(phase2App)
        .patch(`/api/v1/equipment/${equipmentId}`)
        .set('Cookie', p2DirectorCookie)
        .set('X-CSRF-Token', p2DirectorCsrf)
        .send(forbiddenBody);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const afterRow = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
    expect(afterRow.currentStatus).toBe(beforeRow.currentStatus);
    expect(afterRow.latestVerifiedHours).toEqual(beforeRow.latestVerifiedHours);
    expect(afterRow.lastMaintenanceHours).toEqual(beforeRow.lastMaintenanceHours);
    expect(afterRow.equipmentCode).toBe(beforeRow.equipmentCode);

    // Non-authorized role cannot PATCH equipment
    const managerDenied = await request(phase2App)
      .patch(`/api/v1/equipment/${equipmentId}`)
      .set('Cookie', p2ManagerCookie)
      .set('X-CSRF-Token', p2ManagerCsrf)
      .send({ name: 'Unauthorized Rename' });
    expect(managerDenied.status).toBe(403);

    // Out-of-scope equipment cannot be read by scoped manager
    const managerOut = await request(phase2App)
      .get(`/api/v1/equipment/${outsideEquipmentId}`)
      .set('Cookie', p2ManagerCookie);
    expect(managerOut.status).toBe(404);
  });

  it('creates and updates projects and sites with scope enforcement and audit persistence', async () => {
    const ts = Date.now();
    const managerUser = await db.user.findUniqueOrThrow({ where: { email: 'manager@example.test' } });
    const engineerUser = await db.user.findUniqueOrThrow({ where: { email: 'engineer@example.test' } });

    const createdProject = await request(phase2App)
      .post('/api/v1/projects')
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({
        code: `PRJ-DB-${ts}`,
        name: 'DB Regression Project',
        description: 'Created in real Postgres',
        location: 'Mumbai Metro Line',
        startDate: '2026-01-15',
        expectedEndDate: '2027-06-30',
        status: 'ACTIVE',
        managerIds: [managerUser.id],
        remarks: 'Initial remarks',
      });
    expect(createdProject.status).toBe(201);
    const createdProjId = createdProject.body.data.id as string;
    createdProjectIds.push(createdProjId);
    expect(createdProject.body.data).toMatchObject({
      code: `PRJ-DB-${ts}`,
      name: 'DB Regression Project',
      startDate: '2026-01-15',
      expectedEndDate: '2027-06-30',
      status: 'ACTIVE',
      managerIds: [managerUser.id],
    });

    const dupProject = await request(phase2App)
      .post('/api/v1/projects')
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({ code: `PRJ-DB-${ts}`, name: 'Duplicate Code Project', status: 'PLANNED' });
    expect(dupProject.status).toBe(409);
    expect(dupProject.body.error.code).toBe('DUPLICATE_PROJECT_CODE');

    const updatedProject = await request(phase2App)
      .patch(`/api/v1/projects/${createdProjId}`)
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({ name: 'DB Regression Project Updated', status: 'ON_HOLD', remarks: 'Updated remarks' });
    expect(updatedProject.status).toBe(200);
    expect(updatedProject.body.data).toMatchObject({
      id: createdProjId,
      name: 'DB Regression Project Updated',
      status: 'ON_HOLD',
      remarks: 'Updated remarks',
    });

    const createdSite = await request(phase2App)
      .post(`/api/v1/projects/${createdProjId}/sites`)
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({
        code: `ST-DB-${ts}`,
        name: 'DB Regression Site',
        location: 'Zone A',
        supervisorIds: [engineerUser.id],
        status: 'ACTIVE',
      });
    expect(createdSite.status).toBe(201);
    const createdSiteId = createdSite.body.data.id as string;
    createdSiteIds.push(createdSiteId);
    expect(createdSite.body.data.projectId).toBe(createdProjId);

    const dupSite = await request(phase2App)
      .post(`/api/v1/projects/${createdProjId}/sites`)
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({ code: `ST-DB-${ts}`, name: 'Duplicate Site Code', status: 'ACTIVE' });
    expect(dupSite.status).toBe(409);
    expect(dupSite.body.error.code).toBe('DUPLICATE_SITE_CODE');

    const siteDetail = await request(phase2App).get(`/api/v1/sites/${createdSiteId}`).set('Cookie', p2DirectorCookie);
    expect(siteDetail.status).toBe(200);
    expect(siteDetail.body.data.name).toBe('DB Regression Site');

    const updatedSite = await request(phase2App)
      .patch(`/api/v1/sites/${createdSiteId}`)
      .set('Cookie', p2DirectorCookie)
      .set('X-CSRF-Token', p2DirectorCsrf)
      .send({ name: 'DB Regression Site Updated', status: 'INACTIVE' });
    expect(updatedSite.status).toBe(200);
    expect(updatedSite.body.data).toMatchObject({ id: createdSiteId, name: 'DB Regression Site Updated', status: 'INACTIVE' });

    // Scope enforcement: engineer assigned only to siteId must get 404 for outsideSiteId under same projectId
    const outOfSiteScope = await request(phase2App).get(`/api/v1/sites/${outsideSiteId}`).set('Cookie', p2EngineerCookie);
    expect(outOfSiteScope.status).toBe(404);

    // Manager cannot create or update projects/sites without manage permissions
    const deniedProjectCreate = await request(phase2App)
      .post('/api/v1/projects')
      .set('Cookie', p2ManagerCookie)
      .set('X-CSRF-Token', p2ManagerCsrf)
      .send({ code: `PRJ-DENY-${ts}`, name: 'Denied', status: 'PLANNED' });
    expect(deniedProjectCreate.status).toBe(403);

    // Audit events persisted for project and site lifecycle
    expect(await db.auditEvent.count({ where: { resourceType: 'PROJECT', resourceId: createdProjId, action: 'PROJECT_CREATED' } })).toBe(1);
    expect(await db.auditEvent.count({ where: { resourceType: 'PROJECT', resourceId: createdProjId, action: 'PROJECT_UPDATED' } })).toBe(1);
    expect(await db.auditEvent.count({ where: { resourceType: 'SITE', resourceId: createdSiteId, action: 'SITE_CREATED' } })).toBe(1);
    expect(await db.auditEvent.count({ where: { resourceType: 'SITE', resourceId: createdSiteId, action: 'SITE_UPDATED' } })).toBe(1);
  });

  it('rolls back equipment, project, and site transactions when audit or relation inserts fail', async () => {
    const ts = Date.now();
    const adminUser = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' } });
    const adminActor = { id: adminUser.id, role: 'ADMINISTRATOR' as const, status: 'ACTIVE' as const, permissions: [], projectIds: [], siteIds: [] };
    const longRequestId = 'x'.repeat(101);

    await expect(repository.createEquipment(adminActor, {
      equipmentCode: `DB-RB-EQ-${ts}`,
      name: 'Rollback Equipment',
    }, longRequestId)).rejects.toThrow();
    expect(await db.equipment.count({ where: { equipmentCode: `DB-RB-EQ-${ts}` } })).toBe(0);

    await expect(repository.createProject(adminActor, {
      code: `DB-RB-PRJ-${ts}`,
      name: 'Rollback Project',
    }, longRequestId)).rejects.toThrow();
    expect(await db.project.count({ where: { code: `DB-RB-PRJ-${ts}` } })).toBe(0);

    await expect(repository.createProject(adminActor, {
      code: `DB-RB-FK-${ts}`,
      name: 'Rollback FK Project',
      managerIds: ['00000000-0000-4000-8000-000000000000'],
    }, `db-smoke-fk-${ts}`)).rejects.toThrow();
    expect(await db.project.count({ where: { code: `DB-RB-FK-${ts}` } })).toBe(0);

    await expect(repository.createSite(adminActor, projectId, {
      code: `DB-RB-ST-${ts}`,
      name: 'Rollback Site',
    }, longRequestId)).rejects.toThrow();
    expect(await db.site.count({ where: { projectId, code: `DB-RB-ST-${ts}` } })).toBe(0);

    // Suppress unused variable warning for adminCookie/adminCsrf by performing a quick check
    const adminSession = await request(phase2App).get('/api/v1/auth/session').set('Cookie', adminCookie).set('X-CSRF-Token', adminCsrf);
    expect(adminSession.status).toBe(200);
  });
});

describe('Phase 4 database-backed regression tests (corrections, meter events, breakdowns, 250h PM)', () => {
  const phase4App = createApp({ repository, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
  const createdEquipmentIds: string[] = [];
  const createdReadingIds: string[] = [];
  const createdMeterEventIds: string[] = [];
  const createdBreakdownIds: string[] = [];
  const createdWorkOrderIds: string[] = [];
  let p4EngineerCookie = '';
  let p4EngineerCsrf = '';
  let p4VerifierCookie = '';
  let p4VerifierCsrf = '';
  let p4ManagerCookie = '';
  let p4ManagerCsrf = '';
  let p4SupervisorCookie = '';
  let p4SupervisorCsrf = '';
  let p4DirectorCookie = '';
  let p4DirectorCsrf = '';

  async function loginPhase4(email: string) {
    const response = await request(phase4App).post('/api/v1/auth/login').send({ email, password });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const session = await request(phase4App).get('/api/v1/auth/session').set('Cookie', cookie);
    expect(session.status).toBe(200);
    return { cookie, csrf: session.body.data.csrfToken as string };
  }

  beforeAll(async () => {
    ({ cookie: p4EngineerCookie, csrf: p4EngineerCsrf } = await loginPhase4('engineer@example.test'));
    ({ cookie: p4VerifierCookie, csrf: p4VerifierCsrf } = await loginPhase4('db-verifier@example.test'));
    ({ cookie: p4ManagerCookie, csrf: p4ManagerCsrf } = await loginPhase4('manager@example.test'));
    ({ cookie: p4SupervisorCookie, csrf: p4SupervisorCsrf } = await loginPhase4('supervisor@example.test'));
    ({ cookie: p4DirectorCookie, csrf: p4DirectorCsrf } = await loginPhase4('director@example.test'));
  });

  afterAll(async () => {
    if (createdBreakdownIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'BREAKDOWN', resourceId: { in: createdBreakdownIds } } });
      await db.breakdown.deleteMany({ where: { id: { in: createdBreakdownIds } } });
    }
    if (createdWorkOrderIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceId: { in: createdWorkOrderIds } } });
      await db.workOrderTask.deleteMany({ where: { workOrderId: { in: createdWorkOrderIds } } });
      await db.workOrderPart.deleteMany({ where: { workOrderId: { in: createdWorkOrderIds } } });
      await db.workOrder.deleteMany({ where: { id: { in: createdWorkOrderIds } } });
    }
    if (createdMeterEventIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'METER_EVENT', resourceId: { in: createdMeterEventIds } } });
      await db.meterEvent.deleteMany({ where: { id: { in: createdMeterEventIds } } });
    }
    if (createdReadingIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'HOUR_READING', resourceId: { in: createdReadingIds } } });
      await db.hourReading.deleteMany({ where: { supersedesReadingId: { in: createdReadingIds } } });
      await db.hourReading.deleteMany({ where: { id: { in: createdReadingIds } } });
    }
    if (createdEquipmentIds.length) {
      await db.auditEvent.deleteMany({ where: { resourceType: 'EQUIPMENT', resourceId: { in: createdEquipmentIds } } });
      await db.hourReading.deleteMany({ where: { equipmentId: { in: createdEquipmentIds } } });
      await db.equipment.deleteMany({ where: { id: { in: createdEquipmentIds } } });
    }
  });

  it('corrects submitted and verified hour readings while preserving history and protecting official hours until verified', async () => {
    const ts = Date.now();
    const eqRes = await request(phase4App)
      .post('/api/v1/equipment')
      .set('Cookie', p4DirectorCookie)
      .set('X-CSRF-Token', p4DirectorCsrf)
      .send({
        equipmentCode: `P4-CORR-${ts}`,
        name: 'Phase 4 Correction Test Unit',
        currentStatus: 'AVAILABLE',
        currentProjectId: projectId,
        currentSiteId: siteId,
        maintenanceIntervalHours: 250,
      });
    expect(eqRes.status).toBe(201);
    const eqId = eqRes.body.data.id as string;
    createdEquipmentIds.push(eqId);
    await db.equipment.update({ where: { id: eqId }, data: { lastMaintenanceHours: 0 } });

    // 1. Submit & verify baseline reading (100h)
    const r1 = await request(phase4App)
      .post(`/api/v1/equipment/${eqId}/hour-readings`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ readAt: '2026-12-01T08:00:00Z', submittedHours: 100, projectId, siteId, source: 'MANUAL', idempotencyKey: `p4-r1-${ts}` });
    expect(r1.status).toBe(201);
    createdReadingIds.push(r1.body.data.id);

    const v1 = await request(phase4App)
      .post(`/api/v1/hour-readings/${r1.body.data.id}/verify`)
      .set('Cookie', p4VerifierCookie)
      .set('X-CSRF-Token', p4VerifierCsrf)
      .send({ decision: 'VERIFY' });
    expect(v1.status).toBe(200);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: eqId } })).latestVerifiedHours)).toBe(100);

    // 2. Submit typo reading (900h) and verify it
    const r2 = await request(phase4App)
      .post(`/api/v1/equipment/${eqId}/hour-readings`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ readAt: '2026-12-02T08:00:00Z', submittedHours: 900, projectId, siteId, source: 'MANUAL', idempotencyKey: `p4-r2-${ts}` });
    expect(r2.status).toBe(201);
    createdReadingIds.push(r2.body.data.id);

    const v2 = await request(phase4App)
      .post(`/api/v1/hour-readings/${r2.body.data.id}/verify`)
      .set('Cookie', p4VerifierCookie)
      .set('X-CSRF-Token', p4VerifierCsrf)
      .send({ decision: 'VERIFY' });
    expect(v2.status).toBe(200);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: eqId } })).latestVerifiedHours)).toBe(900);

    // 3. Supervisor without readings.correct cannot correct
    const deniedSupervisor = await request(phase4App)
      .post(`/api/v1/hour-readings/${r2.body.data.id}/corrections`)
      .set('Cookie', p4SupervisorCookie)
      .set('X-CSRF-Token', p4SupervisorCsrf)
      .send({ correctedHours: 140, reason: 'Unauthorized attempt' });
    expect(deniedSupervisor.status).toBe(403);

    // 4. Reject correction below earlier verified reading (100h)
    const belowEarlier = await request(phase4App)
      .post(`/api/v1/hour-readings/${r2.body.data.id}/corrections`)
      .set('Cookie', p4ManagerCookie)
      .set('X-CSRF-Token', p4ManagerCsrf)
      .send({ correctedHours: 80, reason: 'Invalid downward below prior verified' });
    expect(belowEarlier.status).toBe(422);

    // 5. Manager corrects typo 900 -> 140: original marked SUPERSEDED, latestVerifiedHours reverts to 100 until verified
    const corrected = await request(phase4App)
      .post(`/api/v1/hour-readings/${r2.body.data.id}/corrections`)
      .set('Cookie', p4ManagerCookie)
      .set('X-CSRF-Token', p4ManagerCsrf)
      .send({ correctedHours: 140, reason: 'Meter digit transposition typo (900 -> 140)' });
    expect(corrected.status).toBe(201);
    const corrId = corrected.body.data.id as string;
    createdReadingIds.push(corrId);

    expect(corrected.body.data).toMatchObject({
      submittedHours: 140,
      status: 'SUBMITTED',
      supersedesReadingId: r2.body.data.id,
      correctionReason: 'Meter digit transposition typo (900 -> 140)',
    });

    const originalAfter = await db.hourReading.findUniqueOrThrow({ where: { id: r2.body.data.id } });
    expect(originalAfter.status).toBe('SUPERSEDED');
    expect(Number(originalAfter.submittedHours)).toBe(900); // Original history preserved
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: eqId } })).latestVerifiedHours)).toBe(100);

    // Re-correcting a SUPERSEDED reading must fail with 409
    const doubleCorrect = await request(phase4App)
      .post(`/api/v1/hour-readings/${r2.body.data.id}/corrections`)
      .set('Cookie', p4ManagerCookie)
      .set('X-CSRF-Token', p4ManagerCsrf)
      .send({ correctedHours: 150, reason: 'Double correction' });
    expect(doubleCorrect.status).toBe(409);

    // 6. Authorized Maintenance Engineer verifies the correction -> latestVerifiedHours becomes 140
    const verifyCorrection = await request(phase4App)
      .post(`/api/v1/hour-readings/${corrId}/verify`)
      .set('Cookie', p4VerifierCookie)
      .set('X-CSRF-Token', p4VerifierCsrf)
      .send({ decision: 'VERIFY' });
    expect(verifyCorrection.status).toBe(200);
    expect(verifyCorrection.body.data.status).toBe('VERIFIED');
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: eqId } })).latestVerifiedHours)).toBe(140);
    expect(await db.auditEvent.count({ where: { resourceId: corrId, action: 'OPERATING_HOURS_READING_CORRECTED' } })).toBe(1);
  });

  it('records meter replacement and reset events without resetting accumulated operating hours or 250h PM baselines', async () => {
    const ts = Date.now();
    const eqRes = await request(phase4App)
      .post('/api/v1/equipment')
      .set('Cookie', p4DirectorCookie)
      .set('X-CSRF-Token', p4DirectorCsrf)
      .send({
        equipmentCode: `P4-MTR-${ts}`,
        name: 'Phase 4 Meter Event Unit',
        currentStatus: 'IN_USE',
        currentProjectId: projectId,
        currentSiteId: siteId,
        maintenanceIntervalHours: 250,
      });
    expect(eqRes.status).toBe(201);
    const eqId = eqRes.body.data.id as string;
    createdEquipmentIds.push(eqId);
    await db.equipment.update({ where: { id: eqId }, data: { lastMaintenanceHours: 0 } });

    // Accumulate 230 verified hours (UPCOMING 250h PM)
    const r1 = await request(phase4App)
      .post(`/api/v1/equipment/${eqId}/hour-readings`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ readAt: '2026-12-03T08:00:00Z', submittedHours: 230, projectId, siteId, source: 'MANUAL', idempotencyKey: `p4-mtr-${ts}` });
    expect(r1.status).toBe(201);
    createdReadingIds.push(r1.body.data.id);

    const v1 = await request(phase4App)
      .post(`/api/v1/hour-readings/${r1.body.data.id}/verify`)
      .set('Cookie', p4VerifierCookie)
      .set('X-CSRF-Token', p4VerifierCsrf)
      .send({ decision: 'VERIFY' });
    expect(v1.status).toBe(200);

    // Record meter REPLACEMENT from 230 -> 0
    const noCsrf = await request(phase4App)
      .post(`/api/v1/equipment/${eqId}/meter-events`)
      .set('Cookie', p4ManagerCookie)
      .send({ kind: 'REPLACEMENT', occurredAt: '2026-12-04T09:00:00Z', oldMeterValue: 230, newMeterValue: 0, reason: 'Hour meter gauge replaced' });
    expect(noCsrf.status).toBe(403);

    const eventRes = await request(phase4App)
      .post(`/api/v1/equipment/${eqId}/meter-events`)
      .set('Cookie', p4ManagerCookie)
      .set('X-CSRF-Token', p4ManagerCsrf)
      .send({
        kind: 'REPLACEMENT',
        occurredAt: '2026-12-04T09:00:00Z',
        oldMeterValue: 230,
        newMeterValue: 0,
        reason: 'Damaged hour meter replaced under warranty',
      });
    expect(eventRes.status).toBe(201);
    createdMeterEventIds.push(eventRes.body.data.id);
    expect(eventRes.body.data).toMatchObject({
      equipmentId: eqId,
      kind: 'REPLACEMENT',
      oldMeterValue: 230,
      newMeterValue: 0,
    });

    // Accumulated hours & 250h PM calculation MUST NOT be reset
    const eqAfter = await db.equipment.findUniqueOrThrow({ where: { id: eqId } });
    expect(Number(eqAfter.latestVerifiedHours)).toBe(230);
    expect(Number(eqAfter.lastMaintenanceHours)).toBe(0);

    const sched = await request(phase4App).get(`/api/v1/equipment/${eqId}/maintenance-schedule`).set('Cookie', p4EngineerCookie);
    expect(sched.status).toBe(200);
    expect(sched.body.data).toMatchObject({
      equipmentId: eqId,
      intervalHours: 250,
      nextThreshold: 250,
      hoursUntilNextMaintenance: 20,
      alertLevel: 'UPCOMING',
    });

    // Out-of-scope equipment returns 404
    const outScope = await request(phase4App)
      .post(`/api/v1/equipment/${outsideEquipmentId}/meter-events`)
      .set('Cookie', p4ManagerCookie)
      .set('X-CSRF-Token', p4ManagerCsrf)
      .send({ kind: 'RESET', occurredAt: '2026-12-04T09:00:00Z', oldMeterValue: 50, newMeterValue: 0, reason: 'Out of scope' });
    expect(outScope.status).toBe(404);
    expect(await db.auditEvent.count({ where: { resourceId: eventRes.body.data.id, action: 'METER_EVENT_RECORDED' } })).toBe(1);
  });

  it('executes breakdown reporting, linked repair work-order verification, safety-hold blocking, and return-to-service', async () => {
    const ts = Date.now();
    const eqRes = await request(phase4App)
      .post('/api/v1/equipment')
      .set('Cookie', p4DirectorCookie)
      .set('X-CSRF-Token', p4DirectorCsrf)
      .send({
        equipmentCode: `P4-BRK-${ts}`,
        name: 'Phase 4 Breakdown Unit',
        currentStatus: 'IN_USE',
        currentProjectId: projectId,
        currentSiteId: siteId,
        maintenanceIntervalHours: 250,
      });
    expect(eqRes.status).toBe(201);
    const eqId = eqRes.body.data.id as string;
    createdEquipmentIds.push(eqId);
    await db.equipment.update({ where: { id: eqId }, data: { lastMaintenanceHours: 0 } });

    // Seed verified hours = 260 (OVERDUE for 250h PM)
    const r1 = await request(phase4App)
      .post(`/api/v1/equipment/${eqId}/hour-readings`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ readAt: '2026-12-05T08:00:00Z', submittedHours: 260, projectId, siteId, source: 'MANUAL', idempotencyKey: `p4-brk-${ts}` });
    expect(r1.status).toBe(201);
    createdReadingIds.push(r1.body.data.id);
    await request(phase4App)
      .post(`/api/v1/hour-readings/${r1.body.data.id}/verify`)
      .set('Cookie', p4VerifierCookie)
      .set('X-CSRF-Token', p4VerifierCsrf)
      .send({ decision: 'VERIFY' });

    // Check /maintenance/overview and /maintenance-risk
    const overview = await request(phase4App).get('/api/v1/maintenance/overview').set('Cookie', p4EngineerCookie);
    expect(overview.status).toBe(200);
    expect(overview.body.data.counts.overdue).toBeGreaterThanOrEqual(1);
    const risk = await request(phase4App).get(`/api/v1/equipment/${eqId}/maintenance-risk`).set('Cookie', p4EngineerCookie);
    expect(risk.status).toBe(200);
    expect(risk.body.data.alertLevel).toBe('OVERDUE');

    // 1. Site Supervisor reports CRITICAL breakdown with safety implications
    const reported = await request(phase4App)
      .post('/api/v1/breakdowns')
      .set('Cookie', p4SupervisorCookie)
      .set('X-CSRF-Token', p4SupervisorCsrf)
      .send({
        equipmentId: eqId,
        description: 'Hydraulic main hose rupture under load',
        severity: 'CRITICAL',
        reportedHours: 260,
        safetyImplications: 'Pressurized hydraulic oil leak; lock out tag out required',
        immediateAction: 'Isolated machine and placed safety cordon',
      });
    expect(reported.status).toBe(201);
    const bdId = reported.body.data.id as string;
    const woId = reported.body.data.workOrderId as string;
    createdBreakdownIds.push(bdId);
    createdWorkOrderIds.push(woId);

    expect(reported.body.data).toMatchObject({
      equipmentId: eqId,
      status: 'REPORTED',
      severity: 'CRITICAL',
      version: 1,
    });
    expect(woId).toBeTruthy();
    expect((await db.equipment.findUniqueOrThrow({ where: { id: eqId } })).currentStatus).toBe('UNDER_REPAIR');
    expect((await db.workOrder.findUniqueOrThrow({ where: { id: woId } })).safetyHold).toBe(true);

    // List & detail endpoints
    const listed = await request(phase4App).get('/api/v1/breakdowns?severity=CRITICAL').set('Cookie', p4EngineerCookie);
    expect(listed.status).toBe(200);
    expect(listed.body.data.some((b: { id: string }) => b.id === bdId)).toBe(true);
    const detail = await request(phase4App).get(`/api/v1/breakdowns/${bdId}`).set('Cookie', p4EngineerCookie);
    expect(detail.status).toBe(200);

    // 2. Update breakdown status with optimistic locking
    const badVersion = await request(phase4App)
      .post(`/api/v1/breakdowns/${bdId}/status`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ status: 'UNDER_REPAIR', reason: 'Wrong version', expectedVersion: 99 });
    expect(badVersion.status).toBe(409);

    const directRts = await request(phase4App)
      .post(`/api/v1/breakdowns/${bdId}/status`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ status: 'RETURNED_TO_SERVICE', reason: 'Bypass attempt', expectedVersion: 1 });
    expect(directRts.status).toBe(422);

    const toRepair = await request(phase4App)
      .post(`/api/v1/breakdowns/${bdId}/status`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ status: 'UNDER_REPAIR', reason: 'Replaced hydraulic hose assembly', expectedVersion: 1 });
    expect(toRepair.status).toBe(200);
    expect(toRepair.body.data).toMatchObject({ status: 'UNDER_REPAIR', version: 2 });

    // 3. Return-to-service MUST be blocked (422) while repair WorkOrder is not COMPLETED/verified and safetyHold is true
    const blockedRts = await request(phase4App)
      .post(`/api/v1/breakdowns/${bdId}/return-to-service`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ returnedAt: '2026-12-06T12:00:00Z', condition: 'Pending inspection', reason: 'Attempt before verification' });
    expect(blockedRts.status).toBe(422);
    expect(blockedRts.body.error.code).toBe('SAFETY_HOLD_ACTIVE');

    // 4. Complete and verify the linked repair WorkOrder (clears safetyHold)
    const completeWo = await request(phase4App)
      .post(`/api/v1/work-orders/${woId}/complete`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ maintenanceHours: 260, workPerformed: 'Replaced ruptured hydraulic hose and pressure tested' });
    expect(completeWo.status).toBe(200);

    const verifyWo = await request(phase4App)
      .post(`/api/v1/work-orders/${woId}/verify`)
      .set('Cookie', p4VerifierCookie)
      .set('X-CSRF-Token', p4VerifierCsrf)
      .send({ decision: 'VERIFY' });
    expect(verifyWo.status).toBe(200);
    expect(verifyWo.body.data.safetyHold).toBe(false);
    expect(verifyWo.body.data.status).toBe('COMPLETED');

    // 5. Now return-to-service succeeds and restores equipment to AVAILABLE
    const rts = await request(phase4App)
      .post(`/api/v1/breakdowns/${bdId}/return-to-service`)
      .set('Cookie', p4EngineerCookie)
      .set('X-CSRF-Token', p4EngineerCsrf)
      .send({ returnedAt: '2026-12-06T14:00:00Z', condition: 'Pressure tested OK, no leaks', reason: 'Verified repair and safety hold cleared' });
    expect(rts.status).toBe(200);
    expect(rts.body.data).toMatchObject({ status: 'RETURNED_TO_SERVICE', version: 3 });
    expect(rts.body.data.returnedToServiceAt).toBeTruthy();
    expect((await db.equipment.findUniqueOrThrow({ where: { id: eqId } })).currentStatus).toBe('AVAILABLE');
    expect(await db.auditEvent.count({ where: { resourceId: bdId, action: 'EQUIPMENT_RETURNED_TO_SERVICE' } })).toBe(1);
  });
});

} // end opt-in gate
