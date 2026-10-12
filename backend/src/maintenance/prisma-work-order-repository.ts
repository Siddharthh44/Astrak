import { Prisma, PrismaClient, type MaintenanceType, type WorkOrderStatus } from '@prisma/client';
import type { Actor } from '../http/types.js';
import { ApiError } from '../http/errors.js';
import type { WorkOrderListFilters, WorkOrderPage, WorkOrderRepository } from './repository.js';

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
      return workOrderDto(created);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async update(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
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
      const workOrder = await this.locked(tx, actor, workOrderId);
      if (!editableStatuses.includes(workOrder.status)) throw new ApiError(409, 'INVALID_TRANSITION', 'Tasks can only be edited before work order completion.');
      const task = await tx.workOrderTask.create({ data: { workOrderId, description: input.description, status: input.status ?? 'PENDING' } });
      await this.audit(tx, actor.id, 'WORK_ORDER_TASK_CREATED', task.id, requestId, { after: taskDto(task), resourceType: 'WORK_ORDER_TASK' });
      return taskDto(task);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async updateTask(actor: Actor, workOrderId: string, taskId: string, input: Record<string, any>, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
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
      const nextMaintenanceThreshold = hours.plus(equipment.maintenanceIntervalHours);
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
      return workOrderDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async verify(actor: Actor, workOrderId: string, decision: 'VERIFY' | 'REJECT', reason: string | null, requestId: string) {
    return this.run(() => this.db.$transaction(async (tx) => {
      const before = await this.locked(tx, actor, workOrderId);
      if (before.status !== 'AWAITING_VERIFICATION') throw new ApiError(409, 'INVALID_TRANSITION', 'Only a work order awaiting verification can be verified.');
      const equipmentRows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM equipment WHERE id = ${before.equipmentId}::uuid FOR UPDATE`;
      if (!equipmentRows[0]) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      const equipment = await tx.equipment.findUnique({ where: { id: before.equipmentId } });
      if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
      if (decision === 'VERIFY' && (before.maintenanceHours === null || equipment.latestVerifiedHours === null || before.maintenanceHours.greaterThan(equipment.latestVerifiedHours))) {
        throw new ApiError(409, 'CONFLICT', 'The work order completion is not backed by verified operating hours.');
      }
      if (decision === 'VERIFY') {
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
      return workOrderDto(updated);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }
}
