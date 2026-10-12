import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { PrismaAstrakRepository } from './db/prisma-repository.js';
import { PrismaWorkOrderRepository } from './maintenance/prisma-work-order-repository.js';

const app = createApp({
  repository: new PrismaAstrakRepository(prisma),
  workOrders: new PrismaWorkOrderRepository(prisma),
  databaseReady: async () => { await prisma.$queryRaw`SELECT 1`; },
});

const server = app.listen(env.PORT, () => {
  console.info(`Astrak API listening on port ${env.PORT}`);
});

async function shutdown(signal: string) {
  console.info(`${signal} received; shutting down.`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
