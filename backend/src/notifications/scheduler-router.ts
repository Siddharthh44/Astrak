import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { createSchedulerInvocation, SchedulerPhaseError, schedulerTokenMatches } from './scheduler-adapter.js';
import { processNextImportJob } from '../imports/worker.js';
import { processNextReportExportJob, recoverStaleReportExportJobs } from '../reports/jobs.js';
import type { ReportExportStorage } from '../reports/storage.js';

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
  const notifications: RequestHandler = async (req, res) => {
    try {
      const result = await invoke();
      res.status(200).json({ status: 'complete', ...result });
    } catch (error) {
      const phase = error instanceof SchedulerPhaseError ? error.phase : undefined;
      const cause = error instanceof SchedulerPhaseError ? error.cause : error;
      const databaseCode = cause instanceof Prisma.PrismaClientKnownRequestError ? cause.code : undefined;
      req.log?.error({ phase, databaseCode, errorType: 'SchedulerBatchError' }, 'Private scheduled notification batch failed');
      res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The scheduled batch could not complete.', requestId: req.requestId } });
    }
  };
  router.route('/internal/notifications/process').get(authenticated, notifications).post(authenticated, notifications);
  const jobs: RequestHandler = async (req, res) => {
    try {
      const imports = await processNextImportJob(db, undefined, undefined, { transactionTimeoutMs: 45_000 });
      let exports: string | null = null;
      if (options.reportStorage) {
        await recoverStaleReportExportJobs(db, options.reportStorage);
        exports = await processNextReportExportJob(db, options.reportStorage, undefined, 1000, { maxDurationMs: 45_000 });
      }
      res.json({ status: 'complete', imports: Number(Boolean(imports)), exports: Number(Boolean(exports)) });
    } catch {
      req.log?.error({ errorType: 'SchedulerJobError' }, 'Private scheduled job batch failed');
      res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The scheduled job batch could not complete.', requestId: req.requestId } });
    }
  };
  router.route('/internal/jobs/process').get(authenticated, jobs).post(authenticated, jobs);
  return router;
}
