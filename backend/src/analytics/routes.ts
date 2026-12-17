import { Prisma, type PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import type { Actor } from '../http/types.js';
import { requireAuth, requirePermission } from '../auth/middleware.js';
import { ApiError } from '../http/errors.js';
import { validate } from '../http/validation.js';
import { whereScope } from '../requirements/routes.js';
import { equipmentDto } from '../db/prisma-repository.js';
import { resolveMaintenanceSchedule } from '../maintenance/schedule.js';
import { equipmentStatusSchema } from '../http/schemas.js';
import { fleetOverview, isGlobalActor, isSiteRestricted, maintenanceAnalytics, projectAnalytics, siteAnalytics, type AnalyticsFilters } from './aggregates.js';

const day = z.string().date().refine((x) => {
  const parsed = new Date(`${x}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === x;
});
const uuid = z.string().uuid();
const period = z.object({ from: day, through: day, projectId: uuid.optional() }).strict().refine((x) => x.from <= x.through);
const searchTypes = ['EQUIPMENT', 'PROJECT', 'SITE', 'REQUIREMENT', 'WORK_ORDER', 'BREAKDOWN'] as const;
type SearchType = typeof searchTypes[number];
const searchQuery = z.object({ q: z.string().trim().min(1).max(200), types: z.string().optional(), projectId: uuid.optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['title', 'resourceType']).default('title'), order: z.enum(['asc', 'desc']).default('asc') }).strict();
const global = (actor: Actor) => actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
const siteRestricted = (actor: Actor) => actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0;
function scoped(actor: Actor, projectId?: string, projectKey = 'projectId', siteKey = 'siteId'): Record<string, unknown> {
  const and: Record<string, unknown>[] = [];
  if (projectId) and.push({ [projectKey]: projectId });
  if (!global(actor)) {
    and.push({ [projectKey]: { in: actor.projectIds } });
    if (siteRestricted(actor)) and.push({ [siteKey]: { in: actor.siteIds } });
  }
  return and.length ? { AND: and } : {};
}
function projectScope(actor: Actor, projectId?: string): Prisma.ProjectWhereInput {
  const and: Prisma.ProjectWhereInput[] = [];
  if (projectId) and.push({ id: projectId });
  if (!global(actor)) and.push({ id: { in: actor.projectIds } });
  return and.length ? { AND: and } : {};
}
function meta(requestId: string, page: number, pageSize: number, total: number) {
  return { requestId, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}
const overlap = (from: string, through: string): Prisma.AllocationWhereInput => ({
  plannedDeploymentDate: { lte: new Date(through) },
  OR: [{ actualReleaseDate: { gte: new Date(from) } }, { actualReleaseDate: null, expectedReleaseDate: { gte: new Date(from) } },
    { actualReleaseDate: null, expectedReleaseDate: null }],
  status: { in: ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'] },
});

export function createAnalyticsRouter(repository: AstrakRepository, db: PrismaClient) {
  const router = Router();
  const auth = requireAuth(repository);
  const utilizationQuery = z.object({ from: day, through: day, projectId: uuid.optional(), siteId: uuid.optional() }).strict().refine(x => x.from <= x.through);
  router.get('/analytics/utilization', auth, requirePermission('reports.read'), validate('query', utilizationQuery), async (req, res) => {
    const q = res.locals.validated.query as z.infer<typeof utilizationQuery>, actor = req.actor!;
    if (!global(actor) && ((q.projectId && !actor.projectIds.includes(q.projectId)) || (q.siteId && siteRestricted(actor) && !actor.siteIds.includes(q.siteId)))) throw new ApiError(403, 'FORBIDDEN', 'The requested action is not permitted.');
    const where: Prisma.EquipmentWhereInput = { AND: [ ...(global(actor) ? [] : [{ currentProjectId: { in: actor.projectIds } }, ...(siteRestricted(actor) ? [{ currentSiteId: { in: actor.siteIds } }] : [])]), ...(q.projectId ? [{ currentProjectId: q.projectId }] : []), ...(q.siteId ? [{ currentSiteId: q.siteId }] : []) ] };
    const rows = await db.equipment.findMany({ where, select: { id: true, currentStatus: true, currentProjectId: true, currentSiteId: true } });
    const allocations = await db.allocation.findMany({ where: { AND: [overlap(q.from, q.through), { equipmentId: { in: rows.map(r => r.id) } }] }, select: { equipmentId: true } });
    const assigned = new Set(allocations.map(r => r.equipmentId));
    res.json({ data: { unit: 'hours', period: { from: q.from, through: q.through }, denominatorHours: null, utilizationPercent: null, unavailableReason: 'SERVICEABLE_SCHEDULE_NOT_RECORDED', underMaintenanceCount: rows.filter(r => r.currentStatus === 'UNDER_MAINTENANCE').length, unallocatedCount: rows.filter(r => !assigned.has(r.id)).length, unavailableCount: rows.filter(r => !['AVAILABLE','IDLE','IN_USE','UNDER_MAINTENANCE'].includes(r.currentStatus)).length, series: [] }, meta: { requestId: req.requestId } });
  });
  const idleQuery = z.object({ projectId: uuid.optional(), siteId: uuid.optional(), asOf: day.optional(), minIdleDays: z.coerce.number().int().min(0).optional(), page: z.coerce.number().int().min(1).max(1000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), sort: z.enum(['equipmentCode', 'name']).default('equipmentCode'), order: z.enum(['asc', 'desc']).default('asc') }).strict();
  router.get('/analytics/idle', auth, requirePermission('reports.read'), validate('query', idleQuery), async (req, res) => {
    const q = res.locals.validated.query as z.infer<typeof idleQuery>, actor = req.actor!;
    if (!global(actor) && ((q.projectId && !actor.projectIds.includes(q.projectId)) || (q.siteId && siteRestricted(actor) && !actor.siteIds.includes(q.siteId)))) throw new ApiError(403, 'FORBIDDEN', 'The requested action is not permitted.');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const asOf = q.asOf ?? today;
    const where: Prisma.EquipmentWhereInput = { AND: [scoped(actor, q.projectId, 'currentProjectId', 'currentSiteId'), ...(q.siteId ? [{ currentSiteId: q.siteId }] : [])] };
    const [rows, total] = await db.$transaction([db.equipment.findMany({ where, orderBy: [{ [q.sort]: q.order }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { category: true } }), db.equipment.count({ where })]);
    // Current projections do not establish uninterrupted eligibility across a
    // verified meter interval. Do not infer an idle duration from readings alone.
    const items = await Promise.all(rows.map(async row => { const schedule = await resolveMaintenanceSchedule(db, row.id, Number(row.maintenanceIntervalHours)); return { equipment: { ...equipmentDto({ ...row, maintenanceIntervalHours: schedule.intervalHours, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours }), serialNumber: null, assetTag: null }, idlePeriod: null, availabilityClass: row.currentStatus === 'UNDER_MAINTENANCE' ? 'UNDER_MAINTENANCE' : row.currentStatus === 'AVAILABLE' ? 'DATA_UNAVAILABLE' : 'UNAVAILABLE', dataFreshAt: row.updatedAt.toISOString(), unavailableReason: row.currentStatus === 'AVAILABLE' ? 'CONTINUOUS_ELIGIBILITY_NOT_RECORDED' : null }; }));
    res.json({ data: { items, asOf, unavailableReason: 'HISTORICAL_ELIGIBILITY_AND_DURATION_NOT_RECORDED', minIdleDaysApplied: q.minIdleDays ?? 0 }, meta: meta(req.requestId, q.page, q.pageSize, total) });
  });
  router.get('/analytics/availability', auth, requirePermission('reports.read'), validate('query', period), async (req, res) => {
    const q = res.locals.validated.query as z.infer<typeof period>;
    const actor = req.actor!;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (q.from < today) throw new ApiError(422, 'HISTORICAL_AVAILABILITY_UNAVAILABLE', 'Historical equipment status cannot be reconstructed from the current projection.');
    const scope = scoped(actor, q.projectId, 'currentProjectId', 'currentSiteId') as Prisma.EquipmentWhereInput;
    const equipment = await db.equipment.findMany({ where: scope, select: { id: true, currentStatus: true } });
    const committed = await db.allocation.findMany({ where: { AND: [overlap(q.from, q.through), { equipmentId: { in: equipment.map((x) => x.id) } }] }, select: { equipmentId: true } });
    const committedIds = new Set(committed.map((x) => x.equipmentId));
    const committedCount = equipment.filter((x) => committedIds.has(x.id)).length;
    const availableCount = equipment.filter((x) => x.currentStatus === 'AVAILABLE' && !committedIds.has(x.id)).length;
    res.json({ data: { period: { from: q.from, through: q.through }, totalEquipment: equipment.length, availableCount,
      committedCount, unavailableCount: equipment.length - availableCount - committedCount, calculatedAt: new Date().toISOString() },
      meta: { requestId: req.requestId } });
  });
  router.get('/analytics/demand', auth, requirePermission('reports.read'), validate('query', period), async (req, res) => {
    const q = res.locals.validated.query as z.infer<typeof period>;
    const actor = req.actor!;
    const requirements = await db.requirement.findMany({ where: { AND: [whereScope(actor), ...(q.projectId ? [{ projectId: q.projectId }] : []),
      { requiredFrom: { lte: new Date(q.through) } }, { OR: [{ requiredThrough: null }, { requiredThrough: { gte: new Date(q.from) } }] },
      { status: { notIn: ['DRAFT', 'REJECTED', 'CANCELLED', 'FULFILLED'] } }] },
      select: { id: true, projectId: true, equipmentType: true, quantity: true } });
    const allocations = await db.allocation.findMany({ where: { AND: [overlap(q.from, q.through), { requirementId: { in: requirements.map((x) => x.id) } }] },
      select: { requirementId: true, equipmentId: true } });
    const byRequirement = new Map<string, Set<string>>();
    for (const a of allocations) if (a.requirementId) {
      const equipment = byRequirement.get(a.requirementId) ?? new Set<string>();
      equipment.add(a.equipmentId); byRequirement.set(a.requirementId, equipment);
    }
    const shortfalls = requirements.map((r) => {
      const confirmedQuantity = Math.min(r.quantity, byRequirement.get(r.id)?.size ?? 0);
      return { requirementId: r.id, projectId: r.projectId, equipmentType: r.equipmentType, requiredQuantity: r.quantity,
        confirmedQuantity, expectedQuantity: confirmedQuantity, shortfallQuantity: Math.max(0, r.quantity - confirmedQuantity) };
    }).filter((r) => r.shortfallQuantity > 0);
    res.json({ data: { requirements: requirements.length, confirmedSupply: allocations.length, expectedSupply: allocations.length, shortfalls },
      meta: { requestId: req.requestId } });
  });
  const dashboardQuery = z.object({ from: day.optional(), through: day.optional(), projectId: uuid.optional(), siteId: uuid.optional(), categoryId: uuid.optional(), status: equipmentStatusSchema.optional() }).strict().refine((x) => !x.from || !x.through || x.from <= x.through);
  const dashboardScope = (actor: Actor, q: z.infer<typeof dashboardQuery>) => {
    if (!isGlobalActor(actor) && ((q.projectId && !actor.projectIds.includes(q.projectId)) || (q.siteId && isSiteRestricted(actor) && !actor.siteIds.includes(q.siteId)))) throw new ApiError(403, 'FORBIDDEN', 'The requested action is not permitted.');
    return q as AnalyticsFilters;
  };
  router.get('/analytics/fleet', auth, requirePermission('reports.read'), validate('query', dashboardQuery), async (req, res) => {
    const filters = dashboardScope(req.actor!, res.locals.validated.query as z.infer<typeof dashboardQuery>);
    res.json({ data: await fleetOverview(db, req.actor!, filters), meta: { requestId: req.requestId } });
  });
  router.get('/analytics/projects', auth, requirePermission('reports.read'), validate('query', dashboardQuery), async (req, res) => {
    const filters = dashboardScope(req.actor!, res.locals.validated.query as z.infer<typeof dashboardQuery>);
    res.json({ data: await projectAnalytics(db, req.actor!, filters), meta: { requestId: req.requestId } });
  });
  router.get('/analytics/sites', auth, requirePermission('reports.read'), validate('query', dashboardQuery), async (req, res) => {
    const filters = dashboardScope(req.actor!, res.locals.validated.query as z.infer<typeof dashboardQuery>);
    res.json({ data: await siteAnalytics(db, req.actor!, filters), meta: { requestId: req.requestId } });
  });
  router.get('/analytics/maintenance', auth, requirePermission('reports.read'), validate('query', dashboardQuery), async (req, res) => {
    const filters = dashboardScope(req.actor!, res.locals.validated.query as z.infer<typeof dashboardQuery>);
    res.json({ data: await maintenanceAnalytics(db, req.actor!, filters), meta: { requestId: req.requestId } });
  });
  router.get('/search', auth, validate('query', searchQuery), async (req, res) => {
    const q = res.locals.validated.query as z.infer<typeof searchQuery>;
    const actor = req.actor!;
    const types = q.types ? q.types.split(',').map((x) => x.trim()) : [...searchTypes];
    if (!types.length || new Set(types).size !== types.length || types.some((x) => !searchTypes.includes(x as SearchType))) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Search types are invalid.');
    }
    const limit = q.page * q.pageSize;
    const results: { resourceType: string; resourceId: string; title: string; subtitle: string | null; href: string }[] = [];
    const count: number[] = [];
    const requested = new Set(types);
    if (requested.has('EQUIPMENT') && actor.permissions.includes('equipment.read')) {
      const where: Prisma.EquipmentWhereInput = { AND: [scoped(actor, q.projectId, 'currentProjectId', 'currentSiteId'), { OR: [{ equipmentCode: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }] }] };
      const [rows, total] = await db.$transaction([db.equipment.findMany({ where, take: limit, orderBy: { equipmentCode: q.order }, select: { id: true, equipmentCode: true, name: true } }), db.equipment.count({ where })]);
      count.push(total); results.push(...rows.map((x) => ({ resourceType: 'EQUIPMENT', resourceId: x.id, title: x.equipmentCode, subtitle: x.name, href: `/equipment/${x.id}` })));
    }
    if (requested.has('PROJECT') && actor.permissions.includes('projects.read')) {
      const where: Prisma.ProjectWhereInput = { AND: [projectScope(actor, q.projectId), { OR: [{ code: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }] }] };
      const [rows, total] = await db.$transaction([db.project.findMany({ where, take: limit, orderBy: { code: q.order }, select: { id: true, code: true, name: true } }), db.project.count({ where })]);
      count.push(total); results.push(...rows.map((x) => ({ resourceType: 'PROJECT', resourceId: x.id, title: x.code, subtitle: x.name, href: `/projects/${x.id}` })));
    }
    if (requested.has('SITE') && actor.permissions.includes('sites.read')) {
      const where: Prisma.SiteWhereInput = { AND: [scoped(actor, q.projectId), { OR: [{ code: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }] }] };
      const [rows, total] = await db.$transaction([db.site.findMany({ where, take: limit, orderBy: { code: q.order }, select: { id: true, code: true, name: true } }), db.site.count({ where })]);
      count.push(total); results.push(...rows.map((x) => ({ resourceType: 'SITE', resourceId: x.id, title: x.code, subtitle: x.name, href: `/sites/${x.id}` })));
    }
    if (requested.has('REQUIREMENT') && actor.permissions.includes('requirements.read')) {
      const where: Prisma.RequirementWhereInput = { AND: [whereScope(actor), ...(q.projectId ? [{ projectId: q.projectId }] : []), { equipmentType: { contains: q.q, mode: 'insensitive' } }] };
      const [rows, total] = await db.$transaction([db.requirement.findMany({ where, take: limit, orderBy: { equipmentType: q.order }, select: { id: true, equipmentType: true, justification: true } }), db.requirement.count({ where })]);
      count.push(total); results.push(...rows.map((x) => ({ resourceType: 'REQUIREMENT', resourceId: x.id, title: x.equipmentType, subtitle: x.justification, href: `/requirements/${x.id}` })));
    }
    if (requested.has('WORK_ORDER') && actor.permissions.includes('maintenance.read')) {
      const where: Prisma.WorkOrderWhereInput = { AND: [scoped(actor, q.projectId), { reason: { contains: q.q, mode: 'insensitive' } }] };
      const [rows, total] = await db.$transaction([db.workOrder.findMany({ where, take: limit, orderBy: { reason: q.order }, select: { id: true, reason: true, status: true } }), db.workOrder.count({ where })]);
      count.push(total); results.push(...rows.map((x) => ({ resourceType: 'WORK_ORDER', resourceId: x.id, title: x.reason, subtitle: x.status, href: `/work-orders/${x.id}` })));
    }
    if (requested.has('BREAKDOWN') && actor.permissions.includes('repairs.read')) {
      const where: Prisma.BreakdownWhereInput = { AND: [scoped(actor, q.projectId), { description: { contains: q.q, mode: 'insensitive' } }] };
      const [rows, total] = await db.$transaction([db.breakdown.findMany({ where, take: limit, orderBy: { description: q.order }, select: { id: true, description: true, status: true } }), db.breakdown.count({ where })]);
      count.push(total); results.push(...rows.map((x) => ({ resourceType: 'BREAKDOWN', resourceId: x.id, title: x.description, subtitle: x.status, href: `/breakdowns/${x.id}` })));
    }
    results.sort((a, b) => {
      const primary = q.sort === 'resourceType' ? a.resourceType.localeCompare(b.resourceType) : a.title.localeCompare(b.title);
      return (q.order === 'desc' ? -1 : 1) * (primary || a.resourceType.localeCompare(b.resourceType) || a.resourceId.localeCompare(b.resourceId));
    });
    const total = count.reduce((sum, n) => sum + n, 0);
    res.json({ data: results.slice((q.page - 1) * q.pageSize, limit), meta: meta(req.requestId, q.page, q.pageSize, total) });
  });
  return router;
}
