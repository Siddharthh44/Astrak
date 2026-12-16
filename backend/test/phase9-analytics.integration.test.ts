import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { randomUUID } from 'node:crypto';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 9 analytics and search HTTP (opt-in)', () => {
    it('requires approved local PostgreSQL', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  describe('Phase 9 analytics and search HTTP', () => {
    const db = new PrismaClient();
    const repository = new PrismaAstrakRepository(db);
    const workOrders = new PrismaWorkOrderRepository(db);
    const app = createApp({ db, repository, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
    let cookie = '';
    let sessionHash = '';
    const otherSessionHashes: string[] = [];
    let directorCookie = '', engineerCookie = '';
    beforeAll(async () => {
      await db.$connect();
      const login = await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
      expect(login.status).toBe(200);
      cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      sessionHash = sha256(cookie.split('=').slice(1).join('='));
      for (const [email, assign] of [['director@example.test', (value: string) => { directorCookie = value; }], ['engineer@example.test', (value: string) => { engineerCookie = value; }]] as const) {
        const response = await request(app).post('/api/v1/auth/login').send({ email, password: process.env.ASTRAK_SEED_PASSWORD });
        expect(response.status).toBe(200);
        const value = response.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
        otherSessionHashes.push(sha256(value.split('=').slice(1).join('=')));
        assign(value);
      }
    });
    afterAll(async () => {
      if (sessionHash) await db.session.deleteMany({ where: { idHash: sessionHash } });
      if (otherSessionHashes.length) await db.session.deleteMany({ where: { idHash: { in: otherSessionHashes } } });
      await db.$disconnect();
    });
    it('reports a partitioned availability snapshot and explicit historical unavailability', async () => {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const current = await request(app).get('/api/v1/analytics/availability').query({ from: day, through: day }).set('Cookie', cookie);
      expect(current.status, JSON.stringify(current.body)).toBe(200);
      const data = current.body.data;
      expect(data.totalEquipment).toBe(data.availableCount + data.committedCount + data.unavailableCount);
      const historical = await request(app).get('/api/v1/analytics/availability').query({ from: '2020-01-01', through: '2020-01-31' }).set('Cookie', cookie);
      expect(historical.status).toBe(422);
      expect(historical.body.error.code).toBe('HISTORICAL_AVAILABILITY_UNAVAILABLE');
    });
    it('returns unavailable utilization without fabricating a denominator', async () => {
      const query = { from: '2020-01-01', through: '2020-01-31' };
      const response = await request(app).get('/api/v1/analytics/utilization').query(query).set('Cookie', cookie);
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ denominatorHours: null, utilizationPercent: null, unavailableReason: 'SERVICEABLE_SCHEDULE_NOT_RECORDED', series: [] });
      expect((await request(app).get('/api/v1/analytics/utilization').query(query)).status).toBe(401);
      expect((await request(app).get('/api/v1/analytics/utilization').query({ from: query.through, through: query.from }).set('Cookie', cookie)).status).toBe(400);
    });
    it('uses the same scoped verified operating hours in charts and reports', async () => {
      const projectId = randomUUID();
      const siteId = randomUUID();
      const equipmentId = randomUUID();
      const equipmentCode = `HOURS-${equipmentId.slice(0, 8)}`;
      const [submitter, verifier] = await Promise.all([
        db.user.findUniqueOrThrow({ where: { email: 'supervisor@example.test' } }),
        db.user.findUniqueOrThrow({ where: { email: 'engineer@example.test' } }),
      ]);
      try {
        await db.project.create({ data: { id: projectId, code: `PROJECT-${projectId}`.slice(0, 40), name: 'Synthetic hours project' } });
        await db.site.create({ data: { id: siteId, projectId, code: 'YARD', name: 'Synthetic hours yard' } });
        await db.equipment.create({ data: {
          id: equipmentId, equipmentCode, name: 'Synthetic reporting excavator', currentProjectId: projectId,
          currentSiteId: siteId, latestVerifiedHours: 1200,
        } });
        await db.hourReading.createMany({ data: [
          { readAt: new Date('2026-12-04T18:29:59Z'), status: 'VERIFIED', deltaHours: 50 },
          { readAt: new Date('2026-12-04T18:30:00Z'), status: 'VERIFIED', deltaHours: 3 },
          { readAt: new Date('2026-12-05T08:00:00Z'), status: 'VERIFIED', deltaHours: 5 },
          { readAt: new Date('2026-12-05T09:00:00Z'), status: 'REJECTED', deltaHours: 90 },
        ].map((reading, index) => ({
          ...reading, equipmentId, projectId, siteId, source: 'IMPORTED' as const, submittedHours: 100 + index,
          submittedById: submitter.id, verifiedById: reading.status === 'VERIFIED' ? verifier.id : null,
          idempotencyKey: `${equipmentId}-${index}`, status: reading.status as 'VERIFIED' | 'REJECTED',
        })) });
        const filters = { from: '2026-12-05', through: '2026-12-05', projectId, siteId };
        const analytics = await request(app).get('/api/v1/analytics/utilization').query(filters).set('Cookie', cookie);
        const report = await request(app).get('/api/v1/reports/UTILIZATION').query(filters).set('Cookie', cookie);
        expect(analytics.status).toBe(200);
        expect(report.status).toBe(200);
        expect(analytics.body.data.series).toEqual([{ label: equipmentCode, operatingHours: 8, scheduledHours: null, utilizationPercent: null }]);
        expect(report.body.data.rows).toMatchObject([{ equipmentCode, verifiedOperatingHours: 8, utilizationPercent: null }]);
      } finally {
        await db.hourReading.deleteMany({ where: { equipmentId } });
        await db.equipment.deleteMany({ where: { id: equipmentId } });
        await db.site.deleteMany({ where: { id: siteId } });
        await db.project.deleteMany({ where: { id: projectId } });
      }
    });
    it('returns explicitly unverified idle classifications and rejects unsupported historical or duration filters', async () => {
      const response = await request(app).get('/api/v1/analytics/idle').set('Cookie', cookie);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(response.body.data.items).toEqual(expect.any(Array));
      for (const item of response.body.data.items) {
        expect(item.idlePeriod).toBeNull();
        expect(item.equipment.serialNumber).toBeNull();
        expect(item.equipment.assetTag).toBeNull();
        if (item.availabilityClass === 'DATA_UNAVAILABLE') expect(item.unavailableReason).toBe('CONTINUOUS_ELIGIBILITY_NOT_RECORDED');
      }
      expect((await request(app).get('/api/v1/analytics/idle')).status).toBe(401);
      expect((await request(app).get('/api/v1/analytics/idle').query({ asOf: '2020-01-01', minIdleDays: 1 }).set('Cookie', cookie)).body.data).toMatchObject({ asOf: '2020-01-01', unavailableReason: 'HISTORICAL_ELIGIBILITY_AND_DURATION_NOT_RECORDED', minIdleDaysApplied: 1 });
      expect((await request(app).get('/api/v1/analytics/idle').query({ minIdleDays: -1 }).set('Cookie', cookie)).status).toBe(400);
    });
    it('enforces project and site scope while retaining director global visibility', async () => {
      const projectId = randomUUID(), siteId = randomUUID();
      for (const endpoint of ['utilization', 'idle']) {
        const dates = endpoint === 'utilization' ? { from: '2026-01-01', through: '2026-12-31' } : {};
        const url = `/api/v1/analytics/${endpoint}`;
        expect((await request(app).get(url).query({ ...dates, projectId }).set('Cookie', engineerCookie)).status).toBe(403);
        expect((await request(app).get(url).query({ ...dates, siteId }).set('Cookie', engineerCookie)).status).toBe(403);
        expect((await request(app).get(url).query({ ...dates, projectId }).set('Cookie', directorCookie)).status).toBe(200);
        expect((await request(app).get(url).query({ ...dates, siteId: 'invalid' }).set('Cookie', directorCookie)).status).toBe(400);
      }
    });
    it('returns scoped demand shape and paged search matches', async () => {
      const demand = await request(app).get('/api/v1/analytics/demand').query({ from: '2026-01-01', through: '2027-12-31' }).set('Cookie', cookie);
      expect(demand.status, JSON.stringify(demand.body)).toBe(200);
      expect(demand.body.data).toMatchObject({ requirements: expect.any(Number), confirmedSupply: expect.any(Number), expectedSupply: expect.any(Number), shortfalls: expect.any(Array) });
      const equipment = await db.equipment.findFirst({ orderBy: { equipmentCode: 'asc' }, select: { id: true, equipmentCode: true } });
      expect(equipment).not.toBeNull();
      const search = await request(app).get('/api/v1/search').query({ q: equipment!.equipmentCode, types: 'EQUIPMENT', page: 1, pageSize: 1 }).set('Cookie', cookie);
      expect(search.status, JSON.stringify(search.body)).toBe(200);
      expect(search.body.data[0]).toMatchObject({ resourceType: 'EQUIPMENT', resourceId: equipment!.id });
      expect(search.body.meta).toMatchObject({ page: 1, pageSize: 1, total: expect.any(Number) });
      const unauth = await request(app).get('/api/v1/search').query({ q: equipment!.equipmentCode });
      expect(unauth.status).toBe(401);
      const invalid = await request(app).get('/api/v1/search').query({ q: 'x', types: 'UNKNOWN' }).set('Cookie', cookie);
      expect(invalid.status).toBe(400);
    });
  });
}
