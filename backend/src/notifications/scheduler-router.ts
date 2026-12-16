import { randomUUID } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { createSchedulerInvocation, SchedulerPhaseError, schedulerTokenMatches } from './scheduler-adapter.js';
import { processNextImportJob } from '../imports/worker.js';
import { processNextReportExportJob, recoverStaleReportExportJobs } from '../reports/jobs.js';
import type { ReportExportStorage } from '../reports/storage.js';

type WorkerCategory = 'NOTIFICATIONS' | 'IMPORT_EXPORT';
type SchedulerExecution = { id: string; requestId: string; startedAt: number; workerCategory: WorkerCategory };

export function createSchedulerRouter(db: PrismaClient, options: { token: string; maxEvents: number; maxDurationMs: number; reportStorage?: ReportExportStorage }) {
  if (!options.token) throw new Error('Scheduler authentication is not configured.');
  const router = Router();
  const invoke = createSchedulerInvocation(db, options);
  const authenticated: RequestHandler = (req, res, next) => {
    if (!schedulerTokenMatches(req.get('authorization'), options.token)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Scheduler authentication required.', requestId: req.requestId } });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  };

  const startExecution = async (req: Request, workerCategory: WorkerCategory): Promise<SchedulerExecution> => {
    const id = randomUUID();
    const requestId = req.requestId || randomUUID();
    const startedAt = Date.now();
    await db.auditEvent.create({ data: {
      actorType: 'SYSTEM', action: 'SCHEDULER_EXECUTION_STARTED', resourceType: 'SCHEDULER_EXECUTION', resourceId: id, requestId,
      after: { workerCategory, invocationSource: 'AUTHENTICATED_HTTP', startedAt: new Date(startedAt).toISOString() },
    } });
    return { id, requestId, startedAt, workerCategory };
  };

  const completeExecution = async (execution: SchedulerExecution, success: boolean, processedItems: number | null, errorCategory?: string) => {
    const durationMs = Math.max(0, Date.now() - execution.startedAt);
    await db.auditEvent.create({ data: {
      actorType: 'SYSTEM', action: success ? 'SCHEDULER_EXECUTION_SUCCEEDED' : 'SCHEDULER_EXECUTION_FAILED',
      resourceType: 'SCHEDULER_EXECUTION', resourceId: execution.id, requestId: execution.requestId,
      outcome: success ? 'SUCCESS' : 'FAILED',
      after: { workerCategory: execution.workerCategory, invocationSource: 'AUTHENTICATED_HTTP', processedItems, durationMs, completedAt: new Date().toISOString(),
        ...(errorCategory ? { errorCategory } : {}) },
    } });
    return durationMs;
  };

  const errorCategory = (error: unknown) => {
    if (error instanceof SchedulerPhaseError) return `SCHEDULER_PHASE_${error.phase.toUpperCase()}`;
    if (error instanceof Prisma.PrismaClientKnownRequestError) return `DATABASE_${error.code}`;
    return 'UNCLASSIFIED';
  };

  const notifications: RequestHandler = async (req, res) => {
    let execution: SchedulerExecution | undefined;
    try {
      execution = await startExecution(req, 'NOTIFICATIONS');
      const result = await invoke();
      await completeExecution(execution, true, result.processed);
      res.status(200).json({ status: 'complete', ...result });
    } catch (error) {
      const category = errorCategory(error);
      if (execution) await completeExecution(execution, false, null, category).catch(() => undefined);
      req.log?.error({ errorCategory: category, errorType: 'SchedulerBatchError' }, 'Private scheduled notification batch failed');
      res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The scheduled batch could not complete.', requestId: req.requestId } });
    }
  };
  router.route('/internal/notifications/process').get(authenticated, notifications).post(authenticated, notifications);

  const jobs: RequestHandler = async (req, res) => {
    let execution: SchedulerExecution | undefined;
    let processedItems = 0;
    try {
      execution = await startExecution(req, 'IMPORT_EXPORT');
      const imports = await processNextImportJob(db, undefined, undefined, { transactionTimeoutMs: 45_000 });
      processedItems += Number(Boolean(imports));
      let exports: string | null = null;
      if (options.reportStorage) {
        await recoverStaleReportExportJobs(db, options.reportStorage);
        exports = await processNextReportExportJob(db, options.reportStorage, undefined, 1000, { maxDurationMs: 45_000 });
        processedItems += Number(Boolean(exports));
      }
      await completeExecution(execution, true, processedItems);
      res.json({ status: 'complete', imports: Number(Boolean(imports)), exports: Number(Boolean(exports)) });
    } catch (error) {
      const category = errorCategory(error);
      if (execution) await completeExecution(execution, false, processedItems, category).catch(() => undefined);
      req.log?.error({ errorCategory: category, errorType: 'SchedulerJobError' }, 'Private scheduled job batch failed');
      res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The private job batch could not complete.', requestId: req.requestId } });
    }
  };
  router.route('/internal/jobs/process').get(authenticated, jobs).post(authenticated, jobs);
  return router;
}
