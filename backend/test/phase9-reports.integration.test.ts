import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
import { strFromU8, unzipSync } from 'fflate';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 9 report PostgreSQL HTTP acceptance', () => {
    it('requires the approved guarded regression database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  const db = new PrismaClient();
  const app = createApp({ repository: new PrismaAstrakRepository(db), db, databaseReady: async () => {}, logger: pino({ level: 'silent' }) });
  const equipmentId = randomUUID(), hiddenEquipmentId = randomUUID(), hiddenProjectId = randomUUID(), hiddenSiteId = randomUUID();
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', siteId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  let cookie = '', csrf = '', sessionHash = '';
  beforeAll(async () => {
    await db.$connect();
    await db.equipment.create({ data: { id: equipmentId, equipmentCode: `RPT-${equipmentId.slice(0, 12)}`, name: 'Synthetic report equipment', currentProjectId: projectId, currentSiteId: siteId, currentStatus: 'AVAILABLE', latestVerifiedHours: 240, lastMaintenanceHours: 0, maintenanceIntervalHours: 250 } });
    await db.project.create({ data: { id: hiddenProjectId, code: `RPT-${hiddenProjectId.slice(0, 8)}`, name: 'Synthetic out-of-scope report project', status: 'ACTIVE' } });
    await db.site.create({ data: { id: hiddenSiteId, projectId: hiddenProjectId, code: `RPT-${hiddenSiteId.slice(0, 8)}`, name: 'Synthetic out-of-scope report site', status: 'ACTIVE' } });
    await db.equipment.create({ data: { id: hiddenEquipmentId, equipmentCode: `RPT-${hiddenEquipmentId.slice(0, 12)}`, name: 'Synthetic out-of-scope report equipment', currentProjectId: hiddenProjectId, currentSiteId: hiddenSiteId, currentStatus: 'AVAILABLE' } });
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'director@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
    expect(login.status).toBe(200);
    cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    sessionHash = sha256(cookie.split('=').slice(1).join('='));
    csrf = login.body.data.csrfToken;
  });
  afterAll(async () => {
    try {
      await db.equipment.deleteMany({ where: { id: equipmentId } });
      await db.equipment.deleteMany({ where: { id: hiddenEquipmentId } });
      await db.site.deleteMany({ where: { id: hiddenSiteId } });
      await db.project.deleteMany({ where: { id: hiddenProjectId } });
      if (sessionHash) await db.session.deleteMany({ where: { idHash: sessionHash } });
    } finally { await db.$disconnect(); }
  });
  it('returns all documented report types with scoped data and explicit unavailable values', async () => {
    const types = ['MOVEMENTS', 'REQUIREMENTS', 'REPAIRS', 'MAINTENANCE_DUE', 'IDLE_EQUIPMENT', 'UTILIZATION', 'AUDIT_ACTIVITY'];
    for (const type of types) {
      const response = await request(app).get(`/api/v1/reports/${type}?projectId=${projectId}`).set('Cookie', cookie);
      expect(response.status, type).toBe(type === 'AUDIT_ACTIVITY' ? 403 : 200);
      if (response.status === 200) expect(response.body.data).toMatchObject({ type, filters: { projectId, timezone: 'Asia/Kolkata' } });
    }
    const due = await request(app).get(`/api/v1/reports/MAINTENANCE_DUE?projectId=${projectId}`).set('Cookie', cookie);
    expect(due.body.data.rows.find((row: any) => row.id === equipmentId)).toMatchObject({ hoursUntilDue: 10, due: false });
    expect(due.body.data.rows.some((row: any) => row.id === hiddenEquipmentId)).toBe(false);
    const denied = await request(app).get(`/api/v1/reports/MAINTENANCE_DUE?projectId=${hiddenProjectId}`).set('Cookie', cookie);
    expect(denied.status).toBe(403);
    const idle = await request(app).get(`/api/v1/reports/IDLE_EQUIPMENT?projectId=${projectId}`).set('Cookie', cookie);
    expect(idle.body.data.rows.find((row: any) => row.equipmentId === equipmentId)).toMatchObject({ idleDays: null, unavailableReason: 'OPERATIONAL_SCHEDULE_AND_IDLE_INTERVAL_EVIDENCE_MISSING' });
    const utilization = await request(app).get(`/api/v1/reports/UTILIZATION?projectId=${projectId}`).set('Cookie', cookie);
    expect(utilization.body.data.rows.find((row: any) => row.equipmentId === equipmentId)).toMatchObject({ verifiedOperatingHours: null, serviceableScheduledHours: null, utilizationPercent: null, unavailableReason: 'SERVICEABLE_SCHEDULE_NOT_RECORDED' });
    const audit = await request(app).get('/api/v1/reports/AUDIT_ACTIVITY').set('Cookie', cookie);
    expect(audit.status).toBe(200);
    expect(audit.body.data.type).toBe('AUDIT_ACTIVITY');
  }, 30_000);
  it('exports the same authorized maintenance result as CSV', async () => {
    const exportResponse = await request(app).post('/api/v1/report-exports').set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ type: 'MAINTENANCE_DUE', format: 'CSV', filters: { projectId }, columns: ['equipmentCode', 'hoursUntilDue'] });
    expect(exportResponse.status).toBe(200);
    expect(exportResponse.headers['content-type']).toMatch(/text\/csv/);
    expect(exportResponse.text).toContain('"10"');
    expect(exportResponse.text).toContain(`RPT-${equipmentId.slice(0, 12)}`);
  });
  it('exports matching XLSX and PDF files from the same scoped rows', async () => {
    for (const format of ['XLSX', 'PDF'] as const) {
      const response = await request(app).post('/api/v1/report-exports').set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ type: 'MAINTENANCE_DUE', format, filters: { projectId }, columns: ['equipmentCode', 'hoursUntilDue'] }).buffer(true).parse((stream, callback) => {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => callback(null, Buffer.concat(chunks)));
        stream.on('error', callback);
      });
      expect(response.status, format).toBe(200);
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.headers['content-disposition']).toContain('.' + format.toLowerCase());
      if (format === 'XLSX') {
        expect(response.headers['content-type']).toContain('spreadsheetml.sheet');
        const sheet = strFromU8(unzipSync(new Uint8Array(response.body))['xl/worksheets/sheet1.xml']!);
        expect(sheet).toContain(`RPT-${equipmentId.slice(0, 12)}`);
        expect(sheet).toContain('<v>10</v>');
        expect(sheet).not.toContain('<f>');
      } else {
        expect(response.headers['content-type']).toContain('application/pdf');
        expect(Buffer.from(response.body).subarray(0, 5).toString()).toBe('%PDF-');
      }
    }
  });
}
