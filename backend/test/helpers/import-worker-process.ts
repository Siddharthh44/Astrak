import { PrismaClient } from '@prisma/client';
import { assertIntegrationTestDatabaseUrl } from './database-safety.js';
import { processNextImportJob } from '../../src/imports/worker.js';

if (process.env.ASTRAK_DB_INTEGRATION !== 'true') throw new Error('Import worker process test requires integration opt-in.');
assertIntegrationTestDatabaseUrl(process.env.DATABASE_URL);
const id = process.env.ASTRAK_IMPORT_TEST_JOB_ID;
if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Import worker process test job ID is missing.');
const db = new PrismaClient();
try {
  await processNextImportJob(db, id, { afterRow: async (processed) => {
    if (processed === 1) {
      process.send?.({ stage: 'first-row-written' });
      await new Promise<void>(() => undefined);
    }
  } });
} finally { await db.$disconnect(); }
