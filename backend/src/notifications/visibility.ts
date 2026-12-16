import type { Prisma, PrismaClient } from '@prisma/client';
import { effectivePermissions, type PermissionKey } from '../auth/policy.js';
import type { Actor } from '../http/types.js';

type Client = Prisma.TransactionClient | PrismaClient;
type Visibility = {
  id?: { in: string[] };
  recipientId?: string;
  kind?: { notIn: string[] };
  OR?: { resourceType: { in: string[] }; resourceId: { in: string[] } }[];
};

export async function notificationVisibility(db: Client, userId: string, actor?: Actor): Promise<Visibility> {
  if (!actor) {
    const user = await db.user.findUnique({ where: { id: userId }, include: { grants: true, projectAccess: true, siteAccess: true } });
    if (!user) return { id: { in: [] } };
    actor = {
      id: user.id, status: user.status, role: user.role, permissions: effectivePermissions(user.role, user.grants),
      projectIds: user.projectAccess.map(({ projectId }) => projectId),
      siteIds: user.siteAccess.map(({ siteId }) => siteId),
    };
  }
  if (actor.id !== userId || actor.status !== 'ACTIVE' || !actor.permissions.includes('notifications.read')) return { id: { in: [] } };

  const { role, projectIds, siteIds, permissions } = actor;
  const global = role === 'ADMINISTRATOR' || role === 'PROJECT_DIRECTOR';
  const restricted = role === 'SITE_SUPERVISOR' || siteIds.length > 0;
  const scoped = { projectId: { in: projectIds }, ...(restricted ? { siteId: { in: siteIds } } : {}) };
  const scope = global ? {} : scoped;
  const select = { id: true } as const;
  const has = (key: PermissionKey) => permissions.includes(key);
  const resources = [
    ['EQUIPMENT', 'equipment', has('equipment.read') && db.equipment.findMany({ where: global ? {} : {
      currentProjectId: { in: projectIds }, ...(restricted ? { currentSiteId: { in: siteIds } } : {}),
    }, select })],
    ['ALLOCATION', 'allocation', has('allocations.read') && db.allocation.findMany({ where: role === 'ADMINISTRATOR' ? {} : scoped, select })],
    ['MOVEMENT', 'movement', has('movements.read') && db.movement.findMany({ select: { id: true, fromLocation: true, toLocation: true } }).then((rows) =>
      rows.filter((row) => role === 'ADMINISTRATOR' || [row.fromLocation, row.toLocation].some((raw) => {
        const location = raw as { projectId?: string | null; siteId?: string | null };
        return !!location.projectId && projectIds.includes(location.projectId) && (!restricted || !!location.siteId && siteIds.includes(location.siteId));
      })))],
    ['REQUIREMENT', 'requirement', has('requirements.read') && db.requirement.findMany({ where: scope, select })],
    ['HOUR_READING', 'hour_reading', has('readings.read') && db.hourReading.findMany({ where: scope, select })],
    ['WORK_ORDER', 'work_order', has('maintenance.read') && db.workOrder.findMany({ where: scope, select })],
    ['BREAKDOWN', 'breakdown', has('repairs.read') && db.breakdown.findMany({ where: scope, select })],
  ] as const;
  const visible = await Promise.all(resources.map(async ([type, legacyType, query]) => {
    const rows = await query;
    return rows ? [{ resourceType: { in: [type, legacyType] }, resourceId: { in: rows.map(({ id }) => id) } }] : [];
  }));

  const excluded: string[] = [];
  if (!has('maintenance.update')) excluded.push('WORK_ORDER_ACTION_REQUIRED');
  if (!has('repairs.update')) excluded.push('BREAKDOWN_REPORTED');
  if (!has('allocations.release')) excluded.push('ALLOCATION_RELEASE_DUE', 'ALLOCATION_RELEASE_OVERDUE');
  if (role !== 'PROJECT_DIRECTOR' || !has('requirements.review')) excluded.push('REQUIREMENT_SUBMITTED');
  if (role !== 'PROJECT_DIRECTOR' || !has('allocations.approve')) excluded.push('ALLOCATION_SUBMITTED');
  if (!has('maintenance.verify')) excluded.push('MAINTENANCE_VERIFICATION_REQUIRED');
  return { recipientId: userId, kind: { notIn: excluded }, OR: visible.flat() };
}
