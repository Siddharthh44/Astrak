import { Router } from 'express';
import { z } from 'zod';
import type { AstrakRepository, EquipmentListFilters } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { badRequest, conflict, forbidden, notFound } from '../http/errors.js';
import { equipmentCreateSchema, equipmentIdParams, equipmentListQuerySchema, equipmentPatchSchema, equipmentStatusTransitionSchema, equipmentDecommissionSchema, equipmentStatusSchema } from '../http/schemas.js';
import { validate } from '../http/validation.js';

function pageMeta(requestId: string, page: number, pageSize: number, total: number) {
  return { requestId, page, pageSize, total, totalPages: total === 0 ? 0 : Math.ceil(total / pageSize) };
}

export function createEquipmentRouter(repository: AstrakRepository) {
  const router = Router();
  const auth = requireAuth(repository);

  router.get('/equipment', auth, requirePermission('equipment.read'), validate('query', equipmentListQuerySchema), async (req, res) => {
    const query = res.locals.validated.query as EquipmentListFilters & {
      page: number; pageSize: number; sort: string; order: 'asc' | 'desc';
    };
    if (query.readingHistory && !req.actor!.permissions.includes('readings.read')) throw forbidden();
    if (query.siteId && !query.projectId) {
      throw badRequest([{ field: 'projectId', code: 'REQUIRED_FOR_SITE', message: 'projectId is required when siteId is supplied.' }]);
    }
    const result = await repository.listEquipment(req.actor!, query.page, query.pageSize, query, query.sort, query.order);
    const data = query.readingHistory
      ? result.rows.map(({ id, equipmentCode, name, currentStatus }) => ({ id, equipmentCode, name, currentStatus }))
      : result.rows;
    res.json({ data, meta: pageMeta(req.requestId, query.page, query.pageSize, result.total) });
  });

  router.post('/equipment', auth, requirePermission('equipment.create'), requireCsrf, validate('body', equipmentCreateSchema), async (req, res) => {
    const body = res.locals.validated.body as Record<string, any>;
    const input = {
      ...body,
      ...(body.acquiredOn === undefined ? {} : { acquiredOn: body.acquiredOn ? new Date(body.acquiredOn) : null }),
    };
    const result = await repository.createEquipment(req.actor!, input as any, req.requestId);
    res.status(201).json({ data: result, meta: { requestId: req.requestId } });
  });

  router.get('/equipment/:equipmentId', auth, requirePermission('equipment.read'), validate('params', equipmentIdParams), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const result = await repository.findEquipmentDetail(equipmentId, req.actor!);
    if (!result) throw notFound();
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.patch('/equipment/:equipmentId', auth, requirePermission('equipment.update'), requireCsrf, validate('params', equipmentIdParams), validate('body', equipmentPatchSchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const body = res.locals.validated.body as Record<string, any>;
    const input = {
      ...body,
      ...(body.acquiredOn === undefined ? {} : { acquiredOn: body.acquiredOn ? new Date(body.acquiredOn) : null }),
    };
    const result = await repository.updateEquipment(req.actor!, equipmentId, input as any, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/equipment/:equipmentId/status-transitions', auth, requirePermission('equipment.update'), requireCsrf, validate('params', equipmentIdParams), validate('body', equipmentStatusTransitionSchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const { toStatus, reason, expectedVersion } = res.locals.validated.body as { toStatus: string; reason: string; expectedVersion: number };
    if (toStatus === 'DECOMMISSIONED') throw conflict('LIFECYCLE_REQUIRED', 'Use the dedicated decommission action.');
    const result = await repository.transitionEquipmentStatus(req.actor!, equipmentId, { toStatus, reason, expectedVersion }, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/equipment/:equipmentId/decommission', auth, requirePermission('equipment.decommission'), requireCsrf, validate('params', equipmentIdParams), validate('body', equipmentDecommissionSchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const { effectiveAt, reason, confirmationCode } = res.locals.validated.body as { effectiveAt: string; reason: string; confirmationCode: string };
    const result = await repository.decommissionEquipment(req.actor!, equipmentId, { effectiveAt: new Date(effectiveAt), reason, confirmationCode }, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.get('/equipment/:equipmentId/availability', auth, requirePermission('equipment.read'), validate('params', equipmentIdParams), validate('query', z.object({ from: z.string().date(), through: z.string().date() }).strict().refine(x => x.from <= x.through)), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const { from, through } = res.locals.validated.query as { from: string; through: string };
    const result = await repository.getEquipmentAvailability(req.actor!, equipmentId, new Date(from), new Date(through));
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  return router;
}
