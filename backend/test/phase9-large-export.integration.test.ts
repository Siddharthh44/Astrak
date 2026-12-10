import { randomUUID } from 'node:crypto';
import { mkdtemp, rmdir, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { strFromU8, unzipSync } from 'fflate';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { processNextReportExportJob } from '../src/reports/jobs.js';
import { localReportExportStorage } from '../src/reports/storage.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Large export HTTP and pagination', () => {
  const db = new PrismaClient(), projectId = randomUUID(), marker = randomUUID().replaceAll('-', '').slice(0, 12), ids: string[] = [];
  const app = createApp({ db, repository: new PrismaAstrakRepository(db), databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  let dir = '', oldDir: string | undefined, cookie = '', csrf = '', sessionHash = '', ownerId = '';
  const code = (n: number) => `L${marker}-${String(n).padStart(5, '0')}`;
  beforeAll(async () => {
    oldDir = process.env.ASTRAK_REPORT_EXPORT_DIR; dir = await mkdtemp(join(tmpdir(), 'astrak-large-export-')); process.env.ASTRAK_REPORT_EXPORT_DIR = dir;
    await db.project.create({ data: { id: projectId, code: `L${marker}`, name: 'Synthetic isolated export fixture' } });
    await db.$executeRaw`INSERT INTO equipment (id,equipment_code,name,current_status,current_project_id,created_at,updated_at) SELECT md5(${marker} || n::text)::uuid, ${'L' + marker + '-'} || lpad(n::text,5,'0'), 'Synthetic export unit', 'AVAILABLE', ${projectId}::uuid, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM generate_series(1,25001) n`;
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD }); expect(login.status).toBe(200); cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? ''; csrf = login.body.data.csrfToken; ownerId = login.body.data.user.id; sessionHash = sha256(cookie.split('=').slice(1).join('='));
  }, 120000);
  afterAll(async () => {
    const storage = localReportExportStorage(dir);
    for (const job of await db.reportExportJob.findMany({ where: { id: { in: ids } } })) if (job.storageKey) await storage.remove(job.storageKey);
    await db.auditEvent.deleteMany({ where: { resourceId: { in: ids } } });
    await db.reportExportJob.deleteMany({ where: { id: { in: ids } } });
    await db.equipment.deleteMany({ where: { currentProjectId: projectId, equipmentCode: { startsWith: `L${marker}-` } } });
    await db.project.deleteMany({ where: { id: projectId } });
    if (sessionHash) await db.session.deleteMany({ where: { idHash: sessionHash } });
    if (oldDir === undefined) delete process.env.ASTRAK_REPORT_EXPORT_DIR; else process.env.ASTRAK_REPORT_EXPORT_DIR = oldDir;
    if (dir) await rmdir(dir); await db.$disconnect();
  }, 120000);
  it('exports 25001 filtered records through HTTP jobs with complete ordered content', async () => {
    expect(await db.equipment.count({ where: { currentProjectId: projectId } })).toBe(25001);
    for (const format of ['CSV', 'XLSX', 'PDF'] as const) {
      const queued = await request(app).post('/api/v1/report-exports').set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ type: 'EQUIPMENT_INVENTORY', format, filters: { projectId }, columns: ['equipmentCode'] });
      expect(queued.status, format).toBe(202); const id = queued.body.data.id as string; ids.push(id);
      expect((await db.reportExportJob.findUniqueOrThrow({ where: { id } }))).toMatchObject({ status: 'QUEUED', format, ownerId, filters: { query: { projectId } } });
      expect(await processNextReportExportJob(db, localReportExportStorage(dir), id, 1000)).toBe(id);
      const job = await db.reportExportJob.findUniqueOrThrow({ where: { id } }); expect(job.status, `${format}: ${job.errorCode}`).toBe('COMPLETED');
      expect(await db.auditEvent.count({ where: { resourceId: id, action: 'REPORT_EXPORT_COMPLETED' } })).toBe(1);
      expect((await request(app).get(`/api/v1/report-exports/${id}`).set('Cookie', cookie)).body.data.status).toBe('COMPLETED');
      const response = await request(app).get(`/api/v1/report-exports/${id}/download`).set('Cookie', cookie).buffer(true).parse((stream, done) => { const chunks: Buffer[] = []; stream.on('data', (chunk: Buffer) => chunks.push(chunk)); stream.on('end', () => done(null, Buffer.concat(chunks))); stream.on('error', done); });
      expect(response.status).toBe(200); const bytes = Buffer.from(response.body); let content: string;
      if (format === 'CSV') content = bytes.toString('utf8');
      else if (format === 'XLSX') content = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']!);
      else {
        expect(bytes.subarray(0, 5).toString()).toBe('%PDF-'); const path = join(dir, `${id}.pdf`); await writeFile(path, bytes);
        const parsed = spawnSync('python', ['-c', 'import sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); assert len(r.pages)>1; print("\\n".join(p.extract_text() for p in r.pages))', path], { encoding: 'utf8', maxBuffer: 30 * 1024 * 1024, timeout: 120000 }); await unlink(path); expect(parsed.status, parsed.stderr).toBe(0); content = parsed.stdout;
      }
      const matches = content.match(new RegExp(`L${marker}-\\d{5}`, 'g')) ?? [];
      expect(matches).toHaveLength(25001); expect(new Set(matches).size).toBe(25001);
      for (const n of [1, 1000, 1001, 12501, 25000, 25001]) expect(matches[n - 1]).toBe(code(n));
    }
  }, 600000);
  it('returns a synchronous file at exactly 25000 matching rows', async () => {
    const last = await db.equipment.findUniqueOrThrow({ where: { equipmentCode: code(25001) } });
    await db.equipment.update({ where: { id: last.id }, data: { currentProjectId: null } });
    try {
      expect(await db.equipment.count({ where: { currentProjectId: projectId } })).toBe(25000);
      const response = await request(app).post('/api/v1/report-exports').set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ type: 'EQUIPMENT_INVENTORY', format: 'CSV', filters: { projectId }, columns: ['equipmentCode'] });
      expect(response.status).toBe(200);
      const matches = response.text.match(new RegExp(`L${marker}-\\d{5}`, 'g')) ?? [];
      expect(matches).toHaveLength(25000); expect(matches[0]).toBe(code(1)); expect(matches[24999]).toBe(code(25000));
    } finally { await db.equipment.update({ where: { id: last.id }, data: { currentProjectId: projectId } }); }
  }, 120000);
});
