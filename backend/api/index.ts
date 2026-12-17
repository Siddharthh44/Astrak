import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/db/prisma.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { assertSchemaCompatible } from '../src/db/readiness.js';
import { assertHostedInfrastructureReady } from '../src/config/hosted-readiness.js';
import { createGroqProvider } from '../src/ai/providers/groq.js';
import { privateAttachmentStorage, privateReportStorage } from '../src/attachments/private-blob.js';

assertHostedInfrastructureReady();
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

// Vercel Node function entrypoint: export the app factory result without opening a listener.
const app = createApp({
  repository: new PrismaAstrakRepository(prisma),
  workOrders: new PrismaWorkOrderRepository(prisma),
  db: prisma,
  databaseReady: () => assertSchemaCompatible(prisma),
  aiProviders: [createGroqProvider({ apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL, timeoutMs: env.AI_TIMEOUT_MS })].filter((provider) => provider !== null),
  attachmentStorage: blobToken ? privateAttachmentStorage(blobToken) : undefined,
  reportStorage: blobToken ? privateReportStorage(blobToken) : undefined,
});

if (env.OUTBOX_WORKER_ENABLED !== 'false') {
  throw new Error('Serverless API instances must keep OUTBOX_WORKER_ENABLED=false.');
}

export default app;
