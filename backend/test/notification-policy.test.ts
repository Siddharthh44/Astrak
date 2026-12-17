import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { scopedRecipients, enqueueMaintenanceAlert, MAINTENANCE_UPCOMING_WINDOW_HOURS } from '../src/notifications/outbox.js';
import { notificationVisibility } from '../src/notifications/visibility.js';

describe('notification recipient and maintenance policy', () => {
  it('includes administrators globally while keeping site-scoped recipients within their site', async () => {
    const users = [
      { id: 'admin', role: 'ADMINISTRATOR', grants: [], siteAccess: [] },
      { id: 'engineer-in-site', role: 'MAINTENANCE_ENGINEER', grants: [], siteAccess: [{ siteId: 'site-1' }] },
      { id: 'engineer-other-site', role: 'MAINTENANCE_ENGINEER', grants: [], siteAccess: [{ siteId: 'site-2' }] },
      { id: 'manager-project-wide', role: 'PROJECT_MANAGER', grants: [], siteAccess: [] },
    ];
    const findMany = vi.fn().mockResolvedValue(users);
    const recipients = await scopedRecipients({ user: { findMany } } as unknown as Prisma.TransactionClient, 'project-1', 'site-1', {
      roles: ['ADMINISTRATOR', 'MAINTENANCE_ENGINEER', 'PROJECT_MANAGER'], permission: 'maintenance.read',
    });

    expect(findMany.mock.calls[0]?.[0].where.OR).toEqual([
      { role: 'ADMINISTRATOR' }, { projectAccess: { some: { projectId: 'project-1' } } },
    ]);
    expect(recipients).toEqual(['admin', 'engineer-in-site', 'manager-project-wide']);
  });

  it('keeps administrators eligible for unassigned equipment without widening other roles', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: 'admin', role: 'ADMINISTRATOR', grants: [], siteAccess: [] },
    ]);
    const recipients = await scopedRecipients({ user: { findMany } } as unknown as Prisma.TransactionClient, null, null, {
      roles: ['ADMINISTRATOR', 'MAINTENANCE_ENGINEER'], permission: 'maintenance.read',
    });

    expect(findMany.mock.calls[0]?.[0].where.OR).toEqual([{ role: 'ADMINISTRATOR' }]);
    expect(recipients).toEqual(['admin']);
  });

  it('keeps project directors within their assigned project and site visibility', async () => {
    const equipmentFindMany = vi.fn().mockResolvedValue([{ id: 'equipment-1' }]);
    const allocationFindMany = vi.fn().mockResolvedValue([]);
    const movementFindMany = vi.fn().mockResolvedValue([]);
    const emptyFindMany = vi.fn().mockResolvedValue([]);
    const db = {
      user: { findUnique: vi.fn().mockResolvedValue({
        status: 'ACTIVE', role: 'PROJECT_DIRECTOR', grants: [],
        projectAccess: [{ projectId: 'project-1' }], siteAccess: [{ siteId: 'site-1' }],
      }) },
      equipment: { findMany: equipmentFindMany }, allocation: { findMany: allocationFindMany },
      movement: { findMany: movementFindMany }, requirement: { findMany: emptyFindMany },
      hourReading: { findMany: emptyFindMany }, workOrder: { findMany: emptyFindMany }, breakdown: { findMany: emptyFindMany },
    };

    const filter = await notificationVisibility(db as unknown as Prisma.TransactionClient, 'director');
    expect(equipmentFindMany).toHaveBeenCalledWith({
      where: { currentProjectId: { in: ['project-1'] }, currentSiteId: { in: ['site-1'] } }, select: { id: true },
    });
    expect(filter.OR).toContainEqual({ resourceType: { in: ['EQUIPMENT', 'equipment'] }, resourceId: { in: ['equipment-1'] } });
  });

  it('uses verified hours and the effective interval with a 1–25 hour upcoming band', async () => {
    expect(MAINTENANCE_UPCOMING_WINDOW_HOURS).toBe(25);
    const created: Array<{ kind: string; idempotencyKey: string }> = [];
    const tx = {
      maintenanceSchedule: { findFirst: vi.fn().mockResolvedValue({ intervalHours: 250, upcomingHours: 50, effectiveFrom: new Date('2026-01-01'), createdAt: new Date('2026-01-01'), id: 'schedule-1' }) },
      user: { findMany: vi.fn().mockResolvedValue([{ id: 'admin', role: 'ADMINISTRATOR', grants: [], siteAccess: [] }]) },
      project: { findUnique: vi.fn().mockResolvedValue({ name: 'Project' }) },
      site: { findUnique: vi.fn().mockResolvedValue({ name: 'Site' }) },
      notificationOutbox: { createMany: vi.fn(async ({ data }: { data: Array<{ kind: string; idempotencyKey: string }> }) => { created.push(...data); return { count: data.length }; }) },
    };
    const equipment = (hours: number) => ({ id: 'equipment-1', equipmentCode: 'AST-1', name: 'Loader', currentProjectId: 'project-1', currentSiteId: 'site-1', latestVerifiedHours: hours, lastMaintenanceHours: 100, maintenanceIntervalHours: 100 });

    for (const hours of [324, 325, 349, 350, 351, 376]) {
      await enqueueMaintenanceAlert(tx as unknown as Prisma.TransactionClient, equipment(hours) as never);
    }

    expect(created.map(({ kind }) => kind)).toEqual([
      'MAINTENANCE_UPCOMING', 'MAINTENANCE_UPCOMING', 'MAINTENANCE_DUE', 'MAINTENANCE_OVERDUE', 'MAINTENANCE_OVERDUE',
    ]);
    expect(tx.notificationOutbox.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
    expect(new Set(created.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(3);
  });
});
