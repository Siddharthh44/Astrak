import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { PrismaClient, Prisma } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { authorizeMutation } from '../auth/transaction-authorization.js';
import { validate } from '../http/validation.js';
import { ApiError, badRequest, notFound } from '../http/errors.js';
import { authorizeReportScope, queryReportPage } from './report-data.js';
import { renderCsv, renderPdf, renderXlsx } from './export-formats.js';
import { assertJobScope, currentExportActor, exportJobDto, expireReportExportJob, scopeSnapshot } from './jobs.js';
import { localReportExportStorage, type ReportExportStorage } from './storage.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s);
const type = z.enum(['EQUIPMENT_INVENTORY', 'ALLOCATIONS', 'MOVEMENTS', 'OPERATING_HOURS', 'UTILIZATION', 'MAINTENANCE_DUE', 'REPAIRS', 'REQUIREMENTS', 'IDLE_EQUIPMENT', 'AUDIT_ACTIVITY']);
const filters = z.object({ from: date.optional(), through: date.optional(), projectId: z.string().uuid().optional(), siteId: z.string().uuid().optional() }).strict().refine(q => !q.from || !q.through || q.from <= q.through);
const query = z.object({ type: type.optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), from: date.optional(), through: date.optional(), projectId: z.string().uuid().optional(), siteId: z.string().uuid().optional() }).strict().refine(q => !q.from || !q.through || q.from <= q.through);
const exportBody = z.object({ type, format: z.enum(['CSV', 'XLSX', 'PDF']), filters, maxRows: z.number().int().min(1).max(25000).optional(), columns: z.array(z.string().min(1).max(80)).max(100).optional(), delivery: z.literal('JOB').optional() }).strict();
const jobParams = z.object({ exportId: z.string().uuid() }).strict();
export const requiresAsyncReportExport = (matchingRows: number) => matchingRows > 25000;

export function createReportRouter(repository: AstrakRepository, db: PrismaClient, storage?: ReportExportStorage) {
  const router = Router(), auth = requireAuth(repository);
  const exportStorage = () => storage ?? localReportExportStorage();
  const preview = async (req: any, res: any) => {
    const q = res.locals.validated.query as z.infer<typeof query>;
    const reportType = req.params.type ?? q.type;
    if (!type.safeParse(reportType).success) throw badRequest();
    const result = await queryReportPage(db, reportType, req.actor!, q);
    res.json({ data: { reportId: randomUUID(), type: reportType, generatedAt: new Date().toISOString(), columns: result.columns, rows: result.rows, units: result.units ?? {}, filters: { from: q.from ?? null, through: q.through ?? null, projectId: q.projectId ?? null, siteId: q.siteId ?? null, timezone: 'Asia/Kolkata' } }, meta: { requestId: req.requestId, page: q.page, pageSize: q.pageSize, total: result.total, totalPages: Math.ceil(result.total / q.pageSize) } });
  };
  router.get('/reports', auth, requirePermission('reports.read'), validate('query', query), preview);
  router.get('/reports/:type', auth, requirePermission('reports.read'), validate('params', z.object({ type })), validate('query', query), preview);
  router.post('/report-exports', auth, requirePermission('reports.export'), requireCsrf, validate('body', exportBody), async (req, res) => {
    const input = res.locals.validated.body as z.infer<typeof exportBody>, actor = req.actor!;
    const first = await queryReportPage(db, input.type, actor, { ...input.filters, page: 1, pageSize: 1 });
    const selected = input.columns?.length ? input.columns.map(key => {
      const column = first.columns.find(c => c.key === key);
      if (!column) throw badRequest([{ field: 'columns', code: 'INVALID_COLUMN', message: 'Unsupported report column.' }]);
      return column;
    }) : first.columns;
    if (input.delivery === 'JOB' || requiresAsyncReportExport(first.total)) {
      exportStorage();
      const job = await db.$transaction(async tx => {
        await authorizeMutation(tx, actor, 'reports.export');
        authorizeReportScope(actor, input.type, input.filters);
        const created = await tx.reportExportJob.create({ data: { ownerId: actor.id, type: input.type, format: input.format, filters: scopeSnapshot(actor, input.filters) as Prisma.InputJsonValue, columns: input.columns ?? Prisma.JsonNull, maxRows: input.maxRows ?? null, status: 'QUEUED' } });
        await tx.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: 'REPORT_EXPORT_QUEUED', resourceType: 'REPORT', resourceId: created.id, requestId: req.requestId, outcome: 'SUCCESS', metadata: { type: input.type, format: input.format, total: first.total } } });
        return created;
      });
      res.status(202).json({ data: exportJobDto(job), meta: { requestId: req.requestId } });
      return;
    }
    const data = await queryReportPage(db, input.type, actor, { ...input.filters, page: 1, pageSize: Math.max(1, Math.min(first.total, input.maxRows ?? 25000)) });
    const rows = data.rows.slice(0, input.maxRows ?? 25000);
    let output: string | Buffer, mediaType: string;
    if (input.format === 'CSV') { output = renderCsv(selected, rows); mediaType = 'text/csv'; }
    else if (input.format === 'XLSX') { output = renderXlsx(selected, rows); mediaType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; }
    else { output = await renderPdf(`Astrak ${input.type.replaceAll('_', ' ')}`, selected, rows); mediaType = 'application/pdf'; }
    await db.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: 'REPORT_EXPORTED', resourceType: 'REPORT', requestId: req.requestId, outcome: 'SUCCESS', metadata: { type: input.type, format: input.format, filters: input.filters, total: data.total, exported: rows.length } } });
    res.setHeader('Content-Disposition', `attachment; filename="astrak-${input.type.toLowerCase()}.${input.format.toLowerCase()}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.type(mediaType).send(output);
  });
  const ownJob = async (req: any, res: any) => {
    const id = res.locals.validated.params.exportId as string;
    const job = await db.reportExportJob.findUnique({ where: { id } });
    if (!job || job.ownerId !== req.actor!.id) throw notFound();
    const actor = await currentExportActor(db, job.ownerId);
    assertJobScope(actor, job.type, job.filters);
    return job;
  };
  router.get('/report-exports/:exportId', auth, requirePermission('reports.export'), validate('params', jobParams), async (req, res) => {
    const job = await ownJob(req, res);
    if (job.expiresAt && job.expiresAt <= new Date()) {
      await expireReportExportJob(db, exportStorage(), job.id);
      const expired = await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
      res.json({ data: exportJobDto(expired), meta: { requestId: req.requestId } });
      return;
    }
    res.json({ data: exportJobDto(job), meta: { requestId: req.requestId } });
  });
  router.get('/report-exports/:exportId/download', auth, requirePermission('reports.export'), validate('params', jobParams), async (req, res) => {
    const job = await ownJob(req, res);
    if (job.expiresAt && job.expiresAt <= new Date()) {
      await expireReportExportJob(db, exportStorage(), job.id);
      throw new ApiError(410, 'EXPORT_EXPIRED', 'The report export has expired.');
    }
    if (job.status !== 'COMPLETED' || !job.storageKey) throw new ApiError(409, 'EXPORT_NOT_READY', 'The report export is not ready.');
    const output = await exportStorage().get(job.storageKey).catch(() => { throw new ApiError(503, 'EXPORT_STORAGE_UNAVAILABLE', 'The report export file is unavailable.'); });
    const mediaType = job.format === 'CSV' ? 'text/csv' : job.format === 'XLSX' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf';
    res.setHeader('Content-Disposition', `attachment; filename="astrak-${job.type.toLowerCase()}.${job.format.toLowerCase()}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.type(mediaType).send(output);
  });
  return router;
}
