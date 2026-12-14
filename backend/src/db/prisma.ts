import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { runtimeDatabaseUrl } from './connection-policy.js';

export const prisma = new PrismaClient({
  datasourceUrl: runtimeDatabaseUrl(env.DATABASE_URL, {connectionLimit: env.DB_CONNECTION_LIMIT, poolTimeout: env.DB_POOL_TIMEOUT_SECONDS, connectTimeout: env.DB_CONNECT_TIMEOUT_SECONDS}),
  ...(process.env.VERCEL ? { transactionOptions: { maxWait: 10_000, timeout: 20_000 } } : {}),
  // Request failures are logged by the API with safe type/request-id metadata.
  log: [],
});
