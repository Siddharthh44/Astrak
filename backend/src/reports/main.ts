import { prisma } from '../db/prisma.js';
import { localReportExportStorage } from './storage.js';
import { processNextReportExportJob, recoverStaleReportExportJobs } from './jobs.js';

if (process.env.ASTRAK_REPORT_WORKER_ENABLED !== 'true') throw new Error('Dedicated report worker requires ASTRAK_REPORT_WORKER_ENABLED=true.');
const storage = localReportExportStorage();
let active: Promise<void> | undefined;
let stopping = false;
const tick = () => {
  if (active || stopping) return;
  active = (async () => { await recoverStaleReportExportJobs(prisma, storage); await processNextReportExportJob(prisma, storage); })()
    .catch(error => console.error('Report worker failed.', error instanceof Error ? error.name : 'UnknownError'))
    .finally(() => { active = undefined; });
};
const timer = setInterval(tick, 5000);
tick();
const shutdown = () => {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  void (async () => { try { await active; } finally { await prisma.$disconnect(); } })();
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, shutdown);
// IPC provides a graceful lifecycle control on hosts where POSIX signals are unavailable.
if (process.send) process.on('message', (message) => { if (message === 'shutdown') shutdown(); });
