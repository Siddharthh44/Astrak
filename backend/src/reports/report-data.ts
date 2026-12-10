import { Prisma, type PrismaClient } from '@prisma/client';
import type { Actor } from '../http/types.js';
import { ApiError } from '../http/errors.js';
import { supplementalReport, type ReportData } from './supplemental.js';

export type ReportFilter = { from?: string; through?: string; projectId?: string; siteId?: string };
export type ReportQuery = ReportFilter & { page: number; pageSize: number };

export function authorizeReportScope(actor: Actor, type: string, q: ReportFilter): void {
  if (q.projectId && actor.role !== 'ADMINISTRATOR' && !actor.projectIds.includes(q.projectId)) throw new ApiError(403, 'FORBIDDEN', 'The requested action is not permitted.');
  if (q.siteId && (actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0) && !actor.siteIds.includes(q.siteId)) throw new ApiError(403, 'FORBIDDEN', 'The requested action is not permitted.');
  if (type === 'AUDIT_ACTIVITY' && (q.projectId || q.siteId || !actor.permissions.includes('audit.read'))) throw new ApiError(403, 'FORBIDDEN', 'The requested action is not permitted.');
}

export async function queryReportPage(db: PrismaClient, type: string, actor: Actor, q: ReportQuery): Promise<ReportData> {
  authorizeReportScope(actor, type, q);
  const siteRestricted = actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0;
  const start = q.from ? new Date(`${q.from}T00:00:00+05:30`) : undefined;
  const end = q.through ? new Date(new Date(`${q.through}T00:00:00+05:30`).getTime() + 86_400_000) : undefined;
  const pagination = { skip: (q.page - 1) * q.pageSize, take: q.pageSize };
  if (type === 'EQUIPMENT_INVENTORY') {
    const AND: Prisma.EquipmentWhereInput[] = [];
    if (actor.role !== 'ADMINISTRATOR') AND.push({ currentProjectId: { in: actor.projectIds } }, ...(siteRestricted ? [{ currentSiteId: { in: actor.siteIds } }] : []));
    if (q.projectId) AND.push({ currentProjectId: q.projectId });
    if (q.siteId) AND.push({ currentSiteId: q.siteId });
    if (start || end) AND.push({ createdAt: { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) } });
    const where = { AND };
    const [items, total] = await db.$transaction([db.equipment.findMany({ where, select: { id: true, equipmentCode: true, name: true, categoryId: true, currentStatus: true, currentProjectId: true, currentSiteId: true, latestVerifiedHours: true, createdAt: true }, orderBy: { equipmentCode: 'asc' }, ...pagination }), db.equipment.count({ where })]);
    return { total, rows: items.map(x => ({ ...x, latestVerifiedHours: x.latestVerifiedHours === null ? null : Number(x.latestVerifiedHours), createdAt: x.createdAt.toISOString() })), columns: [{ key: 'equipmentCode', label: 'Code' }, { key: 'name', label: 'Equipment' }, { key: 'categoryId', label: 'Category' }, { key: 'currentStatus', label: 'Status' }, { key: 'currentProjectId', label: 'Project' }, { key: 'currentSiteId', label: 'Site' }, { key: 'latestVerifiedHours', label: 'Verified hours' }] };
  }
  if (type === 'ALLOCATIONS') {
    const AND: Prisma.AllocationWhereInput[] = [];
    if (actor.role !== 'ADMINISTRATOR') AND.push({ projectId: { in: actor.projectIds } }, ...(siteRestricted ? [{ siteId: { in: actor.siteIds } }] : []));
    if (q.projectId) AND.push({ projectId: q.projectId });
    if (q.siteId) AND.push({ siteId: q.siteId });
    if (q.from) AND.push({ OR: [{ status: 'RELEASED', actualReleaseDate: { gte: new Date(q.from) } }, { status: { not: 'RELEASED' }, OR: [{ expectedReleaseDate: null }, { expectedReleaseDate: { gte: new Date(q.from) } }] }] });
    if (q.through) AND.push({ plannedDeploymentDate: { lte: new Date(q.through) } });
    const where = { AND };
    const [items, total] = await db.$transaction([db.allocation.findMany({ where, select: { id: true, equipmentId: true, projectId: true, siteId: true, status: true, plannedDeploymentDate: true, expectedReleaseDate: true, actualReleaseDate: true }, orderBy: { createdAt: 'desc' }, ...pagination }), db.allocation.count({ where })]);
    return { total, rows: items.map(x => ({ ...x, plannedDeploymentDate: x.plannedDeploymentDate.toISOString().slice(0, 10), expectedReleaseDate: x.expectedReleaseDate?.toISOString().slice(0, 10) ?? null, actualReleaseDate: x.actualReleaseDate?.toISOString().slice(0, 10) ?? null })), columns: [{ key: 'equipmentId', label: 'Equipment' }, { key: 'projectId', label: 'Project' }, { key: 'siteId', label: 'Site' }, { key: 'status', label: 'Status' }, { key: 'plannedDeploymentDate', label: 'Start' }, { key: 'expectedReleaseDate', label: 'Expected release' }, { key: 'actualReleaseDate', label: 'Actual release' }] };
  }
  if (type === 'OPERATING_HOURS') {
    const AND: Prisma.HourReadingWhereInput[] = [];
    if (actor.role !== 'ADMINISTRATOR') AND.push({ projectId: { in: actor.projectIds } }, ...(siteRestricted ? [{ siteId: { in: actor.siteIds } }] : []));
    if (q.projectId) AND.push({ projectId: q.projectId });
    if (q.siteId) AND.push({ siteId: q.siteId });
    if (start || end) AND.push({ readAt: { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) } });
    const where = { AND };
    const [items, total] = await db.$transaction([db.hourReading.findMany({ where, select: { id: true, equipmentId: true, projectId: true, siteId: true, readAt: true, submittedHours: true, deltaHours: true, status: true }, orderBy: { readAt: 'desc' }, ...pagination }), db.hourReading.count({ where })]);
    return { total, rows: items.map(x => ({ ...x, readAt: x.readAt.toISOString(), submittedHours: Number(x.submittedHours), deltaHours: x.deltaHours === null ? null : Number(x.deltaHours) })), columns: [{ key: 'equipmentId', label: 'Equipment' }, { key: 'projectId', label: 'Project' }, { key: 'siteId', label: 'Site' }, { key: 'readAt', label: 'Reading time (UTC)' }, { key: 'submittedHours', label: 'Meter hours' }, { key: 'deltaHours', label: 'Delta hours' }, { key: 'status', label: 'Verification status' }] };
  }
  return supplementalReport(db, type, actor, q);
}
