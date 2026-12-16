import { Router } from 'express';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission, requireRole } from '../auth/middleware.js';
import { badRequest, forbidden, notFound } from '../http/errors.js';
import { equipmentIdParams, hourReadingIdParams, meterEventCreateSchema, meterEventParams, readingCorrectionSchema, readingCreateSchema, readingIdParams, readingListQuerySchema, verifyReadingSchema } from '../http/schemas.js';
import { validate } from '../http/validation.js';

const uuid = (value: string) => value;
function readingDto(reading: any) {
  return {
    id: reading.id,
    equipmentId: reading.equipmentId,
    readAt: reading.readAt.toISOString(),
    previousAcceptedHours: reading.previousAcceptedHours,
    submittedHours: reading.submittedHours,
    deltaHours: reading.deltaHours,
    projectId: reading.projectId,
    siteId: reading.siteId,
    submittedById: reading.submittedById,
    verifiedById: reading.verifiedById,
    status: reading.status,
    source: reading.source,
    remarks: reading.remarks,
    supersedesReadingId: reading.supersedesReadingId ?? null,
    correctionReason: reading.correctionReason ?? null,
    createdAt: reading.createdAt.toISOString(),
  };
}
function meterEventDto(event: any) {
  return {
    id: event.id,
    equipmentId: event.equipmentId,
    kind: event.kind,
    occurredAt: event.occurredAt.toISOString(),
    oldMeterValue: event.oldMeterValue,
    newMeterValue: event.newMeterValue,
    reason: event.reason,
    evidenceAttachmentIds: event.evidenceAttachmentIds ?? [],
    recordedById: event.recordedById,
    createdAt: event.createdAt.toISOString(),
  };
}
function meta(requestId: string, page: number, pageSize: number, total: number) {
  return { requestId, page, pageSize, total, totalPages: total === 0 ? 0 : Math.ceil(total / pageSize) };
}
function assertSort(sort: string | undefined) {
  const allowed = ['readAt', 'submittedHours', 'createdAt'];
  if (sort && !allowed.includes(sort)) throw badRequest([{ field: 'sort', code: 'INVALID_SORT_FIELD', message: `Sort must be one of: ${allowed.join(', ')}.` }]);
}

export function createReadingsRouter(repository: AstrakRepository) {
  const router = Router();
  const auth = requireAuth(repository);
  router.get('/equipment/:equipmentId/hour-readings', auth, requirePermission('readings.read'), validate('params', equipmentIdParams), validate('query', readingListQuerySchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const { page, pageSize, status, from, to, sort, order, view } = res.locals.validated.query as { page: number; pageSize: number; status?: string; from?: string; to?: string; sort?: string; order: 'asc' | 'desc'; view?: 'correction-candidates' | 'corrections' };
    assertSort(sort);
    if (from && to && from > to) throw badRequest([{ field: 'to', code: 'INVALID_DATE_RANGE', message: 'to must be on or after from.' }]);
    const result = await repository.listReadings(equipmentId, req.actor!, page, pageSize, { status, view, from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined }, sort, order);
    res.json({ data: result.rows.map(readingDto), meta: meta(req.requestId, page, pageSize, result.total) });
  });

  router.post('/equipment/:equipmentId/hour-readings', auth, requirePermission('readings.submit'), requireCsrf, validate('params', equipmentIdParams), validate('body', readingCreateSchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const body = res.locals.validated.body as { readAt: string; submittedHours: number; projectId?: string | null; siteId?: string | null; source: 'MANUAL' | 'IMPORTED' | 'TELEMETRY'; remarks?: string | null; idempotencyKey: string };
    const actor = req.actor!;
    const equipment = await repository.findEquipmentInScope(equipmentId, actor);
    if (!equipment) throw notFound();
    const projectId = body.projectId === undefined ? equipment.currentProjectId : body.projectId;
    const siteId = body.siteId === undefined ? equipment.currentSiteId : body.siteId;
    const global = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
    if (!global && (!projectId || !actor.projectIds.includes(projectId))) throw notFound();
    if (siteId && (!projectId || (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && !actor.siteIds.includes(siteId))) throw notFound();
    const reading = await repository.createReading({
      equipmentId: uuid(equipmentId), readAt: new Date(body.readAt), submittedHours: body.submittedHours,
      projectId, siteId, submittedById: actor.id, source: body.source, remarks: body.remarks ?? null, idempotencyKey: body.idempotencyKey, requestId: req.requestId,
    });
    res.status(201).json({ data: readingDto(reading), meta: { requestId: req.requestId } });
  });

  router.post('/hour-readings/:readingId/verify', auth, requirePermission('readings.verify'), requireRole('MAINTENANCE_ENGINEER'), requireCsrf, validate('params', readingIdParams), validate('body', verifyReadingSchema), async (req, res) => {
    const { readingId } = res.locals.validated.params as { readingId: string };
    const { decision, reason } = res.locals.validated.body as { decision: 'VERIFY' | 'REJECT'; reason?: string | null };
    const actor = req.actor!;
    const existing = await repository.findReadingInScope(readingId, actor);
    if (!existing) throw notFound();
    if (existing.submittedById === actor.id) throw forbidden('A user cannot verify their own operating-hour submission.');
    const result = await repository.verifyReading(readingId, actor.id, decision, actor, reason ?? null, req.requestId);
    res.json({ data: readingDto(result), meta: { requestId: req.requestId } });
  });

  router.post('/hour-readings/:readingId/corrections', auth, requirePermission('readings.correct'), requireCsrf, validate('params', hourReadingIdParams), validate('body', readingCorrectionSchema), async (req, res) => {
    const { readingId } = res.locals.validated.params as { readingId: string };
    const body = res.locals.validated.body as { correctedHours: number; reason: string; readAt?: string };
    const result = await repository.correctReading(readingId, req.actor!, {
      correctedHours: body.correctedHours,
      reason: body.reason,
      ...(body.readAt ? { readAt: new Date(body.readAt) } : {}),
    }, req.requestId);
    res.status(201).json({ data: readingDto(result), meta: { requestId: req.requestId } });
  });

  router.post('/equipment/:equipmentId/meter-events', auth, requirePermission('readings.correct'), requireCsrf, validate('params', meterEventParams), validate('body', meterEventCreateSchema), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const body = res.locals.validated.body as { kind: 'RESET' | 'REPLACEMENT'; occurredAt: string; oldMeterValue: number; newMeterValue: number; reason: string; evidenceAttachmentIds?: string[] };
    const result = await repository.recordMeterEvent(equipmentId, req.actor!, {
      kind: body.kind,
      occurredAt: new Date(body.occurredAt),
      oldMeterValue: body.oldMeterValue,
      newMeterValue: body.newMeterValue,
      reason: body.reason,
      evidenceAttachmentIds: body.evidenceAttachmentIds,
    }, req.requestId);
    res.status(201).json({ data: meterEventDto(result), meta: { requestId: req.requestId } });
  });

  return router;
}
