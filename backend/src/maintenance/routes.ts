import { Router } from 'express';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { badRequest, notFound } from '../http/errors.js';
import {
  equipmentIdParams, workOrderCompletionSchema, workOrderCreateSchema, workOrderIdParams,
  workOrderListQuerySchema, workOrderPatchSchema, workOrderStartSchema, workOrderTaskCreateSchema,
  workOrderTaskParams, workOrderTaskPatchSchema, workOrderVerificationSchema, pageQuerySchema,
  maintenanceOverviewQuerySchema, breakdownIdParams, breakdownListQuerySchema, breakdownCreateSchema,
  breakdownStatusSchema, breakdownReturnToServiceSchema,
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

  // Maintenance Overview handler - dashboard counts and gear rows from verified readings
  const overviewHandler = async (req: any, res: any) => {
    const query = res.locals.validated.query as {
      projectId?: string, siteId?: string, level?: string,
      dueFrom?: string, dueThrough?: string, page: number, pageSize: number, sort: string, order: 'asc' | 'desc'
    };
    const actor = req.actor!;
    const global = actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR';
    const needsSite = actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR';

    // Get all equipment in scope
    const equipment = await repository.listEquipment(actor, 1, 1000, {}, 'equipmentCode', 'asc');
    let items = equipment.rows.filter(e => {
      if (!global && e.currentProjectId && !actor.projectIds.includes(e.currentProjectId)) return false;
      if (needsSite && e.currentSiteId && !actor.siteIds.includes(e.currentSiteId)) return false;
      if (query.projectId && e.currentProjectId !== query.projectId) return false;
      if (query.siteId && e.currentSiteId !== query.siteId) return false;
      return true;
    });

    // Calculate maintenance summaries
    const itemsWithSummary = items.map(e => {
      const summary = e.maintenanceSummary;
      return {
        equipment: {
          id: e.id,
          equipmentCode: e.equipmentCode,
          name: e.name,
          currentStatus: e.currentStatus,
          type: e.type,
          maintenanceIntervalHours: e.maintenanceIntervalHours,
        },
        maintenanceSummary: summary,
        activeWorkOrder: null, // Would need work order repository for this
      };
    });

    // Count by alert level
    let normal = 0, upcoming = 0, due = 0, overdue = 0, inProgress = 0, completed = 0;
    for (const item of itemsWithSummary) {
      if (item.maintenanceSummary.maintenanceInProgress) { inProgress++; completed++; }
      else if (!item.maintenanceSummary.alertLevel) { normal++; }
      else if (item.maintenanceSummary.alertLevel === 'NORMAL') normal++;
      else if (item.maintenanceSummary.alertLevel === 'UPCOMING') upcoming++;
      else if (item.maintenanceSummary.alertLevel === 'DUE') due++;
      else if (item.maintenanceSummary.alertLevel === 'OVERDUE') overdue++;
    }

    // Filter by level if specified
    let filteredItems = itemsWithSummary;
    if (query.level) {
      filteredItems = itemsWithSummary.filter(i => i.maintenanceSummary.alertLevel === query.level);
    }

    // Sort
    filteredItems.sort((a, b) => {
      const aVal = a.maintenanceSummary.nextThreshold ?? Infinity;
      const bVal = b.maintenanceSummary.nextThreshold ?? Infinity;
      const result = aVal - bVal;
      return query.order === 'desc' ? -result : result;
    });

    res.json({
      data: {
        counts: { normal, upcoming, due, overdue, inProgress, completed },
        items: filteredItems,
      },
      meta: pageMeta(req.requestId, query.page, query.pageSize, filteredItems.length),
    });
  };
  router.get('/overview', auth, requirePermission('maintenance.read'), validate('query', maintenanceOverviewQuerySchema), overviewHandler);
  router.get('/maintenance/overview', auth, requirePermission('maintenance.read'), validate('query', maintenanceOverviewQuerySchema), overviewHandler);

  // Maintenance Schedule endpoint - returns next maintenance threshold per equipment
  router.get('/equipment/:equipmentId/maintenance-schedule', auth, requirePermission('maintenance.read'), validate('params', equipmentIdParams), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const equipment = await repository.findEquipmentInScope(equipmentId, req.actor!);
    if (!equipment) throw notFound();

    const summary = calculateMaintenanceSummary(equipment);

    res.json({
      data: {
        equipmentId,
        intervalHours: equipment.maintenanceIntervalHours,
        alertBands: { upcomingAtOrBelowHours: equipment.upcomingAtOrBelowHours ?? 50 },
        effectiveFrom: equipment.scheduleEffectiveFrom ?? null,
        nextThreshold: summary.nextThreshold,
        hoursUntilNextMaintenance: summary.hoursUntilNextMaintenance,
        alertLevel: summary.alertLevel,
      },
      meta: { requestId: req.requestId },
    });
  });

  // Maintenance Risk endpoint - calculates risk based on maintenance status
  router.get('/equipment/:equipmentId/maintenance-risk', auth, requirePermission('maintenance.read'), validate('params', equipmentIdParams), async (req, res) => {
    const { equipmentId } = res.locals.validated.params as { equipmentId: string };
    const equipment = await repository.findEquipmentInScope(equipmentId, req.actor!);
    if (!equipment) throw notFound();

    const summary = calculateMaintenanceSummary(equipment);

    // Calculate a simple risk score based on alert level and maintenance progress
    let riskScore = 0;
    let riskLevel = 'LOW';

    if (summary.alertLevel === 'OVERDUE') {
      riskScore = 100;
      riskLevel = 'HIGH';
    } else if (summary.alertLevel === 'DUE') {
      riskScore = 75;
      riskLevel = 'MEDIUM';
    } else if (summary.alertLevel === 'UPCOMING') {
      riskScore = 25;
      riskLevel = 'LOW';
    } else if (summary.maintenanceInProgress) {
      riskScore = 50;
      riskLevel = 'MEDIUM';
    }

    res.json({
      data: {
        equipmentId,
        alertLevel: summary.alertLevel,
        riskScore,
        riskLevel,
        lastMaintenanceHours: summary.lastMaintenanceHours,
        currentVerifiedHours: summary.currentVerifiedHours,
        nextThreshold: summary.nextThreshold,
        hoursUntilNextMaintenance: summary.hoursUntilNextMaintenance,
        message: summary.alertLevel === 'OVERDUE'
          ? 'Equipment maintenance is overdue and should be prioritized'
          : summary.alertLevel === 'DUE'
            ? 'Equipment maintenance is due and should be scheduled soon'
            : summary.alertLevel === 'UPCOMING'
              ? 'Equipment maintenance is approaching the scheduled threshold'
              : 'Equipment is within normal maintenance schedule',
      },
      meta: { requestId: req.requestId },
    });
  });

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
      data: { items: result.rows, maintenanceSummary: calculateMaintenanceSummary(equipment, equipment.upcomingAtOrBelowHours ?? 50, result.maintenanceInProgress ?? false) },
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

  router.get('/breakdowns', auth, requirePermission('repairs.read'), validate('query', breakdownListQuerySchema), async (req, res) => {
    const query = res.locals.validated.query as { page: number; pageSize: number; status?: string; severity?: string; sort?: string; order: 'asc' | 'desc' };
    assertSort(query.sort, ['reportedAt', 'severity', 'status', 'createdAt', 'updatedAt']);
    const result = await workOrders.listBreakdowns!(req.actor!, query.page, query.pageSize, { status: query.status, severity: query.severity }, query.sort ?? 'reportedAt', query.order);
    res.json({ data: result.rows, meta: pageMeta(req.requestId, query.page, query.pageSize, result.total) });
  });

  router.post('/breakdowns', auth, requirePermission('repairs.report'), requireCsrf, validate('body', breakdownCreateSchema), async (req, res) => {
    const body = res.locals.validated.body as Record<string, any>;
    const result = await workOrders.reportBreakdown!(req.actor!, {
      ...body,
      ...(body.reportedAt ? { reportedAt: new Date(body.reportedAt) } : {}),
    }, req.requestId);
    res.status(201).json({ data: result, meta: { requestId: req.requestId } });
  });

  router.get('/breakdowns/:breakdownId', auth, requirePermission('repairs.read'), validate('params', breakdownIdParams), async (req, res) => {
    const { breakdownId } = res.locals.validated.params as { breakdownId: string };
    const result = await workOrders.findBreakdown!(req.actor!, breakdownId);
    if (!result) throw notFound();
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/breakdowns/:breakdownId/status', auth, requirePermission('repairs.update'), requireCsrf, validate('params', breakdownIdParams), validate('body', breakdownStatusSchema), async (req, res) => {
    const { breakdownId } = res.locals.validated.params as { breakdownId: string };
    const body = res.locals.validated.body as { status: string; reason: string; expectedVersion: number };
    const result = await workOrders.updateBreakdownStatus!(req.actor!, breakdownId, body, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  router.post('/breakdowns/:breakdownId/return-to-service', auth, requirePermission('repairs.return_to_service'), requireCsrf, validate('params', breakdownIdParams), validate('body', breakdownReturnToServiceSchema), async (req, res) => {
    const { breakdownId } = res.locals.validated.params as { breakdownId: string };
    const body = res.locals.validated.body as { returnedAt: string; condition: string; reason: string };
    const result = await workOrders.returnBreakdownToService!(req.actor!, breakdownId, {
      returnedAt: new Date(body.returnedAt),
      condition: body.condition,
      reason: body.reason,
    }, req.requestId);
    res.json({ data: result, meta: { requestId: req.requestId } });
  });

  return router;
}
