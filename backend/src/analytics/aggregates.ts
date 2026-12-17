import { Prisma, type PrismaClient } from '@prisma/client';
import type { Actor } from '../http/types.js';
import { resolveMaintenanceSchedules } from '../maintenance/schedule.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';

export type AnalyticsFilters = {
  from?: string;
  through?: string;
  projectId?: string;
  siteId?: string;
  categoryId?: string;
  status?: string;
};

export const ANALYTICS_UNAVAILABLE_REASON = 'SCHEDULED_SERVICEABLE_HOURS_NOT_CONFIGURED';

const DEPLOYED_STATUSES = ['IN_USE', 'ALLOCATED', 'IN_TRANSPORT'];
const AVAILABLE_STATUSES = ['AVAILABLE', 'IDLE', 'AWAITING_DEPLOYMENT'];
const MAINTENANCE_STATUSES = ['UNDER_PREVENTIVE_MAINTENANCE', 'UNDER_INSPECTION'];
const REPAIR_STATUSES = ['UNDER_REPAIR'];
const ACTIVE_ALLOCATION_STATUSES = ['APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'];

export const isGlobalActor = (actor: Actor) => actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
export const isSiteRestricted = (actor: Actor) => actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0;

/** Business-timezone day bounds matching the reporting convention (Asia/Kolkata). */
export function periodBounds(from?: string, through?: string): { gte?: Date; lt?: Date } {
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00+05:30`) } : {}),
    ...(through ? { lt: new Date(new Date(`${through}T00:00:00+05:30`).getTime() + 86_400_000) } : {}),
  };
}

export function periodDays(from: string, through: string): number {
  return Math.max(1, Math.round((Date.parse(`${through}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1);
}

function allocationOverlap(from?: string, through?: string): Prisma.AllocationWhereInput {
  if (!from && !through) return {};
  return {
    ...(from || through ? { plannedDeploymentDate: { ...(through ? { lte: new Date(`${through}T00:00:00.000Z`) } : {}) } } : {}),
    OR: [
      ...(from ? [{ actualReleaseDate: { gte: new Date(`${from}T00:00:00.000Z`) } }] : []),
      { actualReleaseDate: null, ...(from ? { expectedReleaseDate: { gte: new Date(`${from}T00:00:00.000Z`) } } : {}) },
      { actualReleaseDate: null, expectedReleaseDate: null },
    ],
    status: { in: ACTIVE_ALLOCATION_STATUSES },
  } as Prisma.AllocationWhereInput;
}

function equipmentWhere(actor: Actor, f: AnalyticsFilters): Prisma.EquipmentWhereInput {
  const and: Prisma.EquipmentWhereInput[] = [];
  if (!isGlobalActor(actor)) {
    and.push({ currentProjectId: { in: actor.projectIds } });
    if (isSiteRestricted(actor)) and.push({ currentSiteId: { in: actor.siteIds } });
  }
  if (f.projectId) and.push({ currentProjectId: f.projectId });
  if (f.siteId) and.push({ currentSiteId: f.siteId });
  if (f.categoryId) and.push({ categoryId: f.categoryId });
  if (f.status) and.push({ currentStatus: f.status });
  return and.length ? { AND: and } : {};
}

function locationWhere(actor: Actor, f: AnalyticsFilters, projectKey = 'projectId', siteKey = 'siteId'): Record<string, unknown>[] {
  const and: Record<string, unknown>[] = [];
  if (!isGlobalActor(actor)) {
    and.push({ [projectKey]: { in: actor.projectIds } });
    if (isSiteRestricted(actor)) and.push({ [siteKey]: { in: actor.siteIds } });
  }
  if (f.projectId) and.push({ [projectKey]: f.projectId });
  if (f.siteId) and.push({ [siteKey]: f.siteId });
  return and;
}

function equipmentAttributeFilter(f: AnalyticsFilters): Prisma.EquipmentWhereInput {
  const and: Prisma.EquipmentWhereInput[] = [];
  if (f.categoryId) and.push({ categoryId: f.categoryId });
  if (f.status) and.push({ currentStatus: f.status });
  return and.length ? { AND: and } : {};
}

function readingWhere(actor: Actor, f: AnalyticsFilters): Prisma.HourReadingWhereInput {
  const attributeFilter = equipmentAttributeFilter(f);
  const and: Prisma.HourReadingWhereInput[] = [
    { status: 'VERIFIED' },
    ...locationWhere(actor, f) as Prisma.HourReadingWhereInput[],
    ...(Object.keys(attributeFilter).length ? [{ equipment: { is: attributeFilter } } as Prisma.HourReadingWhereInput] : []),
  ];
  const bounds = periodBounds(f.from, f.through);
  if (bounds.gte || bounds.lt) and.push({ readAt: bounds });
  return and.length ? { AND: and } : {};
}

async function scopedEquipmentIds(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const rows = await db.equipment.findMany({ where: equipmentWhere(actor, f), select: { id: true } });
  return rows.map((row) => row.id);
}

async function hoursByEquipment(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const equipmentIds = await scopedEquipmentIds(db, actor, f);
  return hoursForEquipmentIds(db, equipmentIds, f);
}

async function hoursForEquipmentIds(db: PrismaClient, equipmentIds: string[], f: AnalyticsFilters) {
  if (!equipmentIds.length) return new Map<string, number>();
  const bounds = periodBounds(f.from, f.through);
  const grouped = await db.hourReading.groupBy({
    by: ['equipmentId'],
    where: { status: 'VERIFIED', equipmentId: { in: equipmentIds }, ...(bounds.gte || bounds.lt ? { readAt: bounds } : {}) },
    _sum: { deltaHours: true },
  });
  return new Map(grouped.map((row) => [row.equipmentId, Number(row._sum.deltaHours ?? 0)]));
}

function bucketKey(date: Date, from: string | undefined, through: string | undefined): string {
  const days = from && through ? periodDays(from, through) : 0;
  if (days > 0 && days <= 62) {
    // Monday-start week bucket for short ranges.
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 7);
}

function bucketLabels(from: string | undefined, through: string | undefined): string[] {
  if (!from || !through) return [];
  const days = periodDays(from, through);
  const labels: string[] = [];
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${through}T00:00:00Z`);
  const step = days <= 62 ? 7 : 30;
  for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + step)) {
    labels.push(bucketKey(cursor, from, through));
  }
  return [...new Set(labels)];
}

export async function fleetOverview(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const where = equipmentWhere(actor, f);
  const [statusGroups, categoryGroups, hoursMap] = await Promise.all([
    db.equipment.groupBy({ by: ['currentStatus'], where, _count: { _all: true } }),
    db.equipment.groupBy({ by: ['categoryId'], where, _count: { _all: true } }),
    hoursByEquipment(db, actor, f),
  ]);
  const categoryIds = categoryGroups.map((row) => row.categoryId).filter((id): id is string => Boolean(id));
  const categories = categoryIds.length
    ? await db.equipmentCategory.findMany({ where: { id: { in: categoryIds } }, select: { id: true, name: true, code: true } })
    : [];
  const categoryName = new Map(categories.map((row) => [row.id, row.name]));

  const byStatus = new Map(statusGroups.map((row) => [row.currentStatus, row._count._all]));
  const count = (...statuses: string[]) => statuses.reduce((sum, status) => sum + (byStatus.get(status) ?? 0), 0);
  const total = statusGroups.reduce((sum, row) => sum + row._count._all, 0);
  const totalHours = [...hoursMap.values()].reduce((sum, hours) => sum + hours, 0);

  const topIds = [...hoursMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => id);
  const topRows = topIds.length
    ? await db.equipment.findMany({ where: { id: { in: topIds } }, select: { id: true, equipmentCode: true, name: true, currentStatus: true, latestVerifiedHours: true } })
    : [];
  const topById = new Map(topRows.map((row) => [row.id, row]));
  const topEquipment = topIds
    .map((id) => {
      const row = topById.get(id);
      if (!row) return null;
      return {
        equipmentId: row.id,
        equipmentCode: row.equipmentCode,
        name: row.name,
        currentStatus: row.currentStatus,
        periodHours: hoursMap.get(id) ?? 0,
        latestVerifiedHours: row.latestVerifiedHours === null ? null : Number(row.latestVerifiedHours),
      };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

  return {
    period: { from: f.from ?? null, through: f.through ?? null },
    totals: {
      equipment: total,
      available: count(...AVAILABLE_STATUSES),
      deployed: count(...DEPLOYED_STATUSES),
      underMaintenance: count(...MAINTENANCE_STATUSES),
      underRepair: count(...REPAIR_STATUSES),
      other: total - count(...AVAILABLE_STATUSES, ...DEPLOYED_STATUSES, ...MAINTENANCE_STATUSES, ...REPAIR_STATUSES),
      verifiedHoursInPeriod: totalHours,
      utilizationPercent: null,
      scheduledServiceableHours: null,
      unavailableReason: ANALYTICS_UNAVAILABLE_REASON,
    },
    statusDistribution: statusGroups.map((row) => ({ status: row.currentStatus, count: row._count._all })),
    categoryDistribution: categoryGroups
      .map((row) => ({
        categoryId: row.categoryId,
        label: row.categoryId ? categoryName.get(row.categoryId) ?? 'Uncategorized' : 'Uncategorized',
        count: row._count._all,
      }))
      .sort((a, b) => b.count - a.count),
    topEquipment,
  };
}

export async function projectAnalytics(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const where = equipmentWhere(actor, f);
  const [equipmentByProject, statusByProject, hoursRows, requirementRows] = await Promise.all([
    db.equipment.groupBy({ by: ['currentProjectId'], where: { AND: [where, { currentProjectId: { not: null } }] }, _count: { _all: true } }),
    db.equipment.groupBy({ by: ['currentProjectId', 'currentStatus'], where: { AND: [where, { currentProjectId: { not: null } }] }, _count: { _all: true } }),
    db.hourReading.findMany({
      where: readingWhere(actor, f),
      select: { projectId: true, readAt: true, deltaHours: true },
    }),
    db.requirement.findMany({
      where: {
        AND: [
          ...locationWhere(actor, f) as Prisma.RequirementWhereInput[],
          { requiredFrom: { lte: f.through ? new Date(`${f.through}T00:00:00.000Z`) : new Date('9999-12-31') } },
          { OR: [{ requiredThrough: null }, { requiredThrough: { gte: f.from ? new Date(`${f.from}T00:00:00.000Z`) : new Date('1970-01-01') } }] },
          { status: { notIn: ['DRAFT', 'REJECTED', 'CANCELLED', 'FULFILLED'] } },
        ],
      },
      select: { id: true, projectId: true, quantity: true },
    }),
  ]);

  const projectIds = [...new Set([
    ...equipmentByProject.map((row) => row.currentProjectId).filter((id): id is string => Boolean(id)),
    ...hoursRows.map((row) => row.projectId).filter((id): id is string => Boolean(id)),
    ...requirementRows.map((row) => row.projectId),
  ])];
  const projects = projectIds.length
    ? await db.project.findMany({ where: { id: { in: projectIds } }, select: { id: true, code: true, name: true } })
    : [];
  const projectLabel = new Map(projects.map((row) => [row.id, `${row.name} (${row.code})`]));

  const hoursByProject = new Map<string, number>();
  const trendTotals = new Map<string, number>();
  const labels = bucketLabels(f.from, f.through);
  const labelSet = new Set(labels);
  const trendCells = new Map<string, Map<string, number>>();
  for (const row of hoursRows) {
    if (!row.projectId) continue;
    const hours = Number(row.deltaHours ?? 0);
    hoursByProject.set(row.projectId, (hoursByProject.get(row.projectId) ?? 0) + hours);
    const key = bucketKey(row.readAt, f.from, f.through);
    if (!labelSet.has(key)) continue;
    trendTotals.set(row.projectId, (trendTotals.get(row.projectId) ?? 0) + hours);
    const cells = trendCells.get(row.projectId) ?? new Map<string, number>();
    cells.set(key, (cells.get(key) ?? 0) + hours);
    trendCells.set(row.projectId, cells);
  }

  // Demand vs confirmed supply per project.
  const requirementIds = requirementRows.map((row) => row.id);
  const allocations = requirementIds.length
    ? await db.allocation.findMany({
        where: { AND: [allocationOverlap(f.from, f.through), { requirementId: { in: requirementIds } }] },
        select: { requirementId: true, equipmentId: true },
      })
    : [];
  const equipmentByRequirement = new Map<string, Set<string>>();
  for (const allocation of allocations) {
    if (!allocation.requirementId) continue;
    const set = equipmentByRequirement.get(allocation.requirementId) ?? new Set<string>();
    set.add(allocation.equipmentId);
    equipmentByRequirement.set(allocation.requirementId, set);
  }
  const demandByProject = new Map<string, { required: number; confirmed: number; shortfall: number }>();
  for (const requirement of requirementRows) {
    const confirmed = Math.min(requirement.quantity, equipmentByRequirement.get(requirement.id)?.size ?? 0);
    const entry = demandByProject.get(requirement.projectId) ?? { required: 0, confirmed: 0, shortfall: 0 };
    entry.required += requirement.quantity;
    entry.confirmed += confirmed;
    entry.shortfall += Math.max(0, requirement.quantity - confirmed);
    demandByProject.set(requirement.projectId, entry);
  }

  const statusByProjectMap = new Map<string, Record<string, number>>();
  for (const row of statusByProject) {
    if (!row.currentProjectId) continue;
    const entry = statusByProjectMap.get(row.currentProjectId) ?? {};
    entry[row.currentStatus] = row._count._all;
    statusByProjectMap.set(row.currentProjectId, entry);
  }

  const equipmentCountByProject = new Map(equipmentByProject.map((row) => [row.currentProjectId, row._count._all]));
  const rows = projectIds.map((projectId) => {
    const statuses = statusByProjectMap.get(projectId) ?? {};
    const demand = demandByProject.get(projectId) ?? { required: 0, confirmed: 0, shortfall: 0 };
    const equipmentCount = equipmentCountByProject.get(projectId) ?? 0;
    const verifiedHours = hoursByProject.get(projectId) ?? 0;
    return {
      projectId,
      label: projectLabel.get(projectId) ?? projectId,
      equipmentCount,
      statusCounts: statuses,
      verifiedHours,
      utilizationPercent: null,
      avgVerifiedHoursPerUnit: equipmentCount > 0 ? Math.round((verifiedHours / equipmentCount) * 10) / 10 : null,
      requiredQuantity: demand.required,
      confirmedQuantity: demand.confirmed,
      shortfallQuantity: demand.shortfall,
    };
  }).sort((a, b) => b.equipmentCount - a.equipmentCount || b.verifiedHours - a.verifiedHours);

  const trendSeries = [...trendTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([projectId]) => ({
      projectId,
      label: projectLabel.get(projectId) ?? projectId,
      points: labels.map((label) => ({ period: label, hours: trendCells.get(projectId)?.get(label) ?? 0 })),
    }));

  return {
    period: { from: f.from ?? null, through: f.through ?? null, bucket: f.from && f.through && periodDays(f.from, f.through) <= 62 ? 'week' : 'month' },
    projects: rows,
    utilizationTrend: { labels, series: trendSeries },
    demandVsAvailability: rows.map((row) => ({
      projectId: row.projectId,
      label: row.label,
      requiredQuantity: row.requiredQuantity,
      confirmedQuantity: row.confirmedQuantity,
      shortfallQuantity: row.shortfallQuantity,
      availableNow: (statusByProjectMap.get(row.projectId)?.['AVAILABLE'] ?? 0) + (statusByProjectMap.get(row.projectId)?.['IDLE'] ?? 0),
    })),
  };
}

export async function siteAnalytics(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const where = equipmentWhere(actor, f);
  const [equipmentBySite, statusBySite, hoursRows] = await Promise.all([
    db.equipment.groupBy({ by: ['currentSiteId'], where: { AND: [where, { currentSiteId: { not: null } }] }, _count: { _all: true } }),
    db.equipment.groupBy({ by: ['currentSiteId', 'currentStatus'], where: { AND: [where, { currentSiteId: { not: null } }] }, _count: { _all: true } }),
    db.hourReading.findMany({ where: readingWhere(actor, f), select: { siteId: true, deltaHours: true } }),
  ]);
  const siteIds = [...new Set(equipmentBySite.map((row) => row.currentSiteId).filter((id): id is string => Boolean(id)))];
  const sites = siteIds.length ? await db.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, code: true, name: true, projectId: true } }) : [];
  const siteLabel = new Map(sites.map((row) => [row.id, `${row.name} (${row.code})`]));
  const siteProject = new Map(sites.map((row) => [row.id, row.projectId]));

  const hoursBySite = new Map<string, number>();
  for (const row of hoursRows) {
    if (!row.siteId) continue;
    hoursBySite.set(row.siteId, (hoursBySite.get(row.siteId) ?? 0) + Number(row.deltaHours ?? 0));
  }
  const statusBySiteMap = new Map<string, Record<string, number>>();
  for (const row of statusBySite) {
    if (!row.currentSiteId) continue;
    const entry = statusBySiteMap.get(row.currentSiteId) ?? {};
    entry[row.currentStatus] = row._count._all;
    statusBySiteMap.set(row.currentSiteId, entry);
  }

  const allIds = [...new Set([...siteIds, ...hoursBySite.keys()])];
  const rows = allIds.map((siteId) => {
    const statuses = statusBySiteMap.get(siteId) ?? {};
    const equipmentCount = Object.values(statuses).reduce((sum, value) => sum + value, 0);
    const verifiedHours = hoursBySite.get(siteId) ?? 0;
    return {
      siteId,
      label: siteLabel.get(siteId) ?? siteId,
      projectId: siteProject.get(siteId) ?? null,
      equipmentCount,
      statusCounts: statuses,
      verifiedHours,
      utilizationPercent: null,
      avgVerifiedHoursPerUnit: equipmentCount > 0 ? Math.round((verifiedHours / equipmentCount) * 10) / 10 : null,
    };
  }).sort((a, b) => b.equipmentCount - a.equipmentCount || b.verifiedHours - a.verifiedHours);

  // Idle candidates: AVAILABLE/IDLE units with no verified hour delta in the period.
  const idleCandidates = await db.equipment.findMany({
    where: { AND: [where, { currentStatus: { in: ['AVAILABLE', 'IDLE'] } }] },
    select: { id: true, equipmentCode: true, name: true, currentStatus: true, currentProjectId: true, currentSiteId: true },
    orderBy: { equipmentCode: 'asc' },
  });
  const idleHours = await hoursForEquipmentIds(db, idleCandidates.map((row) => row.id), f);
  const idleFull = idleCandidates.filter((row) => (idleHours.get(row.id) ?? 0) === 0);
  const idleEquipment = idleFull.slice(0, 15).map((row) => ({
    equipmentId: row.id,
    equipmentCode: row.equipmentCode,
    name: row.name,
    currentStatus: row.currentStatus,
    projectId: row.currentProjectId,
    siteId: row.currentSiteId,
    periodHours: 0,
  }));

  // Underutilized: deployed units with the lowest verified hours in the period.
  const deployed = await db.equipment.findMany({
    where: { AND: [where, { currentStatus: { in: DEPLOYED_STATUSES } }] },
    select: { id: true, equipmentCode: true, name: true, currentStatus: true, currentProjectId: true, currentSiteId: true },
    orderBy: { equipmentCode: 'asc' },
  });
  const deployedHours = await hoursForEquipmentIds(db, deployed.map((row) => row.id), f);
  const deployedWithHours = deployed.map((row) => ({ row, hours: deployedHours.get(row.id) ?? 0 }));
  const deployedIdle = deployedWithHours.filter((entry) => entry.hours === 0);
  const underutilized = [...deployedWithHours]
    .sort((a, b) => a.hours - b.hours || a.row.equipmentCode.localeCompare(b.row.equipmentCode))
    .slice(0, 15)
    .map(({ row, hours }) => ({
      equipmentId: row.id,
      equipmentCode: row.equipmentCode,
      name: row.name,
      currentStatus: row.currentStatus,
      projectId: row.currentProjectId,
      siteId: row.currentSiteId,
      periodHours: hours,
    }));

  const countBy = (units: { currentProjectId: string | null; currentSiteId: string | null }[]) => {
    const byProject: Record<string, number> = {};
    const bySite: Record<string, number> = {};
    for (const unit of units) {
      if (unit.currentProjectId) byProject[unit.currentProjectId] = (byProject[unit.currentProjectId] ?? 0) + 1;
      if (unit.currentSiteId) bySite[unit.currentSiteId] = (bySite[unit.currentSiteId] ?? 0) + 1;
    }
    return { byProject, bySite };
  };
  const idleCounts = countBy(idleFull);
  const deployedIdleCounts = countBy(deployedIdle.map((entry) => entry.row));

  const unassigned = await db.equipment.count({ where: { AND: [where, { currentSiteId: null }] } });
  return {
    period: { from: f.from ?? null, through: f.through ?? null },
    sites: rows,
    unassignedSiteEquipment: unassigned,
    idleEquipment,
    underutilizedEquipment: underutilized,
    counts: {
      idleTotal: idleFull.length,
      deployedIdleTotal: deployedIdle.length,
      idleByProject: idleCounts.byProject,
      idleBySite: idleCounts.bySite,
      deployedIdleByProject: deployedIdleCounts.byProject,
      deployedIdleBySite: deployedIdleCounts.bySite,
    },
  };
}

export async function maintenanceAnalytics(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const where = equipmentWhere(actor, f);
  const rows = await db.equipment.findMany({
    where,
    select: {
      id: true, equipmentCode: true, name: true, currentStatus: true, currentProjectId: true, currentSiteId: true,
      latestVerifiedHours: true, lastMaintenanceHours: true, maintenanceIntervalHours: true,
    },
  });
  const schedules = await resolveMaintenanceSchedules(db, rows);
  const stateCounts: Record<string, number> = { NORMAL: 0, UPCOMING: 0, DUE: 0, OVERDUE: 0, NO_DATA: 0 };
  const priority: {
    equipmentId: string; equipmentCode: string; name: string; alertLevel: string;
    hoursUntilNextMaintenance: number | null; currentVerifiedHours: number | null; nextThreshold: number | null;
  }[] = [];
  for (const row of rows) {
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
    const level = summary.alertLevel ?? 'NO_DATA';
    stateCounts[level] = (stateCounts[level] ?? 0) + 1;
    if (summary.alertLevel && summary.alertLevel !== 'NORMAL') {
      priority.push({
        equipmentId: row.id,
        equipmentCode: row.equipmentCode,
        name: row.name,
        alertLevel: summary.alertLevel,
        hoursUntilNextMaintenance: summary.hoursUntilNextMaintenance,
        currentVerifiedHours: summary.currentVerifiedHours,
        nextThreshold: summary.nextThreshold,
      });
    }
  }
  priority.sort((a, b) => (a.hoursUntilNextMaintenance ?? Number.MAX_SAFE_INTEGER) - (b.hoursUntilNextMaintenance ?? Number.MAX_SAFE_INTEGER));

  const bounds = periodBounds(f.from, f.through);
  const attributeFilter = equipmentAttributeFilter(f);
  const equipmentClause = Object.keys(attributeFilter).length ? [{ equipment: { is: attributeFilter } }] : [];
  const [workOrders, breakdowns] = await Promise.all([
    db.workOrder.findMany({
      where: { AND: [...locationWhere(actor, f) as Prisma.WorkOrderWhereInput[], ...equipmentClause as Prisma.WorkOrderWhereInput[], ...(bounds.gte || bounds.lt ? [{ createdAt: bounds }] : [])] },
      select: { id: true, equipmentId: true, status: true, type: true, createdAt: true, completedAt: true, downtimeHours: true },
    }),
    db.breakdown.findMany({
      where: { AND: [...locationWhere(actor, f) as Prisma.BreakdownWhereInput[], ...equipmentClause as Prisma.BreakdownWhereInput[], ...(bounds.gte || bounds.lt ? [{ reportedAt: bounds }] : [])] },
      select: { id: true, reportedAt: true, status: true, severity: true },
    }),
  ]);

  const labels = bucketLabels(f.from, f.through);
  const labelSet = new Set(labels);
  const woCreated = new Map<string, number>();
  const woCompleted = new Map<string, number>();
  const breakdownsReported = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const order of workOrders) {
    const createdKey = bucketKey(order.createdAt, f.from, f.through);
    if (labelSet.has(createdKey)) bump(woCreated, createdKey);
    if (order.completedAt) {
      const completedKey = bucketKey(order.completedAt, f.from, f.through);
      if (labelSet.has(completedKey)) bump(woCompleted, completedKey);
    }
  }
  for (const breakdown of breakdowns) {
    const key = bucketKey(breakdown.reportedAt, f.from, f.through);
    if (labelSet.has(key)) bump(breakdownsReported, key);
  }

  const downtimeRows = workOrders.filter((order) => order.completedAt && order.downtimeHours !== null);
  const downtimeByEquipment = new Map<string, { equipmentId: string; downtimeHours: number; workOrders: number }>();
  for (const order of downtimeRows) {
    const entry = downtimeByEquipment.get(order.equipmentId) ?? { equipmentId: order.equipmentId, downtimeHours: 0, workOrders: 0 };
    entry.downtimeHours += Number(order.downtimeHours);
    entry.workOrders += 1;
    downtimeByEquipment.set(order.equipmentId, entry);
  }
  const downtimeIds = [...downtimeByEquipment.keys()].slice(0, 30);
  const downtimeEquipment = downtimeIds.length
    ? await db.equipment.findMany({ where: { id: { in: downtimeIds } }, select: { id: true, equipmentCode: true, name: true } })
    : [];
  const downtimeById = new Map(downtimeEquipment.map((row) => [row.id, row]));
  const downtimeComparison = [...downtimeByEquipment.values()]
    .sort((a, b) => b.downtimeHours - a.downtimeHours)
    .slice(0, 10)
    .map((entry) => {
      const equipment = downtimeById.get(entry.equipmentId);
      return {
        equipmentId: entry.equipmentId,
        equipmentCode: equipment?.equipmentCode ?? null,
        name: equipment?.name ?? null,
        downtimeHours: entry.downtimeHours,
        workOrders: entry.workOrders,
      };
    });

  return {
    period: { from: f.from ?? null, through: f.through ?? null, bucket: f.from && f.through && periodDays(f.from, f.through) <= 62 ? 'week' : 'month' },
    stateCounts,
    equipmentTracked: rows.length,
    approachingThreshold: priority.slice(0, 15),
    trends: {
      labels,
      workOrdersCreated: labels.map((label) => ({ period: label, count: woCreated.get(label) ?? 0 })),
      workOrdersCompleted: labels.map((label) => ({ period: label, count: woCompleted.get(label) ?? 0 })),
      breakdownsReported: labels.map((label) => ({ period: label, count: breakdownsReported.get(label) ?? 0 })),
    },
    downtime: {
      recordedWorkOrders: downtimeRows.length,
      completedWorkOrders: workOrders.filter((order) => order.completedAt).length,
      totalDowntimeHours: downtimeRows.reduce((sum, order) => sum + Number(order.downtimeHours ?? 0), 0),
      comparison: downtimeComparison,
    },
  };
}

/** Compact aggregate used by the AI analytics tool; numbers are always backend-computed. */
export async function analyticsSummary(db: PrismaClient, actor: Actor, f: AnalyticsFilters) {
  const [fleet, projects, sites, maintenance] = await Promise.all([
    fleetOverview(db, actor, f),
    projectAnalytics(db, actor, f),
    siteAnalytics(db, actor, f),
    maintenanceAnalytics(db, actor, f),
  ]);
  const counts = sites.counts;
  const idleUnitsFor = (kind: 'idleByProject' | 'idleBySite', id: string) => counts?.[kind]?.[id] ?? 0;
  const deployedIdleUnitsFor = (kind: 'deployedIdleByProject' | 'deployedIdleBySite', id: string) => counts?.[kind]?.[id] ?? 0;
  const projectSummaries = projects.projects.slice(0, 12).map((row) => ({
    projectId: row.projectId,
    label: row.label,
    equipment: row.equipmentCount,
    verifiedHours: row.verifiedHours,
    required: row.requiredQuantity,
    confirmed: row.confirmedQuantity,
    shortfall: row.shortfallQuantity,
    idleUnits: idleUnitsFor('idleByProject', row.projectId),
    deployedIdleUnits: deployedIdleUnitsFor('deployedIdleByProject', row.projectId),
    inactiveUnits: idleUnitsFor('idleByProject', row.projectId) + deployedIdleUnitsFor('deployedIdleByProject', row.projectId),
    avgVerifiedHoursPerUnit: row.avgVerifiedHoursPerUnit ?? null,
    underutilizationRank: null as number | null,
    inactiveRank: null as number | null,
  }));
  const siteSummaries = sites.sites.slice(0, 12).map((row) => ({
    siteId: row.siteId, projectId: row.projectId ?? null, label: row.label, equipment: row.equipmentCount,
    verifiedHours: row.verifiedHours, avgVerifiedHoursPerUnit: row.avgVerifiedHoursPerUnit ?? null,
    idleUnits: idleUnitsFor('idleBySite', row.siteId),
    deployedIdleUnits: deployedIdleUnitsFor('deployedIdleBySite', row.siteId),
    inactiveUnits: idleUnitsFor('idleBySite', row.siteId) + deployedIdleUnitsFor('deployedIdleBySite', row.siteId),
    inactiveRank: null as number | null,
  }));
  const rankedByHours = projectSummaries.filter((row) => row.avgVerifiedHoursPerUnit !== null).sort((a, b) => (a.avgVerifiedHoursPerUnit ?? 0) - (b.avgVerifiedHoursPerUnit ?? 0));
  const rankedByInactive = [...projectSummaries].sort((a, b) => b.inactiveUnits - a.inactiveUnits || b.shortfall - a.shortfall);
  const rankedByShortfall = [...projectSummaries].sort((a, b) => b.shortfall - a.shortfall);
  const rankedSites = [...siteSummaries].sort((a, b) => b.inactiveUnits - a.inactiveUnits || b.equipment - a.equipment);
  const topRisk = maintenance.approachingThreshold[0] ?? null;
  const hourRank = new Map(rankedByHours.map((row, index) => [row.projectId, index + 1]));
  const inactiveRank = new Map(rankedByInactive.map((row, index) => [row.projectId, index + 1]));
  const siteInactiveRank = new Map(rankedSites.map((row, index) => [row.siteId, index + 1]));
  for (const row of projectSummaries) {
    row.underutilizationRank = hourRank.get(row.projectId) ?? null;
    row.inactiveRank = inactiveRank.get(row.projectId) ?? null;
  }
  for (const row of siteSummaries) {
    row.inactiveRank = siteInactiveRank.get(row.siteId) ?? null;
  }
  return {
    period: { from: f.from ?? null, through: f.through ?? null },
    fleet: {
      equipment: fleet.totals.equipment,
      available: fleet.totals.available,
      deployed: fleet.totals.deployed,
      underMaintenance: fleet.totals.underMaintenance,
      underRepair: fleet.totals.underRepair,
      verifiedHoursInPeriod: fleet.totals.verifiedHoursInPeriod,
      utilizationPercent: null,
      utilizationUnavailableReason: ANALYTICS_UNAVAILABLE_REASON,
      topEquipmentByHours: fleet.topEquipment.slice(0, 5).map((row) => ({ code: row.equipmentCode, hours: row.periodHours })),
    },
    projects: projectSummaries,
    sites: siteSummaries,
    highlights: {
      leastUtilizedProject: rankedByHours[0] ? { label: rankedByHours[0].label, avgVerifiedHoursPerUnit: rankedByHours[0].avgVerifiedHoursPerUnit, inactiveUnits: rankedByHours[0].inactiveUnits } : null,
      mostInactiveProject: rankedByInactive[0] && rankedByInactive[0].inactiveUnits > 0 ? { label: rankedByInactive[0].label, inactiveUnits: rankedByInactive[0].inactiveUnits, idleUnits: rankedByInactive[0].idleUnits, deployedIdleUnits: rankedByInactive[0].deployedIdleUnits } : null,
      largestShortfallProject: rankedByShortfall[0] && rankedByShortfall[0].shortfall > 0 ? { label: rankedByShortfall[0].label, shortfallQuantity: rankedByShortfall[0].shortfall, requiredQuantity: rankedByShortfall[0].required, confirmedQuantity: rankedByShortfall[0].confirmed } : null,
      mostIdleSite: rankedSites[0] && rankedSites[0].inactiveUnits > 0 ? { label: rankedSites[0].label, inactiveUnits: rankedSites[0].inactiveUnits } : null,
      topMaintenanceRisk: topRisk ? { equipmentCode: topRisk.equipmentCode, alertLevel: topRisk.alertLevel, hoursUntilNextMaintenance: topRisk.hoursUntilNextMaintenance } : null,
    },
    idleCount: counts?.idleTotal ?? sites.idleEquipment.length,
    deployedIdleCount: counts?.deployedIdleTotal ?? sites.underutilizedEquipment.length,
    maintenance: {
      normal: maintenance.stateCounts.NORMAL ?? 0,
      upcoming: maintenance.stateCounts.UPCOMING ?? 0,
      due: maintenance.stateCounts.DUE ?? 0,
      overdue: maintenance.stateCounts.OVERDUE ?? 0,
      noData: maintenance.stateCounts.NO_DATA ?? 0,
      topRisks: maintenance.approachingThreshold.slice(0, 8).map((row) => ({ equipmentId: row.equipmentId, code: row.equipmentCode, level: row.alertLevel, hoursUntil: row.hoursUntilNextMaintenance })),
      breakdownsInPeriod: maintenance.trends.breakdownsReported.reduce((sum, row) => sum + row.count, 0),
      workOrdersInPeriod: maintenance.trends.workOrdersCreated.reduce((sum, row) => sum + row.count, 0),
      downtimeHoursRecorded: maintenance.downtime.totalDowntimeHours,
    },
  };
}
