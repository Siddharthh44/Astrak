import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { startDedicatedOutboxWorker } from './notifications/dedicated-worker.js';

startDedicatedOutboxWorker(prisma, {
  enabled: env.OUTBOX_WORKER_ENABLED === 'true',
  log: (signal) => console.info(`${signal} received; stopping notification worker.`),
  onFailure: () => console.error('Notification worker shutdown failed.'),
});
