export const HUMAN_ROLES = [
  'ADMINISTRATOR',
  'PROJECT_DIRECTOR',
  'PROJECT_MANAGER',
  'SITE_SUPERVISOR',
  'MAINTENANCE_ENGINEER',
  'MANAGEMENT',
] as const;
export type HumanRole = (typeof HUMAN_ROLES)[number];

export const PERMISSION_KEYS = [
  'users.manage', 'settings.manage', 'equipment.read', 'equipment.create', 'equipment.update', 'equipment.decommission',
  'projects.read', 'projects.manage', 'sites.read', 'sites.manage', 'requirements.read', 'requirements.create',
  'requirements.submit', 'requirements.review', 'allocations.read', 'allocations.request', 'allocations.approve',
  'allocations.dispatch', 'allocations.deploy', 'allocations.release', 'movements.read', 'movements.request',
  'movements.approve', 'movements.dispatch', 'movements.receive', 'readings.read', 'readings.submit', 'readings.verify',
  'readings.correct', 'maintenance.read', 'maintenance.create', 'maintenance.update', 'maintenance.complete',
  'maintenance.verify', 'maintenance.configure', 'repairs.read', 'repairs.report', 'repairs.update',
  'repairs.return_to_service', 'notifications.read', 'notifications.manage', 'reports.read', 'reports.export', 'audit.read',
  'attachments.read', 'attachments.upload', 'ai.use', 'ai.configure',
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

const sharedRead = ['projects.read', 'sites.read', 'equipment.read', 'requirements.read', 'allocations.read', 'movements.read', 'readings.read', 'maintenance.read', 'repairs.read', 'notifications.read', 'reports.read', 'attachments.read', 'ai.use'] as const;
const admin = [...PERMISSION_KEYS];
const director = [...sharedRead, 'projects.manage', 'sites.manage', 'equipment.create', 'equipment.update', 'equipment.decommission', 'requirements.create', 'requirements.submit', 'requirements.review', 'allocations.approve', 'allocations.dispatch', 'allocations.deploy', 'allocations.release', 'movements.request', 'movements.approve', 'movements.dispatch', 'movements.receive', 'readings.submit', 'readings.correct', 'maintenance.create', 'maintenance.update', 'maintenance.complete', 'maintenance.verify', 'maintenance.configure', 'repairs.report', 'repairs.update', 'repairs.return_to_service', 'reports.export', 'audit.read'] as const satisfies readonly PermissionKey[];
const manager = [...sharedRead, 'requirements.create', 'requirements.submit', 'allocations.request', 'allocations.dispatch', 'allocations.deploy', 'allocations.release', 'movements.request', 'readings.submit', 'readings.correct', 'repairs.report', 'reports.export'] as const satisfies readonly PermissionKey[];
const siteSupervisor = [...sharedRead, 'requirements.create', 'requirements.submit', 'movements.request', 'movements.receive', 'readings.submit', 'repairs.report'] as const satisfies readonly PermissionKey[];
const maintenanceEngineer = [...sharedRead, 'readings.submit', 'readings.verify', 'readings.correct', 'maintenance.create', 'maintenance.update', 'maintenance.complete', 'maintenance.verify', 'maintenance.configure', 'repairs.report', 'repairs.update', 'repairs.return_to_service', 'reports.export'] as const satisfies readonly PermissionKey[];
const management = [...sharedRead] as const satisfies readonly PermissionKey[];

export const ROLE_PERMISSIONS: Record<HumanRole, readonly PermissionKey[]> = {
  ADMINISTRATOR: admin,
  PROJECT_DIRECTOR: director,
  PROJECT_MANAGER: manager,
  SITE_SUPERVISOR: siteSupervisor,
  MAINTENANCE_ENGINEER: maintenanceEngineer,
  MANAGEMENT: management,
};

export function effectivePermissions(role: HumanRole, grants: readonly { permission: string; granted: boolean }[]): PermissionKey[] {
  const permissions = new Set<PermissionKey>(ROLE_PERMISSIONS[role]);
  for (const grant of grants) {
    if (!PERMISSION_KEYS.includes(grant.permission as PermissionKey)) continue;
    const key = grant.permission as PermissionKey;
    if (grant.granted) permissions.add(key);
    else permissions.delete(key);
  }
  return [...permissions];
}
