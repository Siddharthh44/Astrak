import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { businessDate } from '../src/maintenance/schedule.js';
import { processOneOutbox } from '../src/notifications/outbox.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Complete equipment lifecycle (opt-in PostgreSQL)', () => {
    it('requires the guarded regression database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  describe('complete equipment management lifecycle over authenticated HTTP', () => {
    const db = new PrismaClient();
    const app = createApp({ db, repository: new PrismaAstrakRepository(db), workOrders: new PrismaWorkOrderRepository(db), databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
    const sessions: string[] = [];
    const workOrderIds: string[] = [];
    const readingIds: string[] = [];
    const taskIds: string[] = [];
    const ids = { project: '', site: '', category: '', equipment: '', requirement: '', allocation: '', movement: '', reading: '', workOrder: '', task: '' };
    const actor: Record<string, { cookie: string; csrf: string; id: string }> = {};

    async function login(email: string) {
      const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
      expect(response.status, `login ${email}`).toBe(200);
      const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      sessions.push(sha256(cookie.split('=').slice(1).join('=')));
      return { cookie, csrf: response.body.data.csrfToken as string, id: response.body.data.user.id as string };
    }
    const path = (value: string) => `/api/v1${value}`;
    async function post<T = any>(url: string, body: any, who: string, status = 200) {
      const response = await request(app).post(path(url)).set('Cookie', actor[who]!.cookie).set('X-CSRF-Token', actor[who]!.csrf).send(body);
      expect(response.status, `${url}: ${JSON.stringify(response.body)}`).toBe(status);
      expect(response.body.data).toBeDefined();
      return response.body.data as T;
    }
    async function get<T = any>(url: string, who = 'director') {
      const response = await request(app).get(path(url)).set('Cookie', actor[who]!.cookie);
      expect(response.status, `${url}: ${JSON.stringify(response.body)}`).toBe(200);
      expect(response.body).toHaveProperty('meta.requestId');
      return response.body.data as T;
    }

    beforeAll(async () => {
      await db.$connect();
      actor.admin = await login('admin@example.test');
      actor.director = await login('director@example.test');
      actor.manager = await login('manager@example.test');
      actor.engineer = await login('engineer@example.test');
    });

    afterAll(async () => {
      const equipmentIds = ids.equipment ? [ids.equipment] : [];
      const requirementIds = ids.requirement ? [ids.requirement] : [];
      const allocationIds = ids.allocation ? [ids.allocation] : [];
      const movementIds = ids.movement ? [ids.movement] : [];
      const allWorkOrderIds = [...new Set([...workOrderIds, ids.workOrder].filter(Boolean))];
      const allReadingIds = [...new Set([...readingIds, ids.reading].filter(Boolean))];
      const resourceIds = [...Object.values(ids).filter(Boolean), ...allWorkOrderIds, ...allReadingIds, ...taskIds];
      try {
        await db.notification.deleteMany({ where: { resourceId: { in: resourceIds } } });
        await db.notificationOutbox.deleteMany({ where: { resourceId: { in: resourceIds } } });
        await db.auditEvent.deleteMany({ where: { resourceId: { in: resourceIds } } });
        if (allWorkOrderIds.length) {
          await db.workOrderTask.deleteMany({ where: { workOrderId: { in: allWorkOrderIds } } });
          await db.workOrderPart.deleteMany({ where: { workOrderId: { in: allWorkOrderIds } } });
          await db.workOrder.deleteMany({ where: { id: { in: allWorkOrderIds } } });
        }
        if (allReadingIds.length) await db.hourReading.deleteMany({ where: { id: { in: allReadingIds } } });
        if (equipmentIds.length) await db.maintenanceSchedule.deleteMany({ where: { equipmentId: { in: equipmentIds } } });
        if (movementIds.length) await db.movement.deleteMany({ where: { id: { in: movementIds } } });
        if (allocationIds.length) await db.allocation.deleteMany({ where: { id: { in: allocationIds } } });
        if (requirementIds.length) await db.requirement.deleteMany({ where: { id: { in: requirementIds } } });
        if (equipmentIds.length) await db.equipment.deleteMany({ where: { id: { in: equipmentIds } } });
        if (ids.site) { await db.userSite.deleteMany({ where: { siteId: ids.site } }); await db.site.delete({ where: { id: ids.site } }); }
        if (ids.project) { await db.userProject.deleteMany({ where: { projectId: ids.project } }); await db.project.delete({ where: { id: ids.project } }); }
        if (ids.category) await db.equipmentCategory.delete({ where: { id: ids.category } });
        if (sessions.length) await db.session.deleteMany({ where: { idHash: { in: sessions } } });
      } finally { await db.$disconnect(); }
    });

    it('completes project-to-equipment-to-maintenance-to-release and verifies persisted transitions', async () => {
      const today = businessDate();
      const manager = await db.user.findUniqueOrThrow({ where: { email: 'manager@example.test' }, select: { id: true } });
      const engineer = await db.user.findUniqueOrThrow({ where: { email: 'engineer@example.test' }, select: { id: true } });
      const projectCode = `LIFE-${randomUUID().slice(0, 10).toUpperCase()}`;
      const project = await post<{ id: string }>('/projects', { code: projectCode, name: 'Synthetic lifecycle project', status: 'ACTIVE', managerIds: [manager.id, actor.director!.id, engineer.id] }, 'director', 201);
      ids.project = project.id;
      expect(await db.project.findUniqueOrThrow({ where: { id: ids.project } })).toMatchObject({ code: projectCode, status: 'ACTIVE' });

      const site = await post<{ id: string }>(`/projects/${ids.project}/sites`, { code: `SITE-${projectCode}`, name: 'Synthetic lifecycle site', supervisorIds: [engineer.id] }, 'director', 201);
      ids.site = site.id;
      expect(await db.site.findUniqueOrThrow({ where: { id: ids.site } })).toMatchObject({ projectId: ids.project, name: 'Synthetic lifecycle site' });

      const category = await post<{ id: string }>('/equipment-categories', { code: `CAT-${projectCode}`, name: 'Synthetic earthmoving equipment' }, 'admin', 201);
      ids.category = category.id;
      expect(await db.equipmentCategory.findUniqueOrThrow({ where: { id: ids.category } })).toMatchObject({ active: true });
      const equipment = await post<{ id: string }>('/equipment', { equipmentCode: `EQ-${projectCode}`, name: 'Synthetic lifecycle excavator', categoryId: ids.category, type: 'Excavator', specifications: { bucketCubicMetres: 2 }, currentProjectId: ids.project, currentSiteId: ids.site, currentStatus: 'AVAILABLE' }, 'director', 201);
      ids.equipment = equipment.id;
      const persistedEquipment = await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } });
      expect(persistedEquipment).toMatchObject({ categoryId: ids.category, type: 'Excavator', currentProjectId: ids.project, currentSiteId: ids.site, currentStatus: 'AVAILABLE' });
      const configuredSchedule = await request(app).patch(path(`/equipment/${ids.equipment}/maintenance-schedule`)).set('Cookie', actor.engineer!.cookie).set('X-CSRF-Token', actor.engineer!.csrf)
        .send({ intervalHours: 100, alertBands: { upcomingAtOrBelowHours: 10 }, effectiveFrom: businessDate(), reason: 'Synthetic lifecycle maintenance interval' });
      expect(configuredSchedule.status, JSON.stringify(configuredSchedule.body)).toBe(200);

      // Establish the initial maintenance baseline through the real reading and verification workflow.
      const initialReading = await post<{ id: string }>('/equipment/' + ids.equipment + '/hour-readings', { readAt: new Date().toISOString(), submittedHours: 0, projectId: ids.project, siteId: ids.site, source: 'MANUAL', idempotencyKey: randomUUID() }, 'manager', 201);
      readingIds.push(initialReading.id);
      await post(`/hour-readings/${initialReading.id}/verify`, { decision: 'VERIFY' }, 'engineer');
      const baselineOrder = await post<{ id: string }>('/work-orders', { equipmentId: ids.equipment, type: 'PREVENTIVE', reason: 'Synthetic baseline establishment', safetyHold: false }, 'engineer', 201);
      workOrderIds.push(baselineOrder.id);
      await post(`/work-orders/${baselineOrder.id}/start`, {}, 'engineer');
      await post(`/work-orders/${baselineOrder.id}/complete`, { maintenanceHours: 0, workPerformed: 'Established initial synthetic maintenance baseline' }, 'engineer');
      await post(`/work-orders/${baselineOrder.id}/verify`, { decision: 'VERIFY' }, 'admin');
      const baselineEquipment = await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } });
      expect(Number(baselineEquipment.latestVerifiedHours)).toBe(0);
      expect(Number(baselineEquipment.lastMaintenanceHours)).toBe(0);

      const requiredThrough = new Date(`${today}T00:00:00.000Z`); requiredThrough.setUTCDate(requiredThrough.getUTCDate() + 7);
      const requirement = await post<{ id: string; version: number }>('/requirements', { projectId: ids.project, siteId: ids.site, categoryId: ids.category, equipmentType: 'Excavator', specifications: { bucketCubicMetres: 2 }, quantity: 1, requiredFrom: today, requiredThrough: requiredThrough.toISOString().slice(0, 10), priority: 'HIGH', justification: 'Synthetic continuous lifecycle requirement' }, 'manager', 201);
      ids.requirement = requirement.id;
      const edited = await request(app).patch(path(`/requirements/${ids.requirement}`)).set('Cookie', actor.manager!.cookie).set('X-CSRF-Token', actor.manager!.csrf).send({ expectedVersion: requirement.version, justification: 'Edited synthetic lifecycle requirement' });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      const submittedRequirement = await post<{ version: number; status: string }>(`/requirements/${ids.requirement}/submit`, { expectedVersion: edited.body.data.version }, 'manager');
      expect(submittedRequirement.status).toBe('SUBMITTED');
      const approvedRequirement = await post<{ status: string; version: number }>(`/requirements/${ids.requirement}/review`, { decision: 'APPROVE', reason: 'Approved synthetic demand', expectedVersion: submittedRequirement.version, allocationIds: [] }, 'director');
      expect(approvedRequirement.status).toBe('APPROVED');
      expect(await db.requirement.findUniqueOrThrow({ where: { id: ids.requirement } })).toMatchObject({ status: 'APPROVED', categoryId: ids.category, equipmentType: 'Excavator' });

      const candidates = await get<any[]>(`/equipment?projectId=${ids.project}&siteId=${ids.site}&categoryId=${ids.category}&type=Excavator&status=AVAILABLE&page=1&pageSize=100`, 'manager');
      expect(candidates.some((candidate) => candidate.id === ids.equipment && candidate.categoryId === ids.category && candidate.specifications?.bucketCubicMetres === 2)).toBe(true);
      const availability = await get<any>(`/equipment/${ids.equipment}/availability?from=${today}&through=${requiredThrough.toISOString().slice(0, 10)}`, 'manager');
      expect(availability).toMatchObject({ eligible: true, confirmedAvailability: true, expectedAvailability: true, blockingReasons: [] });

      const allocation = await post<{ id: string; version: number }>('/allocations', { equipmentId: ids.equipment, requirementId: ids.requirement, projectId: ids.project, siteId: ids.site, plannedDeploymentDate: today, expectedReleaseDate: requiredThrough.toISOString().slice(0, 10), responsibleUserIds: [], reason: 'Synthetic lifecycle allocation' }, 'manager', 201);
      ids.allocation = allocation.id;
      const draft = await request(app).patch(path(`/allocations/${ids.allocation}/draft`)).set('Cookie', actor.manager!.cookie).set('X-CSRF-Token', actor.manager!.csrf).send({ reason: 'Edited synthetic allocation' });
      expect(draft.status, JSON.stringify(draft.body)).toBe(200);
      const submittedAllocation = await post<{ version: number }>(`/allocations/${ids.allocation}/submit`, { expectedVersion: draft.body.data.version }, 'manager');
      const approvedAllocation = await post<{ status: string; version: number }>(`/allocations/${ids.allocation}/review`, { decision: 'APPROVE', reason: 'Approved synthetic allocation', expectedVersion: submittedAllocation.version }, 'director');
      expect(approvedAllocation.status).toBe('APPROVED');
      expect(await db.allocation.findUniqueOrThrow({ where: { id: ids.allocation } })).toMatchObject({ status: 'APPROVED', requirementId: ids.requirement, equipmentId: ids.equipment });
      await post(`/allocations/${ids.allocation}/schedule`, { allocationDate: today, plannedDeploymentDate: today, expectedReleaseDate: requiredThrough.toISOString().slice(0, 10) }, 'manager');
      const dispatchedAt = new Date(Date.now() - 3_000);
      await post(`/allocations/${ids.allocation}/dispatch`, { dispatchedAt: dispatchedAt.toISOString() }, 'manager');
      const movement = await db.movement.findFirstOrThrow({ where: { allocationId: ids.allocation } });
      ids.movement = movement.id;
      expect(movement).toMatchObject({ status: 'IN_TRANSIT', equipmentId: ids.equipment });
      const movementDetail = await get<any>(`/movements/${ids.movement}`, 'manager');
      expect(movementDetail).toMatchObject({ id: ids.movement, status: 'IN_TRANSIT', allocationId: ids.allocation });
      const arrivedAt = new Date(Date.now() - 1_000);
      const deployed = await post<{ status: string }>(`/allocations/${ids.allocation}/deploy`, { siteId: ids.site, arrivedAt: arrivedAt.toISOString() }, 'manager');
      expect(deployed.status).toBe('DEPLOYED');
      expect(await db.movement.findUniqueOrThrow({ where: { id: ids.movement } })).toMatchObject({ status: 'RECEIVED' });
      expect(await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } })).toMatchObject({ currentStatus: 'IN_USE', currentProjectId: ids.project, currentSiteId: ids.site });

      const submittedReading = await post<{ id: string; status: string }>('/equipment/' + ids.equipment + '/hour-readings', { readAt: new Date().toISOString(), submittedHours: 100, projectId: ids.project, siteId: ids.site, source: 'MANUAL', idempotencyKey: randomUUID() }, 'manager', 201);
      ids.reading = submittedReading.id;
      readingIds.push(submittedReading.id);
      expect(submittedReading.status).toBe('SUBMITTED');
      const verifiedReading = await post<{ id: string; status: string; submittedHours: number }>(`/hour-readings/${ids.reading}/verify`, { decision: 'VERIFY' }, 'engineer');
      expect(verifiedReading).toMatchObject({ id: ids.reading, status: 'VERIFIED', submittedHours: 100 });
      expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } })).latestVerifiedHours)).toBe(100);
      expect(await db.notificationOutbox.count({ where: { resourceId: ids.equipment, kind: 'MAINTENANCE_DUE' } })).toBeGreaterThan(0);
      const alertIds = (await db.notificationOutbox.findMany({ where: { resourceId: ids.equipment, kind: 'MAINTENANCE_DUE' }, select: { id: true } })).map((row) => row.id);
      for (let attempt = 0; attempt < 2_000 && await db.notificationOutbox.count({ where: { id: { in: alertIds }, processedAt: null } }); attempt++) {
        if (!await processOneOutbox(db)) break;
      }
      expect(await db.notificationOutbox.count({ where: { id: { in: alertIds }, processedAt: { not: null } } })).toBe(alertIds.length);
      expect(await db.notification.count({ where: { resourceId: ids.equipment, kind: 'MAINTENANCE_DUE' } })).toBeGreaterThan(0);
      const maintenance = await get<any>(`/equipment/${ids.equipment}/maintenance`, 'engineer');
      expect(maintenance.maintenanceSummary).toMatchObject({ currentVerifiedHours: 100, lastMaintenanceHours: 0, nextThreshold: 100, alertLevel: 'DUE' });

      const createdOrder = await post<{ id: string; status: string }>('/work-orders', { equipmentId: ids.equipment, type: 'PREVENTIVE', reason: 'Synthetic preventive maintenance', safetyHold: true }, 'engineer', 201);
      ids.workOrder = createdOrder.id;
      workOrderIds.push(createdOrder.id);
      await post(`/work-orders/${ids.workOrder}/start`, {}, 'engineer');
      const createdTask = await post<{ id: string; status: string }>(`/work-orders/${ids.workOrder}/tasks`, { description: 'Complete preventive service checklist' }, 'engineer', 201);
      ids.task = createdTask.id;
      taskIds.push(createdTask.id);
      const completedTask = await request(app).patch(path(`/work-orders/${ids.workOrder}/tasks/${ids.task}`)).set('Cookie', actor.engineer!.cookie).set('X-CSRF-Token', actor.engineer!.csrf).send({ status: 'COMPLETED' });
      expect(completedTask.status, JSON.stringify(completedTask.body)).toBe(200);
      const awaiting = await post<{ status: string; nextMaintenanceThreshold: number }>(`/work-orders/${ids.workOrder}/complete`, { maintenanceHours: 100, workPerformed: 'Completed synthetic preventive service' }, 'engineer');
      expect(awaiting.status).toBe('AWAITING_VERIFICATION');
      expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } })).lastMaintenanceHours)).toBe(0);
      const verifiedOrder = await post<{ status: string }>(`/work-orders/${ids.workOrder}/verify`, { decision: 'VERIFY' }, 'admin');
      expect(verifiedOrder.status).toBe('COMPLETED');
      expect(Number((await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } })).lastMaintenanceHours)).toBe(100);
      const nextSchedule = await get<any>(`/equipment/${ids.equipment}/maintenance-schedule`, 'engineer');
      expect(nextSchedule).toMatchObject({ intervalHours: 100, nextThreshold: 200, hoursUntilNextMaintenance: 100, alertLevel: 'NORMAL' });

      const report = await get<any>(`/reports/MAINTENANCE_DUE?projectId=${ids.project}&siteId=${ids.site}`, 'director');
      expect(report).toMatchObject({ type: 'MAINTENANCE_DUE', rows: expect.any(Array) });
      expect(report.rows.some((row: { id: string }) => row.id === ids.equipment)).toBe(true);

      const requestRelease = await post<{ version: number; status: string }>(`/allocations/${ids.allocation}/request-release`, { reason: 'Synthetic lifecycle release' }, 'manager');
      expect(requestRelease.status).toBe('RELEASE_REQUESTED');
      const released = await post<{ status: string }>(`/allocations/${ids.allocation}/release`, { releasedAt: new Date().toISOString(), location: { kind: 'POOL', projectId: null, siteId: null, label: 'Synthetic return pool' }, reason: 'Synthetic equipment returned', expectedVersion: requestRelease.version }, 'manager');
      expect(released.status).toBe('RELEASED');
      expect(await db.equipment.findUniqueOrThrow({ where: { id: ids.equipment } })).toMatchObject({ currentStatus: 'AVAILABLE', currentProjectId: null, currentSiteId: null });
      const firstEligibleDay = new Date(`${today}T00:00:00.000Z`); firstEligibleDay.setUTCDate(firstEligibleDay.getUTCDate() + 1);
      const redeployment = await get<any>(`/equipment/${ids.equipment}/availability?from=${firstEligibleDay.toISOString().slice(0, 10)}&through=${requiredThrough.toISOString().slice(0, 10)}`, 'director');
      expect(redeployment).toMatchObject({ eligible: true, confirmedAvailability: true, expectedAvailability: true });

      const timeline = await get<any[]>(`/equipment/${ids.equipment}/timeline?page=1&pageSize=100`, 'director');
      expect(timeline.some((event) => event.eventType === 'movement.receive')).toBe(true);
      expect(timeline.some((event) => event.sourceRecord.id === ids.workOrder)).toBe(true);
      const finalMaintenance = await get<any>(`/equipment/${ids.equipment}/maintenance`, 'director');
      expect(finalMaintenance.maintenanceSummary).toMatchObject({ currentVerifiedHours: 100, lastMaintenanceHours: 100, nextThreshold: 200 });
      expect(await db.auditEvent.count({ where: { resourceId: { in: [...Object.values(ids).filter(Boolean), ...workOrderIds, ...readingIds, ...taskIds] } } })).toBeGreaterThanOrEqual(20);
      expect(await db.notificationOutbox.count({ where: { resourceId: { in: [ids.requirement, ids.allocation, ids.equipment, ...workOrderIds] } } })).toBeGreaterThan(0);
      expect(await db.notification.count({ where: { resourceId: { in: [ids.equipment, ...workOrderIds] } } })).toBeGreaterThan(0);
    }, 60_000);
  });
}
