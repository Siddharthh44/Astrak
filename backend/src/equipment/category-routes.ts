import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { authorizeMutation } from '../auth/transaction-authorization.js';
import { conflict, notFound } from '../http/errors.js';
import { validate } from '../http/validation.js';

const uuid = z.string().uuid();
const code = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/).transform((value) => value.toUpperCase());
const list = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  active: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  sort: z.enum(['code', 'name', 'createdAt']).default('code'),
  order: z.enum(['asc', 'desc']).default('asc'),
}).strict();
const create = z.object({
  code,
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
}).strict();
const patch = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  active: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const params = z.object({ categoryId: uuid }).strict();
const timelineParams = z.object({ equipmentId: uuid }).strict();
const timelineQuery = z.object({
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(),
  eventType: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(['occurredAt', 'eventType']).default('occurredAt'), order: z.enum(['asc', 'desc']).default('desc'),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);
const dto = (row: { id: string; code: string; name: string; description: string | null; active: boolean }) => ({
  id: row.id, code: row.code, name: row.name, description: row.description, active: row.active,
});

export function createCategoryRouter(repository: AstrakRepository, db: PrismaClient) {
  const router = Router();
  const auth = requireAuth(repository);

  router.get('/equipment/:equipmentId/timeline', auth, requirePermission('equipment.read'), validate('params', timelineParams), validate('query', timelineQuery), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as z.infer<typeof timelineParams>;
    const query = res.locals.validated.query as z.infer<typeof timelineQuery>;
    const actor = req.actor!;
    if (!await repository.findEquipmentInScope(equipmentId, actor)) throw notFound();
    const global = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
    const projectWhere = global ? {} : { projectId: { in: actor.projectIds } };
    const siteWhere = global || !actor.siteIds.length ? {} : { siteId: { in: actor.siteIds } };
    const [allocations, movements, readings, workOrders, breakdowns, meterEvents] = await Promise.all([
      db.allocation.findMany({ where: { equipmentId, ...projectWhere, ...siteWhere }, select: { id: true } }),
      db.movement.findMany({ where: { equipmentId }, select: { id: true, fromLocation: true, toLocation: true } }),
      db.hourReading.findMany({ where: { equipmentId, ...projectWhere, ...siteWhere }, select: { id: true } }),
      db.workOrder.findMany({ where: { equipmentId, ...projectWhere, ...siteWhere }, select: { id: true } }),
      db.breakdown.findMany({ where: { equipmentId, ...projectWhere, ...siteWhere }, select: { id: true } }),
      db.meterEvent.findMany({ where: { equipmentId }, select: { id: true } }),
    ]);
    const movementIds = movements.filter((movement) => {
      if (global) return true;
      const visible = (value: unknown) => {
        const location = value as { projectId?: string | null; siteId?: string | null } | null;
        return !!location?.projectId && actor.projectIds.includes(location.projectId)
          && (!actor.siteIds.length || !!location.siteId && actor.siteIds.includes(location.siteId));
      };
      return visible(movement.fromLocation) || visible(movement.toLocation);
    }).map((movement) => movement.id);
    const references: { resourceType: string | { in: string[] }; resourceId: string | { in: string[] } }[] = [
      { resourceType: { in: ['EQUIPMENT', 'equipment'] }, resourceId: equipmentId },
      { resourceType: { in: ['ALLOCATION', 'allocation'] }, resourceId: { in: allocations.map((row) => row.id) } },
      { resourceType: { in: ['MOVEMENT', 'movement'] }, resourceId: { in: movementIds } },
      { resourceType: { in: ['HOUR_READING', 'hour_reading'] }, resourceId: { in: readings.map((row) => row.id) } },
      { resourceType: { in: ['WORK_ORDER', 'work_order'] }, resourceId: { in: workOrders.map((row) => row.id) } },
      { resourceType: { in: ['BREAKDOWN', 'breakdown'] }, resourceId: { in: breakdowns.map((row) => row.id) } },
      { resourceType: { in: ['METER_EVENT', 'meter_event'] }, resourceId: { in: meterEvents.map((row) => row.id) } },
    ];
    const where: Prisma.AuditEventWhereInput = {
      OR: references,
      ...(query.eventType ? { action: query.eventType } : {}),
      ...((query.from || query.to) ? { occurredAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } } : {}),
    };
    const [events, total] = await db.$transaction([
      db.auditEvent.findMany({ where, select: { id: true, resourceType: true, resourceId: true, action: true, occurredAt: true }, orderBy: [{ [query.sort === 'eventType' ? 'action' : 'occurredAt']: query.order }, { id: query.order }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      db.auditEvent.count({ where }),
    ]);
    res.json({ data: events.map((event) => ({ id: event.id, equipmentId, eventType: event.action, occurredAt: event.occurredAt.toISOString(), sourceRecord: { type: event.resourceType.toUpperCase(), id: event.resourceId }, responsibleUserId: null, notes: null })), meta: { requestId: req.requestId, page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) } });
  });

  router.get('/equipment-categories', auth, requirePermission('equipment.read'), validate('query', list), async (req, res) => {
    const query = res.locals.validated.query as z.infer<typeof list>;
    const where = query.active === undefined ? {} : { active: query.active };
    const [rows, total] = await db.$transaction([
      db.equipmentCategory.findMany({ where, orderBy: [{ [query.sort]: query.order }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      db.equipmentCategory.count({ where }),
    ]);
    res.json({ data: rows.map(dto), meta: { requestId: req.requestId, page: query.page, pageSize: query.pageSize, total, totalPages: total ? Math.ceil(total / query.pageSize) : 0 } });
  });

  router.post('/equipment-categories', auth, requirePermission('settings.manage'), requireCsrf, validate('body', create), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof create>;
    try {
      const row = await db.$transaction(async (tx) => {
        await authorizeMutation(tx, req.actor!, 'settings.manage');
        const created = await tx.equipmentCategory.create({ data: { code: input.code, name: input.name, description: input.description ?? null } });
        await tx.auditEvent.create({ data: { actorId: req.actor!.id, actorType: 'USER', action: 'EQUIPMENT_CATEGORY_CREATED', resourceType: 'EQUIPMENT_CATEGORY', resourceId: created.id, requestId: req.requestId, outcome: 'SUCCESS', after: dto(created) } });
        return created;
      });
      res.status(201).json({ data: dto(row), meta: { requestId: req.requestId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('DUPLICATE_RESOURCE', 'An equipment category with this code already exists.');
      throw error;
    }
  });

  router.patch('/equipment-categories/:categoryId', auth, requirePermission('settings.manage'), requireCsrf, validate('params', params), validate('body', patch), async (req, res) => {
    const { categoryId } = res.locals.validated.params as z.infer<typeof params>;
    const input = res.locals.validated.body as z.infer<typeof patch>;
    const row = await db.$transaction(async (tx) => {
      await authorizeMutation(tx, req.actor!, 'settings.manage');
      const before = await tx.equipmentCategory.findUnique({ where: { id: categoryId } });
      if (!before) throw notFound();
      const updated = await tx.equipmentCategory.update({ where: { id: categoryId }, data: input });
      await tx.auditEvent.create({ data: { actorId: req.actor!.id, actorType: 'USER', action: 'EQUIPMENT_CATEGORY_UPDATED', resourceType: 'EQUIPMENT_CATEGORY', resourceId: categoryId, requestId: req.requestId, outcome: 'SUCCESS', before: dto(before), after: dto(updated) } });
      return updated;
    });
    res.json({ data: dto(row), meta: { requestId: req.requestId } });
  });

  return router;
}
