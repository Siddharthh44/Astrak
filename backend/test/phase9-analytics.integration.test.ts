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
      const query = { from: '2026-01-01', through: '2026-12-31' };
      const response = await request(app).get('/api/v1/analytics/utilization').query(query).set('Cookie', cookie);
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ denominatorHours: null, utilizationPercent: null, unavailableReason: 'SERVICEABLE_SCHEDULE_NOT_RECORDED', series: [] });
      expect((await request(app).get('/api/v1/analytics/utilization').query(query)).status).toBe(401);
      expect((await request(app).get('/api/v1/analytics/utilization').query({ from: query.through, through: query.from }).set('Cookie', cookie)).status).toBe(400);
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
    it('returns scoped dashboard aggregates for fleet, project, site and maintenance views', async () => {
      for (const endpoint of ['fleet', 'projects', 'sites', 'maintenance']) {
        const response = await request(app).get(`/api/v1/analytics/${endpoint}`).set('Cookie', cookie);
        expect(response.status, `${endpoint}: ${JSON.stringify(response.body)}`).toBe(200);
        expect(response.body.data).toBeTruthy();
      }
      const fleet = (await request(app).get('/api/v1/analytics/fleet').set('Cookie', cookie)).body.data;
      expect(fleet.totals).toMatchObject({ equipment: expect.any(Number), available: expect.any(Number), deployed: expect.any(Number), verifiedHoursInPeriod: expect.any(Number), utilizationPercent: null });
      expect(fleet.statusDistribution.length).toBeGreaterThan(0);
      const projects = (await request(app).get('/api/v1/analytics/projects').set('Cookie', cookie)).body.data;
      expect(projects.projects).toEqual(expect.any(Array));
      expect(projects.utilizationTrend).toMatchObject({ labels: expect.any(Array), series: expect.any(Array) });
      const sites = (await request(app).get('/api/v1/analytics/sites').set('Cookie', cookie)).body.data;
      expect(sites).toMatchObject({ sites: expect.any(Array), idleEquipment: expect.any(Array), underutilizedEquipment: expect.any(Array) });
      const maintenance = (await request(app).get('/api/v1/analytics/maintenance').set('Cookie', cookie)).body.data;
      expect(maintenance.stateCounts).toMatchObject({ NORMAL: expect.any(Number), OVERDUE: expect.any(Number), NO_DATA: expect.any(Number) });
      expect(maintenance.trends).toMatchObject({ labels: expect.any(Array), workOrdersCreated: expect.any(Array) });
    });
    it('applies dashboard filters and rejects invalid ranges and out-of-scope projects', async () => {
      const project = await db.project.findFirst({ select: { id: true } });
      expect(project).not.toBeNull();
      const filtered = await request(app).get('/api/v1/analytics/fleet').query({ projectId: project!.id, status: 'IN_USE' }).set('Cookie', cookie);
      expect(filtered.status, JSON.stringify(filtered.body)).toBe(200);
      expect(filtered.body.data.totals.equipment).toBe(filtered.body.data.statusDistribution.reduce((sum: number, row: { count: number }) => sum + row.count, 0));
      expect((await request(app).get('/api/v1/analytics/fleet').query({ from: '2026-12-31', through: '2026-01-01' }).set('Cookie', cookie)).status).toBe(400);
      expect((await request(app).get('/api/v1/analytics/fleet').query({ status: 'NOT_A_STATUS' }).set('Cookie', cookie)).status).toBe(400);
      const randomProject = randomUUID();
      expect((await request(app).get('/api/v1/analytics/fleet').query({ projectId: randomProject }).set('Cookie', engineerCookie)).status).toBe(403);
      expect((await request(app).get('/api/v1/analytics/fleet').query({ projectId: randomProject }).set('Cookie', directorCookie)).status).toBe(200);
      expect((await request(app).get('/api/v1/analytics/fleet')).status).toBe(401);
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
