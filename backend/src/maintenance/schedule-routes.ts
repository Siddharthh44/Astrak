import { Prisma, type PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { authorizeMutation } from '../auth/transaction-authorization.js';
import { ApiError, notFound } from '../http/errors.js';
import { validate } from '../http/validation.js';
import { equipmentIdParams } from '../http/schemas.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';
import { enqueueMaintenanceAlert } from '../notifications/outbox.js';
import { resolveMaintenanceSchedule } from './schedule.js';

const effectiveDate = z.string().date().refine(value => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const bodySchema = z.object({ intervalHours: z.number().finite().positive().lt(1e35), alertBands: z.object({ upcomingAtOrBelowHours: z.number().finite().nonnegative().lt(1e35).optional() }).strict().optional(), effectiveFrom: effectiveDate, reason: z.string().trim().min(1).max(2000) }).strict();

export function createScheduleRouter(repository: AstrakRepository, db: PrismaClient) {
  const router = Router();
  router.patch('/equipment/:equipmentId/maintenance-schedule', requireAuth(repository), requirePermission('maintenance.configure'), requireCsrf, validate('params', equipmentIdParams), validate('body', bodySchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const body = res.locals.validated.body as z.infer<typeof bodySchema>;
    const actor = req.actor!;
    try {
      const result = await db.$transaction(async tx => {
        await authorizeMutation(tx, actor, 'maintenance.configure');
        await tx.$queryRaw`SELECT id FROM equipment WHERE id=${equipmentId}::uuid FOR UPDATE`;
        const equipment = await tx.equipment.findUnique({ where: { id: equipmentId } });
        if (!equipment) throw notFound();
        if (actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && (!equipment.currentProjectId || !actor.projectIds.includes(equipment.currentProjectId) || ((actor.role === 'SITE_SUPERVISOR' || actor.siteIds.length > 0) && (!equipment.currentSiteId || !actor.siteIds.includes(equipment.currentSiteId))))) throw notFound();
        const previous = await resolveMaintenanceSchedule(tx, equipmentId, Number(equipment.maintenanceIntervalHours));
        const last = await tx.maintenanceSchedule.findFirst({ where: { equipmentId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
        const createdAt = new Date(Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1));
        const schedule = await tx.maintenanceSchedule.create({ data: { equipmentId, intervalHours: body.intervalHours, upcomingHours: body.alertBands?.upcomingAtOrBelowHours ?? previous.upcomingAtOrBelowHours, effectiveFrom: new Date(`${body.effectiveFrom}T00:00:00.000Z`), configuredById: actor.id, createdAt } });
        await tx.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: 'MAINTENANCE_SCHEDULE_UPDATED', resourceType: 'EQUIPMENT', resourceId: equipmentId, requestId: req.requestId, outcome: 'SUCCESS', reason: body.reason, before: previous, after: { intervalHours: Number(schedule.intervalHours), upcomingAtOrBelowHours: Number(schedule.upcomingHours), effectiveFrom: body.effectiveFrom } } });
        await enqueueMaintenanceAlert(tx, equipment);
        const summary = calculateMaintenanceSummary({ id: equipment.id, currentProjectId: equipment.currentProjectId, currentSiteId: equipment.currentSiteId, latestVerifiedHours: equipment.latestVerifiedHours === null ? null : Number(equipment.latestVerifiedHours), lastMaintenanceHours: equipment.lastMaintenanceHours === null ? null : Number(equipment.lastMaintenanceHours), maintenanceIntervalHours: Number(schedule.intervalHours), upcomingAtOrBelowHours: Number(schedule.upcomingHours) });
        return { equipmentId, intervalHours: Number(schedule.intervalHours), alertBands: { upcomingAtOrBelowHours: Number(schedule.upcomingHours) }, effectiveFrom: body.effectiveFrom, nextThreshold: summary.nextThreshold, hoursUntilNextMaintenance: summary.hoursUntilNextMaintenance, alertLevel: summary.alertLevel };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      res.json({ data: result, meta: { requestId: req.requestId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2034' || error.code === 'P2010' && error.meta?.code === '40001')) throw new ApiError(409, 'CONFLICT', 'The schedule changed concurrently; retry.');
      throw error;
    }
  });
  return router;
}
