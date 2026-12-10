import { Prisma, type PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { effectivePermissions } from '../auth/policy.js';
import { ApiError } from '../http/errors.js';
import { importRow, type EntityType } from './routes.js';

type Claim = { id: string };
export const IMPORT_PROCESSING_TIMEOUT_MS = 300_000;
export type ImportWorkerBudget = { transactionTimeoutMs?: number };

/** The row lock and all imported domain writes share one transaction. A crash rolls the job back to QUEUED. */
export async function processNextImportJob(db: PrismaClient, onlyId?: string, hooks?: { beforeImport?: () => Promise<void>; afterRow?: (processed: number) => Promise<void> }, budget: ImportWorkerBudget = {}): Promise<string | null> {
  if (budget.transactionTimeoutMs !== undefined && (!Number.isInteger(budget.transactionTimeoutMs) || budget.transactionTimeoutMs < 1)) throw new Error('Import worker timeout must be a positive integer.');
  const transactionTimeoutMs = Math.min(budget.transactionTimeoutMs ?? IMPORT_PROCESSING_TIMEOUT_MS, IMPORT_PROCESSING_TIMEOUT_MS);
  let claimedId: string | null = null;
  try {
    return await db.$transaction(async (tx) => {
      const candidates = onlyId
        ? await tx.$queryRaw<Claim[]>`SELECT id FROM import_batches WHERE id = ${onlyId}::uuid AND status = 'QUEUED' FOR UPDATE SKIP LOCKED LIMIT 1`
        : await tx.$queryRaw<Claim[]>`SELECT id FROM import_batches WHERE status = 'QUEUED' ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 1`;
      if (!candidates.length) return null;
      claimedId = candidates[0]!.id;
      const batch = await tx.importBatch.findUniqueOrThrow({ where: { id: claimedId } });
      const importer = await tx.user.findUnique({ where: { id: batch.importedById }, include: { grants: true } });
      if (!importer || importer.status !== 'ACTIVE' || importer.role !== 'ADMINISTRATOR' || !effectivePermissions(importer.role, importer.grants).includes('settings.manage')) {
        throw new ApiError(403, 'IMPORT_AUTHORIZATION_REVOKED', 'Importer is no longer authorized.');
      }
      const sourceRows = await tx.importRow.findMany({ where: { batchId: batch.id }, orderBy: { sourceRowNumber: 'asc' } });
      const expected = (batch.validationReport as { rowCount?: number }).rowCount;
      if (expected !== sourceRows.length || sourceRows.some((r) => r.outcome !== 'PENDING' ||
        createHash('sha256').update(JSON.stringify(r.sourceValues)).digest('hex') !== r.sourceDigest)) {
        throw new ApiError(409, 'IMPORT_SOURCE_INTEGRITY', 'Queued source rows are incomplete or were changed.');
      }
      await hooks?.beforeImport?.();
      let imported = 0;
      for (const source of sourceRows) {
        const values = source.sourceValues as Record<string, string>;
        const targetId = await importRow(tx, batch.entityType as EntityType, values, importer.id, batch.id, source.sourceRowNumber);
        await tx.importRow.update({ where: { id: source.id }, data: { targetId, outcome: 'IMPORTED' } });
        imported++;
        await hooks?.afterRow?.(imported);
      }
      await tx.importBatch.update({ where: { id: batch.id }, data: { status: 'COMPLETED', completedAt: new Date(), importedRows: imported, rejectedRows: 0 } });
      await tx.auditEvent.create({ data: { actorId: importer.id, actorType: 'SYSTEM', action: 'HISTORICAL_IMPORT_COMPLETED', resourceType: 'IMPORT_BATCH', resourceId: batch.id,
        requestId: `import-worker:${batch.id}`, outcome: 'SUCCESS', after: { entityType: batch.entityType, sourceDigest: batch.sourceDigest, importedRows: imported } } });
      return batch.id;
    }, { timeout: transactionTimeoutMs, maxWait: 5_000 });
  } catch (error) {
    if (claimedId && deterministicFailure(error)) await markFailed(db, claimedId, error);
    else throw error;
    return claimedId;
  }
}

function deterministicFailure(error: unknown): error is ApiError | Prisma.PrismaClientKnownRequestError {
  return error instanceof ApiError || error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003', 'P2025'].includes(error.code);
}

async function markFailed(db: PrismaClient, id: string, error: ApiError | Prisma.PrismaClientKnownRequestError): Promise<void> {
  await db.$transaction(async (tx) => {
    const candidates = await tx.$queryRaw<Claim[]>`SELECT id FROM import_batches WHERE id = ${id}::uuid AND status = 'QUEUED' FOR UPDATE SKIP LOCKED LIMIT 1`;
    if (!candidates.length) return;
    const batch = await tx.importBatch.findUniqueOrThrow({ where: { id } });
    const code = error instanceof ApiError ? error.code : error.code;
    const count = await tx.importRow.count({ where: { batchId: id } });
    await tx.importRow.updateMany({ where: { batchId: id, outcome: 'PENDING' }, data: { outcome: 'REJECTED', error: code } });
    await tx.importBatch.update({ where: { id }, data: { status: 'FAILED', completedAt: new Date(), importedRows: 0, rejectedRows: count } });
    await tx.auditEvent.create({ data: { actorId: batch.importedById, actorType: 'SYSTEM', action: 'HISTORICAL_IMPORT_FAILED', resourceType: 'IMPORT_BATCH', resourceId: id,
      requestId: `import-worker:${id}`, outcome: 'FAILED', after: { code, rejectedRows: count } } });
  });
}

export function startImportWorker(db: PrismaClient, intervalMs = 5_000, onError?: (error: unknown) => void): () => Promise<void> {
  if (!Number.isInteger(intervalMs) || intervalMs < 100) throw new Error('Import worker interval is invalid.');
  let running = false;
  let stopped = false;
  let active: Promise<void> | undefined;
  const tick = () => {
    if (running || stopped) return;
    running = true;
    active = (async () => {
      try { await processNextImportJob(db); }
      catch (error) { onError?.(error); /* Retry transient failures on the next tick; queued jobs remain durable. */ }
      finally { running = false; }
    })();
  };
  const timer = setInterval(tick, intervalMs);
  tick();
  return async () => { stopped = true; clearInterval(timer); await active; };
}
