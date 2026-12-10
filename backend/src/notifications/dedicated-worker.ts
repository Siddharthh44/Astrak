import type { PrismaClient } from '@prisma/client';
import { startOutboxWorker } from './outbox.js';

type SignalSource = { once(signal: 'SIGINT' | 'SIGTERM', listener: () => void): unknown };
export function startDedicatedOutboxWorker(
  db: Pick<PrismaClient, '$disconnect'>,
  options: { enabled: boolean; signals?: SignalSource; start?: () => () => Promise<void>; log?: (signal: string) => void; onFailure?: () => void },
) {
  if (!options.enabled) throw new Error('Dedicated notification worker startup requires OUTBOX_WORKER_ENABLED=true.');
  const stop = options.start?.() ?? startOutboxWorker(db as PrismaClient);
  const signals = options.signals ?? process;
  let shutdown: Promise<void> | undefined;
  const onSignal = (signal: 'SIGINT' | 'SIGTERM') => {
    if (!shutdown) {
      options.log?.(signal);
      shutdown = (async () => { try { await stop(); } finally { await db.$disconnect(); } })().catch(() => { options.onFailure?.(); });
    }
    void shutdown;
  };
  signals.once('SIGINT', () => onSignal('SIGINT'));
  signals.once('SIGTERM', () => onSignal('SIGTERM'));
  return { shutdown: () => shutdown ?? Promise.resolve() };
}
