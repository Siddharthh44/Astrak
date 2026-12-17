import {assertSchemaCompatible} from './db/readiness.js';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { PrismaAstrakRepository } from './db/prisma-repository.js';
import { PrismaWorkOrderRepository } from './maintenance/prisma-work-order-repository.js';
import { startConfiguredOutboxWorker } from './notifications/outbox.js';
import { createGroqProvider } from './ai/providers/groq.js';

const app = createApp({
  repository: new PrismaAstrakRepository(prisma),
  db: prisma,
  workOrders: new PrismaWorkOrderRepository(prisma),
  databaseReady: () => assertSchemaCompatible(prisma),
  aiProviders: [createGroqProvider({ apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL, timeoutMs: env.AI_TIMEOUT_MS })].filter((provider) => provider !== null),
});

const server = app.listen(env.PORT, () => {
  console.info(`Astrak API listening on port ${env.PORT}`);
});
const stopOutbox = startConfiguredOutboxWorker(prisma,env.OUTBOX_WORKER_ENABLED==='true');

async function shutdown(signal: string) {
  console.info(`${signal} received; shutting down.`);
  server.close(async () => {
    await stopOutbox();
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
