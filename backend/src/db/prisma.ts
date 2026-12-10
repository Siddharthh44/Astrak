import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { runtimeDatabaseUrl } from './connection-policy.js';

export const prisma = new PrismaClient({
  datasourceUrl: runtimeDatabaseUrl(env.DATABASE_URL, {connectionLimit: env.DB_CONNECTION_LIMIT, poolTimeout: env.DB_POOL_TIMEOUT_SECONDS, connectTimeout: env.DB_CONNECT_TIMEOUT_SECONDS}),
  // Request failures are logged by the API with safe type/request-id metadata.
  log: [],
});
