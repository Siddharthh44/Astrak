import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';

const db = new PrismaClient();
const repository = new PrismaAstrakRepository(db);
const workOrders = new PrismaWorkOrderRepository(db);
const app = createApp({
  repository,
  workOrders,
  databaseReady: async () => { await db.$queryRaw`SELECT 1`; },
  logger: pino({ level: 'silent' }),
});

const seedPassword = process.env.ASTRAK_SEED_PASSWORD!;
const expectedAccounts = [
  { email: 'qa-director@example.test', role: 'PROJECT_DIRECTOR', needsSite: false },
  { email: 'qa-manager@example.test', role: 'PROJECT_MANAGER', needsSite: false },
  { email: 'qa-supervisor@example.test', role: 'SITE_SUPERVISOR', needsSite: true },
  { email: 'qa-engineer@example.test', role: 'MAINTENANCE_ENGINEER', needsSite: true },
];

try {
  console.info('=== 1. Verifying QA Accounts in DB ===');
  for (const acc of expectedAccounts) {
    const user = await db.user.findUnique({
      where: { email: acc.email },
      include: { projectAccess: true, siteAccess: true },
    });
    if (!user) throw new Error(`QA account ${acc.email} not found.`);
    if (user.role !== acc.role) throw new Error(`Role mismatch for ${acc.email}: expected ${acc.role}, got ${user.role}`);
    if (user.status !== 'ACTIVE') throw new Error(`User ${acc.email} is not ACTIVE.`);
    if (user.projectAccess.length === 0) throw new Error(`User ${acc.email} has no project access.`);
    if (acc.needsSite && user.siteAccess.length === 0) throw new Error(`User ${acc.email} has no site access.`);

    const passwordValid = user.passwordHash !== null && await argon2.verify(user.passwordHash, seedPassword);
    if (!passwordValid) throw new Error(`Argon2 password verification failed for ${acc.email}`);

    console.info(`[PASS] ${acc.email} exists, role=${user.role}, scopes valid, password verified.`);
  }

  console.info('=== 2. Testing Login and Dashboard API ===');
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'qa-director@example.test', password: seedPassword });

  console.info(`Login HTTP status: ${loginRes.status}`);
  if (loginRes.status !== 200) {
    throw new Error(`Login failed with status ${loginRes.status}: ${JSON.stringify(loginRes.body)}`);
  }

  const cookie = loginRes.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
  const sessionCheck = await request(app)
    .get('/api/v1/auth/session')
    .set('Cookie', cookie);

  if (sessionCheck.status !== 200) {
    throw new Error(`Session check failed with status ${sessionCheck.status}`);
  }
  const csrfToken = sessionCheck.body.data.csrfToken;

  const dashboardRes = await request(app)
    .get('/api/v1/dashboard')
    .set('Cookie', cookie);

  console.info(`Dashboard HTTP status: ${dashboardRes.status}`);
  if (dashboardRes.status !== 200) {
    throw new Error(`Dashboard GET failed with status ${dashboardRes.status}: ${JSON.stringify(dashboardRes.body)}`);
  }

  console.info('[PASS] All verification checks completed successfully.');
} finally {
  await db.$disconnect();
}
