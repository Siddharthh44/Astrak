import request from 'supertest';
import pino from 'pino';
import type { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { assertSchemaCompatible } from '../src/db/readiness.js';
import { admins, compactDemo, dateFrom, directors, engineers, equipment, management, managerFor, namespace, projects, supervisorFor, type DemoAccount } from './review-fixtures.js';

type Payload = Record<string, unknown>;
type WorkflowRow = { id: string; status: string; version: number };
type Caller = <T = WorkflowRow>(method: 'post' | 'get' | 'patch' | 'put', path: string, body?: Payload) => Promise<T>;

function reference(rows: string, index: number | string, purpose: string) {
  return `${namespace} / ${rows}-${index} / ${purpose}`;
}

function single<T>(rows: T[], name: string): T | undefined {
  if (rows.length > 1) throw new Error(`Duplicate review marker ${name}.`);
  return rows[0];
}

/** Each transition is guarded by the observed state and the application's version checks. */
async function transition(call: Caller, row: WorkflowRow, from: string, path: string, body: Payload = {}) {
  return row.status === from ? call('post', `${path}/${row.id}/${String(body.action)}`, Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'action'))) : row;
}

export async function populateWorkflows(db: PrismaClient, anchor: string, passwords: Record<string, string>, statesOnly = false, verifyLock = () => {}) {
  const app = createApp({ db, repository: new PrismaAstrakRepository(db), workOrders: new PrismaWorkOrderRepository(db),
    databaseReady: () => assertSchemaCompatible(db), logger: pino({ level: 'error', redact: ['req.headers', 'res.headers'] }) });
  const login = async (user: DemoAccount): Promise<Caller> => {
    verifyLock();
    const agent = request.agent(app);
    const response = await agent.post('/api/v1/auth/login').send({ email: user.email, password: passwords[user.email] });
    if (response.status !== 200 || response.body.data?.user?.role !== user.role) throw new Error(`Review ${user.role} login failed (${response.status}).`);
    const csrf = response.body.data.csrfToken as string;
    return async <T>(method: 'post' | 'get' | 'patch' | 'put', path: string, body?: Payload): Promise<T> => {
      async function send() {
        verifyLock();
        const test = agent[method](`/api/v1${path}`).set('X-CSRF-Token', csrf);
        return body ? test.send(body) : test;
      }
      let result = await send();
      for (let attempt = 0; attempt < 5 && result.status === 409 && /changed concurrently/.test(result.body.error?.message ?? ''); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 120 * (attempt + 1)));
        result = await send();
      }
      if (result.status < 200 || result.status >= 300) {
        const { code, message, details } = result.body.error ?? {};
        throw new Error(`${user.role} ${method.toUpperCase()} ${path}: ${result.status} ${code ?? ''} ${message ?? ''} ${details ? JSON.stringify(details) : ''}`.trim());
      }
      return result.body.data as T;
    };
  };

  const prepareCompactStates = async () => {
    const [admin, manager, engineer, supervisor] = await Promise.all([
      login(admins[0]), login(managerFor(0)), login(engineers[0]), login(supervisorFor(0)),
    ]);
    const grants = await db.userPermissionGrant.findMany({ where: { userId: management.id }, select: { permission: true, granted: true } });
    if (!grants.some(({ permission }) => permission === 'reports.export')) {
      await admin('put', `/users/${management.id}/permissions`, {
        grants: [...grants, { permission: 'reports.export', granted: true }],
        reason: 'Scoped synthetic Management account demonstrates report downloads.',
      });
    }

    const assetFor = (projectIndex: number, slot: number) => equipment.find((asset) => asset.projectIndex === projectIndex && asset.slot === slot)!;
    const idle = await db.equipment.findUniqueOrThrow({ where: { id: assetFor(0, 1).data.id } });
    if (idle.currentStatus === 'AVAILABLE') {
      await admin('post', `/equipment/${idle.id}/status-transitions`, {
        toStatus: 'IDLE', expectedVersion: idle.updatedAt.getTime(), reason: 'Synthetic off-hire yard standby after service.',
      });
    }
    const retired = await db.equipment.findUniqueOrThrow({ where: { id: assetFor(1, 1).data.id } });
    if (retired.currentStatus === 'AVAILABLE') {
      await admin('post', `/equipment/${retired.id}/decommission`, {
        effectiveAt: new Date().toISOString(), confirmationCode: retired.equipmentCode, reason: 'Synthetic retirement after scheduled demobilisation.',
      });
    }

    const upcoming = assetFor(0, 4);
    const idempotencyKey = 'compact-demo-due-boundary';
    let reading = await db.hourReading.findUnique({ where: { equipmentId_source_idempotencyKey: {
      equipmentId: upcoming.data.id, source: 'MANUAL', idempotencyKey,
    } } });
    if (!reading) {
      const result = await supervisor('post', `/equipment/${upcoming.data.id}/hour-readings`, {
        readAt: dateFrom(anchor, -1, 15).toISOString(), submittedHours: upcoming.baseline + 250,
        source: 'MANUAL', idempotencyKey, remarks: 'Synthetic end-of-shift meter check at the service threshold.',
      });
      reading = await db.hourReading.findUniqueOrThrow({ where: { id: result.id } });
    }
    if (reading.status === 'SUBMITTED') {
      await engineer('post', `/hour-readings/${reading.id}/verify`, { decision: 'VERIFY' });
    }

    const requestedFrom = dateFrom(anchor, 14).toISOString().slice(0, 10);
    const requestedThrough = dateFrom(anchor, 19).toISOString().slice(0, 10);
    for (const projectIndex of [1, 2]) {
      const asset = assetFor(projectIndex, 9);
      const reason = reference('ALLOC', `standby-${projectIndex}`, 'Reserve a standby unit for the next civil works package.');
      let row: WorkflowRow | undefined = single(await db.allocation.findMany({ where: { equipmentId: asset.data.id, reason }, take: 2 }), reason);
      row ??= await manager('post', '/allocations', {
        equipmentId: asset.data.id, projectId: asset.project.id, siteId: asset.site.id, reason,
        plannedDeploymentDate: requestedFrom, expectedReleaseDate: requestedThrough, responsibleUserIds: [],
      });
      if (projectIndex === 2) await transition(manager, row, 'DRAFT', '/allocations', { action: 'submit', expectedVersion: row.version });
    }

    const inspection = assetFor(2, 1);
    const reason = reference('WO', 'verification', 'Independent inspection readback after demobilisation.');
    let order: WorkflowRow | undefined = single(await db.workOrder.findMany({ where: { equipmentId: inspection.data.id, reason }, take: 2 }), reason);
    order ??= await engineer('post', '/work-orders', { equipmentId: inspection.data.id, reason, type: 'INSPECTION', safetyHold: false });
    order = await transition(engineer, order, 'OPEN', '/work-orders', { action: 'start' });
    if (order.status === 'IN_PROGRESS') {
      const description = 'Verify condition against the signed yard handover checklist';
      if (!await db.workOrderTask.findFirst({ where: { workOrderId: order.id, description } })) {
        await engineer('post', `/work-orders/${order.id}/tasks`, { description, status: 'COMPLETED' });
      }
      const asset = await db.equipment.findUniqueOrThrow({ where: { id: inspection.data.id } });
      await engineer('post', `/work-orders/${order.id}/complete`, {
        maintenanceHours: Number(asset.latestVerifiedHours), workPerformed: 'Demobilisation checklist and plant condition recorded.',
      });
    }
  };
  if (statesOnly) {
    if (!compactDemo) throw new Error('Additional demo states require the compact fixture profile.');
    await prepareCompactStates();
    return [];
  }

  const [managementCall, acceptService] = await Promise.all([login(management), login(engineers[2])]);
  await managementCall('get', '/dashboard');

  const runProject = async (projectIndex: number) => {
    const { project, sites } = projects[projectIndex];
    const assets = equipment.filter(asset => asset.projectIndex === projectIndex);
    const [manager, director, supervisor, engineer, admin] = await Promise.all([
      login(managerFor(projectIndex)), login(directors[projectIndex < 3 ? 0 : 1]), login(supervisorFor(projectIndex)), login(engineers[projectIndex < 3 ? 0 : 1]),
      login(admins[projectIndex < 3 ? 0 : 1]),
    ]);
    const day = (offset: number) => dateFrom(anchor, offset).toISOString().slice(0, 10);
    const past = (offset: number, hour: number) => dateFrom(anchor, offset, hour).toISOString();
    const scope = (asset: typeof assets[number]) => ({ projectId: project.id, siteId: asset.site.id });
    const siteLocation = (site: typeof sites[number]) => ({ kind: 'SITE', projectId: project.id, siteId: site.id, label: site.name });
    const pool = { kind: 'POOL', projectId: project.id, siteId: null, label: `${project.location} plant yard` };

    const requireAsset = async (asset: typeof assets[number], name: string, intended: 'APPROVED' | 'REJECTED' | 'SUBMITTED' | 'DRAFT', from: string, through: string, quantity: number) => {
      const justification = reference('REQ', name, 'Plant deployment and standby cover for the civil works programme.');
      let row: WorkflowRow | undefined = single(await db.requirement.findMany({ where: { justification, projectId: project.id }, take: 2 }), justification);
      row ??= await manager('post', '/requirements', { ...scope(asset), categoryId: asset.data.categoryId, equipmentType: asset.data.type,
        specifications: {}, quantity, requiredFrom: from, requiredThrough: through, priority: projectIndex % 2 ? 'HIGH' : 'NORMAL', justification });
      if (intended !== 'DRAFT') row = await transition(manager, row, 'DRAFT', '/requirements', { action: 'submit', expectedVersion: row.version });
      if (intended === 'APPROVED' || intended === 'REJECTED') row = await transition(director, row, 'SUBMITTED', '/requirements', {
        action: 'review', expectedVersion: row.version, allocationIds: [], decision: intended === 'APPROVED' ? 'APPROVE' : 'REJECT',
        reason: intended === 'APPROVED' ? 'Approved within the synthetic works programme and plant budget.' : 'Use the existing standby fleet for this synthetic work package.',
      });
      return row.id;
    };

    const allocations = []; const heldRequirements = [];
    for (let group = 0; group < 4; group++) {
      const planned = group === 3 ? day(8) : group === 0 ? day(-110) : day(-34);
      const end = group === 0 ? day(-30) : day(48);
      const requirementId = await requireAsset(assets[group * 2], `${projectIndex}-${group}`, 'APPROVED', planned, end, 2);
      for (const asset of assets.slice(group * 2, group * 2 + 2)) {
        const reason = reference('ALLOC', asset.index, `Mobilise ${asset.data.equipmentCode} for ${asset.site.name}.`);
        let row: WorkflowRow | undefined = single(await db.allocation.findMany({ where: { equipmentId: asset.data.id, reason }, take: 2 }), reason);
        row ??= await manager('post', '/allocations', { ...scope(asset), requirementId, equipmentId: asset.data.id, plannedDeploymentDate: planned,
          expectedReleaseDate: end, responsibleUserIds: [managerFor(projectIndex).id, supervisorFor(projectIndex).id], reason });
        row = await transition(manager, row, 'DRAFT', '/allocations', { action: 'submit', expectedVersion: row.version });
        row = await transition(director, row, 'SUBMITTED', '/allocations', { action: 'review', expectedVersion: row.version, decision: 'APPROVE', reason: 'Plant capacity and scope verified for the demonstration.' });
        if (asset.slot === 7 && projectIndex % 2 === 0) {
          row = await transition(manager, row, 'APPROVED', '/allocations', { action: 'cancel', reason: 'Resequenced synthetic construction package.' });
        } else if (asset.slot !== 7) {
          row = await transition(manager, row, 'APPROVED', '/allocations', { action: 'schedule', allocationDate: planned, plannedDeploymentDate: planned, expectedReleaseDate: end });
          if (group !== 3) {
            const arrivalDay = group === 0 ? -110 : -34;
            row = await transition(manager, row, 'SCHEDULED', '/allocations', { action: 'dispatch', dispatchedAt: past(arrivalDay, 3) });
            if (asset.slot !== 5) {
              row = await transition(director, row, 'DISPATCHED', '/allocations', { action: 'deploy', siteId: asset.site.id, arrivedAt: past(arrivalDay, 8) });
              if (group === 0 || asset.slot === 4) row = await transition(manager, row, 'DEPLOYED', '/allocations', { action: 'request-release', requestedReleaseDate: group === 0 ? day(-30) : day(7), reason: 'Equipment no longer required for current work front.' });
              if (group === 0) row = await transition(manager, row, 'RELEASE_REQUESTED', '/allocations', { action: 'release', expectedVersion: row.version, releasedAt: past(-30, 10), location: siteLocation(asset.site), reason: 'Work front handed over, clear for collection.' });
            }
          }
        }
        allocations.push({ id: row.id, equipmentCode: asset.data.equipmentCode, requirementId, state: row.status });
      }
    }
    for (const [index, status] of (['DRAFT', 'SUBMITTED', 'REJECTED'] as const).entries()) {
      heldRequirements.push(await requireAsset(assets[8], `${projectIndex}-extra-${index}`, status, day(18 + index * 14), day(33 + index * 14), 1));
    }
    if (compactDemo) heldRequirements.push(await requireAsset(assets[9], `${projectIndex}-standby`, 'APPROVED', day(2), day(8), 1));

    const movements: string[] = [];
    for (const asset of assets.filter(row => [0, 1, 8, 9].includes(row.slot))) {
      const locations = asset.slot < 2 ? [siteLocation(asset.site), pool, siteLocation(sites[1]), pool] : [pool, siteLocation(asset.site)];
      for (let index = 1; index < locations.length; index++) {
        const reason = reference('MOVE', `${asset.index}-${index}`, ['','Plant-yard handover and condition check', 'Transfer plant to the next work front', 'Return infrequently used plant to the project yard'][index]);
        let row: WorkflowRow | undefined = single(await db.movement.findMany({ where: { equipmentId: asset.data.id, reason }, take: 2 }), reason);
        row ??= await manager('post', '/movements', { equipmentId: asset.data.id, from: locations[index - 1], to: locations[index], reason });
        row = await transition(director, row, 'REQUESTED', '/movements', { action: 'approve', expectedVersion: row.version });
        row = await transition(director, row, 'APPROVED', '/movements', { action: 'dispatch', expectedVersion: row.version });
        row = await transition(director, row, 'IN_TRANSIT', '/movements', { action: 'receive', expectedVersion: row.version, condition: 'Delivery inspection complete. No new transport damage observed.' });
        movements.push(row.id);
      }
    }

    const hours: string[] = [];
    for (const asset of assets.filter(row => [2, 3, 4, 8].includes(row.slot))) {
      const idempotencyKey = `review-v1-current-meter-${asset.index}`;
      let reading = await db.hourReading.findUnique({ where: { equipmentId_source_idempotencyKey: { equipmentId: asset.data.id, source: 'MANUAL', idempotencyKey } } });
      if (!reading) {
        const row = await supervisor('post', `/equipment/${asset.data.id}/hour-readings`, { ...scope(asset), readAt: past(-1, 11),
          source: 'MANUAL', submittedHours: asset.baseline + asset.workingHours + (asset.slot === 3 ? 9 : 0),
          remarks: 'Synthetic site shift reading for the review workflow.', idempotencyKey });
        reading = await db.hourReading.findUniqueOrThrow({ where: { id: row.id } });
      }
      if (reading.status === 'SUBMITTED' && asset.slot !== 8) {
        await engineer('post', `/hour-readings/${reading.id}/verify`, asset.slot === 3 ? { decision: 'REJECT', reason: 'Transcription differs from the signed shift sheet.' } : { decision: 'VERIFY' });
      }
      hours.push(reading.id);
    }

    const workOrders: string[] = [], breakdowns: string[] = [];
    for (const asset of assets.filter(row => (compactDemo ? [0, 1, 2, 3, 6, 8] : [0, 1, 2, 3, 6, 8, 9]).includes(row.slot))) {
      let orderId: string;
      const repair = asset.slot === 0 || asset.slot === 8 || asset.slot === 9;
      const complete = asset.slot === 0 || asset.slot === 1 || asset.slot === 3;
      if (repair) {
        const fault = asset.slot === 0 ? 'Hydraulic pressure loss under load' : asset.slot === 8 ? 'Starter relay intermittent on cold start' : 'Charging circuit fault during pre-start checks';
        const description = reference('BD', asset.index, fault);
        let row = single(await db.breakdown.findMany({ where: { equipmentId: asset.data.id, description }, take: 2 }), description);
        if (!row) {
          const result = await admin('post', '/breakdowns', { equipmentId: asset.data.id, description, severity: asset.slot === 9 ? 'MEDIUM' : 'HIGH',
            reportedHours: asset.baseline + asset.workingHours, safetyImplications: 'Keep the asset isolated until the defect is cleared.', immediateAction: 'Tagged out and notified plant maintenance.' });
          row = await db.breakdown.findUniqueOrThrow({ where: { id: result.id } });
        }
        if (!row.workOrderId) throw new Error(`Breakdown ${row.id} lacks a linked work order.`);
        orderId = row.workOrderId;
        breakdowns.push(row.id);
        if (complete) {
          const path = `/breakdowns/${row.id}/status`;
          for (const [from, to] of [['REPORTED', 'AWAITING_INSPECTION'], ['AWAITING_INSPECTION', 'DIAGNOSIS_IN_PROGRESS'], ['DIAGNOSIS_IN_PROGRESS', 'UNDER_REPAIR']]) {
            if (row.status === from) {
              await engineer('post', path, { status: to, expectedVersion: row.version, reason: 'Synthetic repair progress confirmed by plant maintenance.' });
              row = await db.breakdown.findUniqueOrThrow({ where: { id: row.id } });
            }
          }
        }
      } else {
        const reason = reference('WO', asset.index, asset.slot === 1 ? '250-hour service following demobilisation.' : 'Inspect wear and serviceability before the next work package.');
        let row = single(await db.workOrder.findMany({ where: { equipmentId: asset.data.id, reason }, take: 2 }), reason);
        if (!row) {
          const result = await engineer('post', '/work-orders', { equipmentId: asset.data.id, reason, type: asset.slot === 1 ? 'PREVENTIVE' : 'INSPECTION',
            safetyHold: false, scheduledAt: complete ? null : past(12, 4) });
          row = await db.workOrder.findUniqueOrThrow({ where: { id: result.id } });
        }
        orderId = row.id;
      }
      let order = await db.workOrder.findUniqueOrThrow({ where: { id: orderId }, include: { tasks: true } });
      const path = `/work-orders/${orderId}`;
      if (order.status !== 'COMPLETED' && order.status !== 'AWAITING_VERIFICATION') {
        if (complete && ['OPEN', 'SCHEDULED'].includes(order.status)) await engineer('post', `${path}/start`, {});
        const tasks = repair ? ['Isolate asset and test the reported circuit', 'Replace defective assembly and check connections', 'Run load test and record post-repair inspection'] :
          ['Replace engine oil and service filter', 'Inspect cooling system, belts and hoses', 'Lubricate service points and record pre-start checks'];
        for (const description of tasks) {
          const task = order.tasks.find(row => row.description === description);
          if (!task) await engineer('post', `${path}/tasks`, { description, status: complete ? 'COMPLETED' : 'PENDING' });
          else if (complete && task.status !== 'COMPLETED') await engineer('patch', `${path}/tasks/${task.id}`, { status: 'COMPLETED', finding: 'Inspection completed under the synthetic service plan.' });
        }
        if (complete) await engineer('post', `${path}/complete`, { maintenanceHours: Number((await db.equipment.findUniqueOrThrow({ where: { id: asset.data.id } })).latestVerifiedHours),
          workPerformed: repair ? 'Defective component replaced; load test and post-repair checks passed.' : 'Inspected service points and recorded the findings.',
          technician: engineers[projectIndex < 3 ? 0 : 1].fullName, downtimeHours: 4 + asset.index % 5,
          parts: [{ name: repair ? 'Hydraulic seal kit' : 'Engine oil filter', unit: 'each', quantity: 1 }] });
      }
      order = await db.workOrder.findUniqueOrThrow({ where: { id: orderId }, include: { tasks: true } });
      if (complete && order.status === 'AWAITING_VERIFICATION') await acceptService('post', `${path}/verify`, { decision: 'VERIFY', reason: 'Independent review of the synthetic inspection and meter register.' });
      if (repair && complete) {
        const breakdown = await db.breakdown.findUniqueOrThrow({ where: { id: breakdowns[breakdowns.length - 1] } });
        if (breakdown.status !== 'RETURNED_TO_SERVICE') await acceptService('post', `/breakdowns/${breakdown.id}/return-to-service`, { returnedAt: new Date().toISOString(), condition: 'Load test passed.', reason: 'Independently verified repair and cleared isolation.' });
      }
      workOrders.push(orderId);
    }
    return { project: project.code, sites: sites.map(site => site.code), allocations, heldRequirements, movements, hours, workOrders, breakdowns };
  };

  const scenarios = [];
  for (let index = 0; index < projects.length; index++) {
    const scenario = await runProject(index);
    scenarios.push(scenario);
    console.log(`${scenario.project}: requirements, allocations, transfers, meters and maintenance verified through Astrak.`);
  }
  if (compactDemo) await prepareCompactStates();
  return scenarios;
}
