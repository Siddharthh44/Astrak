import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { resolveMaintenanceSchedule, businessDate } from '../src/maintenance/schedule.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
import { authorizeMutation } from '../src/auth/transaction-authorization.js';
import type { Actor } from '../src/http/types.js';

describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('maintenance schedules on PostgreSQL', () => {
  const db = new PrismaClient(), repository = new PrismaAstrakRepository(db);
  const app = createApp({ db, repository, workOrders: new PrismaWorkOrderRepository(db), databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  const equipmentId = randomUUID();
  const hiddenEquipmentId = randomUUID();
  const readingEquipmentId = randomUUID();
  const hashes: string[] = [];
  let admin = { cookie: '', csrf: '' }, manager = { cookie: '', csrf: '' }, engineer = { cookie: '', csrf: '' };
  async function login(email: string) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    hashes.push(sha256(cookie.split('=').slice(1).join('=')));
    return { cookie, csrf: response.body.data.csrfToken as string };
  }
  beforeAll(async () => {
    await db.equipment.create({ data: { id: equipmentId, equipmentCode: `SCHEDULE-${equipmentId}`, name: 'Schedule fixture', currentProjectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', currentSiteId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', latestVerifiedHours: 220, lastMaintenanceHours: 20 } });
    await db.equipment.create({ data: { id: hiddenEquipmentId, equipmentCode: `SCHEDULE-${hiddenEquipmentId}`, name: 'Out of scope fixture' } });
    await db.equipment.create({ data: { id: readingEquipmentId, equipmentCode: `SCHEDULE-${readingEquipmentId}`, name: 'Reading fixture', currentProjectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', currentSiteId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', lastMaintenanceHours: 0 } });
    admin = await login('admin@example.test'); manager = await login('manager@example.test'); engineer = await login('engineer@example.test');
  });
  afterAll(async () => {
    const readings = await db.hourReading.findMany({ where: { equipmentId: readingEquipmentId }, select: { id: true } });
    const orders = await db.workOrder.findMany({ where: { equipmentId: readingEquipmentId }, select: { id: true } });
    const orderIds = orders.map(o => o.id);
    await db.auditEvent.deleteMany({ where: { resourceId: { in: [readingEquipmentId, ...readings.map(r => r.id), ...orderIds] } } });
    await db.notification.deleteMany({ where: { resourceId: { in: orderIds } } });
    await db.notificationOutbox.deleteMany({ where: { resourceId: { in: orderIds } } });
    await db.workOrderTask.deleteMany({ where: { workOrderId: { in: orderIds } } });
    await db.workOrderPart.deleteMany({ where: { workOrderId: { in: orderIds } } });
    await db.workOrder.deleteMany({ where: { id: { in: orderIds } } });
    await db.notification.deleteMany({ where: { resourceId: readingEquipmentId } });
    await db.notificationOutbox.deleteMany({ where: { resourceId: readingEquipmentId } });
    await db.hourReading.deleteMany({ where: { equipmentId: readingEquipmentId } });
    await db.maintenanceSchedule.deleteMany({ where: { equipmentId: readingEquipmentId } });
    await db.equipment.deleteMany({ where: { id: readingEquipmentId } });
    await db.notification.deleteMany({ where: { resourceId: equipmentId } });
    await db.notificationOutbox.deleteMany({ where: { resourceId: equipmentId } });
    await db.auditEvent.deleteMany({ where: { resourceId: equipmentId } });
    await db.maintenanceSchedule.deleteMany({ where: { equipmentId } });
    await db.equipment.deleteMany({ where: { id: equipmentId } });
    await db.equipment.deleteMany({ where: { id: hiddenEquipmentId } });
    await db.session.deleteMany({ where: { idHash: { in: hashes } } });
    await db.$disconnect();
  });
  const path = `/api/v1/equipment/${equipmentId}/maintenance-schedule`;
  it('preserves defaults and enforces permission, CSRF and validation', async () => {
    const initial = await request(app).get(path).set('Cookie', admin.cookie);
    expect(initial.status).toBe(200);
    expect(initial.body.data).toMatchObject({ intervalHours: 250, nextThreshold: 270, alertLevel: 'UPCOMING' });
    const body = { intervalHours: 300, effectiveFrom: businessDate(), reason: 'Fixture schedule' };
    expect((await request(app).patch(path).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send(body)).status).toBe(403);
    expect((await request(app).patch(`/api/v1/equipment/${hiddenEquipmentId}/maintenance-schedule`).set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send(body)).status).toBe(404);
    expect((await request(app).patch(path).set('Cookie', admin.cookie).send(body)).status).toBe(403);
    expect((await request(app).patch(path).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ ...body, intervalHours: 0 })).status).toBe(400);
    expect((await request(app).patch(path).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ ...body, effectiveFrom: '2026-02-30' })).status).toBe(400);
  });
  it('serializes competing updates and audits each committed schedule', async () => {
    const before = await db.maintenanceSchedule.count({ where: { equipmentId } });
    const send = (intervalHours: number) => request(app).patch(path).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ intervalHours, effectiveFrom: '2099-02-01', reason: 'Concurrent fixture' });
    const results = await Promise.all([send(330), send(340)]);
    expect(results.every(r => [200, 409].includes(r.status))).toBe(true);
    const committed = results.filter(r => r.status === 200).length;
    expect(committed).toBeGreaterThan(0);
    expect(await db.maintenanceSchedule.count({ where: { equipmentId } })).toBe(before + committed);
    expect(await db.auditEvent.count({ where: { resourceId: equipmentId, action: 'MAINTENANCE_SCHEDULE_UPDATED' } })).toBe(before + committed);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).lastMaintenanceHours)).toBe(20);
  });
  it('persists effective schedules and audit history without advancing the baseline', async () => {
    const today = businessDate();
    const prior = await db.maintenanceSchedule.count({ where: { equipmentId } });
    const response = await request(app).patch(path).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ intervalHours: 300, alertBands: { upcomingAtOrBelowHours: 120 }, effectiveFrom: today, reason: 'Fixture schedule' });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.data).toMatchObject({ intervalHours: 300, nextThreshold: 320, alertLevel: 'UPCOMING' });
    expect(await db.notificationOutbox.count({ where: { resourceId: equipmentId, kind: 'MAINTENANCE_UPCOMING' } })).toBeGreaterThan(0);
    const row = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
    expect(Number(row.lastMaintenanceHours)).toBe(20);
    expect(await db.auditEvent.count({ where: { resourceId: equipmentId, action: 'MAINTENANCE_SCHEDULE_UPDATED' } })).toBe(prior + 1);
    const detail = await request(app).get(path).set('Cookie', admin.cookie);
    expect(detail.body.data).toMatchObject({ intervalHours: 300, nextThreshold: 320, alertLevel: 'UPCOMING', effectiveFrom: today });
    const future = '2099-01-01';
    const second = await request(app).patch(path).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ intervalHours: 400, alertBands: { upcomingAtOrBelowHours: 10 }, effectiveFrom: future, reason: 'Future fixture schedule' });
    expect(second.status, JSON.stringify(second.body)).toBe(200);
    expect(second.body.data).toMatchObject({ intervalHours: 400, nextThreshold: 420 });
    expect((await request(app).get(path).set('Cookie', admin.cookie)).body.data.intervalHours).toBe(300);
    expect((await resolveMaintenanceSchedule(db, equipmentId, 250, '2098-12-31')).intervalHours).toBe(300);
    expect((await resolveMaintenanceSchedule(db, equipmentId, 250, future)).intervalHours).toBe(400);
    expect(await db.maintenanceSchedule.count({ where: { equipmentId } })).toBe(prior + 2);
  });
  it('calculates due and overdue thresholds and deduplicates repeated alerts', async () => {
    const patch = (intervalHours: number) => request(app).patch(path).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ intervalHours, effectiveFrom: businessDate(), reason: 'Threshold fixture' });
    const due = await patch(200);
    expect(due.status).toBe(200);
    expect(due.body.data).toMatchObject({ nextThreshold: 220, hoursUntilNextMaintenance: 0, alertLevel: 'DUE' });
    const count = await db.notificationOutbox.count({ where: { resourceId: equipmentId, kind: 'MAINTENANCE_DUE' } });
    expect(count).toBeGreaterThan(0);
    expect((await patch(200)).status).toBe(200);
    expect(await db.notificationOutbox.count({ where: { resourceId: equipmentId, kind: 'MAINTENANCE_DUE' } })).toBe(count);
    const overdue = await patch(199);
    expect(overdue.status).toBe(200);
    expect(overdue.body.data).toMatchObject({ nextThreshold: 219, hoursUntilNextMaintenance: -1, alertLevel: 'OVERDUE' });
    expect(await db.notificationOutbox.count({ where: { resourceId: equipmentId, kind: 'MAINTENANCE_OVERDUE' } })).toBeGreaterThan(0);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).lastMaintenanceHours)).toBe(20);
  });
  it('uses the effective schedule when an independently verified reading produces an alert', async () => {
    const response = await request(app).patch(`/api/v1/equipment/${readingEquipmentId}/maintenance-schedule`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ intervalHours: 100, alertBands: { upcomingAtOrBelowHours: 10 }, effectiveFrom: businessDate(), reason: 'Reading fixture schedule' });
    expect(response.status).toBe(200);
    const submitted = await request(app).post(`/api/v1/equipment/${readingEquipmentId}/hour-readings`).set('Cookie', manager.cookie).set('X-CSRF-Token', manager.csrf).send({ readAt: new Date().toISOString(), submittedHours: 95, projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', siteId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', source: 'MANUAL', idempotencyKey: randomUUID() });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(201);
    expect(await db.notificationOutbox.count({ where: { resourceId: readingEquipmentId } })).toBe(0);
    const verified = await request(app).post(`/api/v1/hour-readings/${submitted.body.data.id}/verify`).set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({ decision: 'VERIFY' });
    expect(verified.status, JSON.stringify(verified.body)).toBe(200);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: readingEquipmentId } })).latestVerifiedHours)).toBe(95);
    expect(await db.notificationOutbox.count({ where: { resourceId: readingEquipmentId, kind: 'MAINTENANCE_UPCOMING' } })).toBeGreaterThan(0);
  });
  it('uses the configured interval for completion and advances the baseline only after verification', async () => {
    const created = await request(app).post('/api/v1/work-orders').set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({ equipmentId: readingEquipmentId, type: 'PREVENTIVE', reason: 'Schedule fixture', safetyHold: true });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.data.id;
    expect((await request(app).post(`/api/v1/work-orders/${id}/start`).set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({})).status).toBe(200);
    const completed = await request(app).post(`/api/v1/work-orders/${id}/complete`).set('Cookie', engineer.cookie).set('X-CSRF-Token', engineer.csrf).send({ maintenanceHours: 95, workPerformed: 'Schedule fixture preventive service' });
    expect(completed.status, JSON.stringify(completed.body)).toBe(200);
    expect(completed.body.data.nextMaintenanceThreshold).toBe(195);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: readingEquipmentId } })).lastMaintenanceHours)).toBe(0);
    const verified = await request(app).post(`/api/v1/work-orders/${id}/verify`).set('Cookie', admin.cookie).set('X-CSRF-Token', admin.csrf).send({ decision: 'VERIFY' });
    expect(verified.status, JSON.stringify(verified.body)).toBe(200);
    expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: readingEquipmentId } })).lastMaintenanceHours)).toBe(95);
    const summary = await request(app).get(`/api/v1/equipment/${readingEquipmentId}/maintenance-schedule`).set('Cookie', admin.cookie);
    expect(summary.body.data).toMatchObject({ intervalHours: 100, nextThreshold: 195 });
    const report = await request(app).get('/api/v1/reports/MAINTENANCE_DUE').query({ projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pageSize: 100 }).set('Cookie', admin.cookie);
    expect(report.status).toBe(200);
    expect(report.body.data.rows.find((row: { id: string }) => row.id === readingEquipmentId)).toMatchObject({ intervalHours: 100, lastMaintenanceHours: 95, hoursUntilDue: 100 });
  });
  it('rechecks current permissions inside the mutation transaction', async () => {
    const id = randomUUID();
    try {
      await db.user.create({ data: { id, email: `schedule-auth-${id}@example.test`, fullName: 'Schedule authorization fixture', role: 'MAINTENANCE_ENGINEER', status: 'ACTIVE', passwordHash: null } });
      const stale: Actor = { id, role: 'MAINTENANCE_ENGINEER', status: 'ACTIVE', permissions: ['maintenance.configure'], projectIds: [], siteIds: [] };
      await db.userPermissionGrant.create({ data: { userId: id, permission: 'maintenance.configure', granted: false } });
      await expect(db.$transaction(tx => authorizeMutation(tx, stale, 'maintenance.configure'))).rejects.toMatchObject({ status: 403 });
    } finally {
      await db.userPermissionGrant.deleteMany({ where: { userId: id } });
      await db.user.deleteMany({ where: { id } });
    }
  });
});
