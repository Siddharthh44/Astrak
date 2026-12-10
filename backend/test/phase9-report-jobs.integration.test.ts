import { mkdtemp, readdir, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, Prisma } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { assertJobScope, currentExportActor, processNextReportExportJob, recoverStaleReportExportJobs, retryFailedReportExportJob, scopeSnapshot } from '../src/reports/jobs.js';
import { localReportExportStorage } from '../src/reports/storage.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
import { strFromU8, unzipSync } from 'fflate';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 9 report export job PostgreSQL acceptance', () => {
    it('requires the approved guarded regression database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  const db = new PrismaClient();
  const app = createApp({ repository: new PrismaAstrakRepository(db), db, databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  const projectId = randomUUID(), siteId = randomUUID();
  const equipmentIds = [randomUUID(), randomUUID()];
  const ids: string[] = [], sessionHashes: string[] = [];
  let directory = '', previousDirectory: string | undefined;
  let director: { cookie: string; csrf: string }, manager: { cookie: string; csrf: string };
  async function login(email: string) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
    expect(response.status).toBe(200);
    const cookie = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    sessionHashes.push(sha256(cookie.split('=').slice(1).join('=')));
    return { cookie, csrf: response.body.data.csrfToken as string };
  }
  beforeAll(async () => {
    await db.$connect();
    previousDirectory = process.env.ASTRAK_REPORT_EXPORT_DIR;
    directory = await mkdtemp(join(tmpdir(), 'astrak-report-export-'));
    process.env.ASTRAK_REPORT_EXPORT_DIR = directory;
    await db.project.create({ data: { id: projectId, code: `ASYNC-${projectId.slice(0, 8)}`, name: 'Synthetic async report project', status: 'ACTIVE' } });
    await db.site.create({ data: { id: siteId, projectId, code: `ASYNC-${siteId.slice(0, 8)}`, name: 'Synthetic async report site', status: 'ACTIVE' } });
    for (const id of equipmentIds) await db.equipment.create({ data: { id, equipmentCode: `ASYNC-${id.slice(0, 8)}`, name: 'Synthetic async report unit', currentProjectId: projectId, currentSiteId: siteId, currentStatus: 'AVAILABLE' } });
    director = await login('admin@example.test');
    manager = await login('manager@example.test');
  });
  afterAll(async () => {
    try {
      const jobs = await db.reportExportJob.findMany({ where: { id: { in: ids } } });
      const storage = localReportExportStorage(directory);
      for (const job of jobs) if (job.storageKey) await storage.remove(job.storageKey);
      await db.auditEvent.deleteMany({ where: { resourceType: 'REPORT', resourceId: { in: ids } } });
      await db.reportExportJob.deleteMany({ where: { id: { in: ids } } });
      await db.equipment.deleteMany({ where: { id: { in: equipmentIds } } });
      await db.site.deleteMany({ where: { id: siteId } });
      await db.project.deleteMany({ where: { id: projectId } });
      await db.session.deleteMany({ where: { idHash: { in: sessionHashes } } });
    } finally {
      if (previousDirectory === undefined) delete process.env.ASTRAK_REPORT_EXPORT_DIR;
      else process.env.ASTRAK_REPORT_EXPORT_DIR = previousDirectory;
      if (directory) await rmdir(directory);
      await db.$disconnect();
    }
  });
  it('processes a queued CSV job, restricts polling and download to owner, and expires private bytes', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: 'CSV', status: 'QUEUED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode', 'hoursUntilDue'], maxRows: null } });
    ids.push(job.id);
    const storage = localReportExportStorage(directory);
    expect(await processNextReportExportJob(db, storage, job.id, 1)).toBe(job.id);
    const completed = await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(completed.status).toBe('COMPLETED');
    expect(completed.sizeBytes).toBeGreaterThan(0);
    const denied = await request(app).get(`/api/v1/report-exports/${job.id}`).set('Cookie', manager.cookie);
    expect(denied.status).toBe(404);
    const polled = await request(app).get(`/api/v1/report-exports/${job.id}`).set('Cookie', director.cookie);
    expect(polled.status).toBe(200);
    expect(polled.body.data).toMatchObject({ id: job.id, status: 'COMPLETED', downloadAvailable: true });
    const downloaded = await request(app).get(`/api/v1/report-exports/${job.id}/download`).set('Cookie', director.cookie);
    expect(downloaded.status).toBe(200);
    expect(downloaded.text).toContain('"Equipment code"');
    for (const id of equipmentIds) expect(downloaded.text).toContain(`ASYNC-${id.slice(0, 8)}`);
    await db.reportExportJob.update({ where: { id: job.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await request(app).get(`/api/v1/report-exports/${job.id}/download`).set('Cookie', director.cookie);
    expect(expired.status).toBe(410);
    expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('EXPIRED');
  }, 30_000);
  it('processes a queued export through the dedicated report worker process and HTTP polling', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const queued = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: 'CSV', status: 'QUEUED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode'] } });
    ids.push(queued.id);
    const entry = fileURLToPath(new URL('../src/reports/main.ts', import.meta.url));
    const worker = fork(entry, { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { ...process.env, ASTRAK_REPORT_WORKER_ENABLED: 'true', ASTRAK_REPORT_EXPORT_DIR: directory } });
    const stop = async () => {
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
      expect(result, 'Report worker must stop polling and disconnect cleanly.').toEqual({ code: 0, signal: null });
    };
    try {
      const deadline = Date.now() + 45_000;
      let polled: request.Response | undefined;
      while (Date.now() < deadline) {
        if (worker.exitCode !== null) throw new Error('Dedicated report worker exited before completing the queued job.');
        polled = await request(app).get(`/api/v1/report-exports/${queued.id}`).set('Cookie', director.cookie);
        expect(polled.status).toBe(200);
        if (polled.body.data.status === 'COMPLETED' || polled.body.data.status === 'FAILED') break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(polled?.body.data).toMatchObject({ id: queued.id, status: 'COMPLETED', downloadAvailable: true });
      const completed = await db.reportExportJob.findUniqueOrThrow({ where: { id: queued.id } });
      expect(completed.sizeBytes).toBeGreaterThan(0);
      expect(await db.auditEvent.count({ where: { resourceType: 'REPORT', resourceId: queued.id, action: 'REPORT_EXPORT_COMPLETED' } })).toBe(1);
      const download = await request(app).get(`/api/v1/report-exports/${queued.id}/download`).set('Cookie', director.cookie);
      expect(download.status).toBe(200);
      expect(download.text).toContain('Equipment code');
    } finally { await stop(); }
  }, 60_000);
  it('streams XLSX and PDF jobs across pages with private owner downloads', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const storage = localReportExportStorage(directory);
    for (const format of ['XLSX', 'PDF'] as const) {
      const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format, status: 'QUEUED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode', 'hoursUntilDue'], maxRows: null } });
      ids.push(job.id);
      expect(await processNextReportExportJob(db, storage, job.id, 1)).toBe(job.id);
      expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('COMPLETED');
      const denied = await request(app).get(`/api/v1/report-exports/${job.id}/download`).set('Cookie', manager.cookie);
      expect(denied.status).toBe(404);
      const response = await request(app).get(`/api/v1/report-exports/${job.id}/download`).set('Cookie', director.cookie).buffer(true).parse((stream, callback) => {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => callback(null, Buffer.concat(chunks)));
        stream.on('error', callback);
      });
      expect(response.status).toBe(200);
      if (format === 'XLSX') {
        const sheet = strFromU8(unzipSync(new Uint8Array(response.body))['xl/worksheets/sheet1.xml']!);
        for (const id of equipmentIds) expect(sheet).toContain(`ASYNC-${id.slice(0, 8)}`);
        expect(sheet).not.toMatch(/<f(?:\s|>)/);
      } else expect(Buffer.from(response.body).subarray(0, 5).toString()).toBe('%PDF-');
    }
  }, 30_000);
  it('recovers a stale running claim, removes partial bytes, and requeues safely', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: 'XLSX', status: 'RUNNING', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode'], storageKey: randomUUID(), completedAt: new Date(Date.now() - 600_000) } });
    ids.push(job.id);
    await db.reportExportJob.update({ where: { id: job.id }, data: { storageKey: job.id } });
    const storage = localReportExportStorage(directory);
    await storage.putChunks((async function* () { yield Buffer.from('partial'); })(), { key: job.id });
    expect(await recoverStaleReportExportJobs(db, storage, 300_000, job.id)).toBe(1);
    expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('QUEUED');
    await expect(storage.get(job.id)).rejects.toThrow();
    expect(await processNextReportExportJob(db, storage, job.id, 1)).toBe(job.id);
    expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('COMPLETED');
    expect(() => storage.get('../secret')).toThrow();
    expect(() => assertJobScope({ ...actor, projectIds: [] }, job.type, job.filters)).toThrow();
  }, 30_000);
  it('fences an old worker after recovery and preserves the newer worker output', async () => {
    const second = new PrismaClient();
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: 'CSV', status: 'QUEUED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode'] } });
    ids.push(job.id);
    const storage = localReportExportStorage(directory);
    let entered!: () => void, resume!: () => void;
    const claimed = new Promise<void>(resolve => { entered = resolve; });
    const barrier = new Promise<void>(resolve => { resume = resolve; });
    const slow = { ...storage, putChunks: async (...args: Parameters<typeof storage.putChunks>) => { entered(); await barrier; return storage.putChunks(...args); } };
    try {
      const workerA = processNextReportExportJob(db, slow, job.id, 1);
      await claimed;
      expect(await processNextReportExportJob(second, storage, job.id, 1)).toBeNull();
      await second.reportExportJob.update({ where: { id: job.id }, data: { completedAt: new Date(Date.now() - 600_000) } });
      expect(await recoverStaleReportExportJobs(second, storage, 300_000, job.id)).toBe(1);
      expect(await processNextReportExportJob(second, storage, job.id, 1)).toBe(job.id);
      const winner = await second.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
      expect(winner.status).toBe('COMPLETED');
      const bytes = await storage.get(winner.storageKey!);
      resume();
      await workerA;
      const after = await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
      expect(after.status).toBe('COMPLETED');
      expect(after.storageKey).toBe(winner.storageKey);
      expect(await storage.get(after.storageKey!)).toEqual(bytes);
      expect(await db.auditEvent.count({ where: { resourceId: job.id, action: 'REPORT_EXPORT_COMPLETED' } })).toBe(1);
    } finally { resume(); await second.$disconnect(); }
  }, 30000);
  it('limits explicit retries to transient failures and three attempts', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: 'CSV', status: 'FAILED', errorCode: 'EXPORT_FAILED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue } });
    ids.push(job.id);
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(await retryFailedReportExportJob(db, job.id)).toBe(true);
      await db.reportExportJob.update({ where: { id: job.id }, data: { status: 'FAILED', errorCode: 'EXPORT_FAILED' } });
    }
    expect(await retryFailedReportExportJob(db, job.id)).toBe(false);
    expect(await db.auditEvent.count({ where: { resourceType: 'REPORT', resourceId: job.id, action: 'REPORT_EXPORT_RETRIED' } })).toBe(3);
    await db.reportExportJob.update({ where: { id: job.id }, data: { errorCode: 'EXPORT_ROW_LIMIT' } });
    expect(await retryFailedReportExportJob(db, job.id)).toBe(false);
  });
  it('records row and byte budget failures without retaining partial files', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const storage = localReportExportStorage(directory);
    const priorFiles = (await readdir(directory)).sort();
    for (const scenario of [
      { format: 'CSV', limit: { maxRows: 1 }, code: 'EXPORT_ROW_LIMIT' },
      { format: 'XLSX', limit: { maxRows: 1 }, code: 'EXPORT_ROW_LIMIT' },
      { format: 'PDF', limit: { maxRows: 1 }, code: 'EXPORT_ROW_LIMIT' },
      { format: 'XLSX', limit: { maxBytes: 64 }, code: 'EXPORT_BYTE_LIMIT' },
    ] as const) {
      const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: scenario.format, status: 'QUEUED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode'] } });
      ids.push(job.id);
      expect(await processNextReportExportJob(db, storage, job.id, 1, scenario.limit)).toBe(job.id);
      const failed = await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
      expect(failed).toMatchObject({ status: 'FAILED', errorCode: scenario.code, storageKey: null, sizeBytes: null });
      expect(await retryFailedReportExportJob(db, job.id)).toBe(false);
      expect((await readdir(directory)).sort()).toEqual(priorFiles);
    }
  }, 30_000);
  it('stops an export at its processing-time budget and removes partial output', async () => {
    const owner = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } });
    const actor = await currentExportActor(db, owner.id);
    const job = await db.reportExportJob.create({ data: { ownerId: owner.id, type: 'MAINTENANCE_DUE', format: 'CSV', status: 'QUEUED', filters: scopeSnapshot(actor, { projectId }) as Prisma.InputJsonValue, columns: ['equipmentCode'] } });
    ids.push(job.id);
    const storage = localReportExportStorage(directory);
    const priorFiles = (await readdir(directory)).sort();
    let clockCalls = 0;
    const now = () => ++clockCalls >= 4 ? 2 : 0;
    expect(await processNextReportExportJob(db, storage, job.id, 1, { maxDurationMs: 1 }, { now })).toBe(job.id);
    const failed = await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(failed).toMatchObject({ status: 'FAILED', errorCode: 'EXPORT_TIME_LIMIT', storageKey: null, sizeBytes: null });
    expect((await readdir(directory)).sort()).toEqual(priorFiles);
    expect(await retryFailedReportExportJob(db, job.id)).toBe(true);
    expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('QUEUED');
  }, 30_000);
}
