import { Router } from 'express';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { badRequest, notFound } from '../http/errors.js';
import {
  equipmentIdParams, workOrderCompletionSchema, workOrderCreateSchema, workOrderIdParams,
  workOrderListQuerySchema, workOrderPatchSchema, workOrderStartSchema, workOrderTaskCreateSchema,
  workOrderTaskParams, workOrderTaskPatchSchema, workOrderVerificationSchema, pageQuerySchema,
} from '../http/schemas.js';
import { validate } from '../http/validation.js';
import type { WorkOrderRepository } from './repository.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';

function pageMeta(requestId: string, page: number, pageSize: number, total: number) {
  return { requestId, page, pageSize, total, totalPages: total === 0 ? 0 : Math.ceil(total / pageSize) };
}

function assertSort(sort: string | undefined, allowed: string[]) {
  if (sort && !allowed.includes(sort)) throw badRequest([{ field: 'sort', code: 'INVALID_SORT_FIELD', message: `Sort must be one of: ${allowed.join(', ')}.` }]);
}

export function createWorkOrderRouter(repository: AstrakRepository, workOrders: WorkOrderRepository) {
  const router = Router();
  const auth = requireAuth(repository);

  router.get('/equipment/:equipmentId/maintenance', auth, requirePermission('maintenance.read'), validate('params', equipmentIdParams), validate('query', pageQuerySchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const { page, pageSize, sort, order } = res.locals.validated.query as { page: number; pageSize: number; sort?: string; order: 'asc' | 'desc' };
    assertSort(sort, ['createdAt', 'scheduledAt', 'status', 'updatedAt']);
    const equipment = await repository.findEquipmentInScope(equipmentId, req.actor!);
    if (!equipment) throw notFound();
    const actor = req.actor!;
    const global = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
    const needsSite = actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR';
    if (!global && (!equipment.currentProjectId || !actor.projectIds.includes(equipment.currentProjectId) || (needsSite && (!equipment.currentSiteId || !actor.siteIds.includes(equipment.currentSiteId))))) throw notFound();
    const result = await workOrders.listForEquipment(req.actor!, equipmentId, page, pageSize, sort ?? 'createdAt', order);
    res.json({
      data: { items: result.rows, maintenanceSummary: calculateMaintenanceSummary(equipment, 50, result.maintenanceInProgress ?? false) },
      meta: pageMeta(req.requestId, page, pageSize, result.total),
    });
  });

  router.get('/work-orders', auth, requirePermission('maintenance.read'), validate('query', workOrderListQuerySchema), async (req, res) => {
    const query = res.locals.validated.query as { page: number; pageSize: number; equipmentId?: string; projectId?: string; siteId?: string; status?: string; type?: string; from?: string; to?: string; sort?: string; order: 'asc' | 'desc' };
    assertSort(query.sort, ['createdAt', 'scheduledAt', 'status', 'updatedAt']);
    if (query.from && query.to && new Date(query.from) > new Date(query.to)) throw badRequest([{ field: 'to', code: 'INVALID_DATE_RANGE', message: 'to must be on or after from.' }]);
    const result = await workOrders.list(req.actor!, query.page, query.pageSize, {
      equipmentId: query.equipmentId, projectId: query.projectId, siteId: query.siteId,
      status: query.status, type: query.type,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    }, query.sort ?? 'createdAt', query.order);
    res.json({ data: result.rows, meta: pageMeta(req.requestId, query.page, query.pageSize, result.total) });
  });

  router.post('/work-orders', auth, requirePermission('maintenance.create'), requireCsrf, validate('body', workOrderCreateSchema), async (req, res) => {
    const body = res.locals.validated.body as Record<string, any>;
    const result = await workOrders.create(req.actor!, { ...body, scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null }, req.requestId);
    res.status(201).json({ data: result, meta: { requestId: req.requestId } });
  });

  router.get('/work-orders/:workOrderId', auth, requirePermission('maintenance.read'), validate('params', workOrderIdParams), async (req, res) => {
    const { workOrderId } = res.locals.validated.params as { workOrderId: string };
    const result = await workOrders.findDetail(req.actor!, workOrderId);
    if (!result) throw notFound();
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.patch('/work-orders/:workOrderId', auth, requirePermission('maintenance.update'), requireCsrf, validate('params', workOrderIdParams), validate('body', workOrderPatchSchema), async (req, res) => {
    const { workOrderId } = res.locals.validated.params as { workOrderId: string };
    const body = res.locals.validated.body as Record<string, any>;
    if (body.scheduledAt !== undefined) body.scheduledAt = body.scheduledAt === null ? null : new Date(body.scheduledAt);
    const result = await workOrders.update(req.actor!, workOrderId, body, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/work-orders/:workOrderId/tasks', auth, requirePermission('maintenance.update'), requireCsrf, validate('params', workOrderIdParams), validate('body', workOrderTaskCreateSchema), async (req, res) => {
    const { workOrderId } = res.locals.validated.params as { workOrderId: string };
    const result = await workOrders.addTask(req.actor!, workOrderId, res.locals.validated.body as Record<string, any>, req.requestId);
    res.status(201).json({ data: result, meta: { requestId: req.requestId } });
  });

  router.patch('/work-orders/:workOrderId/tasks/:taskId', auth, requirePermission('maintenance.update'), requireCsrf, validate('params', workOrderTaskParams), validate('body', workOrderTaskPatchSchema), async (req, res) => {
    const { workOrderId, taskId } = res.locals.validated.params as { workOrderId: string; taskId: string };
    const result = await workOrders.updateTask(req.actor!, workOrderId, taskId, res.locals.validated.body as Record<string, any>, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/work-orders/:workOrderId/start', auth, requirePermission('maintenance.update'), requireCsrf, validate('params', workOrderIdParams), validate('body', workOrderStartSchema), async (req, res) => {
    const { workOrderId } = res.locals.validated.params as { workOrderId: string };
    const body = res.locals.validated.body as { startedAt?: string };
    const result = await workOrders.start(req.actor!, workOrderId, body.startedAt ? new Date(body.startedAt) : new Date(), req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/work-orders/:workOrderId/complete', auth, requirePermission('maintenance.complete'), requireCsrf, validate('params', workOrderIdParams), validate('body', workOrderCompletionSchema), async (req, res) => {
    const { workOrderId } = res.locals.validated.params as { workOrderId: string };
    const body = res.locals.validated.body as Record<string, any>;
    if (body.completedAt) body.completedAt = new Date(body.completedAt);
    const result = await workOrders.complete(req.actor!, workOrderId, body, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/work-orders/:workOrderId/verify', auth, requirePermission('maintenance.verify'), requireCsrf, validate('params', workOrderIdParams), validate('body', workOrderVerificationSchema), async (req, res) => {
    const { workOrderId } = res.locals.validated.params as { workOrderId: string };
    const body = res.locals.validated.body as { decision: 'VERIFY' | 'REJECT'; reason?: string | null };
    const result = await workOrders.verify(req.actor!, workOrderId, body.decision, body.reason ?? null, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  return router;
}
