import {authorizeMutation} from '../auth/transaction-authorization.js';
import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import type { ProjectStatus, SiteStatus } from '@prisma/client';
import type { AstrakRepository, EquipmentCreateInput, EquipmentDto, EquipmentListFilters, EquipmentRecord, EquipmentUpdateInput, MeterEventRecord, ProjectCreateInput, ProjectRecord, ProjectUpdateInput, ReadingRecord, SessionRecord, SessionUser, SiteCreateInput, SiteRecord, SiteUpdateInput } from '../auth/repository.js';
import type { HumanRole } from '../auth/policy.js';
import type { Actor } from '../http/types.js';
import { PERMISSION_KEYS, effectivePermissions } from '../auth/policy.js';
import { ApiError, conflict, notFound, forbidden } from '../http/errors.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';
import { enqueueMaintenanceAlert } from '../notifications/outbox.js';
import { businessDate, resolveMaintenanceSchedule, resolveMaintenanceSchedules } from '../maintenance/schedule.js';

const projectFields = { id: true, code: true, name: true, description: true, location: true, startDate: true, expectedEndDate: true, status: true, remarks: true, createdAt: true, updatedAt: true, users: { select: { userId: true, user: { select: { role: true } } } } } as const;
function userRow(user: any): SessionUser {
  return {
    id: user.id, fullName: user.fullName, email: user.email, role: user.role, status: user.status, authMode: user.authMode,
    passwordHash: user.passwordHash, lastLoginAt: user.lastLoginAt, createdAt: user.createdAt, updatedAt: user.updatedAt,
    projectIds: user.projectAccess.map((item: any) => item.projectId),
    siteIds: user.siteAccess.map((item: any) => item.siteId),
    grants: user.grants.map((item: any) => ({ permission: item.permission, granted: item.granted })),
  };
}
function toProject(row: any): ProjectRecord {
  const { users, ...project } = row;
  return { ...project, managerIds: users.filter((item: any) => item.user.role === 'PROJECT_MANAGER').map((item: any) => item.userId) };
}
function toSite(row: any): SiteRecord {
  const { users, ...site } = row;
  return { ...site, supervisorIds: users.filter((item: any) => item.user.role === 'SITE_SUPERVISOR').map((item: any) => item.userId) };
}
function toReading(row: any): ReadingRecord {
  return {
    id: row.id, equipmentId: row.equipmentId, readAt: row.readAt,
    previousAcceptedHours: row.previousAcceptedHours === null ? null : Number(row.previousAcceptedHours),
    submittedHours: Number(row.submittedHours), deltaHours: row.deltaHours === null ? null : Number(row.deltaHours),
    projectId: row.projectId, siteId: row.siteId, submittedById: row.submittedById, verifiedById: row.verifiedById,
    status: row.status, source: row.source, remarks: row.remarks,
    supersedesReadingId: row.supersedesReadingId ?? null,
    correctionReason: row.correctionReason ?? null,
    createdAt: row.createdAt,
  };
}
function toMeterEvent(row: any): MeterEventRecord {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    kind: row.kind,
    occurredAt: row.occurredAt,
    oldMeterValue: Number(row.oldMeterValue),
    newMeterValue: Number(row.newMeterValue),
    reason: row.reason,
    evidenceAttachmentIds: row.evidenceAttachmentIds ?? [],
    recordedById: row.recordedById,
    createdAt: row.createdAt,
  };
}
function isSerializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError
    && (error.code === 'P2034' || error.code === 'P2010' && error.meta?.code === '40001');
}

const equipmentSortFields = new Set(['equipmentCode', 'name', 'currentStatus', 'createdAt', 'updatedAt']);
const currentReservation = (date: Date): Prisma.AllocationWhereInput => ({
  status: { in: ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'] },
  OR: [{ expectedReleaseDate: null }, { expectedReleaseDate: { gte: date } }],
});
const currentSafetyHold: Prisma.WorkOrderWhereInput = {
  safetyHold: true,
  status: { in: ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION'] },
};

function equipmentScopeWhere(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Prisma.EquipmentWhereInput {
  if (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR') return {};
  const conditions: Prisma.EquipmentWhereInput[] = [{ currentProjectId: { in: actor.projectIds } }];
  if (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') {
    conditions.push({ currentSiteId: { in: actor.siteIds } });
  }
  return { AND: conditions };
}

function readingScopeWhere(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Prisma.HourReadingWhereInput {
  if (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR') return {};
  return {
    projectId: { in: actor.projectIds },
    ...(actor.siteIds.length || actor.role === 'SITE_SUPERVISOR' ? { siteId: { in: actor.siteIds } } : {}),
  };
}

function retiredReadingEquipmentWhere(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Prisma.EquipmentWhereInput {
  return {
    currentStatus: 'DECOMMISSIONED',
    ...(actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' ? {} : {
      OR: [equipmentScopeWhere(actor), { readings: { some: readingScopeWhere(actor) } }],
    }),
  };
}

function toJsonInput(value: unknown): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  return value === null || value === undefined ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

function toDateInput(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value : new Date(value);
}

function mapEquipmentUniqueConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target ?? '');
    if (target.includes('serial_number') || target.includes('serialNumber')) {
      throw conflict('DUPLICATE_SERIAL_NUMBER', 'An equipment item with this serial number already exists.');
    }
    if (target.includes('asset_tag') || target.includes('assetTag')) {
      throw conflict('DUPLICATE_ASSET_TAG', 'An equipment item with this asset tag already exists.');
    }
    throw conflict('DUPLICATE_EQUIPMENT_CODE', 'An equipment code already exists.');
  }
  throw error;
}

export function equipmentDto(row: any): EquipmentDto {
  const equipment: EquipmentRecord = {
    id: row.id,
    currentProjectId: row.currentProjectId,
    currentSiteId: row.currentSiteId,
    latestVerifiedHours: row.latestVerifiedHours === null ? null : Number(row.latestVerifiedHours),
    lastMaintenanceHours: row.lastMaintenanceHours === null ? null : Number(row.lastMaintenanceHours),
    maintenanceIntervalHours: Number(row.maintenanceIntervalHours),
    upcomingAtOrBelowHours: row.upcomingAtOrBelowHours,
  };
  const maintenanceSummary = calculateMaintenanceSummary(equipment);
  return {
    id: row.id,
    equipmentCode: row.equipmentCode,
    name: row.name,
    categoryId: row.categoryId ?? null,
    type: row.type ?? null,
    manufacturer: row.manufacturer ?? null,
    make: row.make ?? null,
    model: row.model ?? null,
    serialNumber: row.serialNumber ?? null,
    assetTag: row.assetTag ?? null,
    ownershipType: row.ownershipType ?? null,
    capacity: row.capacity ?? null,
    specifications: row.specifications ?? null,
    acquiredOn: row.acquiredOn ? row.acquiredOn.toISOString().slice(0, 10) : null,
    currentStatus: row.currentStatus,
    currentProjectId: row.currentProjectId,
    currentSiteId: row.currentSiteId,
    latestVerifiedHours: equipment.latestVerifiedHours,
    lastMaintenanceHours: equipment.lastMaintenanceHours,
    nextMaintenanceThreshold: maintenanceSummary.nextThreshold,
    maintenanceIntervalHours: equipment.maintenanceIntervalHours,
    maintenanceSummary,
    responsibleDepartment: row.responsibleDepartment ?? null,
    remarks: row.remarks ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertEquipmentSort(sort: string): void {
  if (!equipmentSortFields.has(sort)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'The request is invalid.', [{ field: 'sort', code: 'INVALID_SORT_FIELD', message: 'Sort is not supported for equipment.' }]);
  }
}

export class PrismaAstrakRepository implements AstrakRepository {
  constructor(private readonly db: PrismaClient) {}

  async findUserByEmail(email: string): Promise<SessionUser | null> {
    const user = await this.db.user.findUnique({ where: { email }, include: { projectAccess: true, siteAccess: true, grants: true } });
    return user ? userRow(user) : null;
  }
  async findUserById(id: string): Promise<SessionUser | null> {
    const user = await this.db.user.findUnique({ where: { id }, include: { projectAccess: true, siteAccess: true, grants: true } });
    return user ? userRow(user) : null;
  }
  async updateLastLogin(userId: string, at: Date): Promise<void> { await this.db.user.update({ where: { id: userId }, data: { lastLoginAt: at } }); }
  async createSession(session: SessionRecord): Promise<void> { await this.db.session.create({ data: session }); }
  async rotateCsrfToken(idHash: string, csrfHash: string): Promise<void> { await this.db.session.update({ where: { idHash }, data: { csrfHash } }); }
  async findSession(idHash: string): Promise<SessionRecord | null> { return this.db.session.findUnique({ where: { idHash } }); }
  async touchSession(idHash: string, lastSeenAt: Date, idleExpiresAt: Date): Promise<boolean> {
    const result = await this.db.session.updateMany({ where: { idHash, revokedAt: null, absoluteExpiresAt: { gt: lastSeenAt }, idleExpiresAt: { gt: lastSeenAt } }, data: { lastSeenAt, idleExpiresAt } });
    return result.count === 1;
  }
  async revokeSession(idHash: string, at: Date): Promise<void> { await this.db.session.updateMany({ where: { idHash, revokedAt: null }, data: { revokedAt: at } }); }

  async listProjects(actor: { role: HumanRole; projectIds: string[] }, page: number, pageSize: number, filters: { q?: string; status?: string } = {}, sort = 'name', order: 'asc' | 'desc' = 'desc') {
    const where: Prisma.ProjectWhereInput = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' ? {} : { id: { in: actor.projectIds } };
    if (filters.q) where.OR = [{ code: { contains: filters.q, mode: 'insensitive' } }, { name: { contains: filters.q, mode: 'insensitive' } }];
    if (filters.status) where.status = filters.status as any;
    const [rows, total] = await this.db.$transaction([
      this.db.project.findMany({ where, select: projectFields, orderBy: { [sort]: order } as Prisma.ProjectOrderByWithRelationInput, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.project.count({ where }),
    ]);
    return { rows: rows.map(toProject), total };
  }
  async findProjectInScope(projectId: string, actor: { role: HumanRole; projectIds: string[] }) {
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && !actor.projectIds.includes(projectId)) return null;
    const row = await this.db.project.findUnique({ where: { id: projectId }, select: projectFields });
    return row ? toProject(row) : null;
  }
  async listSites(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, projectId: string | undefined, page: number, pageSize: number, status?: string, sort = 'name', order: 'asc' | 'desc' = 'desc', q?: string) {
    const where: Prisma.SiteWhereInput = {};
    if (projectId) where.projectId = projectId;
    if (status) where.status = status as any;
    if (q) where.OR = [{ code: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }];
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
      where.AND = [{ projectId: { in: actor.projectIds } }];
      if (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') where.id = { in: actor.siteIds };
    }
    const [rows, total] = await this.db.$transaction([
      this.db.site.findMany({ where, include: { users: { include: { user: { select: { role: true } } } } }, orderBy: { [sort]: order } as Prisma.SiteOrderByWithRelationInput, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.site.count({ where }),
    ]);
    return { rows: rows.map(toSite), total };
  }
  async findEquipmentInScope(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<EquipmentRecord | null> {
    const row = await this.db.equipment.findFirst({ where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] } });
    if (!row) return null;
    const schedule = await resolveMaintenanceSchedule(this.db, row.id, Number(row.maintenanceIntervalHours));
    return { id: row.id, currentProjectId: row.currentProjectId, currentSiteId: row.currentSiteId, latestVerifiedHours: row.latestVerifiedHours === null ? null : Number(row.latestVerifiedHours), lastMaintenanceHours: row.lastMaintenanceHours === null ? null : Number(row.lastMaintenanceHours), maintenanceIntervalHours: schedule.intervalHours, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours, scheduleEffectiveFrom: schedule.effectiveFrom };
  }

  async listEquipment(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number, filters: EquipmentListFilters = {}, sort = 'equipmentCode', order: 'asc' | 'desc' = 'asc') {
    assertEquipmentSort(sort);
    const AND: Prisma.EquipmentWhereInput[] = [filters.readingHistory ? retiredReadingEquipmentWhere(actor) : equipmentScopeWhere(actor)];
    if (filters.equipmentId) AND.push({ id: filters.equipmentId });
    if (filters.q) AND.push({ OR: [{ equipmentCode: { contains: filters.q, mode: 'insensitive' } }, { name: { contains: filters.q, mode: 'insensitive' } }, { model: { contains: filters.q, mode: 'insensitive' } }] });
    if (filters.status) AND.push({ currentStatus: filters.status });
    if (filters.excludeDecommissioned) AND.push({ currentStatus: { not: 'DECOMMISSIONED' } });
    if (filters.type) AND.push({ type: { contains: filters.type, mode: 'insensitive' } });
    if (filters.ownershipType) AND.push({ ownershipType: filters.ownershipType });
    if (filters.categoryId) AND.push({ categoryId: filters.categoryId });
    if (filters.projectId) AND.push({ currentProjectId: filters.projectId });
    if (filters.siteId) AND.push({ currentSiteId: filters.siteId });
    if (filters.availableToday) {
      const date = new Date(`${businessDate()}T00:00:00.000Z`);
      const reservations = await this.db.allocation.findMany({
        where: { ...currentReservation(date), plannedDeploymentDate: { lte: date } },
        select: { equipmentId: true },
        distinct: ['equipmentId'],
      });
      AND.push({
        currentStatus: 'AVAILABLE',
        id: { notIn: reservations.map(row => row.equipmentId) },
        workOrders: { none: currentSafetyHold },
      });
    }
    if (filters.deployedToday) {
      const date = new Date(`${businessDate()}T00:00:00.000Z`);
      const reservations = await this.db.allocation.findMany({
        where: { AND: [currentReservation(date), { plannedDeploymentDate: { lte: date }, status: { in: ['DEPLOYED', 'RELEASE_REQUESTED'] } }] },
        select: { equipmentId: true }, distinct: ['equipmentId'],
      });
      AND.push({
        currentStatus: { notIn: ['UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE'] },
        OR: [{ currentStatus: 'IN_USE' }, { id: { in: reservations.map(row => row.equipmentId) } }],
        workOrders: { none: currentSafetyHold },
      });
    }
    // Note: availableFrom/availableThrough date filtering for availability requires complex
    // join logic and is handled by the dedicated availability endpoint
    const where: Prisma.EquipmentWhereInput = { AND };
    const [rows, total] = await this.db.$transaction([
      this.db.equipment.findMany({ where, orderBy: [{ [sort]: order } as Prisma.EquipmentOrderByWithRelationInput, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.equipment.count({ where }),
    ]);
    const schedules = await resolveMaintenanceSchedules(this.db, rows);
    const resolved = rows.map(row => { const s = schedules.get(row.id)!; return equipmentDto({ ...row, maintenanceIntervalHours: s.intervalHours, upcomingAtOrBelowHours: s.upcomingAtOrBelowHours }); });
    return { rows: resolved, total };
  }

  async findEquipmentDetail(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<EquipmentDto | null> {
    const row = await this.db.equipment.findFirst({ where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] } });
    if (!row) return null;
    const schedule = await resolveMaintenanceSchedule(this.db, row.id, Number(row.maintenanceIntervalHours));
    return equipmentDto({ ...row, maintenanceIntervalHours: schedule.intervalHours, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours });
  }

  async findSiteInScope(siteId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<SiteRecord | null> {
    const where: Prisma.SiteWhereInput = { id: siteId };
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
      if (!actor.projectIds.length) return null;
      where.projectId = { in: actor.projectIds };
      if ((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && !actor.siteIds.includes(siteId)) {
        return null;
      }
    }
    const row = await this.db.site.findFirst({ where, include: { users: { include: { user: { select: { role: true } } } } } });
    return row ? toSite(row) : null;
  }

  async createProject(actor: Actor, input: ProjectCreateInput, requestId: string): Promise<ProjectRecord> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        const project = await tx.project.create({
          data: {
            code: input.code,
            name: input.name,
            description: input.description ?? null,
            location: input.location ?? null,
            startDate: input.startDate ?? null,
            expectedEndDate: input.expectedEndDate ?? null,
            status: (input.status ?? 'PLANNED') as ProjectStatus,
            remarks: input.remarks ?? null,
          },
        });
        if (input.managerIds && input.managerIds.length > 0) {
          await tx.userProject.createMany({
            data: input.managerIds.map((userId: string) => ({ userId, projectId: project.id })),
            skipDuplicates: true,
          });
        }
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'PROJECT_CREATED', resourceType: 'PROJECT', resourceId: project.id,
          requestId, outcome: 'SUCCESS', after: { id: project.id, code: project.code, name: project.name, status: project.status },
        } });
        return project;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return toProject(await this.db.project.findUnique({ where: { id: created.id }, select: projectFields })!);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('DUPLICATE_PROJECT_CODE', 'A project with this code already exists.');
      throw error;
    }
  }

  async updateProject(actor: Actor, projectId: string, input: ProjectUpdateInput, requestId: string): Promise<ProjectRecord> {
    try {
      const updated = await this.db.$transaction(async (tx) => {
        const before = await this.findProjectInScope(projectId, actor);
        if (!before) throw notFound();
        const project = await tx.project.update({
          where: { id: projectId },
          data: {
            ...(input.code === undefined ? {} : { code: input.code }),
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
            ...(input.location === undefined ? {} : { location: input.location }),
            ...(input.startDate === undefined ? {} : { startDate: input.startDate }),
            ...(input.expectedEndDate === undefined ? {} : { expectedEndDate: input.expectedEndDate }),
            ...(input.status === undefined ? {} : { status: input.status as ProjectStatus }),
            ...(input.managerIds === undefined ? {} : {}),
            ...(input.remarks === undefined ? {} : { remarks: input.remarks }),
          },
        });
        if (input.managerIds !== undefined) {
          await tx.userProject.deleteMany({ where: { projectId } });
          await tx.userProject.createMany({
            data: input.managerIds.map((userId) => ({ userId, projectId })),
            skipDuplicates: true,
          });
        }
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'PROJECT_UPDATED', resourceType: 'PROJECT', resourceId: projectId,
          requestId, outcome: 'SUCCESS', before, after: { id: project.id, code: project.code, name: project.name, status: project.status },
        } });
        return project;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return toProject(await this.db.project.findUnique({ where: { id: projectId }, select: projectFields })!);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('DUPLICATE_PROJECT_CODE', 'A project with this code already exists.');
      throw error;
    }
  }

  async createSite(actor: Actor, projectId: string, input: SiteCreateInput, requestId: string): Promise<SiteRecord> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true } });
        if (!project) throw notFound();
        if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && !actor.projectIds.includes(projectId)) throw notFound();
        const site = await tx.site.create({
          data: {
            projectId,
            code: input.code,
            name: input.name,
            location: input.location ?? null,
            status: (input.status ?? 'ACTIVE') as SiteStatus,
          },
        });
        if (input.supervisorIds && input.supervisorIds.length > 0) {
          await tx.userSite.createMany({
            data: input.supervisorIds.map((userId: string) => ({ userId, siteId: site.id })),
            skipDuplicates: true,
          });
        }
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'SITE_CREATED', resourceType: 'SITE', resourceId: site.id,
          requestId, outcome: 'SUCCESS', after: { id: site.id, code: site.code, name: site.name, projectId },
        } });
        return site;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return toSite(await this.db.site.findUnique({ where: { id: created.id }, include: { users: { include: { user: { select: { role: true } } } } } })!);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('DUPLICATE_SITE_CODE', 'A site with this code already exists under this project.');
      throw error;
    }
  }

  async updateSite(actor: Actor, siteId: string, input: SiteUpdateInput, requestId: string): Promise<SiteRecord> {
    try {
      const updated = await this.db.$transaction(async (tx) => {
        const before = await this.findSiteInScope(siteId, actor);
        if (!before) throw notFound();
        const site = await tx.site.update({
          where: { id: siteId },
          data: {
            ...(input.code === undefined ? {} : { code: input.code }),
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.location === undefined ? {} : { location: input.location }),
            ...(input.status === undefined ? {} : { status: input.status as SiteStatus }),
          },
        });
        if (input.supervisorIds !== undefined) {
          await tx.userSite.deleteMany({ where: { siteId } });
          await tx.userSite.createMany({
            data: input.supervisorIds.map((userId: string) => ({ userId, siteId })),
            skipDuplicates: true,
          });
        }
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'SITE_UPDATED', resourceType: 'SITE', resourceId: siteId,
          requestId, outcome: 'SUCCESS', before, after: { id: site.id, code: site.code, name: site.name, status: site.status },
        } });
        return site;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return toSite(await this.db.site.findUnique({ where: { id: siteId }, include: { users: { include: { user: { select: { role: true } } } } } })!);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('DUPLICATE_SITE_CODE', 'A site with this code already exists under this project.');
      throw error;
    }
  }

  private async assertEquipmentLocation(tx: Prisma.TransactionClient, actor: Actor, projectId: string | null | undefined, siteId: string | null | undefined): Promise<void> {
    if (siteId && !projectId) throw new ApiError(400, 'VALIDATION_ERROR', 'The request is invalid.', [{ field: 'currentProjectId', code: 'REQUIRED_FOR_SITE', message: 'A project is required when a site is assigned.' }]);
    if (projectId) {
      const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true } });
      if (!project) throw notFound();
      if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && !actor.projectIds.includes(projectId)) throw notFound();
    }
    if (siteId) {
      const site = await tx.site.findUnique({ where: { id: siteId }, select: { id: true, projectId: true } });
      if (!site || site.projectId !== projectId) throw new ApiError(400, 'VALIDATION_ERROR', 'The request is invalid.', [{ field: 'currentSiteId', code: 'SITE_PROJECT_MISMATCH', message: 'The site must belong to the selected project.' }]);
      if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && !actor.siteIds.includes(siteId)) throw notFound();
    }
  }

  async createEquipment(actor: Actor, input: EquipmentCreateInput, requestId: string): Promise<EquipmentDto> {
    try {
      const row = await this.db.$transaction(async (tx) => {
        await authorizeMutation(tx, actor, 'equipment.create');
        if (input.maintenanceIntervalHours !== undefined && input.maintenanceIntervalHours !== 250 && !actor.permissions.includes('maintenance.configure')) throw forbidden();
        await this.assertEquipmentLocation(tx, actor, input.currentProjectId ?? null, input.currentSiteId ?? null);
        if (input.categoryId && !await tx.equipmentCategory.findFirst({ where: { id: input.categoryId, active: true }, select: { id: true } })) throw notFound();
        const created = await tx.equipment.create({
          data: {
            equipmentCode: input.equipmentCode,
            name: input.name,
            categoryId: input.categoryId ?? null,
            type: input.type ?? null,
            manufacturer: input.manufacturer ?? null,
            make: input.make ?? null,
            model: input.model ?? null,
            serialNumber: input.serialNumber ?? null,
            assetTag: input.assetTag ?? null,
            ownershipType: input.ownershipType ?? null,
            capacity: toJsonInput(input.capacity),
            specifications: toJsonInput(input.specifications),
            acquiredOn: toDateInput(input.acquiredOn),
            currentStatus: input.currentStatus ?? 'AVAILABLE',
            currentProjectId: input.currentProjectId ?? null,
            currentSiteId: input.currentSiteId ?? null,
            maintenanceIntervalHours: input.maintenanceIntervalHours ?? 250,
            responsibleDepartment: input.responsibleDepartment ?? null,
            remarks: input.remarks ?? null,
          },
        });
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'EQUIPMENT_CREATED', resourceType: 'EQUIPMENT', resourceId: created.id,
          requestId, outcome: 'SUCCESS', after: equipmentDto(created),
        } });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return equipmentDto(row);
    } catch (error) {
      mapEquipmentUniqueConflict(error);
    }
  }

  async updateEquipment(actor: Actor, equipmentId: string, input: EquipmentUpdateInput, requestId: string): Promise<EquipmentDto> {
    try {
      const row = await this.db.$transaction(async (tx) => {
        // Serialize against account/scope changes and discard request-time grants.
        await tx.$queryRaw`SELECT id FROM users WHERE id=${actor.id}::uuid FOR UPDATE`;
        const current = await tx.user.findUnique({ where: { id: actor.id }, include: { grants: true, projectAccess: true, siteAccess: true } });
        if (!current || current.status !== 'ACTIVE' || !effectivePermissions(current.role, current.grants).includes('equipment.update')) throw forbidden();
        if (input.maintenanceIntervalHours !== undefined && !effectivePermissions(current.role, current.grants).includes('maintenance.configure')) throw forbidden();
        actor = { id: current.id, role: current.role, status: current.status, permissions: effectivePermissions(current.role,current.grants), projectIds: current.projectAccess.map(p=>p.projectId), siteIds: current.siteAccess.map(s=>s.siteId) };
        const before = await tx.equipment.findFirst({ where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] } });
        if (!before) throw notFound();
        const projectId = input.currentProjectId === undefined ? before.currentProjectId : input.currentProjectId;
        const siteId = input.currentSiteId === undefined ? before.currentSiteId : input.currentSiteId;
        await this.assertEquipmentLocation(tx, actor, projectId, siteId);
        if (input.categoryId && !await tx.equipmentCategory.findFirst({ where: { id: input.categoryId, active: true }, select: { id: true } })) throw notFound();
        const updated = await tx.equipment.update({
          where: { id: equipmentId },
          data: {
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.categoryId === undefined ? {} : { categoryId: input.categoryId }),
            ...(input.type === undefined ? {} : { type: input.type }),
            ...(input.manufacturer === undefined ? {} : { manufacturer: input.manufacturer }),
            ...(input.make === undefined ? {} : { make: input.make }),
            ...(input.model === undefined ? {} : { model: input.model }),
            ...(input.serialNumber === undefined ? {} : { serialNumber: input.serialNumber }),
            ...(input.assetTag === undefined ? {} : { assetTag: input.assetTag }),
            ...(input.ownershipType === undefined ? {} : { ownershipType: input.ownershipType }),
            ...(input.capacity === undefined ? {} : { capacity: toJsonInput(input.capacity) }),
            ...(input.specifications === undefined ? {} : { specifications: toJsonInput(input.specifications) }),
            ...(input.acquiredOn === undefined ? {} : { acquiredOn: toDateInput(input.acquiredOn) }),
            ...(input.currentProjectId === undefined ? {} : { currentProjectId: input.currentProjectId }),
            ...(input.currentSiteId === undefined ? {} : { currentSiteId: input.currentSiteId }),
            ...(input.maintenanceIntervalHours === undefined ? {} : { maintenanceIntervalHours: input.maintenanceIntervalHours }),
            ...(input.responsibleDepartment === undefined ? {} : { responsibleDepartment: input.responsibleDepartment }),
            ...(input.remarks === undefined ? {} : { remarks: input.remarks }),
          },
        });
        await tx.auditEvent.create({ data: {
          actorId: actor.id, actorType: 'USER', action: 'EQUIPMENT_UPDATED', resourceType: 'EQUIPMENT', resourceId: equipmentId,
          requestId, outcome: 'SUCCESS', before: equipmentDto(before), after: equipmentDto(updated),
        } });
        return updated;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return equipmentDto(row);
    } catch (error) {
      if(isSerializationConflict(error))throw conflict('CONFLICT','Authorization or equipment changed; retry with current access.');
      mapEquipmentUniqueConflict(error);
    }
  }

  async listReadings(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number, filters: { status?: string; from?: Date; to?: Date; view?: 'correction-candidates' | 'corrections' } = {}, sort = 'readAt', order: 'asc' | 'desc' = 'desc') {
    const equipment = await this.db.equipment.findFirst({
      where: {
        id: equipmentId,
        ...(actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' ? {} : {
          OR: [equipmentScopeWhere(actor), retiredReadingEquipmentWhere(actor)],
        }),
      },
      select: { id: true },
    });
    if (!equipment) throw notFound();
    const where: Prisma.HourReadingWhereInput = { equipmentId, ...readingScopeWhere(actor) };
    if (filters.status) where.status = filters.status as any;
    if (filters.view === 'correction-candidates') where.AND = [{ status: { in: ['SUBMITTED', 'VERIFIED'] } }];
    if (filters.view === 'corrections') where.supersedesReadingId = { not: null };
    if (filters.from || filters.to) where.readAt = { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) };
    const [rows, total] = await this.db.$transaction([
      this.db.hourReading.findMany({ where, orderBy: [{ [sort]: order }, { id: order }] as Prisma.HourReadingOrderByWithRelationInput[], skip: (page - 1) * pageSize, take: pageSize }),
      this.db.hourReading.count({ where }),
    ]);
    return { rows: rows.map(toReading), total };
  }
  async createReading(input: { equipmentId: string; readAt: Date; submittedHours: number; projectId: string | null; siteId: string | null; submittedById: string; source: ReadingRecord['source']; remarks: string | null; idempotencyKey: string; requestId: string }): Promise<ReadingRecord> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        const currentActor: Actor={id:input.submittedById,role:'MANAGEMENT',status:'ACTIVE',permissions:[],projectIds:[],siteIds:[]};
        await authorizeMutation(tx,currentActor,'readings.submit');
        if(currentActor.role!=='ADMINISTRATOR'&&currentActor.role!=='PROJECT_DIRECTOR'&&(!input.projectId||!currentActor.projectIds.includes(input.projectId)||(currentActor.role==='SITE_SUPERVISOR'||currentActor.siteIds.length>0)&&(!input.siteId||!currentActor.siteIds.includes(input.siteId))))throw notFound();
        if(input.siteId&&(!input.projectId||!await tx.site.findFirst({where:{id:input.siteId,projectId:input.projectId}})))throw notFound();
        const equipment = await tx.equipment.findFirst({ where: { AND: [{id: input.equipmentId},equipmentScopeWhere(currentActor)] } });
        if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
        if (equipment.currentStatus === 'DECOMMISSIONED') throw conflict('EQUIPMENT_DECOMMISSIONED', 'New readings require active equipment.');
        const latest = await tx.hourReading.findFirst({ where: { equipmentId: input.equipmentId, status: 'VERIFIED' }, orderBy: { readAt: 'desc' } });
        if (equipment.latestVerifiedHours !== null && new Prisma.Decimal(input.submittedHours).lessThan(equipment.latestVerifiedHours)) throw new ApiError(422, 'INVALID_READING', 'Submitted hours cannot be below the latest verified reading.');
        if (latest && input.readAt < latest.readAt) throw new ApiError(422, 'INVALID_READING', 'Reading timestamp cannot precede the latest verified reading.');
        const { requestId, ...readingInput } = input;
        const created = await tx.hourReading.create({ data: { ...readingInput, submittedHours: new Prisma.Decimal(input.submittedHours) } });
        await tx.auditEvent.create({ data: {
          actorId: input.submittedById, actorType: 'USER', action: 'OPERATING_HOURS_READING_SUBMITTED',
          resourceType: 'HOUR_READING', resourceId: created.id, requestId,
          reason: input.remarks, outcome: 'SUCCESS',
          after: { status: 'SUBMITTED', equipmentId: input.equipmentId, submittedHours: input.submittedHours, projectId: input.projectId, siteId: input.siteId, source: input.source },
        } });
        return created;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return toReading(created);
    } catch (error) {
      if ((error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') || isSerializationConflict(error)) {
        const original = await this.db.hourReading.findUnique({ where: { equipmentId_source_idempotencyKey: { equipmentId: input.equipmentId, source: input.source, idempotencyKey: input.idempotencyKey } } });
        if (original) return toReading(original);
        if (isSerializationConflict(error)) throw new ApiError(409, 'CONFLICT', 'A concurrent reading update occurred; reload and retry.');
        throw new ApiError(409, 'CONFLICT', 'A reading with this idempotency key already exists.');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') throw new ApiError(404, 'NOT_FOUND', 'The referenced equipment or project/site was not found.');
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') throw new ApiError(409, 'CONFLICT', 'A concurrent reading update occurred; reload and retry.');
      throw error;
    }
  }
  async findReadingInScope(id: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }) {
    const row = await this.db.hourReading.findUnique({ where: { id } });
    if (!row) return null;
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
      if (row.projectId && !actor.projectIds.includes(row.projectId)) return null;
      if ((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && row.siteId && !actor.siteIds.includes(row.siteId)) return null;
    }
    return toReading(row);
  }
  async verifyReading(id: string, verifierId: string, decision: 'VERIFY' | 'REJECT', actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, reason: string | null, requestId: string) {
    try {
      return await this.db.$transaction(async (tx) => {
        const currentActor: Actor={id:verifierId,...actor,status:'ACTIVE',permissions:[]};
        await authorizeMutation(tx,currentActor,'readings.verify',['MAINTENANCE_ENGINEER']);
        actor=currentActor;
        const rows = await tx.$queryRaw<any[]>`SELECT id, equipment_id AS "equipmentId", read_at AS "readAt", previous_accepted_hours AS "previousAcceptedHours", submitted_hours AS "submittedHours", delta_hours AS "deltaHours", project_id AS "projectId", site_id AS "siteId", submitted_by_id AS "submittedById", verified_by_id AS "verifiedById", status, source, remarks, created_at AS "createdAt" FROM hour_readings WHERE id = ${id}::uuid FOR UPDATE`;
        const row = rows[0];
        if (!row) throw new ApiError(404, 'NOT_FOUND', 'The requested reading was not found.');
        if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
          if (row.projectId && !actor.projectIds.includes(row.projectId)) throw new ApiError(404, 'NOT_FOUND', 'The requested reading was not found.');
          if ((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && row.siteId && !actor.siteIds.includes(row.siteId)) throw new ApiError(404, 'NOT_FOUND', 'The requested reading was not found.');
        }
        if (row.submittedById === verifierId) throw new ApiError(403, 'FORBIDDEN', 'A user cannot verify their own operating-hour submission.');
        if (row.status !== 'SUBMITTED') throw new ApiError(409, 'INVALID_TRANSITION', 'Only submitted readings can be verified.');
        let delta: Prisma.Decimal | null = null;
        if (decision === 'VERIFY') {
          const equipment = await tx.equipment.findUnique({ where: { id: row.equipmentId } });
          if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The equipment was not found.');
          const lastReading = await tx.hourReading.findFirst({ where: { equipmentId: row.equipmentId, status: 'VERIFIED' }, orderBy: { readAt: 'desc' } });
          const previous = equipment.latestVerifiedHours;
          if (previous !== null && new Prisma.Decimal(row.submittedHours).lessThan(previous)) throw new ApiError(409, 'CONFLICT', 'Reading is below the latest verified operating hours.');
          if (lastReading && row.readAt < lastReading.readAt) throw new ApiError(409, 'CONFLICT', 'Reading timestamp precedes the latest verified reading.');
          delta = previous === null ? null : new Prisma.Decimal(row.submittedHours).minus(previous);
          await tx.equipment.update({ where: { id: row.equipmentId }, data: { latestVerifiedHours: new Prisma.Decimal(row.submittedHours) } });
          await enqueueMaintenanceAlert(tx,{...equipment,latestVerifiedHours:new Prisma.Decimal(row.submittedHours)});
        }
        const updated = await tx.hourReading.update({ where: { id }, data: { status: decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED', verifiedById: verifierId, deltaHours: delta } });
        await tx.auditEvent.create({ data: {
          actorId: verifierId, actorType: 'USER', action: decision === 'VERIFY' ? 'OPERATING_HOURS_READING_VERIFIED' : 'OPERATING_HOURS_READING_REJECTED',
          resourceType: 'HOUR_READING', resourceId: id, requestId, reason, outcome: 'SUCCESS',
          before: { status: 'SUBMITTED', submittedHours: Number(row.submittedHours) },
          after: { status: updated.status, verifiedById: verifierId, submittedHours: Number(updated.submittedHours), deltaHours: updated.deltaHours === null ? null : Number(updated.deltaHours) },
        } });
        return toReading(updated);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isSerializationConflict(error)) throw new ApiError(409, 'CONFLICT', 'The reading changed concurrently; reload and retry.');
      throw error;
    }
  }

  async correctReading(id: string, actor: Actor, input: { correctedHours: number; reason: string; readAt?: Date }, requestId: string): Promise<ReadingRecord> {
    try {
      return await this.db.$transaction(async (tx) => {
        await authorizeMutation(tx,actor,'readings.correct');
        const rows = await tx.$queryRaw<any[]>`SELECT id, equipment_id AS "equipmentId", read_at AS "readAt", previous_accepted_hours AS "previousAcceptedHours", submitted_hours AS "submittedHours", delta_hours AS "deltaHours", project_id AS "projectId", site_id AS "siteId", submitted_by_id AS "submittedById", verified_by_id AS "verifiedById", status, source, remarks, supersedes_reading_id AS "supersedesReadingId", correction_reason AS "correctionReason", created_at AS "createdAt" FROM hour_readings WHERE id = ${id}::uuid FOR UPDATE`;
        const original = rows[0];
        if (!original) throw new ApiError(404, 'NOT_FOUND', 'The requested reading was not found.');
        if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
          if (original.projectId && !actor.projectIds.includes(original.projectId)) throw new ApiError(404, 'NOT_FOUND', 'The requested reading was not found.');
          if ((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && original.siteId && !actor.siteIds.includes(original.siteId)) throw new ApiError(404, 'NOT_FOUND', 'The requested reading was not found.');
        }
        const equipment = await tx.equipment.findUniqueOrThrow({ where: { id: original.equipmentId }, select: { currentStatus: true } });
        if (equipment.currentStatus === 'DECOMMISSIONED') throw conflict('EQUIPMENT_DECOMMISSIONED', 'Corrections require active equipment.');
        if (!['SUBMITTED', 'VERIFIED'].includes(original.status)) {
          throw new ApiError(409, 'INVALID_TRANSITION', 'Only submitted or verified readings can be corrected.');
        }
        const effectiveReadAt = input.readAt ?? original.readAt;
        const priorVerified = await tx.hourReading.findFirst({
          where: { equipmentId: original.equipmentId, status: 'VERIFIED', id: { not: id }, readAt: { lte: effectiveReadAt } },
          orderBy: { readAt: 'desc' },
        });
        if (priorVerified && new Prisma.Decimal(input.correctedHours).lessThan(priorVerified.submittedHours)) {
          throw new ApiError(422, 'INVALID_READING', 'Corrected hours cannot be below an earlier verified reading.');
        }

        await tx.hourReading.update({ where: { id }, data: { status: 'SUPERSEDED' } });
        if (original.status === 'VERIFIED') {
          const remainingLatest = await tx.hourReading.findFirst({
            where: { equipmentId: original.equipmentId, status: 'VERIFIED' },
            orderBy: { readAt: 'desc' },
          });
          await tx.equipment.update({
            where: { id: original.equipmentId },
            data: { latestVerifiedHours: remainingLatest ? remainingLatest.submittedHours : null },
          });
        }

        const correction = await tx.hourReading.create({
          data: {
            equipmentId: original.equipmentId,
            readAt: effectiveReadAt,
            previousAcceptedHours: original.previousAcceptedHours,
            submittedHours: new Prisma.Decimal(input.correctedHours),
            deltaHours: null,
            projectId: original.projectId,
            siteId: original.siteId,
            submittedById: actor.id,
            verifiedById: null,
            status: 'SUBMITTED',
            source: original.source,
            remarks: original.remarks,
            idempotencyKey: `correction:${original.id}:${randomUUID()}`.slice(0, 120),
            supersedesReadingId: original.id,
            correctionReason: input.reason,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId: actor.id,
            actorType: 'USER',
            action: 'OPERATING_HOURS_READING_CORRECTED',
            resourceType: 'HOUR_READING',
            resourceId: correction.id,
            requestId,
            reason: input.reason,
            outcome: 'SUCCESS',
            before: { originalReadingId: original.id, status: original.status, submittedHours: Number(original.submittedHours) },
            after: { correctionReadingId: correction.id, supersedesReadingId: original.id, status: 'SUBMITTED', submittedHours: input.correctedHours },
          },
        });
        return toReading(correction);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isSerializationConflict(error)) throw new ApiError(409, 'CONFLICT', 'The reading changed concurrently; reload and retry.');
      throw error;
    }
  }

  async recordMeterEvent(
    equipmentId: string,
    actor: Actor,
    input: { kind: 'RESET' | 'REPLACEMENT'; occurredAt: Date; oldMeterValue: number; newMeterValue: number; reason: string; evidenceAttachmentIds?: string[] },
    requestId: string,
  ): Promise<MeterEventRecord> {
    try {
      return await this.db.$transaction(async (tx) => {
        await authorizeMutation(tx,actor,'readings.correct');
        const equipment = await tx.equipment.findFirst({ where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] } });
        if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested equipment was not found.');

        if (equipment.currentStatus === 'DECOMMISSIONED') throw conflict('EQUIPMENT_DECOMMISSIONED', 'Meter events require active equipment.');
        const evidenceIds = [...new Set(input.evidenceAttachmentIds ?? [])];
        if (evidenceIds.length) {
          if (!actor.permissions.includes('attachments.read')) throw forbidden();
          const available = await tx.attachment.count({ where: {
            id: { in: evidenceIds }, ownerType: 'EQUIPMENT', ownerId: equipmentId, deletedAt: null, scanStatus: 'CLEAN',
          } });
          if (available !== evidenceIds.length) throw notFound();
        }
        const created = await tx.meterEvent.create({
          data: {
            equipmentId,
            kind: input.kind,
            occurredAt: input.occurredAt,
            oldMeterValue: new Prisma.Decimal(input.oldMeterValue),
            newMeterValue: new Prisma.Decimal(input.newMeterValue),
            reason: input.reason,
            evidenceAttachmentIds: evidenceIds,
            recordedById: actor.id,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId: actor.id,
            actorType: 'USER',
            action: 'METER_EVENT_RECORDED',
            resourceType: 'METER_EVENT',
            resourceId: created.id,
            requestId,
            reason: input.reason,
            outcome: 'SUCCESS',
            after: {
              equipmentId,
              kind: input.kind,
              occurredAt: input.occurredAt.toISOString(),
              oldMeterValue: input.oldMeterValue,
              newMeterValue: input.newMeterValue,
              latestVerifiedHoursPreserved: equipment.latestVerifiedHours === null ? null : Number(equipment.latestVerifiedHours),
              lastMaintenanceHoursPreserved: equipment.lastMaintenanceHours === null ? null : Number(equipment.lastMaintenanceHours),
            },
          },
        });
        return toMeterEvent(created);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isSerializationConflict(error)) throw new ApiError(409, 'CONFLICT', 'Concurrent update detected; reload and retry.');
      throw error;
    }
  }

  async getDashboard(actor: Actor): Promise<any> {
    const scope = equipmentScopeWhere(actor);
    const todayText = businessDate();
    const today = new Date(`${todayText}T00:00:00.000Z`);
    const [rows, pendingAllocations] = await Promise.all([
      this.db.equipment.findMany({
        where: scope,
        select: {
          id: true, equipmentCode: true, name: true, currentStatus: true, currentProjectId: true,
          currentSiteId: true, latestVerifiedHours: true, lastMaintenanceHours: true, maintenanceIntervalHours: true,
        },
      }),
      this.db.allocation.count({ where: { status: { in: ['SUBMITTED','UNDER_REVIEW'] }, ...(actor.role === 'ADMINISTRATOR' ? {} : { projectId: { in: actor.projectIds }, ...(actor.role==='SITE_SUPERVISOR'?{siteId:{in:actor.siteIds}}:actor.siteIds.length ? { OR: [{ siteId: null }, { siteId: { in: actor.siteIds } }] } : {}) }) } }),
    ]);
    const equipmentId = { in: rows.map((row) => row.id) };
    const [reservations, holds, schedules] = await Promise.all([
      this.db.allocation.findMany({
        where: { ...currentReservation(today), equipmentId },
        select: { equipmentId: true, status: true, plannedDeploymentDate: true },
      }),
      this.db.workOrder.findMany({ where: { ...currentSafetyHold, equipmentId }, select: { equipmentId: true }, distinct: ['equipmentId'] }),
      resolveMaintenanceSchedules(this.db, rows, todayText),
    ]);
    const totalEquipment = rows.length;
    const heldIds = new Set(holds.map(h => h.equipmentId));
    const reservationsByAsset = new Map<string, typeof reservations>();
    for (const reservation of reservations) {
      const existing = reservationsByAsset.get(reservation.equipmentId);
      if (existing) existing.push(reservation);
      else reservationsByAsset.set(reservation.equipmentId, [reservation]);
    }
    const fleet = { available: 0, allocated: 0, deployed: 0, maintenance: 0, unavailable: 0, futureReserved: 0 };
    for (const row of rows) {
      const relevant = reservationsByAsset.get(row.id) ?? [];
      const active = relevant.filter(r => r.plannedDeploymentDate <= today);
      if (relevant.some(r => r.plannedDeploymentDate > today)) fleet.futureReserved++;
      if (heldIds.has(row.id) || ['UNDER_INSPECTION','UNDER_REPAIR','UNDER_PREVENTIVE_MAINTENANCE'].includes(row.currentStatus)) fleet.maintenance++;
      else if (row.currentStatus === 'IN_USE' || active.some(r => ['DEPLOYED','RELEASE_REQUESTED'].includes(r.status))) fleet.deployed++;
      else if (active.length || ['ALLOCATED','IN_TRANSPORT','AWAITING_DEPLOYMENT'].includes(row.currentStatus)) fleet.allocated++;
      else if (row.currentStatus === 'AVAILABLE') fleet.available++;
      else fleet.unavailable++;
    }
    const statusBreakdown: Record<string, number> = {};
    let dueCount = 0;
    let overdueCount = 0;
    let upcomingCount = 0;
    const actionableAlerts: any[] = [];

    for (const row of rows) {
      const status = row.currentStatus;
      statusBreakdown[status] = (statusBreakdown[status] || 0) + 1;

      const schedule = schedules.get(row.id)!;

      const summary = calculateMaintenanceSummary({
        id: row.id,
        currentProjectId: row.currentProjectId,
        currentSiteId: row.currentSiteId,
        latestVerifiedHours: row.latestVerifiedHours === null ? null : Number(row.latestVerifiedHours),
        lastMaintenanceHours: row.lastMaintenanceHours === null ? null : Number(row.lastMaintenanceHours),
        maintenanceIntervalHours: schedule.intervalHours,
        upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours,
      });

      if (summary.alertLevel === 'OVERDUE') {
        overdueCount++;
        actionableAlerts.push({
          id: `alert-${row.id}`,
          equipmentCode: row.equipmentCode,
          text: `Equipment ${row.equipmentCode} (${row.name}) has exceeded its maintenance threshold (verified: ${summary.currentVerifiedHours}h, due at: ${summary.nextThreshold}h).`,
          severity: 'HIGH',
        });
      } else if (summary.alertLevel === 'DUE') {
        dueCount++;
        actionableAlerts.push({
          id: `alert-${row.id}`,
          equipmentCode: row.equipmentCode,
          text: `Equipment ${row.equipmentCode} (${row.name}) is due for maintenance (verified: ${summary.currentVerifiedHours}h).`,
          severity: 'HIGH',
        });
      } else if (summary.alertLevel === 'UPCOMING') {
        upcomingCount++;
        actionableAlerts.push({
          id: `alert-${row.id}`,
          equipmentCode: row.equipmentCode,
          text: `Equipment ${row.equipmentCode} (${row.name}) has ${summary.hoursUntilNextMaintenance}h remaining before maintenance threshold.`,
          severity: 'MEDIUM',
        });
      }
    }

    const deployedCount = fleet.deployed;
    const availableCount = fleet.available;
    const totalPmAlerts = dueCount + overdueCount;

    let title = 'Fleet-Wide Equipment & Deployment Dashboard';
    if (actor.role === 'ADMINISTRATOR') title = 'Super Administrator System Health & Access Dashboard';
    else if (actor.role === 'PROJECT_MANAGER') title = 'Project Equipment Allocation & Utilization Dashboard';
    else if (actor.role === 'SITE_SUPERVISOR') title = 'Site Operations & Daily Equipment Register';
    else if (actor.role === 'MAINTENANCE_ENGINEER') title = 'Preventive Maintenance & Repair Management Dashboard';
    else if (actor.role === 'MANAGEMENT') title = 'Senior Management Fleet Utilization & Strategic Overview';

    const kpis = [
      { id: 'fleet-total', title: 'Total Equipment Fleet', value: totalEquipment, subtext: `${deployedCount} deployed, ${availableCount} available`, trend: 'Live DB' },
      { id: 'deployed-active', title: 'Currently Deployed', value: deployedCount, subtext: 'In use across active sites', trend: totalEquipment > 0 ? `${Math.round((deployedCount / totalEquipment) * 100)}% fleet deployed` : '0%' },
      { id: 'available-pool', title: 'Available Now', value: availableCount, subtext: 'No current reservation or safety hold', trend: `${availableCount} unit ready` },
      { id: 'pm-alerts', title: '250h Preventive Maintenance', value: totalPmAlerts, subtext: `${overdueCount} overdue, ${dueCount} due, ${upcomingCount} upcoming`, trend: totalPmAlerts > 0 ? 'Immediate action required' : 'All clear' },
      { id: 'idle-fleet', title: 'Assets Marked Idle', value: statusBreakdown.IDLE ?? 0, subtext: 'Current fleet status' },
      ...(actor.permissions.includes('allocations.read') ? [{ id: 'pending-allocations', title: 'Pending Allocations', value: pendingAllocations, subtext: 'Submitted or under review' }] : []),
    ];

    const result: any = {
      role: actor.role,
      title,
      kpis,
      statusBreakdown,
      actionableAlerts,
      allocationSummary: { ...fleet, totalEquipment, pendingAllocations, idle: null, idleUnavailableReason: 'Verified idle interval evidence is not available.', evaluatedOn: todayText, timezone: 'Asia/Kolkata' },
    };

    return result;
  }

  async transitionEquipmentStatus(actor: Actor, equipmentId: string, input: { toStatus: string; reason: string; expectedVersion: number }, requestId: string): Promise<EquipmentDto> {
    try {
      const result = await this.db.$transaction(async (tx) => {
        await authorizeMutation(tx,actor,'equipment.update');
        const equipment = await tx.equipment.findFirst({
          where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] },
        });
        if (!equipment) throw notFound();

        if (equipment.updatedAt.getTime() !== input.expectedVersion) {
          throw new ApiError(409, 'STALE_VERSION', 'Equipment changed. Reload it before updating the status.');
        }

        if (equipment.currentStatus !== input.toStatus && !this.isValidStatusTransition(equipment.currentStatus, input.toStatus)) {
          throw new ApiError(409, 'INVALID_TRANSITION', `Cannot transition from ${equipment.currentStatus} to ${input.toStatus}.`);
        }

        // Check for blocking conditions when transitioning
        const hasActiveAllocation = await tx.allocation.findFirst({
          where: {
            equipmentId,
            status: { in: ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'] },
            OR: [{ expectedReleaseDate: null }, { expectedReleaseDate: { gte: new Date() } }],
          },
        });

        // Check for any active work orders (maintenance holds)
        const activeWorkOrderCount = await tx.workOrder.count({
          where: {
            equipmentId,
            status: { in: ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION'] },
          },
        });
        const hasSafetyHold = activeWorkOrderCount > 0;

        // Equipment with active allocations cannot be transitioned to most statuses
        const isInAllocationLifecycle = hasActiveAllocation !== null;

        if (input.toStatus === 'AVAILABLE') {
          // Can only return to AVAILABLE if no active allocations or maintenance holds
          if (isInAllocationLifecycle || hasSafetyHold) {
            throw new ApiError(409, 'UNAVAILABLE_FOR_STATUS_CHANGE', 'Equipment has active allocations or maintenance holds.');
          }
        }

        // Equipment in IN_USE/DEPLOYED must go through proper allocation lifecycle to change status
        if (['IN_USE', 'DEPLOYED', 'DISPATCHED', 'RELEASE_REQUESTED'].includes(equipment.currentStatus)) {
          throw new ApiError(409, 'LIFECYCLE_REQUIRED', 'Equipment is in an active allocation lifecycle. Use allocation endpoints.');
        }

        const changed = await tx.equipment.updateMany({
          where: { id: equipmentId, updatedAt: equipment.updatedAt },
          data: { currentStatus: input.toStatus, updatedAt: new Date(Math.max(Date.now(), input.expectedVersion + 1)) },
        });
        if (changed.count !== 1) throw new ApiError(409, 'STALE_VERSION', 'Equipment changed. Reload it before updating the status.');
        const updated = await tx.equipment.findUniqueOrThrow({ where: { id: equipmentId } });

        await tx.auditEvent.create({
          data: {
            actorId: actor.id,
            actorType: 'USER',
            action: 'EQUIPMENT_STATUS_TRANSITION',
            resourceType: 'equipment',
            resourceId: equipmentId,
            reason: input.reason,
            outcome: 'SUCCESS',
            before: { currentStatus: equipment.currentStatus },
            after: { currentStatus: input.toStatus },
            requestId,
            metadata: { toStatus: input.toStatus, fromStatus: equipment.currentStatus },
          },
        });

        return updated;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

      return equipmentDto(result);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw error;
    }
  }

  private isValidStatusTransition(from: string, to: string): boolean {
    const validTransitions: Record<string, string[]> = {
      'AVAILABLE': ['ALLOCATED', 'IN_USE', 'IDLE', 'DECOMMISSIONED', 'UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE'],
      'ALLOCATED': ['IN_USE', 'IDLE', 'AVAILABLE', 'DECOMMISSIONED', 'UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE'],
      'IN_USE': ['IDLE', 'AVAILABLE', 'DECOMMISSIONED', 'UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE'],
      'IDLE': ['AVAILABLE', 'IN_USE', 'ALLOCATED', 'DECOMMISSIONED', 'UNDER_INSPECTION', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE'],
      'UNDER_INSPECTION': ['AVAILABLE', 'IDLE', 'DECOMMISSIONED'],
      'UNDER_REPAIR': ['AVAILABLE', 'IDLE', 'DECOMMISSIONED'],
      'UNDER_PREVENTIVE_MAINTENANCE': ['AVAILABLE', 'IDLE'],
      'IN_TRANSPORT': ['IN_USE', 'AVAILABLE', 'IDLE'],
      'AWAITING_DEPLOYMENT': ['DISPATCHED', 'CANCELLED', 'DECOMMISSIONED'],
      'DECOMMISSIONED': ['DECOMMISSIONED'], // No transitions out of decommissioned
    };

    if (from === to) return true;
    const allowed = validTransitions[from] || [];
    return allowed.includes(to);
  }

  async decommissionEquipment(actor: Actor, equipmentId: string, input: { effectiveAt: Date; reason: string; confirmationCode: string }, requestId: string): Promise<EquipmentDto> {
    try {
      const result = await this.db.$transaction(async (tx) => {
        await authorizeMutation(tx,actor,'equipment.decommission');
        const equipment = await tx.equipment.findFirst({
          where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] },
        });
        if (!equipment) throw notFound();

        // Check for active allocations
        const activeAllocations = await tx.allocation.findMany({
          where: {
            equipmentId,
            status: { in: ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'] },
            OR: [{ expectedReleaseDate: null }, { expectedReleaseDate: { gte: new Date() } }],
          },
        });

        if (activeAllocations.length > 0) {
          throw new ApiError(409, 'ACTIVE_ALLOCATIONS', 'Cannot decommission equipment with active allocations.');
        }

        // Check for active work orders
        const activeWorkOrders = await tx.workOrder.count({
          where: {
            equipmentId,
            status: { in: ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION'] },
          },
        });

        if (activeWorkOrders > 0) {
          throw new ApiError(409, 'ACTIVE_WORK_ORDERS', 'Cannot decommission equipment with active work orders.');
        }

        const updated = await tx.equipment.update({
          where: { id: equipmentId },
          data: {
            currentStatus: 'DECOMMISSIONED',
            currentProjectId: null,
            currentSiteId: null,
            remarks: input.reason,
          },
        });

        await tx.auditEvent.create({
          data: {
            actorId: actor.id,
            actorType: 'USER',
            action: 'EQUIPMENT_DECOMMISSIONED',
            resourceType: 'equipment',
            resourceId: equipmentId,
            reason: input.reason,
            outcome: 'SUCCESS',
            after: { currentStatus: 'DECOMMISSIONED' },
            requestId,
            metadata: {
              effectiveAt: input.effectiveAt.toISOString(),
              confirmationCode: input.confirmationCode,
            },
          },
        });

        return updated;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

      return equipmentDto(result);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw error;
    }
  }

  async getEquipmentAvailability(actor: Actor, equipmentId: string, from: Date, through: Date): Promise<{
    eligible: boolean;
    confirmedAvailability: boolean;
    expectedAvailability: boolean;
    blockingReasons: string[];
    commitments: { id: string; equipmentId: string; projectId: string | null; siteId: string | null; status: string; plannedDeploymentDate: Date; expectedReleaseDate: Date | null }[];
  }> {
    const equipment = await this.db.equipment.findFirst({
      where: { AND: [equipmentScopeWhere(actor), { id: equipmentId }] },
    });
    if (!equipment) throw notFound();

    const commitments = await this.db.allocation.findMany({
      where: {
        equipmentId,
        plannedDeploymentDate: { lte: through },
        OR: [
          { status: { in: ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'] }, OR: [{ expectedReleaseDate: null }, { expectedReleaseDate: { gte: from } }] },
          { status: 'RELEASED', actualReleaseDate: { gte: from } },
        ],
      },
      orderBy: { plannedDeploymentDate: 'asc' },
    });

    const holds = await this.db.workOrder.count({
      where: {
        equipmentId,
        safetyHold: true,
        status: { in: ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_VERIFICATION'] },
      },
    });

    const blockedStatus = !['AVAILABLE', 'IDLE'].includes(equipment.currentStatus);
    const eligible = !blockedStatus && !holds && commitments.length === 0;

    const visibleCommitments = commitments.filter(c =>
      actor.role === 'ADMINISTRATOR' ||
      actor.projectIds.includes(c.projectId) ||
      (actor.role === 'SITE_SUPERVISOR' && (!c.siteId || actor.siteIds.includes(c.siteId)))
    );

    return {
      eligible,
      confirmedAvailability: eligible,
      expectedAvailability: eligible,
      blockingReasons: [
        ...(blockedStatus ? ['Equipment is not currently available.'] : []),
       ...(holds ? ['Equipment has a safety hold.'] : []),
        ...(commitments.length ? ['Equipment is reserved during the requested period.'] : []),
      ],
      commitments: visibleCommitments.map(c => ({
        id: c.id,
        equipmentId: c.equipmentId,
        projectId: c.projectId,
        siteId: c.siteId,
        status: c.status,
        plannedDeploymentDate: c.plannedDeploymentDate,
        expectedReleaseDate: c.expectedReleaseDate,
      })),
    };
  }
}
