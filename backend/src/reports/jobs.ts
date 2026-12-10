import { Prisma, type PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { effectivePermissions } from '../auth/policy.js';
import type { Actor } from '../http/types.js';
import { ApiError } from '../http/errors.js';
import { authorizeReportScope, queryReportPage, type ReportFilter } from './report-data.js';
import { renderCsv, renderPdfChunks, renderXlsxChunks, type ExportColumn } from './export-formats.js';
import type { ReportExportStorage } from './storage.js';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const stored = z.object({
  query: z.object({ from: date.optional(), through: date.optional(), projectId: uuid.optional(), siteId: uuid.optional() }).strict(),
  scope: z.object({ role: z.string(), projectIds: z.array(uuid), siteIds: z.array(uuid) }).strict(),
}).strict();
export type StoredReportFilters = z.infer<typeof stored>;
const allowedTypes = new Set(['EQUIPMENT_INVENTORY', 'ALLOCATIONS', 'MOVEMENTS', 'OPERATING_HOURS', 'UTILIZATION', 'MAINTENANCE_DUE', 'REPAIRS', 'REQUIREMENTS', 'IDLE_EQUIPMENT', 'AUDIT_ACTIVITY']);
export const EXPORT_BUDGET = { maxBytes: 64 * 1024 * 1024, maxDurationMs: 120_000, maxRows: { CSV: 250_000, XLSX: 100_000, PDF: 50_000 } } as const;
export type WorkerBudget = { maxRows?: number; maxBytes?: number; maxDurationMs?: number };
export type WorkerClock = { now?: () => number };

export function scopeSnapshot(actor: Actor, query: ReportFilter): StoredReportFilters {
  return { query, scope: { role: actor.role, projectIds: [...actor.projectIds].sort(), siteIds: [...actor.siteIds].sort() } };
}

export async function currentExportActor(db: PrismaClient, ownerId: string): Promise<Actor> {
  const user = await db.user.findUnique({ where: { id: ownerId }, include: { grants: true, projectAccess: true, siteAccess: true } });
  if (!user || user.status !== 'ACTIVE') throw new ApiError(403, 'FORBIDDEN', 'Report export access is no longer permitted.');
  const permissions = effectivePermissions(user.role, user.grants);
  if (!permissions.includes('reports.export')) throw new ApiError(403, 'FORBIDDEN', 'Report export access is no longer permitted.');
  return { id: user.id, role: user.role, status: user.status, permissions, projectIds: user.projectAccess.map(x => x.projectId), siteIds: user.siteAccess.map(x => x.siteId) };
}

export function assertJobScope(actor: Actor, type: string, filters: unknown): ReportFilter {
  const parsed = stored.parse(filters);
  if (actor.role !== parsed.scope.role || parsed.scope.projectIds.some(id => !actor.projectIds.includes(id)) || parsed.scope.siteIds.some(id => !actor.siteIds.includes(id)) || (parsed.scope.siteIds.length === 0 && actor.siteIds.length > 0)) {
    throw new ApiError(403, 'FORBIDDEN', 'Report export scope changed.');
  }
  authorizeReportScope(actor, type, parsed.query);
  return parsed.query;
}

export function exportJobDto(job: { id: string; type: string; format: string; status: string; createdAt: Date; completedAt: Date | null; expiresAt: Date | null; sizeBytes: number | null; storageKey: string | null }) {
  return { id: job.id, type: job.type, format: job.format, status: job.status, createdAt: job.createdAt.toISOString(), completedAt: ['COMPLETED', 'FAILED', 'EXPIRED'].includes(job.status) ? job.completedAt?.toISOString() ?? null : null, expiresAt: job.expiresAt?.toISOString() ?? null, downloadAvailable: job.status === 'COMPLETED' && Boolean(job.storageKey) && Boolean(job.expiresAt && job.expiresAt > new Date()), sizeBytes: job.sizeBytes };
}

/** Explicit host/scheduler invocation only. Claims one queued job; no HTTP request performs this work. */
export async function processNextReportExportJob(db: PrismaClient, storage: ReportExportStorage, onlyId?: string, pageSize = 1000, limits: WorkerBudget = {}, clock: WorkerClock = {}): Promise<string | null> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new Error('Report export page size must be between 1 and 1000.');
  if (Object.values(limits).some(value => value !== undefined && (!Number.isInteger(value) || value < 1))) throw new Error('Report export limits must be positive integers.');
  const durationLimit = Math.min(limits.maxDurationMs ?? EXPORT_BUDGET.maxDurationMs, EXPORT_BUDGET.maxDurationMs);
  const byteLimit = Math.min(limits.maxBytes ?? EXPORT_BUDGET.maxBytes, EXPORT_BUDGET.maxBytes);
  const claimToken = randomUUID();
  const id = await db.$transaction(async tx => {
    const candidates = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM report_export_jobs WHERE status='QUEUED' AND (${onlyId ?? null}::uuid IS NULL OR id=${onlyId ?? null}::uuid) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1`;
    if (!candidates[0]) return null;
    // completedAt is an internal claim timestamp while RUNNING; the public DTO keeps it null.
    await tx.reportExportJob.update({ where: { id: candidates[0].id }, data: { status: 'RUNNING', storageKey: claimToken, completedAt: new Date(), errorCode: null } });
    return candidates[0].id;
  });
  if (!id) return null;
  const now = clock.now ?? Date.now;
  const started = now();
  try {
    const job = await db.reportExportJob.findUniqueOrThrow({ where: { id } });
    if (!allowedTypes.has(job.type) || !['CSV', 'XLSX', 'PDF'].includes(job.format)) throw new Error('INVALID_JOB');
    const actor = await currentExportActor(db, job.ownerId);
    const filters = assertJobScope(actor, job.type, job.filters);
    const batchSize = Math.min(job.maxRows ?? pageSize, pageSize);
    const { rows, columns, total } = await queryReportPage(db, job.type, actor, { ...filters, page: 1, pageSize: batchSize });
    const target = Math.min(total, job.maxRows ?? Number.MAX_SAFE_INTEGER);
    const rowLimit = Math.min(EXPORT_BUDGET.maxRows[job.format as keyof typeof EXPORT_BUDGET.maxRows], limits.maxRows ?? Number.MAX_SAFE_INTEGER);
    if (target > rowLimit) throw new Error('EXPORT_ROW_LIMIT');
    const requested = Array.isArray(job.columns) ? job.columns : null;
    const selected: ExportColumn[] = requested?.length ? requested.map(key => {
      if (typeof key !== 'string') throw new Error('INVALID_COLUMNS');
      const item = columns.find(c => c.key === key);
      if (!item) throw new Error('INVALID_COLUMNS');
      return item;
    }) : columns;
    let exported = 0;
    const pageRows = async function* (): AsyncIterable<Record<string, unknown>[]> {
      let page = 1;
      while (exported < target) {
        if (now() - started > durationLimit) throw new Error('EXPORT_TIME_LIMIT');
        const fresh = await currentExportActor(db, job.ownerId);
        assertJobScope(fresh, job.type, job.filters);
        const current = page === 1 ? rows : (await queryReportPage(db, job.type, fresh, { ...filters, page, pageSize: batchSize })).rows;
        if (current.length === 0) throw new Error('REPORT_CHANGED');
        const batch = current.slice(0, target - exported);
        exported += batch.length;
        yield batch;
        page++;
      }
    };
    let output: AsyncIterable<Buffer>;
    if (job.format === 'CSV') {
      output = (async function* () {
        let first = true;
        for await (const batch of pageRows()) {
          const csv = renderCsv(selected, batch, first);
          yield Buffer.from(first ? csv : `\r\n${csv}`, 'utf8');
          first = false;
        }
        if (first) yield Buffer.from(renderCsv(selected, []), 'utf8');
      })();
    } else if (job.format === 'XLSX') output = renderXlsxChunks(selected, pageRows(), target);
    else output = renderPdfChunks(`Astrak ${job.type.replaceAll('_', ' ')}`, selected, pageRows(), target);
    const storedFile = await storage.putChunks(output, { key: claimToken, maxBytes: byteLimit });
    if (now() - started > durationLimit) throw new Error('EXPORT_TIME_LIMIT');
    const finalActor = await currentExportActor(db, job.ownerId);
    assertJobScope(finalActor, job.type, job.filters);
    const published = await db.$transaction(async tx => {
      const completed = await tx.reportExportJob.updateMany({ where: { id, status: 'RUNNING', storageKey: claimToken }, data: { status: 'COMPLETED', sizeBytes: storedFile.sizeBytes, completedAt: new Date(), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
      if (!completed.count) return false;
      await tx.auditEvent.create({ data: { actorId: actor.id, actorType: 'USER', action: 'REPORT_EXPORT_COMPLETED', resourceType: 'REPORT', resourceId: id, requestId: `report-export-${id}`, outcome: 'SUCCESS', metadata: { type: job.type, format: job.format, total, exported } } });
      return true;
    });
    if (!published) { await storage.remove(claimToken); return id; }
  } catch (error) {
    await storage.remove(claimToken).catch(() => undefined);
    const reason = error instanceof Error ? error.message : '';
    const code = error instanceof ApiError && error.status === 403 ? 'ACCESS_CHANGED' : ['EXPORT_ROW_LIMIT', 'EXPORT_BYTE_LIMIT', 'EXPORT_TIME_LIMIT', 'REPORT_CHANGED'].includes(reason) ? reason : 'EXPORT_FAILED';
    await db.reportExportJob.updateMany({ where: { id, status: 'RUNNING', storageKey: claimToken }, data: { status: 'FAILED', storageKey: null, sizeBytes: null, errorCode: code, completedAt: new Date() } });
  }
  return id;
}

export async function expireReportExportJob(db: PrismaClient, storage: ReportExportStorage, id: string): Promise<void> {
  const job = await db.reportExportJob.findUnique({ where: { id } });
  if (!job || !job.expiresAt || job.expiresAt > new Date() || job.status === 'EXPIRED') return;
  await db.reportExportJob.update({ where: { id }, data: { status: 'EXPIRED' } });
  if (job.storageKey) await storage.remove(job.storageKey);
}

/** Requeue claims older than the worker's 2-minute limit plus a 3-minute safety margin. */
export async function recoverStaleReportExportJobs(db: PrismaClient, storage: ReportExportStorage, olderThanMs = 300_000, onlyId?: string): Promise<number> {
  if (!Number.isInteger(olderThanMs) || olderThanMs < EXPORT_BUDGET.maxDurationMs) throw new Error('Recovery threshold must exceed the worker duration budget.');
  let recovered = 0;
  for (;;) {
    const cutoff = new Date(Date.now() - olderThanMs);
    const claim = await db.$transaction(async tx => {
      const candidates = await tx.$queryRaw<Array<{ id: string; storage_key: string | null }>>`SELECT id, storage_key FROM report_export_jobs WHERE (${onlyId ?? null}::uuid IS NULL OR id=${onlyId ?? null}::uuid) AND ((status='RUNNING' AND (completed_at IS NULL OR completed_at < ${cutoff})) OR (status='FAILED' AND error_code='RECOVERING' AND completed_at < ${cutoff})) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1`;
      if (!candidates[0]) return null;
      await tx.reportExportJob.update({ where: { id: candidates[0].id }, data: { status: 'FAILED', errorCode: 'RECOVERING', completedAt: new Date() } });
      return candidates[0];
    });
    if (!claim) break;
    if (claim.storage_key) await storage.remove(claim.storage_key);
    await db.reportExportJob.updateMany({ where: { id: claim.id, status: 'FAILED', errorCode: 'RECOVERING', storageKey: claim.storage_key }, data: { status: 'QUEUED', storageKey: null, sizeBytes: null, completedAt: null, errorCode: null } });
    recovered++;
  }
  return recovered;
}

/** Explicit retry only; the host must decide when a failed export should be retried. */
export async function retryFailedReportExportJob(db: PrismaClient, id: string): Promise<boolean> {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM report_export_jobs WHERE id=${id}::uuid FOR UPDATE`;
    const job = await tx.reportExportJob.findUnique({ where: { id } });
    if (!job || job.status !== 'FAILED' || !['EXPORT_FAILED', 'REPORT_CHANGED', 'EXPORT_TIME_LIMIT'].includes(job.errorCode ?? '')) return false;
    const retries = await tx.auditEvent.count({ where: { resourceType: 'REPORT', resourceId: id, action: 'REPORT_EXPORT_RETRIED' } });
    if (retries >= 3) return false;
    await tx.reportExportJob.update({ where: { id }, data: { status: 'QUEUED', storageKey: null, sizeBytes: null, completedAt: null, errorCode: null } });
    await tx.auditEvent.create({ data: { actorType: 'SYSTEM', action: 'REPORT_EXPORT_RETRIED', resourceType: 'REPORT', resourceId: id, requestId: `report-export-retry-${id}-${retries + 1}`, outcome: 'SUCCESS' } });
    return true;
  });
}
