import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/db/prisma.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { assertSchemaCompatible } from '../src/db/readiness.js';
import { assertHostedInfrastructureReady } from '../src/config/hosted-readiness.js';

// Fail closed: the current in-memory limiters and local storage are not safe for Vercel.
assertHostedInfrastructureReady();

// Vercel Node function entrypoint: export the app factory result without opening a listener.
const app = createApp({
  repository: new PrismaAstrakRepository(prisma),
  workOrders: new PrismaWorkOrderRepository(prisma),
  db: prisma,
  databaseReady: () => assertSchemaCompatible(prisma),
});

if (env.OUTBOX_WORKER_ENABLED !== 'false') {
  throw new Error('Serverless API instances must keep OUTBOX_WORKER_ENABLED=false.');
}

export default app;
