import type { Prisma, PrismaClient } from '@prisma/client';

type ScheduleClient = Pick<PrismaClient, 'maintenanceSchedule'> | Pick<Prisma.TransactionClient, 'maintenanceSchedule'>;
type Schedule = { intervalHours: number; upcomingAtOrBelowHours: number; effectiveFrom: string | null };

export function businessDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Resolve at the business date, leaving legacy equipment overrides intact. */
export async function resolveMaintenanceSchedule(db: ScheduleClient, equipmentId: string, legacyInterval: number, asOf = businessDate()) {
  const schedule = await db.maintenanceSchedule.findFirst({
    where: { equipmentId, effectiveFrom: { lte: new Date(`${asOf}T00:00:00.000Z`) } },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
  });
  return schedule
    ? { intervalHours: Number(schedule.intervalHours), upcomingAtOrBelowHours: Number(schedule.upcomingHours), effectiveFrom: schedule.effectiveFrom.toISOString().slice(0, 10) }
    : { intervalHours: legacyInterval, upcomingAtOrBelowHours: 50, effectiveFrom: null };
}

export async function resolveMaintenanceSchedules(db: ScheduleClient, equipment: { id: string; maintenanceIntervalHours: unknown }[], asOf = businessDate()): Promise<Map<string, Schedule>> {
  const result = new Map<string, Schedule>(equipment.map(row => [row.id, { intervalHours: Number(row.maintenanceIntervalHours), upcomingAtOrBelowHours: 50, effectiveFrom: null }]));
  if (!equipment.length) return result;
  const rows = await db.maintenanceSchedule.findMany({ where: { equipmentId: { in: equipment.map(row => row.id) }, effectiveFrom: { lte: new Date(`${asOf}T00:00:00.000Z`) } }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] });
  const seen = new Set<string>();
  for (const row of rows) if (!seen.has(row.equipmentId)) {
    seen.add(row.equipmentId);
    result.set(row.equipmentId, { intervalHours: Number(row.intervalHours), upcomingAtOrBelowHours: Number(row.upcomingHours), effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10) });
  }
  return result;
}
