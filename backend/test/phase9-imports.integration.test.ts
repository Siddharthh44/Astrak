import { createHash, randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
import { processNextImportJob } from '../src/imports/worker.js';
import { cleanupExpiredImportValidations } from '../src/imports/routes.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 9 historical import HTTP workflow (opt-in)', () => {
    it('requires approved local PostgreSQL', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  describe('Phase 9 historical import HTTP workflow', () => {
  const db = new PrismaClient();
  const repository = new PrismaAstrakRepository(db);
  const workOrders = new PrismaWorkOrderRepository(db);
  const app = createApp({ db, repository, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
  let cookie = '';
  let csrf = '';
  let sessionHash = '';
  const validationIds: string[] = [];
  const batchIds: string[] = [];
  const projectIds: string[] = [];
  const userIds: string[] = [];
  const extraSessionHashes: string[] = [];

  beforeAll(async () => {
    await db.$connect();
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
    expect(login.status).toBe(200);
    cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    csrf = login.body.data.csrfToken;
    sessionHash = sha256(cookie.split('=').slice(1).join('='));
  });

  afterAll(async () => {
    try {
      if (batchIds.length) {
        await db.auditEvent.deleteMany({ where: { resourceType: 'IMPORT_BATCH', resourceId: { in: batchIds } } });
        await db.importRow.deleteMany({ where: { batchId: { in: batchIds } } });
        await db.importBatch.deleteMany({ where: { id: { in: batchIds } } });
      }
      if (projectIds.length) await db.project.deleteMany({ where: { id: { in: projectIds } } });
      if (userIds.length) await db.user.deleteMany({ where: { id: { in: userIds } } });
      if (sessionHash) await db.session.deleteMany({ where: { idHash: sessionHash } });
      if (extraSessionHashes.length) await db.session.deleteMany({ where: { idHash: { in: extraSessionHashes } } });
      if (validationIds.length) await db.importValidation.deleteMany({ where: { id: { in: validationIds } } });
    } finally {
      await db.$disconnect();
    }
  });

  it('validates without domain writes, commits provenance once, and rejects key conflict', async () => {
    const code = `I${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name,status\n${code},Historical test project,PLANNED\n`);
    const digest = createHash('sha256').update(csv).digest('hex');
    const noCsrf = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'projects.csv', contentType: 'text/csv' });
    expect(noCsrf.status).toBe(403);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'projects.csv', contentType: 'text/csv' });
    expect(validation.status, JSON.stringify(validation.body)).toBe(200);
    expect(validation.body.data).toMatchObject({ entityType: 'PROJECT', sourceDigest: digest, status: 'VALID', rowCount: 1, validRows: 1, invalidRows: 0 });
    const validationId = validation.body.data.validationId as string;
    validationIds.push(validationId);
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
    const key = `phase9-import-${randomUUID()}`;
    const commit = await request(app).post(`/api/v1/imports/${validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: digest, idempotencyKey: key });
    expect(commit.status, JSON.stringify(commit.body)).toBe(202);
    expect(commit.body.data).toMatchObject({ validationId, entityType: 'PROJECT', status: 'QUEUED', importedRows: 0, rejectedRows: 0 });
    const batchId = commit.body.data.id as string;
    batchIds.push(batchId);
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
    expect(await processNextImportJob(db, batchId)).toBe(batchId);
    const project = await db.project.findUniqueOrThrow({ where: { code } });
    projectIds.push(project.id);
    const source = await db.importRow.findFirstOrThrow({ where: { batchId } });
    expect(source).toMatchObject({ sourceRowNumber: 2, targetId: project.id, outcome: 'IMPORTED', sourceValues: { code, name: 'Historical test project', status: 'PLANNED' } });
    const replay = await request(app).post(`/api/v1/imports/${validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: digest, idempotencyKey: key });
    expect(replay.status).toBe(202);
    expect(replay.body.data.id).toBe(batchId);
    const conflict = await request(app).post(`/api/v1/imports/${validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: '0'.repeat(64), idempotencyKey: key });
    expect(conflict.status).toBe(409);
    const job = await request(app).get(`/api/v1/imports/jobs/${batchId}`).set('Cookie', cookie);
    expect(job.status).toBe(200);
    expect(job.body.data).toMatchObject({ id: batchId, importedRows: 1, status: 'COMPLETED' });
  }, 30_000);

  it('polls a committed job through the dedicated import worker process over HTTP', async () => {
    const code = `W${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Dedicated worker HTTP fixture\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'worker-http.csv', contentType: 'text/csv' });
    expect(validation.status, JSON.stringify(validation.body)).toBe(200);
    validationIds.push(validation.body.data.validationId);
    const payload = { sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `worker-http-${randomUUID()}` };
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send(payload);
    expect(commit.status, JSON.stringify(commit.body)).toBe(202);
    expect(commit.body.data).toMatchObject({ status: 'QUEUED', importedRows: 0, rejectedRows: 0 });
    const id = commit.body.data.id as string;
    batchIds.push(id);

    const managerLogin = await request(app).post('/api/v1/auth/login').send({ email: 'manager@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
    expect(managerLogin.status).toBe(200);
    const managerCookie = managerLogin.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    extraSessionHashes.push(sha256(managerCookie.split('=').slice(1).join('=')));
    expect((await request(app).get(`/api/v1/imports/jobs/${id}`).set('Cookie', managerCookie)).status).toBe(403);

    const workerFile = fileURLToPath(new URL('../src/imports/main.ts', import.meta.url));
    const worker = fork(workerFile, { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, ASTRAK_IMPORT_WORKER_ENABLED: 'true' } });
    const stopWorker = async () => {
      if (worker.exitCode !== null) return;
      const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => worker.once('exit', (code, signal) => resolve({ code, signal })));
      const timer = setTimeout(() => worker.kill('SIGKILL'), 10_000);
      await new Promise<void>((resolve, reject) => worker.send('shutdown', (error) => {
        if (error) { reject(error); return; }
        worker.disconnect();
        resolve();
      }));
      const result = await exited;
      clearTimeout(timer);
      expect(result, 'Import worker must stop polling and disconnect cleanly.').toEqual({ code: 0, signal: null });
    };
    try {
      const deadline = Date.now() + 45_000;
      let job: request.Response | undefined;
      while (Date.now() < deadline) {
        if (worker.exitCode !== null) throw new Error('Dedicated import worker exited before completing the queued job.');
        job = await request(app).get(`/api/v1/imports/jobs/${id}`).set('Cookie', cookie);
        expect(job.status).toBe(200);
        if (job.body.data.status === 'COMPLETED' || job.body.data.status === 'FAILED') break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(job?.body.data).toMatchObject({ id, entityType: 'PROJECT', status: 'COMPLETED', importedRows: 1, rejectedRows: 0 });
      const schemaCheck = spawnSync('python', ['test/helpers/verify-openapi.py'], {
        input: JSON.stringify([{ path: '/imports/jobs/{jobId}', method: 'get', status: 200, body: job?.body }]),
        encoding: 'utf8', timeout: 30_000,
      });
      expect(schemaCheck.status, `${schemaCheck.stderr}\n${schemaCheck.stdout}`).toBe(0);
      expect(await db.project.findUnique({ where: { code } })).toMatchObject({ name: 'Dedicated worker HTTP fixture' });
      expect(await db.importRow.count({ where: { batchId: id, outcome: 'IMPORTED' } })).toBe(1);
      expect(await db.auditEvent.count({ where: { resourceType: 'IMPORT_BATCH', resourceId: id, action: 'HISTORICAL_IMPORT_COMPLETED' } })).toBe(1);
      const replay = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send(payload);
      expect(replay.status).toBe(202);
      expect(replay.body.data.id).toBe(id);
      expect((await request(app).get(`/api/v1/imports/jobs/${id}`).set('Cookie', cookie)).body.data).toMatchObject({ id, status: 'COMPLETED', importedRows: 1 });
    } finally {
      await stopWorker();
    }
  }, 60_000);

  it('reports missing references and refuses invalid validation commits', async () => {
    const csv = Buffer.from(`projectCode,code,name\nMISSING_${randomUUID().slice(0, 8)},SYNTHETIC,Test site\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'SITE').attach('file', csv, { filename: 'sites.csv', contentType: 'text/csv' });
    expect(validation.status, JSON.stringify(validation.body)).toBe(200);
    expect(validation.body.data).toMatchObject({ entityType: 'SITE', status: 'INVALID', rowCount: 1, invalidRows: 1 });
    expect(validation.body.data.errors).toEqual(expect.arrayContaining([expect.objectContaining({ row: 2, field: 'projectCode', code: 'REFERENCE_MISSING' })]));
    validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `invalid-${randomUUID()}` });
    expect(commit.status).toBe(409);
  });
  it('enforces the configured CSV byte and row ceilings before persisting a validation', async () => {
    const before = await db.importValidation.count();
    const overBytes = Buffer.concat([Buffer.from('code,name\nLIMIT,Upload limit\n'), Buffer.alloc(5 * 1024 * 1024)]);
    const bytesResponse = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', overBytes, { filename: 'over-size.csv', contentType: 'text/csv' });
    expect(bytesResponse.status).toBe(413);
    expect(bytesResponse.body.error.code).toBe('FILE_TOO_LARGE');
    const overRows = Buffer.from(`code,name\n${Array.from({ length: 10_001 }, (_, index) => `ROW${index},Row ${index}`).join('\n')}\n`);
    const rowsResponse = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', overRows, { filename: 'over-rows.csv', contentType: 'text/csv' });
    expect(rowsResponse.status).toBe(413);
    expect(rowsResponse.body.error.code).toBe('FILE_TOO_LARGE');
    expect(await db.importValidation.count()).toBe(before);
  }, 30_000);
  it('commits a persisted validation after recreating the app and database client', async () => {
    const code = `P${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Restart fixture\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf).field('entityType', 'PROJECT').attach('file', csv, { filename: 'restart.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200); const id = validation.body.data.validationId as string; validationIds.push(id);
    expect(await db.importValidation.findUnique({ where: { id } })).not.toBeNull();
    const fresh = new PrismaClient();
    try {
      const restarted = createApp({ db: fresh, repository: new PrismaAstrakRepository(fresh), databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
      const key = `restart-${randomUUID()}`, body = { sourceDigest: validation.body.data.sourceDigest, idempotencyKey: key };
      const commit = await request(restarted).post(`/api/v1/imports/${id}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send(body);
      expect(commit.status).toBe(202); expect(commit.body.data.status).toBe('QUEUED'); batchIds.push(commit.body.data.id);
      expect(await fresh.project.findUnique({ where: { code } })).toBeNull();
      expect(await processNextImportJob(fresh, commit.body.data.id)).toBe(commit.body.data.id);
      projectIds.push((await fresh.project.findUniqueOrThrow({ where: { code } })).id);
      const replay = await request(restarted).post(`/api/v1/imports/${id}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send(body);
      expect(replay.status).toBe(202); expect(replay.body.data.id).toBe(commit.body.data.id);
    } finally { await fresh.$disconnect(); }
  }, 30000);
  it('commits after an actual backend server process restart', async () => {
    const port = await new Promise<number>((resolve, reject) => {
      const socket = createServer();
      socket.once('error', reject);
      socket.listen(0, '127.0.0.1', () => { const address = socket.address(); const selected = typeof address === 'object' && address ? address.port : 0; socket.close(() => resolve(selected)); });
    });
    const base = `http://127.0.0.1:${port}`;
    const serverFile = fileURLToPath(new URL('../src/server.ts', import.meta.url));
    const startServer = () => fork(serverFile, { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { ...process.env, PORT: String(port), OUTBOX_WORKER_ENABLED: 'false' } });
    const ready = async (child: ReturnType<typeof fork>) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (child.exitCode !== null) throw new Error('Backend server exited before readiness.');
        try { const response = await fetch(`${base}/api/v1/health/ready`); if (response.ok) return; } catch { /* Server is still starting. */ }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error('Backend server did not become ready.');
    };
    const stop = async (child: ReturnType<typeof fork>) => {
      if (child.exitCode !== null) return;
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill('SIGTERM');
      await exited;
    };
    let server = startServer();
    try {
      await ready(server);
      const login = await request(base).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
      expect(login.status).toBe(200);
      const serverCookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      const serverCsrf = login.body.data.csrfToken as string;
      extraSessionHashes.push(sha256(serverCookie.split('=').slice(1).join('=')));
      const code = `S${randomUUID().slice(0, 12).toUpperCase()}`;
      const csv = Buffer.from(`code,name\n${code},Server restart fixture\n`);
      const validation = await request(base).post('/api/v1/imports/validate').set('Cookie', serverCookie).set('X-CSRF-Token', serverCsrf)
        .field('entityType', 'PROJECT').attach('file', csv, { filename: 'restart.csv', contentType: 'text/csv' });
      expect(validation.status, JSON.stringify(validation.body)).toBe(200);
      const validationId = validation.body.data.validationId as string;
      validationIds.push(validationId);
      await stop(server);
      server = startServer();
      await ready(server);
      const commit = await request(base).post(`/api/v1/imports/${validationId}/commit`).set('Cookie', serverCookie).set('X-CSRF-Token', serverCsrf)
        .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `server-restart-${randomUUID()}` });
      expect(commit.status, JSON.stringify(commit.body)).toBe(202);
      expect(commit.body.data.status).toBe('QUEUED');
      batchIds.push(commit.body.data.id);
      expect(await db.project.findUnique({ where: { code } })).toBeNull();
      expect(await processNextImportJob(db, commit.body.data.id)).toBe(commit.body.data.id);
      projectIds.push((await db.project.findUniqueOrThrow({ where: { code } })).id);
    } finally { await stop(server); }
  }, 45_000);
  it('rejects an expired validation without creating a job or business record', async () => {
    const code = `E${randomUUID().slice(0, 12).toUpperCase()}`;
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf).field('entityType', 'PROJECT').attach('file', Buffer.from(`code,name\n${code},Expiry fixture\n`), { filename: 'expiry.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200); const id = validation.body.data.validationId as string; validationIds.push(id);
    await db.importValidation.update({ where: { id }, data: { expiresAt: new Date(0) } });
    for (let n = 0; n < 2; n++) { const response = await request(app).post(`/api/v1/imports/${id}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `expired-${id}-${n}` }); expect(response.status).toBe(409); expect(response.body.error.code).toBe('IMPORT_VALIDATION_EXPIRED'); }
    expect(await db.importBatch.count({ where: { validationId: id } })).toBe(0); expect(await db.project.findUnique({ where: { code } })).toBeNull();
  });
  it('keeps a queued job durable after worker interruption and recovers it once', async () => {
    const code = `R${randomUUID().slice(0, 12).toUpperCase()}`;
    const otherCode = `R${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Recovery project\n${otherCode},Recovery project two\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'recovery.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200);
    validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `recovery-${randomUUID()}` });
    expect(commit.status).toBe(202);
    const id = commit.body.data.id as string;
    batchIds.push(id);
    await expect(processNextImportJob(db, id, { afterRow: async (processed) => { if (processed === 1) throw new Error('synthetic worker interruption'); } })).rejects.toThrow('synthetic worker interruption');
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('QUEUED');
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
    expect(await db.project.findUnique({ where: { code: otherCode } })).toBeNull();
    // The PostgreSQL backend can detect the disconnected worker after the child exit.
    await vi.waitFor(async () => expect(await processNextImportJob(db, id)).toBe(id), { timeout: 10_000 });
    expect(await processNextImportJob(db, id)).toBeNull();
    const project = await db.project.findUniqueOrThrow({ where: { code } });
    const otherProject = await db.project.findUniqueOrThrow({ where: { code: otherCode } });
    projectIds.push(project.id);
    projectIds.push(otherProject.id);
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('COMPLETED');
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).importedRows).toBe(2);
  }, 30_000);
  it('rolls back a timed-out import transaction and leaves the job eligible for a normal retry', async () => {
    const code = `B${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Bounded processing fixture\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'time-budget.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200);
    validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `time-budget-${randomUUID()}` });
    expect(commit.status).toBe(202);
    const id = commit.body.data.id as string;
    batchIds.push(id);
    await expect(processNextImportJob(db, id, { beforeImport: async () => new Promise(resolve => setTimeout(resolve, 750)) }, { transactionTimeoutMs: 250 })).rejects.toThrow();
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('QUEUED');
    expect(await db.importRow.count({ where: { batchId: id, outcome: 'PENDING' } })).toBe(1);
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
    expect(await processNextImportJob(db, id)).toBe(id);
    projectIds.push((await db.project.findUniqueOrThrow({ where: { code } })).id);
    expect(await db.importRow.count({ where: { batchId: id, outcome: 'IMPORTED' } })).toBe(1);
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('COMPLETED');
  }, 30_000);
  it('allows only one independent worker to process an import claim', async () => {
    const second = new PrismaClient();
    const code = `C${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Concurrent import fixture\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf).field('entityType', 'PROJECT').attach('file', csv, { filename: 'concurrent.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200); validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `concurrent-${randomUUID()}` });
    expect(commit.status).toBe(202); const id = commit.body.data.id as string; batchIds.push(id);
    let entered!: () => void, resume!: () => void;
    const locked = new Promise<void>(resolve => { entered = resolve; });
    const barrier = new Promise<void>(resolve => { resume = resolve; });
    try {
      const first = processNextImportJob(db, id, { beforeImport: async () => { entered(); await barrier; } });
      await locked;
      expect(await processNextImportJob(second, id)).toBeNull();
      resume(); expect(await first).toBe(id);
      const projects = await db.project.findMany({ where: { code } });
      expect(projects).toHaveLength(1); projectIds.push(projects[0]!.id);
      expect(await db.importRow.count({ where: { batchId: id, outcome: 'IMPORTED' } })).toBe(1);
      expect(await processNextImportJob(second, id)).toBeNull();
    } finally { resume(); await second.$disconnect(); }
  }, 30000);
  it('recovers an unfinished transaction after the worker process is killed', async () => {
    const code = `P${randomUUID().slice(0, 12).toUpperCase()}`;
    const otherCode = `P${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Process recovery one\n${otherCode},Process recovery two\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'process.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200);
    validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `process-${randomUUID()}` });
    expect(commit.status).toBe(202);
    const id = commit.body.data.id as string;
    batchIds.push(id);
    const helper = fileURLToPath(new URL('./helpers/import-worker-process.ts', import.meta.url));
    const child = fork(helper, { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, ASTRAK_IMPORT_TEST_JOB_ID: id } });
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Worker process did not reach the first row.')), 15_000);
        child.once('message', (message) => { if ((message as { stage?: string }).stage === 'first-row-written') { clearTimeout(timeout); resolve(); } });
        child.once('exit', () => { clearTimeout(timeout); reject(new Error('Worker process exited before processing a row.')); });
        child.once('error', (error) => { clearTimeout(timeout); reject(error); });
      });
    } finally {
      if (child.exitCode === null) {
        const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
        child.kill('SIGKILL');
        await exited;
      }
    }
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('QUEUED');
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
    expect(await db.project.findUnique({ where: { code: otherCode } })).toBeNull();
    expect(await processNextImportJob(db, id)).toBe(id);
    projectIds.push((await db.project.findUniqueOrThrow({ where: { code } })).id);
    projectIds.push((await db.project.findUniqueOrThrow({ where: { code: otherCode } })).id);
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('COMPLETED');
  }, 30_000);
  it('fails closed when queued source rows are changed after commit', async () => {
    const code = `T${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Tamper project\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'tamper.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200);
    validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `tamper-${randomUUID()}` });
    expect(commit.status).toBe(202);
    const id = commit.body.data.id as string;
    batchIds.push(id);
    const row = await db.importRow.findFirstOrThrow({ where: { batchId: id } });
    await db.importRow.update({ where: { id: row.id }, data: { sourceValues: { code: 'UNAUTHORIZED_CHANGE', name: 'Tampered' } } });
    expect(await processNextImportJob(db, id)).toBe(id);
    const failed = await db.importBatch.findUniqueOrThrow({ where: { id } });
    expect(failed).toMatchObject({ status: 'FAILED', importedRows: 0, rejectedRows: 1 });
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
  });
  it('rechecks the importer account before writing domain rows', async () => {
    const code = `A${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Authorization project\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'auth.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200);
    validationIds.push(validation.body.data.validationId);
    const commit = await request(app).post(`/api/v1/imports/${validation.body.data.validationId}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `auth-${randomUUID()}` });
    expect(commit.status).toBe(202);
    const id = commit.body.data.id as string;
    batchIds.push(id);
    const disabled = await db.user.create({ data: { fullName: 'Synthetic disabled importer', email: `disabled-${randomUUID()}@example.test`, role: 'ADMINISTRATOR', status: 'SUSPENDED' } });
    userIds.push(disabled.id);
    await db.importBatch.update({ where: { id }, data: { importedById: disabled.id } });
    expect(await processNextImportJob(db, id)).toBe(id);
    expect((await db.importBatch.findUniqueOrThrow({ where: { id } })).status).toBe('FAILED');
    expect(await db.project.findUnique({ where: { code } })).toBeNull();
  });
  it('cleans only expired validations and skips a row locked by another transaction', async () => {
    const admin = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const lockedId = randomUUID();
    const otherExpiredId = randomUUID();
    const liveId = randomUUID();
    validationIds.push(lockedId, otherExpiredId, liveId);
    for (const [id, expiresAt] of [[lockedId, new Date(0)], [otherExpiredId, new Date(0)], [liveId, new Date(Date.now() + 60_000)]] as const) {
      await db.importValidation.create({ data: { id, ownerId: admin.id, expiresAt, payload: { synthetic: true } } });
    }
    const second = new PrismaClient();
    let entered!: () => void, resume!: () => void;
    const locked = new Promise<void>((resolve) => { entered = resolve; });
    const barrier = new Promise<void>((resolve) => { resume = resolve; });
    try {
      const transaction = db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM import_validations WHERE id=${lockedId}::uuid FOR UPDATE`;
        entered(); await barrier;
      });
      await locked;
      expect(await cleanupExpiredImportValidations(second, 10, [lockedId, otherExpiredId, liveId])).toBe(1);
      expect(await db.importValidation.findUnique({ where: { id: lockedId } })).not.toBeNull();
      expect(await db.importValidation.findUnique({ where: { id: liveId } })).not.toBeNull();
      resume(); await transaction;
      const [first, secondCount] = await Promise.all([
        cleanupExpiredImportValidations(db, 10, [lockedId, liveId]),
        cleanupExpiredImportValidations(second, 10, [lockedId, liveId]),
      ]);
      expect(first + secondCount).toBe(1);
      expect(await db.importValidation.findUnique({ where: { id: liveId } })).not.toBeNull();
    } finally { resume(); await second.$disconnect(); }
  }, 30_000);
  it('refuses commit when cleanup wins the validation row lock', async () => {
    const code = `L${randomUUID().slice(0, 12).toUpperCase()}`;
    const csv = Buffer.from(`code,name\n${code},Cleanup lock fixture\n`);
    const validation = await request(app).post('/api/v1/imports/validate').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('entityType', 'PROJECT').attach('file', csv, { filename: 'cleanup-lock.csv', contentType: 'text/csv' });
    expect(validation.status).toBe(200);
    const id = validation.body.data.validationId as string;
    validationIds.push(id);
    await db.importValidation.update({ where: { id }, data: { expiresAt: new Date(0) } });
    const cleanupDb = new PrismaClient();
    let entered!: () => void, resume!: () => void;
    const locked = new Promise<void>((resolve) => { entered = resolve; });
    const barrier = new Promise<void>((resolve) => { resume = resolve; });
    try {
      const cleanup = cleanupDb.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM import_validations WHERE id=${id}::uuid FOR UPDATE`;
        entered(); await barrier;
        await tx.importValidation.delete({ where: { id } });
      }, { timeout: 10_000 });
      await locked;
      const commit = request(app).post(`/api/v1/imports/${id}/commit`).set('Cookie', cookie).set('X-CSRF-Token', csrf)
        .send({ sourceDigest: validation.body.data.sourceDigest, idempotencyKey: `cleanup-wins-${randomUUID()}` });
      const response = Promise.resolve(commit);
      await new Promise((resolve) => setTimeout(resolve, 100));
      resume(); await cleanup;
      const result = await response;
      expect(result.status).toBe(404);
      expect(await db.importBatch.count({ where: { validationId: id } })).toBe(0);
      expect(await db.project.findUnique({ where: { code } })).toBeNull();
    } finally { resume(); await cleanupDb.$disconnect(); }
  }, 30_000);
});
}
