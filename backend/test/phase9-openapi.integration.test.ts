import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Phase 9 mounted OpenAPI behavior', () => {
  const db = new PrismaClient();
  const app = createApp({ db, repository: new PrismaAstrakRepository(db), databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  afterAll(async () => { await db.$disconnect(); });
  it('checks mounted scoped read operations, auth errors, and schemas', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
    expect(login.status).toBe(200);
    const cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const samples: { path: string; method: string; status: number; body: unknown }[] = [];
    for (const path of ['/equipment-categories', '/movements', '/reports/EQUIPMENT_INVENTORY', '/analytics/utilization?from=2026-01-01&through=2026-01-31']) {
      const success = await request(app).get(`/api/v1${path}`).set('Cookie', cookie);
      expect(success.status, path).toBe(200);
      const operationPath = path.startsWith('/reports/') ? '/reports/{type}' : path.split('?')[0]!;
      samples.push({ path: operationPath, method: 'get', status: 200, body: success.body });
      const denied = await request(app).get(`/api/v1${path}`);
      expect(denied.status, path).toBe(401);
      samples.push({ path: operationPath, method: 'get', status: 401, body: denied.body });
    }
    const idle = await request(app).get('/api/v1/analytics/idle?asOf=2026-01-31').set('Cookie', cookie);
    expect(idle.status).toBe(200);
    samples.push({ path: '/analytics/idle', method: 'get', status: 200, body: { ...idle.body, data: { ...idle.body.data, items: [] } } });
    const idleDenied = await request(app).get('/api/v1/analytics/idle');
    expect(idleDenied.status).toBe(401);
    samples.push({ path: '/analytics/idle', method: 'get', status: 401, body: idleDenied.body });
    const verifier = spawnSync('python', ['test/helpers/verify-openapi.py'], { input: JSON.stringify(samples), encoding: 'utf8', timeout: 30_000 });
    expect(verifier.status, verifier.stdout + verifier.stderr.replace(/\n/g, ' ')).toBe(0);
  }, 30_000);
});
