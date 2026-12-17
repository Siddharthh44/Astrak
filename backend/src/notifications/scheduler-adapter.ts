import { timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { processOneOutbox, reconcileNotificationAlerts } from './outbox.js';

export type SchedulerBatchResult = { processed: number; durationMs: number; durationLimitReached: boolean };

export class SchedulerPhaseError extends Error {
  constructor(readonly phase: 'reconcile' | 'deliver', cause: unknown) {
    super('Scheduled notification phase failed.', { cause });
  }
}

export function schedulerTokenMatches(authorization: string | undefined, configuredToken: string): boolean {
  if (!configuredToken || !authorization?.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(configuredToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function runScheduledOutboxBatch(
  processOne: (remainingMs: number) => Promise<boolean>,
  options: { maxEvents: number; maxDurationMs: number; now?: () => number },
): Promise<SchedulerBatchResult> {
  if (!Number.isInteger(options.maxEvents) || options.maxEvents < 1 || options.maxEvents > 100) throw new Error('Invalid scheduler batch limit.');
  if (!Number.isInteger(options.maxDurationMs) || options.maxDurationMs < 100 || options.maxDurationMs > 30_000) throw new Error('Invalid scheduler duration limit.');
  const now = options.now ?? Date.now;
  const started = now();
  let processed = 0;
  while (processed < options.maxEvents && now() - started < options.maxDurationMs) {
    const remainingMs = options.maxDurationMs - (now() - started);
    if (!await processOne(remainingMs)) break;
    processed++;
  }
  const durationMs = Math.max(0, now() - started);
  return { processed, durationMs, durationLimitReached: durationMs >= options.maxDurationMs };
}

export function createSchedulerInvocation(db: PrismaClient, options: { maxEvents: number; maxDurationMs: number }) {
  return async () => {
    try {
      await reconcileNotificationAlerts(db);
    } catch (error) {
      throw new SchedulerPhaseError('reconcile', error);
    }
    try {
      return await runScheduledOutboxBatch((remainingMs) => processOneOutbox(db, Math.max(100, remainingMs)), options);
    } catch (error) {
      throw new SchedulerPhaseError('deliver', error);
    }
  };
}
