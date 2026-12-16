import { Prisma, type PrismaClient } from '@prisma/client';
import type { Actor } from '../http/types.js';
import { resolveMaintenanceSchedules } from '../maintenance/schedule.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';

type ScopeFilters = { from?: string; through?: string; projectId?: string; siteId?: string };
type Filters = ScopeFilters & { page: number; pageSize: number };
type Column = { key: string; label: string };
export type ReportData = { rows: Record<string, unknown>[]; total: number; columns: Column[]; units?: Record<string, string> };
const column = (key: string, label: string): Column => ({ key, label });
const restrictedSites = (actor: Actor) => actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0;
const bounds = (q: ScopeFilters) => ({
  ...(q.from ? { gte: new Date(`${q.from}T00:00:00+05:30`) } : {}),
  ...(q.through ? { lt: new Date(new Date(`${q.through}T00:00:00+05:30`).getTime() + 86_400_000) } : {}),
});
function scope(actor: Actor, q: ScopeFilters, projectKey: string, siteKey: string) {
  const clauses: Record<string, unknown>[] = [];
  if (actor.role !== 'ADMINISTRATOR') {
    clauses.push({ [projectKey]: { in: actor.projectIds } });
    if (restrictedSites(actor)) clauses.push({ [siteKey]: { in: actor.siteIds } });
  }
  if (q.projectId) clauses.push({ [projectKey]: q.projectId });
  if (q.siteId) clauses.push({ [siteKey]: q.siteId });
  return clauses;
}
function page(q: Filters) { return { skip: (q.page - 1) * q.pageSize, take: q.pageSize }; }

export async function verifiedOperatingHoursByAsset(
  db: PrismaClient,
  actor: Actor,
  filters: ScopeFilters,
  equipmentIds: string[],
) {
  const results = await db.hourReading.groupBy({
    by: ['equipmentId'],
    where: {
      AND: scope(actor, filters, 'projectId', 'siteId'),
      equipmentId: { in: equipmentIds }, status: 'VERIFIED', deltaHours: { not: null },
      readAt: bounds(filters),
    },
    _sum: { deltaHours: true },
  });
  return new Map(results.map((item) => [item.equipmentId, Number(item._sum.deltaHours)]));
}

function locationScope(actor: Actor, q: Filters): Prisma.MovementWhereInput[] {
  const allowed: Prisma.MovementWhereInput[] = [];
  for (const field of ['fromLocation', 'toLocation'] as const) {
    if (actor.role === 'ADMINISTRATOR') {
      const filters: Prisma.MovementWhereInput[] = [];
      if (q.projectId) filters.push({ [field]: { path: ['projectId'], equals: q.projectId } });
      if (q.siteId) filters.push({ [field]: { path: ['siteId'], equals: q.siteId } });
      allowed.push(filters.length ? { AND: filters } : {});
      continue;
    }
    for (const projectId of actor.projectIds) {
      const project: Prisma.MovementWhereInput = { [field]: { path: ['projectId'], equals: projectId } };
      if (restrictedSites(actor)) {
        for (const siteId of actor.siteIds) {
          if (q.projectId && q.projectId !== projectId || q.siteId && q.siteId !== siteId) continue;
          allowed.push({ AND: [project, { [field]: { path: ['siteId'], equals: siteId } }] });
        }
      } else if (!q.projectId || q.projectId === projectId) {
        allowed.push(q.siteId ? { AND: [project, { [field]: { path: ['siteId'], equals: q.siteId } }] } : project);
      }
    }
  }
  return allowed;
}

export async function supplementalReport(db: PrismaClient, reportType: string, actor: Actor, q: Filters): Promise<ReportData> {
  const time = bounds(q);
  const hasTime = Boolean(q.from || q.through);
  if (reportType === 'MOVEMENTS') {
    const where: Prisma.MovementWhereInput = { AND: [{ OR: locationScope(actor, q) }, ...(hasTime ? [{ requestedAt: time }] : [])] };
    const [items, total] = await db.$transaction([db.movement.findMany({ where, orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }], ...page(q) }), db.movement.count({ where })]);
    return { total, rows: items.map(x => {
      const from = x.fromLocation as { projectId?: string | null; siteId?: string | null };
      const to = x.toLocation as { projectId?: string | null; siteId?: string | null };
      return { id: x.id, equipmentId: x.equipmentId, allocationId: x.allocationId, from: x.fromLocation, to: x.toLocation, fromProjectId: from.projectId ?? null, fromSiteId: from.siteId ?? null, toProjectId: to.projectId ?? null, toSiteId: to.siteId ?? null, status: x.status, requestedAt: x.requestedAt.toISOString(), dispatchedAt: x.dispatchedAt?.toISOString() ?? null, receivedAt: x.receivedAt?.toISOString() ?? null };
    }), columns: [column('id', 'Movement'), column('equipmentId', 'Equipment'), column('allocationId', 'Allocation'), column('fromProjectId', 'From project'), column('fromSiteId', 'From site'), column('toProjectId', 'To project'), column('toSiteId', 'To site'), column('status', 'Status'), column('requestedAt', 'Requested at'), column('dispatchedAt', 'Dispatched at'), column('receivedAt', 'Received at')] };
  }
  if (reportType === 'REQUIREMENTS') {
    const where: Prisma.RequirementWhereInput = { AND: [...scope(actor, q, 'projectId', 'siteId'), ...(hasTime ? [{ createdAt: time }] : [])] };
    const [items, total] = await db.$transaction([db.requirement.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, projectId: true, siteId: true, categoryId: true, equipmentType: true, quantity: true, requiredFrom: true, requiredThrough: true, status: true, availableQuantity: true, shortfallQuantity: true }, ...page(q) }), db.requirement.count({ where })]);
    return { total, rows: items.map(x => ({ ...x, requiredFrom: x.requiredFrom.toISOString().slice(0, 10), requiredThrough: x.requiredThrough?.toISOString().slice(0, 10) ?? null })), columns: [column('id', 'Requirement'), column('projectId', 'Project'), column('siteId', 'Site'), column('categoryId', 'Category'), column('equipmentType', 'Equipment type'), column('quantity', 'Quantity'), column('requiredFrom', 'Required from'), column('requiredThrough', 'Required through'), column('status', 'Status'), column('availableQuantity', 'Available quantity'), column('shortfallQuantity', 'Shortfall quantity')] };
  }
  if (reportType === 'REPAIRS') {
    const where: Prisma.BreakdownWhereInput = { AND: [...scope(actor, q, 'projectId', 'siteId'), ...(hasTime ? [{ reportedAt: time }] : [])] };
    const [items, total] = await db.$transaction([db.breakdown.findMany({ where, orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }], select: { id: true, equipmentId: true, projectId: true, siteId: true, reportedAt: true, severity: true, status: true, workOrderId: true, returnedToServiceAt: true }, ...page(q) }), db.breakdown.count({ where })]);
    return { total, rows: items.map(x => ({ ...x, reportedAt: x.reportedAt.toISOString(), returnedToServiceAt: x.returnedToServiceAt?.toISOString() ?? null })), columns: [column('id', 'Breakdown'), column('equipmentId', 'Equipment'), column('projectId', 'Project'), column('siteId', 'Site'), column('reportedAt', 'Reported at'), column('severity', 'Severity'), column('status', 'Repair status'), column('workOrderId', 'Work order'), column('returnedToServiceAt', 'Returned to service')] };
  }
  if (reportType === 'MAINTENANCE_DUE' || reportType === 'IDLE_EQUIPMENT' || reportType === 'UTILIZATION') {
    const conditions: Prisma.EquipmentWhereInput[] = scope(actor, q, 'currentProjectId', 'currentSiteId');
    if (reportType === 'IDLE_EQUIPMENT') conditions.push({ currentStatus: { in: ['AVAILABLE', 'IDLE'] } });
    const where: Prisma.EquipmentWhereInput = { AND: conditions };
    const [items, total] = await db.$transaction([db.equipment.findMany({ where, orderBy: [{ equipmentCode: 'asc' }, { id: 'asc' }], select: { id: true, equipmentCode: true, name: true, currentProjectId: true, currentSiteId: true, currentStatus: true, latestVerifiedHours: true, lastMaintenanceHours: true, maintenanceIntervalHours: true }, ...page(q) }), db.equipment.count({ where })]);
    if (reportType === 'MAINTENANCE_DUE') {
      const schedules = await resolveMaintenanceSchedules(db, items);
      const rows = items.map(x => {
        const verified = x.latestVerifiedHours === null ? null : Number(x.latestVerifiedHours);
        const last = x.lastMaintenanceHours === null ? null : Number(x.lastMaintenanceHours);
        const schedule = schedules.get(x.id)!;
        const interval = schedule.intervalHours;
        const historical = Boolean(q.from || q.through);
        const summary = calculateMaintenanceSummary({ id: x.id, currentProjectId: x.currentProjectId, currentSiteId: x.currentSiteId, latestVerifiedHours: verified, lastMaintenanceHours: last, maintenanceIntervalHours: interval, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours });
        const hoursUntilDue = historical ? null : summary.hoursUntilNextMaintenance;
        return { id: x.id, equipmentCode: x.equipmentCode, name: x.name, projectId: x.currentProjectId, siteId: x.currentSiteId, currentStatus: x.currentStatus, latestVerifiedHours: historical ? null : verified, lastMaintenanceHours: historical ? null : last, intervalHours: interval, hoursUntilDue, due: hoursUntilDue === null ? null : hoursUntilDue <= 0, unavailableReason: historical ? 'HISTORICAL_MAINTENANCE_POSITION_NOT_RECONSTRUCTABLE' : hoursUntilDue === null ? 'VERIFIED_HOURS_OR_MAINTENANCE_BASELINE_MISSING' : null };
      });
      return { total, rows, columns: [column('equipmentCode', 'Equipment code'), column('name', 'Equipment'), column('projectId', 'Project'), column('siteId', 'Site'), column('latestVerifiedHours', 'Verified hours'), column('lastMaintenanceHours', 'Last maintenance hours'), column('intervalHours', 'Interval hours'), column('hoursUntilDue', 'Hours until due'), column('due', 'Due'), column('unavailableReason', 'Unavailable reason')], units: { latestVerifiedHours: 'hours', lastMaintenanceHours: 'hours', intervalHours: 'hours', hoursUntilDue: 'hours' } };
    }
    if (reportType === 'IDLE_EQUIPMENT') {
      return { total, rows: items.map(x => ({ equipmentId: x.id, equipmentCode: x.equipmentCode, name: x.name, projectId: x.currentProjectId, siteId: x.currentSiteId, currentStatus: x.currentStatus, idleDays: null, unavailableReason: 'OPERATIONAL_SCHEDULE_AND_IDLE_INTERVAL_EVIDENCE_MISSING' })), columns: [column('equipmentCode', 'Equipment code'), column('name', 'Equipment'), column('projectId', 'Project'), column('siteId', 'Site'), column('currentStatus', 'Current status'), column('idleDays', 'Idle days'), column('unavailableReason', 'Unavailable reason')], units: { idleDays: 'days' } };
    }
    const [hours, projects, sites] = await Promise.all([
      verifiedOperatingHoursByAsset(db, actor, q, items.map(({ id }) => id)),
      db.project.findMany({ where: { id: { in: items.flatMap((item) => item.currentProjectId ? [item.currentProjectId] : []) } }, select: { id: true, name: true } }),
      db.site.findMany({ where: { id: { in: items.flatMap((item) => item.currentSiteId ? [item.currentSiteId] : []) } }, select: { id: true, name: true } }),
    ]);
    const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
    const siteNames = new Map(sites.map(({ id, name }) => [id, name]));
    const rows = items.map(x => ({ equipmentId: x.id, equipmentCode: x.equipmentCode, name: x.name, projectId: x.currentProjectId, siteId: x.currentSiteId,
      projectName: projectNames.get(x.currentProjectId ?? '') ?? null, siteName: siteNames.get(x.currentSiteId ?? '') ?? null,
      currentStatus: x.currentStatus, verifiedOperatingHours: hours.get(x.id) ?? null,
      serviceableScheduledHours: null, utilizationPercent: null, unavailableReason: 'SERVICEABLE_SCHEDULE_NOT_RECORDED' }));
    return { total, rows, columns: [column('equipmentCode', 'Equipment code'), column('name', 'Equipment'), column('projectName', 'Project'), column('siteName', 'Site'), column('verifiedOperatingHours', 'Verified operating hours'), column('serviceableScheduledHours', 'Serviceable scheduled hours'), column('utilizationPercent', 'Utilization percent'), column('unavailableReason', 'Unavailable reason')], units: { verifiedOperatingHours: 'hours', serviceableScheduledHours: 'hours', utilizationPercent: 'percent' } };
  }
  if (reportType === 'AUDIT_ACTIVITY') {
    const where: Prisma.AuditEventWhereInput = { ...(actor.role === 'ADMINISTRATOR' ? {} : { actorId: actor.id }), ...(hasTime ? { occurredAt: time } : {}) };
    const [items, total] = await db.$transaction([db.auditEvent.findMany({ where, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], select: { id: true, actorId: true, actorType: true, action: true, resourceType: true, resourceId: true, occurredAt: true, outcome: true }, ...page(q) }), db.auditEvent.count({ where })]);
    return { total, rows: items.map(x => ({ ...x, occurredAt: x.occurredAt.toISOString() })), columns: [column('id', 'Audit event'), column('actorId', 'Actor'), column('actorType', 'Actor type'), column('action', 'Action'), column('resourceType', 'Resource type'), column('resourceId', 'Resource'), column('occurredAt', 'Occurred at'), column('outcome', 'Outcome')] };
  }
  throw new Error(`Unknown supplemental report: ${reportType}`);
}
