import {authorizeMutation} from '../auth/transaction-authorization.js';
import {resolveMaintenanceSchedule} from './schedule.js';
import {assertIndependentCompletion} from './verification-policy.js';
import { Prisma, PrismaClient, type MaintenanceType, type WorkOrderStatus } from '@prisma/client';
import type { Actor } from '../http/types.js';
import { ApiError } from '../http/errors.js';
import type { WorkOrderListFilters, WorkOrderPage, WorkOrderRepository } from './repository.js';
import { enqueueNotifications, scopedRecipients } from '../notifications/outbox.js';

const activeStatuses: WorkOrderStatus[] = ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION'];
const editableStatuses: WorkOrderStatus[] = ['OPEN', 'SCHEDULED', 'IN_PROGRESS'];
const includeParts = { parts: { orderBy: { id: 'asc' as const } } };

function n(value: Prisma.Decimal | number | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function workOrderDto(row: any) {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    type: row.type,
    reason: row.reason,
    status: row.status,
    createdById: row.createdById,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    maintenanceHours: n(row.maintenanceHours),
    workPerformed: row.workPerformed,
    parts: (row.parts ?? []).map((part: any) => ({ name: part.name, quantity: Number(part.quantity), unit: part.unit })),
    technician: row.technician,
    downtimeHours: n(row.downtimeHours),
    nextMaintenanceThreshold: n(row.nextMaintenanceThreshold),
    safetyHold: row.safetyHold,
    verifiedById: row.verifiedById,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    remarks: row.remarks,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function taskDto(row: any) {
  return { id: row.id, description: row.description, status: row.status, finding: row.finding };
}

function readingDto(row: any) {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    readAt: row.readAt.toISOString(),
    previousAcceptedHours: n(row.previousAcceptedHours),
    submittedHours: Number(row.submittedHours),
    deltaHours: n(row.deltaHours),
    projectId: row.projectId,
    siteId: row.siteId,
    submittedById: row.submittedById,
    verifiedById: row.verifiedById,
    status: row.status,
    source: row.source,
    remarks: row.remarks,
    supersedesReadingId: null,
    correctionReason: null,
    createdAt: row.createdAt.toISOString(),
  };
}

function detailDto(row: any) {
  return {
    ...workOrderDto(row),
    tasks: row.tasks.map(taskDto),
    hourReadings: row.equipment.readings.map(readingDto),
    // Attachments are a separate contract module and are not persisted by this slice.
    attachments: [],
  };
}

function scopeConditions(actor: Actor): Prisma.WorkOrderWhereInput[] {
  if (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR') return [];
  const conditions: Prisma.WorkOrderWhereInput[] = [{ projectId: { in: actor.projectIds } }];
  if (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') conditions.push({ siteId: { in: actor.siteIds } });
  return conditions;
}

function readingScopeWhere(actor: Actor): Prisma.HourReadingWhereInput {
  if (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR') return {};
  return {
    projectId: { in: actor.projectIds },
    ...((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') ? { siteId: { in: actor.siteIds } } : {}),
  };
}

function auditSnapshot(row: any) {
  const { parts, ...base } = workOrderDto(row);
  return { ...base, parts };
}

function breakdownDto(row: any) {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    reportedById: row.reportedById,
    reportedAt: row.reportedAt.toISOString(),
    projectId: row.projectId,
    siteId: row.siteId,
    description: row.description,
    severity: row.severity,
    reportedHours: n(row.reportedHours),
    safetyImplications: row.safetyImplications,
    immediateAction: row.immediateAction,
    status: row.status,
    workOrderId: row.workOrderId,
    returnedToServiceAt: row.returnedToServiceAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const breakdownTransitions: Record<string, string[]> = {
  REPORTED: ['AWAITING_INSPECTION', 'DIAGNOSIS_IN_PROGRESS', 'AWAITING_PARTS', 'UNDER_REPAIR', 'CANCELLED'],
  AWAITING_INSPECTION: ['DIAGNOSIS_IN_PROGRESS', 'AWAITING_PARTS', 'UNDER_REPAIR', 'CANCELLED'],
  DIAGNOSIS_IN_PROGRESS: ['AWAITING_PARTS', 'UNDER_REPAIR', 'AWAITING_VERIFICATION', 'CANCELLED'],
  AWAITING_PARTS: ['UNDER_REPAIR', 'AWAITING_VERIFICATION', 'CANCELLED'],
  UNDER_REPAIR: ['AWAITING_PARTS', 'AWAITING_VERIFICATION', 'COMPLETED', 'CANCELLED'],
  AWAITING_VERIFICATION: ['COMPLETED', 'UNDER_REPAIR'],
  COMPLETED: [],
  RETURNED_TO_SERVICE: [],
  CANCELLED: [],
};

export class PrismaWorkOrderRepository implements WorkOrderRepository {
  constructor(private readonly db: PrismaClient) {}

  private async locked(tx: Prisma.TransactionClient, actor: Actor, workOrderId: string) {
    const ids = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM work_orders WHERE id = ${workOrderId}::uuid FOR UPDATE`;
    if (!ids[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
    const conditions = [...scopeConditions(actor), { id: workOrderId }];
    const row = await tx.workOrder.findFirst({ where: { AND: conditions }, include: includeParts });
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
    return row;
  }

  private async audit(tx: Prisma.TransactionClient, actorId: string, action: string, resourceId: string, requestId: string, values: { before?: unknown; after?: unknown; reason?: string | null; outcome?: string; resourceType?: string }) {
    await tx.auditEvent.create({ data: {
      actorId, actorType: 'USER', action, resourceType: values.resourceType ?? 'WORK_ORDER', resourceId, requestId,
      before: values.before as Prisma.InputJsonValue | undefined,
      after: values.after as Prisma.InputJsonValue | undefined,
      reason: values.reason ?? null, outcome: values.outcome ?? 'SUCCESS',
    } });
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError
        && (error.code === 'P2034' || error.code === 'P2010' && error.meta?.code === '40001')) {
        throw new ApiError(409, 'CONFLICT', 'The work order changed concurrently; reload and retry.');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ApiError(404, 'NOT_FOUND', 'The referenced resource was not found.');
      }
      throw error;
    }
  }

  async list(actor: Actor, page: number, pageSize: number, filters: WorkOrderListFilters, sort: string, order: 'asc' | 'desc'): Promise<WorkOrderPage> {
    const AND: Prisma.WorkOrderWhereInput[] = [...scopeConditions(actor)];
    if (filters.equipmentId) AND.push({ equipmentId: filters.equipmentId });
    if (filters.projectId) AND.push({ projectId: filters.projectId });
    if (filters.siteId) AND.push({ siteId: filters.siteId });
    if (filters.status) AND.push({ status: filters.status as WorkOrderStatus });
    if (filters.type) AND.push({ type: filters.type as MaintenanceType });
    if (filters.from || filters.to) AND.push({ createdAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } });
    const where: Prisma.WorkOrderWhereInput = { AND };
    const [rows, total] = await this.db.$transaction([
      this.db.workOrder.findMany({ where, include: includeParts, orderBy: { [sort]: order } as Prisma.WorkOrderOrderByWithRelationInput, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.workOrder.count({ where }),
    ]);
    return { rows: rows.map(workOrderDto), total };
  }

  async listForEquipment(actor: Actor, equipmentId: string, page: number, pageSize: number, sort: string, order: 'asc' | 'desc'): Promise<WorkOrderPage> {
    const where: Prisma.WorkOrderWhereInput = { AND: [...scopeConditions(actor), { equipmentId }] };
    const [rows, total, activeCount] = await this.db.$transaction([
      this.db.workOrder.findMany({ where, include: includeParts, orderBy: { [sort]: order } as Prisma.WorkOrderOrderByWithRelationInput, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.workOrder.count({ where }),
      this.db.workOrder.count({ where: { AND: [...scopeConditions(actor), { equipmentId }, { status: { in: activeStatuses } }] } }),
    ]);
    return { rows: rows.map(workOrderDto), total, maintenanceInProgress: activeCount > 0 };
  }

  async findDetail(actor: Actor, workOrderId: string) {
    const row = await this.db.workOrder.findFirst({
      where: { AND: [...scopeConditions(actor), { id: workOrderId }] },
      include: {
        ...includeParts,
        tasks: { orderBy: { createdAt: 'asc' } },
        equipment: { include: { readings: { where: readingScopeWhere(actor), orderBy: [{ readAt: 'desc' }, { createdAt: 'desc' }] } } },
      },
    });
    return row ? detailDto(row) : null;
  }

  async create(actor: Actor, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.create');
      const equipments = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM equipment WHERE id = ${input.equipmentId}::uuid FOR UPDATE`;
      if (!equipments[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      const equipment = await tx.equipment.findUnique({ where: { id: input.equipmentId } });
      if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      const global = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
      const needsSite = actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR';
      if (!global && (!equipment.currentProjectId || !actor.projectIds.includes(equipment.currentProjectId) || (needsSite && (!equipment.currentSiteId || !actor.siteIds.includes(equipment.currentSiteId))))) {
        throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      }
      const created = await tx.workOrder.create({
        data: {
          equipmentId: equipment.id, projectId: equipment.currentProjectId, siteId: equipment.currentSiteId,
          type: input.type, reason: input.reason, status: input.scheduledAt ? 'SCHEDULED' : 'OPEN',
          createdById: actor.id, scheduledAt: input.scheduledAt ?? null,
          safetyHold: input.safetyHold, remarks: input.remarks ?? null,
        }, include: includeParts,
      });
      await this.audit(tx, actor.id, 'WORK_ORDER_CREATED', created.id, requestId, { after: auditSnapshot(created), reason: input.reason });
      const recipients=await scopedRecipients(tx,created.projectId,created.siteId,{roles:['MAINTENANCE_ENGINEER'],permission:'maintenance.update',excludeId:actor.id});await enqueueNotifications(tx,{key:`work-order:${created.id}:created`,recipients,kind:'WORK_ORDER_ACTION_REQUIRED',title:'Work order awaiting action',message:'A work order requires maintenance action.',resourceType:'WORK_ORDER',resourceId:created.id,suggestedAction:'Review work order'});
      return workOrderDto(created);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async update(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.update');
      const before = await this.locked(tx, actor, workOrderId);
      if (!['OPEN', 'SCHEDULED'].includes(before.status)) throw new ApiError(409, 'INVALID_TRANSITION', 'Only open or scheduled work orders can be edited.');
      const data: Prisma.WorkOrderUpdateInput = {};
      if (input.scheduledAt !== undefined) { data.scheduledAt = input.scheduledAt; data.status = input.scheduledAt ? 'SCHEDULED' : 'OPEN'; }
      if (input.reason !== undefined) data.reason = input.reason;
      if (input.remarks !== undefined) data.remarks = input.remarks;
      const updated = await tx.workOrder.update({ where: { id: workOrderId }, data, include: includeParts });
      await this.audit(tx, actor.id, 'WORK_ORDER_UPDATED', workOrderId, requestId, { before: auditSnapshot(before), after: auditSnapshot(updated) });
      return workOrderDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async start(actor: Actor, workOrderId: string, startedAt: Date, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.update');
      const before = await this.locked(tx, actor, workOrderId);
      if (before.status !== 'OPEN' && before.status !== 'SCHEDULED') throw new ApiError(409, 'INVALID_TRANSITION', 'Only open or scheduled work orders can be started.');
      if (before.scheduledAt && startedAt < before.scheduledAt) throw new ApiError(422, 'DOMAIN_RULE_VIOLATION', 'The start time cannot precede the scheduled time.');
      const updated = await tx.workOrder.update({ where: { id: workOrderId }, data: { status: 'IN_PROGRESS', startedAt }, include: includeParts });
      await this.audit(tx, actor.id, 'WORK_ORDER_STARTED', workOrderId, requestId, { before: auditSnapshot(before), after: auditSnapshot(updated) });
      return workOrderDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async addTask(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.update');
      const workOrder = await this.locked(tx, actor, workOrderId);
      if (!editableStatuses.includes(workOrder.status)) throw new ApiError(409, 'INVALID_TRANSITION', 'Tasks can only be edited before work order completion.');
      const task = await tx.workOrderTask.create({ data: { workOrderId, description: input.description, status: input.status ?? 'PENDING' } });
      await this.audit(tx, actor.id, 'WORK_ORDER_TASK_CREATED', task.id, requestId, { after: taskDto(task), resourceType: 'WORK_ORDER_TASK' });
      return taskDto(task);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async updateTask(actor: Actor, workOrderId: string, taskId: string, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.update');
      const workOrder = await this.locked(tx, actor, workOrderId);
      if (!editableStatuses.includes(workOrder.status)) throw new ApiError(409, 'INVALID_TRANSITION', 'Tasks can only be edited before work order completion.');
      const before = await tx.workOrderTask.findFirst({ where: { id: taskId, workOrderId } });
      if (!before) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      const updated = await tx.workOrderTask.update({ where: { id: taskId }, data: input });
      await this.audit(tx, actor.id, 'WORK_ORDER_TASK_UPDATED', taskId, requestId, { before: taskDto(before), after: taskDto(updated), resourceType: 'WORK_ORDER_TASK' });
      return taskDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async complete(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.complete');
      const before = await this.locked(tx, actor, workOrderId);
      if (before.status !== 'IN_PROGRESS') throw new ApiError(409, 'INVALID_TRANSITION', 'Only an in-progress work order can be completed.');
      if (!before.startedAt) throw new ApiError(409, 'INVALID_TRANSITION', 'The work order must be started before completion.');
      const taskCount = await tx.workOrderTask.count({ where: { workOrderId, status: { not: 'COMPLETED' } } });
      if (taskCount > 0) throw new ApiError(422, 'DOMAIN_RULE_VIOLATION', 'All work-order tasks must be completed before submission for verification.');
      await tx.$queryRaw`SELECT id FROM equipment WHERE id = ${before.equipmentId}::uuid FOR UPDATE`;
      const equipment = await tx.equipment.findUnique({ where: { id: before.equipmentId } });
      if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      if (equipment.latestVerifiedHours === null) throw new ApiError(422, 'DOMAIN_RULE_VIOLATION', 'A verified operating-hour reading is required before maintenance completion.');
      const hours = new Prisma.Decimal(input.maintenanceHours);
      if (!hours.equals(equipment.latestVerifiedHours)) throw new ApiError(422, 'DOMAIN_RULE_VIOLATION', 'Maintenance hours must equal the latest verified operating-hour reading.');
      const completedAt = input.completedAt ?? new Date();
      if (completedAt < before.startedAt) throw new ApiError(422, 'DOMAIN_RULE_VIOLATION', 'The completion time cannot precede the start time.');
      const schedule = await resolveMaintenanceSchedule(tx, equipment.id, Number(equipment.maintenanceIntervalHours));
      const nextMaintenanceThreshold = hours.plus(schedule.intervalHours);
      if (input.nextMaintenanceThreshold !== undefined && input.nextMaintenanceThreshold !== null && !new Prisma.Decimal(input.nextMaintenanceThreshold).equals(nextMaintenanceThreshold)) {
        throw new ApiError(422, 'DOMAIN_RULE_VIOLATION', 'The next maintenance threshold is calculated from verified hours and the configured interval.');
      }
      await tx.workOrderPart.deleteMany({ where: { workOrderId } });
      if (input.parts?.length) await tx.workOrderPart.createMany({ data: input.parts.map((part: any) => ({ workOrderId, name: part.name, quantity: new Prisma.Decimal(part.quantity), unit: part.unit ?? null })) });
      const updated = await tx.workOrder.update({
        where: { id: workOrderId },
        data: {
          status: 'AWAITING_VERIFICATION', completedAt, maintenanceHours: hours,
          workPerformed: input.workPerformed, technician: input.technician ?? null,
          downtimeHours: input.downtimeHours ?? null, nextMaintenanceThreshold,
          remarks: input.remarks === undefined ? before.remarks : input.remarks,
        }, include: includeParts,
      });
      await this.audit(tx, actor.id, 'WORK_ORDER_COMPLETION_SUBMITTED', workOrderId, requestId, { before: auditSnapshot(before), after: auditSnapshot(updated), reason: input.remarks ?? null });
      const recipients=await scopedRecipients(tx,before.projectId,before.siteId,{roles:['MAINTENANCE_ENGINEER','PROJECT_DIRECTOR'],permission:'maintenance.verify',excludeId:actor.id});
      await enqueueNotifications(tx,{key:`work-order:${workOrderId}:verification:${completedAt.toISOString()}`,recipients,kind:'MAINTENANCE_VERIFICATION_REQUIRED',title:'Maintenance verification required',message:'A maintenance work order is ready for verification.',resourceType:'WORK_ORDER',resourceId:workOrderId,suggestedAction:'Review work order'});
      return workOrderDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async verify(actor: Actor, workOrderId: string, decision: 'VERIFY' | 'REJECT', reason: string | null, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'maintenance.verify');
      const before = await this.locked(tx, actor, workOrderId);
      if (before.status !== 'AWAITING_VERIFICATION') throw new ApiError(409, 'INVALID_TRANSITION', 'Only a work order awaiting verification can be verified.');
      const completion = await tx.auditEvent.findFirst({
        where: { resourceType: 'WORK_ORDER', resourceId: workOrderId, action: 'WORK_ORDER_COMPLETION_SUBMITTED', outcome: 'SUCCESS' },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        select: { actorId: true },
      });
      assertIndependentCompletion(completion?.actorId, actor.id);
      const equipmentRows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM equipment WHERE id = ${before.equipmentId}::uuid FOR UPDATE`;
      if (!equipmentRows[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      const equipment = await tx.equipment.findUnique({ where: { id: before.equipmentId } });
      if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      if (decision === 'VERIFY' && (before.maintenanceHours === null || equipment.latestVerifiedHours === null || before.maintenanceHours.greaterThan(equipment.latestVerifiedHours))) {
        throw new ApiError(409, 'CONFLICT', 'The work order completion is not backed by verified operating hours.');
      }
      if (decision === 'VERIFY' && before.type === 'PREVENTIVE') {
        await tx.equipment.update({ where: { id: equipment.id }, data: { lastMaintenanceHours: before.maintenanceHours } });
      }
      const updated = await tx.workOrder.update({
        where: { id: workOrderId },
        data: decision === 'VERIFY'
          ? { status: 'COMPLETED', safetyHold: false, verifiedById: actor.id, verifiedAt: new Date() }
          : { status: 'IN_PROGRESS', ...(reason !== null ? { remarks: reason } : {}) },
        include: includeParts,
      });
      await this.audit(tx, actor.id, decision === 'VERIFY' ? 'WORK_ORDER_COMPLETION_VERIFIED' : 'WORK_ORDER_COMPLETION_REJECTED', workOrderId, requestId, {
        before: auditSnapshot(before), after: auditSnapshot(updated), reason, outcome: decision,
      });
      if(decision==='VERIFY'){const recipients=await scopedRecipients(tx,before.projectId,before.siteId,{ids:[before.createdById],permission:'maintenance.read',excludeId:actor.id});await enqueueNotifications(tx,{key:`work-order:${workOrderId}:completed`,recipients,kind:'MAINTENANCE_COMPLETED',title:'Maintenance completed',message:'A maintenance work order has been verified and completed.',resourceType:'WORK_ORDER',resourceId:workOrderId,suggestedAction:'View work order'});}
      return workOrderDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async listBreakdowns(actor: Actor, page: number, pageSize: number, filters: { status?: string; severity?: string }, sort: string, order: 'asc' | 'desc') {
    const AND: Prisma.BreakdownWhereInput[] = [...scopeConditions(actor) as any];
    if (filters.status) AND.push({ status: filters.status as any });
    if (filters.severity) AND.push({ severity: filters.severity as any });
    const where: Prisma.BreakdownWhereInput = AND.length ? { AND } : {};
    const [rows, total] = await this.db.$transaction([
      this.db.breakdown.findMany({ where, orderBy: { [sort]: order } as any, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.breakdown.count({ where }),
    ]);
    return { rows: rows.map(breakdownDto), total };
  }

  async findBreakdown(actor: Actor, breakdownId: string) {
    const row = await this.db.breakdown.findFirst({ where: { AND: [...(scopeConditions(actor) as any), { id: breakdownId }] } });
    return row ? breakdownDto(row) : null;
  }

  async reportBreakdown(actor: Actor, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'repairs.report');
      const eqIds = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM equipment WHERE id = ${input.equipmentId}::uuid FOR UPDATE`;
      if (!eqIds[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      const equipment = await tx.equipment.findUnique({ where: { id: input.equipmentId } });
      if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
        if (!equipment.currentProjectId || !actor.projectIds.includes(equipment.currentProjectId)) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
        if ((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && (!equipment.currentSiteId || !actor.siteIds.includes(equipment.currentSiteId))) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      }
      if (equipment.currentStatus === 'DECOMMISSIONED') {
        throw new ApiError(409, 'INVALID_TRANSITION', 'Cannot report a breakdown for decommissioned equipment.');
      }
      const projectId = input.projectId === undefined ? equipment.currentProjectId : input.projectId;
      const siteId = input.siteId === undefined ? equipment.currentSiteId : input.siteId;
      const safetyHold = Boolean(input.safetyImplications && String(input.safetyImplications).trim().length > 0)
        || input.severity === 'HIGH'
        || input.severity === 'CRITICAL';

      const workOrder = await tx.workOrder.create({
        data: {
          equipmentId: equipment.id,
          projectId,
          siteId,
          type: 'REPAIR',
          reason: input.description,
          status: 'OPEN',
          createdById: actor.id,
          safetyHold,
          remarks: input.immediateAction ?? null,
        },
        include: includeParts,
      });
      await this.audit(tx, actor.id, 'WORK_ORDER_CREATED', workOrder.id, requestId, { after: auditSnapshot(workOrder) });

      const breakdown = await tx.breakdown.create({
        data: {
          equipmentId: equipment.id,
          reportedById: actor.id,
          reportedAt: input.reportedAt ?? new Date(),
          projectId,
          siteId,
          description: input.description,
          severity: input.severity,
          reportedHours: input.reportedHours === null || input.reportedHours === undefined ? null : new Prisma.Decimal(input.reportedHours),
          safetyImplications: input.safetyImplications ?? null,
          immediateAction: input.immediateAction ?? null,
          status: 'REPORTED',
          workOrderId: workOrder.id,
        },
      });
      await tx.equipment.update({ where: { id: equipment.id }, data: { currentStatus: 'UNDER_REPAIR' } });
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          actorType: 'USER',
          action: 'BREAKDOWN_REPORTED',
          resourceType: 'BREAKDOWN',
          resourceId: breakdown.id,
          requestId,
          outcome: 'SUCCESS',
          after: breakdownDto(breakdown),
        },
      });
      const recipients=await scopedRecipients(tx,breakdown.projectId,breakdown.siteId,{roles:['MAINTENANCE_ENGINEER'],permission:'repairs.update',excludeId:actor.id});await enqueueNotifications(tx,{key:`breakdown:${breakdown.id}:reported`,recipients,kind:'BREAKDOWN_REPORTED',title:'Breakdown reported',message:'A breakdown requires maintenance review.',resourceType:'BREAKDOWN',resourceId:breakdown.id,suggestedAction:'Review breakdown'});
      return breakdownDto(breakdown);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async updateBreakdownStatus(actor: Actor, breakdownId: string, input: { status: string; reason: string; expectedVersion: number }, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'repairs.update');
      const ids = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM breakdowns WHERE id = ${breakdownId}::uuid FOR UPDATE`;
      if (!ids[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested breakdown was not found.');
      const before = await tx.breakdown.findFirst({ where: { AND: [...(scopeConditions(actor) as any), { id: breakdownId }] } });
      if (!before) throw new ApiError(404, 'NOT_FOUND', 'The requested breakdown was not found.');
      if (before.version !== input.expectedVersion) {
        throw new ApiError(409, 'CONFLICT', 'Breakdown version mismatch; reload and retry.');
      }
      if (input.status === 'RETURNED_TO_SERVICE') {
        throw new ApiError(422, 'INVALID_TRANSITION', 'Use the return-to-service endpoint after clearing safety holds.');
      }
      const allowed = breakdownTransitions[before.status] ?? [];
      if (!allowed.includes(input.status)) {
        throw new ApiError(409, 'INVALID_TRANSITION', `Cannot transition breakdown from ${before.status} to ${input.status}.`);
      }

      if (before.workOrderId) {
        const woStatusMap: Record<string, WorkOrderStatus> = {
          DIAGNOSIS_IN_PROGRESS: 'IN_PROGRESS',
          AWAITING_PARTS: 'AWAITING_PARTS',
          UNDER_REPAIR: 'IN_PROGRESS',
          AWAITING_VERIFICATION: 'AWAITING_VERIFICATION',
          CANCELLED: 'CANCELLED',
        };
        const mappedWo = woStatusMap[input.status];
        if (mappedWo) {
          const existingWo = await tx.workOrder.findUnique({ where: { id: before.workOrderId }, select: { startedAt: true } });
          await tx.workOrder.update({
            where: { id: before.workOrderId },
            data: {
              status: mappedWo,
              ...(mappedWo === 'IN_PROGRESS' && !existingWo?.startedAt ? { startedAt: new Date() } : {}),
            },
          });
        }
      }

      const updated = await tx.breakdown.update({
        where: { id: breakdownId },
        data: { status: input.status as any, version: { increment: 1 } },
      });
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          actorType: 'USER',
          action: 'BREAKDOWN_STATUS_UPDATED',
          resourceType: 'BREAKDOWN',
          resourceId: breakdownId,
          requestId,
          reason: input.reason,
          outcome: 'SUCCESS',
          before: breakdownDto(before),
          after: breakdownDto(updated),
        },
      });
      if(updated.status==='COMPLETED'||updated.status==='RETURNED_TO_SERVICE'){const recipients=await scopedRecipients(tx,updated.projectId,updated.siteId,{ids:[updated.reportedById],permission:'repairs.read',excludeId:actor.id});await enqueueNotifications(tx,{key:`breakdown:${updated.id}:${updated.status}`,recipients,kind:updated.status==='COMPLETED'?'REPAIR_COMPLETED':'EQUIPMENT_RETURNED_TO_SERVICE',title:'Repair workflow updated',message:'A repair milestone is available for review.',resourceType:'BREAKDOWN',resourceId:updated.id,suggestedAction:'Review repair'});}
      return breakdownDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async returnBreakdownToService(actor: Actor, breakdownId: string, input: { returnedAt: Date; condition: string; reason: string }, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      await authorizeMutation(tx,actor,'repairs.return_to_service');
      const ids = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM breakdowns WHERE id = ${breakdownId}::uuid FOR UPDATE`;
      if (!ids[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested breakdown was not found.');
      const before = await tx.breakdown.findFirst({ where: { AND: [...(scopeConditions(actor) as any), { id: breakdownId }] }, include: { workOrder: true, equipment: true } });
      if (!before) throw new ApiError(404, 'NOT_FOUND', 'The requested breakdown was not found.');
      if (before.status === 'RETURNED_TO_SERVICE' || before.status === 'CANCELLED') {
        throw new ApiError(409, 'INVALID_TRANSITION', 'Breakdown is already closed.');
      }
      if (before.workOrder && (before.workOrder.safetyHold || before.workOrder.status !== 'COMPLETED')) {
        throw new ApiError(422, 'SAFETY_HOLD_ACTIVE', 'Equipment cannot return to service until the linked repair work order is verified and safety holds are cleared.');
      }

      const updated = await tx.breakdown.update({
        where: { id: breakdownId },
        data: { status: 'RETURNED_TO_SERVICE', returnedToServiceAt: input.returnedAt, version: { increment: 1 } },
      });
      if (before.equipment.currentStatus === 'UNDER_REPAIR' || before.equipment.currentStatus === 'UNDER_INSPECTION') {
        await tx.equipment.update({ where: { id: before.equipmentId }, data: { currentStatus: 'AVAILABLE' } });
      }
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          actorType: 'USER',
          action: 'EQUIPMENT_RETURNED_TO_SERVICE',
          resourceType: 'BREAKDOWN',
          resourceId: breakdownId,
          requestId,
          reason: input.reason,
          outcome: 'SUCCESS',
          before: breakdownDto(before),
          after: { ...breakdownDto(updated), condition: input.condition },
        },
      });
      if(updated.status==='COMPLETED'||updated.status==='RETURNED_TO_SERVICE'){const recipients=await scopedRecipients(tx,updated.projectId,updated.siteId,{ids:[updated.reportedById],permission:'repairs.read',excludeId:actor.id});await enqueueNotifications(tx,{key:`breakdown:${updated.id}:${updated.status}`,recipients,kind:updated.status==='COMPLETED'?'REPAIR_COMPLETED':'EQUIPMENT_RETURNED_TO_SERVICE',title:'Repair workflow updated',message:'A repair milestone is available for review.',resourceType:'BREAKDOWN',resourceId:updated.id,suggestedAction:'Review repair'});}
      return breakdownDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }
}
