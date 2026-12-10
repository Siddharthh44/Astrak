import { randomUUID } from 'node:crypto';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Prisma, PrismaClient } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { currentExportActor, processNextReportExportJob, scopeSnapshot } from '../src/reports/jobs.js';
import { localReportExportStorage } from '../src/reports/storage.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Report export current authorization', () => {
  const db = new PrismaClient(), other = new PrismaClient();
  const app = createApp({ db, repository: new PrismaAstrakRepository(db), databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const users: string[] = [], jobs: string[] = []; let dir = '', previous: string | undefined;
  beforeAll(async () => { previous = process.env.ASTRAK_REPORT_EXPORT_DIR; dir = await mkdtemp(join(tmpdir(), 'astrak-revoke-')); process.env.ASTRAK_REPORT_EXPORT_DIR = dir; });
  afterAll(async () => {
    const storage = localReportExportStorage(dir);
    for (const job of await db.reportExportJob.findMany({ where: { id: { in: jobs } } })) if (job.storageKey) await storage.remove(job.storageKey);
    await db.auditEvent.deleteMany({ where: { OR: [{ resourceId: { in: jobs } }, { actorId: { in: users } }] } });
    await db.reportExportJob.deleteMany({ where: { id: { in: jobs } } });
    await db.session.deleteMany({ where: { userId: { in: users } } });
    await db.userPermissionGrant.deleteMany({ where: { userId: { in: users } } });
    await db.userSite.deleteMany({ where: { userId: { in: users } } });
    await db.userProject.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (previous === undefined) delete process.env.ASTRAK_REPORT_EXPORT_DIR; else process.env.ASTRAK_REPORT_EXPORT_DIR = previous;
    await rmdir(dir); await other.$disconnect(); await db.$disconnect();
  });
  async function fixture() {
    const template = await db.user.findUniqueOrThrow({ where: { email: 'manager@example.test' } });
    const id = randomUUID(), email = `revoke-${id}@example.test`; users.push(id);
    await db.user.create({ data: { id, email, fullName: 'Synthetic export owner', role: 'PROJECT_MANAGER', status: 'ACTIVE', passwordHash: template.passwordHash } });
    await db.userProject.create({ data: { userId: id, projectId } });
    await db.userSite.create({ data: { userId: id, siteId } });
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD }); expect(login.status).toBe(200);
    const cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const actor = await currentExportActor(db, id);
    const job = await db.reportExportJob.create({ data: { ownerId: id, type: 'EQUIPMENT_INVENTORY', format: 'CSV', status: 'QUEUED', filters: scopeSnapshot(actor, { projectId, siteId }) as Prisma.InputJsonValue } }); jobs.push(job.id);
    return { id, cookie, job: job.id };
  }
  async function deny(id: string) { await other.userPermissionGrant.create({ data: { userId: id, permission: 'reports.export', granted: false } }); }
  const storage = () => localReportExportStorage(dir);
  async function failed(id: string) { const job = await db.reportExportJob.findUniqueOrThrow({ where: { id } }); expect(job).toMatchObject({ status: 'FAILED', errorCode: 'ACCESS_CHANGED', storageKey: null }); }
  it('rejects permission revoked before processing', async () => { const f = await fixture(); await deny(f.id); await processNextReportExportJob(db, storage(), f.job); await failed(f.job); });
  it('rejects site access removed before processing', async () => { const f = await fixture(); await other.userSite.deleteMany({ where: { userId: f.id, siteId } }); await processNextReportExportJob(db, storage(), f.job); await failed(f.job); });
  it('fails closed and removes partial bytes when permission is revoked during processing', async () => {
    const f = await fixture(); const actual = storage(); let entered!: () => void, resume!: () => void;
    const reached = new Promise<void>(r => { entered = r; }), barrier = new Promise<void>(r => { resume = r; });
    const paused = { ...actual, putChunks: async (...args: Parameters<typeof actual.putChunks>) => { const output = await actual.putChunks(...args); entered(); await barrier; return output; } };
    const run = processNextReportExportJob(db, paused, f.job, 1);
    try { await reached; const claim = await db.reportExportJob.findUniqueOrThrow({ where: { id: f.job } }); await deny(f.id); resume(); await run; await failed(f.job); await expect(actual.get(claim.storageKey!)).rejects.toThrow(); expect((await request(app).get(`/api/v1/report-exports/${f.job}/download`).set('Cookie', f.cookie)).status).toBe(403); } finally { resume(); await run; }
  }, 30000);
  it('denies download after permission revocation', async () => { const f = await fixture(); await processNextReportExportJob(db, storage(), f.job); expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: f.job } })).status).toBe('COMPLETED'); await deny(f.id); expect((await request(app).get(`/api/v1/report-exports/${f.job}/download`).set('Cookie', f.cookie)).status).toBe(403); });
  it('denies processing, polling and download after account suspension', async () => { const f = await fixture(); await other.user.update({ where: { id: f.id }, data: { status: 'SUSPENDED' } }); await processNextReportExportJob(db, storage(), f.job); await failed(f.job); for (const suffix of ['', '/download']) expect((await request(app).get(`/api/v1/report-exports/${f.job}${suffix}`).set('Cookie', f.cookie)).status).toBe(401); });
  it('denies an existing export after its site scope is reduced', async () => { const f = await fixture(); await processNextReportExportJob(db, storage(), f.job); expect((await db.reportExportJob.findUniqueOrThrow({ where: { id: f.job } })).status).toBe('COMPLETED'); await other.userSite.deleteMany({ where: { userId: f.id, siteId } }); expect((await request(app).get(`/api/v1/report-exports/${f.job}/download`).set('Cookie', f.cookie)).status).toBe(403); });
});
