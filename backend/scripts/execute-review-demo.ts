/** Runs the guarded initializer with review-only synthetic sessions. */
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { assertSchemaCompatible } from '../src/db/readiness.js';
import { env } from '../src/config/env.js';

const url = new URL(process.env.DATABASE_URL ?? '');
if (url.hostname !== 'ep-bitter-rice-b3dn3my3.c-4.ap-southeast-1.aws.neon.tech' || url.pathname !== '/astrak_review' || url.searchParams.get('sslmode') !== 'require' || process.env.ASTRAK_DEMO_EXECUTION_APPROVED !== 'astrak_review') throw new Error('Review target guard failed.');
const db = new PrismaClient();
try {
  const [identity] = await db.$queryRaw<Array<{ database: string }>>`SELECT current_database() AS database`;
  if (identity?.database !== 'astrak_review') throw new Error('Connected database identity mismatch.');
  const project = await db.project.findUniqueOrThrow({ where: { code: 'SYNTH-REVIEW' } });
  const site = await db.site.findUniqueOrThrow({ where: { projectId_code: { projectId: project.id, code: 'SYNTH-REVIEW-SITE' } } });
  process.env.ASTRAK_DEMO_SCOPE_PROJECT_ID = project.id;
  process.env.ASTRAK_DEMO_SCOPE_SITE_ID = site.id;
  const app = createApp({ repository: new PrismaAstrakRepository(db), db, workOrders: new PrismaWorkOrderRepository(db), databaseReady: () => assertSchemaCompatible(db), logger: pino({ level: 'silent' }) });
  for (const [role, email, dbRole] of [['ADMIN', 'admin@example.test', 'ADMINISTRATOR'], ['MANAGER', 'manager@example.test', 'PROJECT_MANAGER'], ['DIRECTOR', 'director@example.test', 'PROJECT_DIRECTOR']] as const) {
    const password = process.env[`ASTRAK_REVIEW_PASSWORD_${dbRole}`];
    if (!password) throw new Error(`Private synthetic ${role} password is required.`);
    const response = await request(app).post('/api/v1/auth/login').send({ email, password });
    if (response.status !== 200) throw new Error(`Synthetic ${role} authentication failed (${response.status}).`);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    const cookie = cookies?.find(value => value.startsWith(`${env.SESSION_COOKIE_NAME}=`))?.split(';')[0]?.slice(env.SESSION_COOKIE_NAME.length + 1);
    if (!cookie || !response.body.data?.csrfToken) throw new Error('Synthetic session initialization failed.');
    process.env[`ASTRAK_DEMO_${role}_SESSION`] = cookie;
    process.env[`ASTRAK_DEMO_${role}_CSRF`] = response.body.data.csrfToken;
  }
  process.argv = [process.argv[0], 'prepare-demo.ts', '--execute'];
  await import('./prepare-demo.js');
} finally { await db.$disconnect(); }
