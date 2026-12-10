import { prisma } from '../db/prisma.js';
import { startImportWorker } from './worker.js';

if (process.env.ASTRAK_IMPORT_WORKER_ENABLED !== 'true') {
  throw new Error('Dedicated import worker requires ASTRAK_IMPORT_WORKER_ENABLED=true.');
}

const stop = startImportWorker(prisma, 5_000, (error) => {
  console.error('Import worker failed; queued jobs remain eligible for retry.', error instanceof Error ? error.name : 'UnknownError');
});
let shuttingDown: Promise<void> | undefined;
const shutdown = () => {
  shuttingDown ??= (async () => { try { await stop(); } finally { await prisma.$disconnect(); } })();
  void shuttingDown;
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, shutdown);
// IPC provides a graceful lifecycle control on hosts where POSIX signals are unavailable.
if (process.send) process.on('message', (message) => { if (message === 'shutdown') shutdown(); });
