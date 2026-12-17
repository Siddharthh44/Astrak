import assert from 'node:assert/strict';
import { dateFrom, demoCredentials, admins, directors, managers, supervisors, engineers, management, projects, equipment, categories } from './review-fixtures.js';
import { connectReview } from './review-target.js';
import { expectStatus, hostedOrigin, hostedRequest, hostedSession, runHostedJob } from './hosted-review-client.js';
import { parse } from 'csv-parse/sync';
import { unzipSync, strFromU8 } from 'fflate';

const { db } = await connectReview('runtime');
try {
  const home = await fetch(`${hostedOrigin}/`, { redirect: 'follow' });
  await expectStatus(home, 200, 'Frontend');
  assert.match(await home.text(), /<div id="root"/);
  await expectStatus(await hostedRequest('/health/ready'), 200, 'Neon readiness');
  await expectStatus(await hostedRequest('/dashboard'), 401, 'Anonymous dashboard');
  await expectStatus(await hostedRequest('/internal/notifications/process'), 401, 'Anonymous scheduler');

  const { passwords, anchor } = await demoCredentials();
  const [admin, director, manager, supervisor, engineer, executive] = await Promise.all([
    hostedSession(admins[0], passwords), hostedSession(directors[0], passwords), hostedSession(managers[0], passwords),
    hostedSession(supervisors[0], passwords), hostedSession(engineers[0], passwords), hostedSession(management, passwords),
  ]);
  for (const actor of [admin, director, manager, supervisor, engineer, executive]) {
    await actor.json('/auth/session');
    await actor.json('/dashboard');
  }
  const foreign = projects[4].project.id;
  const foreignEquipment = equipment.find(row => row.projectIndex === 4)!;
  await expectStatus(await manager.call(`/projects/${foreign}`), 404, 'Manager unrelated project');
  await expectStatus(await manager.call(`/equipment/${foreignEquipment.data.id}`), 404, 'Manager unrelated equipment');
  await expectStatus(await supervisor.call(`/equipment/${foreignEquipment.data.id}/maintenance`), 404, 'Supervisor unrelated maintenance');
  await expectStatus(await executive.call('/users'), 403, 'Management admin access');
  await expectStatus(await admin.call('/equipment', { method: 'POST', body: {}, csrf: false }), 403, 'CSRF rejection');
  console.log('Six hosted roles, server sessions, scope and CSRF verified.');

  const projectId = projects[0].project.id;
  const siteId = projects[0].sites[0].id;
  const filters = { projectId };
  const start = dateFrom(anchor, -45).toISOString().slice(0, 10);
  const end = dateFrom(anchor, 0).toISOString().slice(0, 10);
  const inventoryCount = await db.equipment.count({ where: { currentProjectId: projectId } });
  const inventory = await executive.json<{ rows: unknown[] }>(`/reports/EQUIPMENT_INVENTORY?projectId=${projectId}&pageSize=100`);
  assert.equal(inventory.meta.total, inventoryCount);
  const maintenance = await executive.json<{ rows: unknown[] }>(`/reports/MAINTENANCE_DUE?projectId=${projectId}`);
  assert.ok(maintenance.data.rows.length > 0);
  const utilization = await executive.json<{ rows: unknown[] }>(`/reports/UTILIZATION?projectId=${projectId}&from=${start}&through=${end}`);
  assert.ok(utilization.data.rows.length > 0);
  for (const format of ['CSV', 'XLSX', 'PDF']) {
    const exportResponse = await admin.call('/report-exports', { method: 'POST', body: { type: 'EQUIPMENT_INVENTORY', format, filters } });
    await expectStatus(exportResponse, 200, `Inventory ${format} export`);
    const bytes = Buffer.from(await exportResponse.arrayBuffer());
    if (format === 'CSV') assert.equal(parse(bytes, { columns: true }).length, inventoryCount);
    if (format === 'PDF') assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    if (format === 'XLSX') {
      const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
      assert.equal((xml.match(/<row\b/g) ?? []).length, inventoryCount + 1);
    }
  }
  console.log(`Management previews and CSV, XLSX and PDF exports verified; inventory reconciled to ${inventoryCount} Neon records.`);

  if (process.argv.includes('--workflows')) {
    const memo = 'Hosted review acceptance asset, fictional data';
    const code = 'EQ-EXC-RV-ACCEPTANCE';
    let asset = await db.equipment.findUnique({ where: { equipmentCode: code } });
    if (!asset) {
      const { data } = await admin.json<{ id: string }>('/equipment', { method: 'POST', status: 201, body: {
        equipmentCode: code, name: 'Caterpillar 320 review acceptance excavator', type: 'Tracked excavator', categoryId: categories[0].id,
        currentProjectId: projectId, currentSiteId: siteId, currentStatus: 'AVAILABLE', remarks: memo,
      } });
      asset = await db.equipment.findUniqueOrThrow({ where: { id: data.id } });
    }
    assert.equal(asset.currentProjectId, projectId);
    const secondSession = await hostedSession(admins[0], passwords);
    assert.equal((await secondSession.json<{ equipmentCode: string }>(`/equipment/${asset.id}`)).data.equipmentCode, code);

    const reading = async (key: string, hours: number, day: number) => {
      let row = await db.hourReading.findUnique({ where: { equipmentId_source_idempotencyKey: { equipmentId: asset.id, source: 'MANUAL', idempotencyKey: key } } });
      if (!row) {
        const { data } = await supervisor.json<{ id: string }>(`/equipment/${asset.id}/hour-readings`, { method: 'POST', status: 201, body: {
          source: 'MANUAL', idempotencyKey: key, submittedHours: hours, readAt: dateFrom(anchor, day, 7).toISOString(), projectId, siteId,
        } });
        row = await db.hourReading.findUniqueOrThrow({ where: { id: data.id } });
      }
      if (row.status === 'SUBMITTED') await engineer.json(`/hour-readings/${row.id}/verify`, { method: 'POST', body: { decision: 'VERIFY' } });
      assert.equal((await db.hourReading.findUniqueOrThrow({ where: { id: row.id } })).status, 'VERIFIED');
    };
    await reading('review-acceptance-initial', 1820, -75);
    const independent = await hostedSession(engineers[2], passwords);
    const service = async (reason: string, hours: number) => {
      let order = await db.workOrder.findFirst({ where: { equipmentId: asset.id, reason } });
      if (!order) {
        const { data } = await engineer.json<{ id: string }>('/work-orders', { method: 'POST', status: 201, body: { equipmentId: asset.id, type: 'PREVENTIVE', reason, safetyHold: false } });
        order = await db.workOrder.findUniqueOrThrow({ where: { id: data.id } });
      }
      if (order.status === 'OPEN') await engineer.json(`/work-orders/${order.id}/start`, { method: 'POST', body: {} });
      if ((await db.workOrder.findUniqueOrThrow({ where: { id: order.id } })).status === 'IN_PROGRESS') await engineer.json(`/work-orders/${order.id}/complete`, { method: 'POST', body: { maintenanceHours: hours, workPerformed: 'Synthetic service checklist completed and meter photographed.', downtimeHours: 3 } });
      if ((await db.workOrder.findUniqueOrThrow({ where: { id: order.id } })).status === 'AWAITING_VERIFICATION') await independent.json(`/work-orders/${order.id}/verify`, { method: 'POST', body: { decision: 'VERIFY' } });
      const completed = await db.workOrder.findUniqueOrThrow({ where: { id: order.id } });
      assert.equal(completed.verifiedById, engineers[2].id);
      assert.equal(Number(completed.maintenanceHours), hours);
    };
    await service(`${memo} / initial interval inspection`, 1820);
    await reading('review-acceptance-overdue', 2086, -1);
    await runHostedJob('/internal/notifications/process');
    const overdue = await db.notificationOutbox.count({ where: { resourceId: asset.id, kind: { startsWith: 'MAINTENANCE_OVERDUE' } } });
    assert.ok(overdue > 0);
    await service(`${memo} / verified 250-hour follow-up`, 2086);
    assert.equal(Number((await db.equipment.findUniqueOrThrow({ where: { id: asset.id } })).lastMaintenanceHours), 2086);
    const meterReason = `${memo} / physical hour-meter replacement`;
    if (!await db.meterEvent.findFirst({ where: { equipmentId: asset.id, reason: meterReason } })) {
      await engineer.json(`/equipment/${asset.id}/meter-events`, { method: 'POST', status: 201, body: {
        kind: 'REPLACEMENT', occurredAt: new Date().toISOString(), oldMeterValue: 2086, newMeterValue: 2, reason: meterReason,
      } });
    }
    assert.equal(Number((await db.equipment.findUniqueOrThrow({ where: { id: asset.id } })).latestVerifiedHours), 2086);
    console.log('Hosted supervisor reading, engineer verification, overdue outbox, and independent maintenance completion verified.');

    const { id: equipmentId } = asset;
    const date = dateFrom(anchor, -1).toISOString().slice(0, 10);
    const release = dateFrom(anchor, 10).toISOString().slice(0, 10);
    const justification = `${memo} / planning, dispatch and release`;
    type Versioned = { id: string; status: string; version: number };
    let requirement: Versioned | null = await db.requirement.findFirst({ where: { projectId, justification } });
    if (!requirement) requirement = (await manager.json<Versioned>('/requirements', { method: 'POST', status: 201, body: {
      projectId, siteId, categoryId: categories[0].id, equipmentType: 'Tracked excavator', quantity: 1, requiredFrom: date, requiredThrough: release, priority: 'NORMAL', justification,
    } })).data;
    if (requirement.status === 'DRAFT') requirement = (await manager.json<Versioned>(`/requirements/${requirement.id}/submit`, { method: 'POST', body: { expectedVersion: requirement.version } })).data;
    if (requirement.status === 'SUBMITTED') requirement = (await director.json<Versioned>(`/requirements/${requirement.id}/review`, { method: 'POST', body: { expectedVersion: requirement.version, decision: 'APPROVE', reason: memo, allocationIds: [] } })).data;
    let allocation: Versioned | null = await db.allocation.findFirst({ where: { equipmentId, reason: justification } });
    if (!allocation) allocation = (await manager.json<Versioned>('/allocations', { method: 'POST', status: 201, body: { equipmentId, projectId, siteId,
      requirementId: requirement.id, plannedDeploymentDate: date, expectedReleaseDate: release, responsibleUserIds: [managers[0].id], reason: justification } })).data;
    const path = `/allocations/${allocation.id}`;
    if (allocation.status === 'DRAFT') allocation = (await manager.json<Versioned>(`${path}/submit`, { method: 'POST', body: { expectedVersion: allocation.version } })).data;
    if (allocation.status === 'SUBMITTED') allocation = (await director.json<Versioned>(`${path}/review`, { method: 'POST', body: { expectedVersion: allocation.version, decision: 'APPROVE', reason: memo } })).data;
    if (allocation.status === 'APPROVED') allocation = (await manager.json<Versioned>(`${path}/schedule`, { method: 'POST', body: { allocationDate: date, plannedDeploymentDate: date, expectedReleaseDate: release } })).data;
    if (allocation.status === 'SCHEDULED') allocation = (await manager.json<Versioned>(`${path}/dispatch`, { method: 'POST', body: {} })).data;
    if (allocation.status === 'DISPATCHED') allocation = (await manager.json<Versioned>(`${path}/deploy`, { method: 'POST', body: { siteId } })).data;
    if (allocation.status === 'DEPLOYED') allocation = (await manager.json<Versioned>(`${path}/request-release`, { method: 'POST', body: { reason: memo } })).data;
    if (allocation.status === 'RELEASE_REQUESTED') allocation = (await manager.json<Versioned>(`${path}/release`, { method: 'POST', body: {
      releasedAt: new Date().toISOString(), location: { kind: 'SITE', projectId, siteId, label: null }, reason: memo, expectedVersion: allocation.version,
    } })).data;
    assert.equal(allocation.status, 'RELEASED');
    assert.equal((await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } })).currentStatus, 'AVAILABLE');
    assert.equal(await db.movement.count({ where: { equipmentId, allocationId: allocation.id, status: 'RECEIVED' } }), 1);
    console.log('Hosted requirement, allocation, dispatch, deployment, release and independent-session persistence verified.');
  }
} finally { await db.$disconnect(); }
