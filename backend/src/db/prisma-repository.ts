import { Prisma, PrismaClient } from '@prisma/client';
import type { AstrakRepository, EquipmentRecord, ProjectRecord, ReadingRecord, SessionRecord, SessionUser, SiteRecord } from '../auth/repository.js';
import type { HumanRole } from '../auth/policy.js';
import { ApiError } from '../http/errors.js';

const projectFields = { id: true, code: true, name: true, description: true, location: true, startDate: true, expectedEndDate: true, status: true, remarks: true, createdAt: true, updatedAt: true, users: { select: { userId: true, user: { select: { role: true } } } } } as const;
function userRow(user: any): SessionUser {
  return {
    id: user.id, fullName: user.fullName, email: user.email, role: user.role, status: user.status,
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
    status: row.status, source: row.source, remarks: row.remarks, createdAt: row.createdAt,
  };
}
function isSerializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError
    && (error.code === 'P2034' || error.code === 'P2010' && error.meta?.code === '40001');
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
  async listSites(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, projectId: string | undefined, page: number, pageSize: number, status?: string, sort = 'name', order: 'asc' | 'desc' = 'desc') {
    const where: Prisma.SiteWhereInput = {};
    if (projectId) where.projectId = projectId;
    if (status) where.status = status as any;
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
      where.projectId = { in: actor.projectIds };
      if (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') where.id = { in: actor.siteIds };
    }
    const [rows, total] = await this.db.$transaction([
      this.db.site.findMany({ where, include: { users: { include: { user: { select: { role: true } } } } }, orderBy: { [sort]: order } as Prisma.SiteOrderByWithRelationInput, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.site.count({ where }),
    ]);
    return { rows: rows.map(toSite), total };
  }
  async findEquipmentInScope(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }): Promise<EquipmentRecord | null> {
    const row = await this.db.equipment.findUnique({ where: { id: equipmentId } });
    if (!row) return null;
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
      if (row.currentProjectId && !actor.projectIds.includes(row.currentProjectId)) return null;
      if ((actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && row.currentSiteId && !actor.siteIds.includes(row.currentSiteId)) return null;
    }
    return { id: row.id, currentProjectId: row.currentProjectId, currentSiteId: row.currentSiteId, latestVerifiedHours: row.latestVerifiedHours === null ? null : Number(row.latestVerifiedHours), lastMaintenanceHours: row.lastMaintenanceHours === null ? null : Number(row.lastMaintenanceHours), maintenanceIntervalHours: Number(row.maintenanceIntervalHours) };
  }
  async listReadings(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number, filters: { status?: string; from?: Date; to?: Date } = {}, sort = 'readAt', order: 'asc' | 'desc' = 'desc') {
    const equipment = await this.findEquipmentInScope(equipmentId, actor);
    if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
    const where: Prisma.HourReadingWhereInput = { equipmentId };
    if (filters.status) where.status = filters.status as any;
    if (filters.from || filters.to) where.readAt = { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) };
    if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR') {
      where.projectId = { in: actor.projectIds };
      if (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') where.siteId = { in: actor.siteIds };
    }
    const [rows, total] = await this.db.$transaction([
      this.db.hourReading.findMany({ where, orderBy: { [sort]: order } as Prisma.HourReadingOrderByWithRelationInput, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.hourReading.count({ where }),
    ]);
    return { rows: rows.map(toReading), total };
  }
  async createReading(input: { equipmentId: string; readAt: Date; submittedHours: number; projectId: string | null; siteId: string | null; submittedById: string; source: ReadingRecord['source']; remarks: string | null; idempotencyKey: string; requestId: string }): Promise<ReadingRecord> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        const equipment = await tx.equipment.findUnique({ where: { id: input.equipmentId } });
        if (!equipment) throw new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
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
}
