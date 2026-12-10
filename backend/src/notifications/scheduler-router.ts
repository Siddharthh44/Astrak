import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { createSchedulerInvocation, schedulerTokenMatches } from './scheduler-adapter.js';

export function createSchedulerRouter(db: PrismaClient, options: { token: string; maxEvents: number; maxDurationMs: number }) {
  if (!options.token) throw new Error('Scheduler authentication is not configured.');
  const router = Router();
  const invoke = createSchedulerInvocation(db, options);
  router.post('/internal/notifications/process', async (req, res) => {
    if (!schedulerTokenMatches(req.get('authorization'), options.token)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Scheduler authentication required.', requestId: req.requestId } });
      return;
    }
    try {
      const result = await invoke();
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(200).json({ status: 'complete', ...result });
    } catch {
      req.log?.error({ errorType: 'SchedulerBatchError' }, 'Private scheduled notification batch failed');
      res.status(503).json({ error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'The scheduled batch could not complete.', requestId: req.requestId } });
    }
  });
  return router;
}
