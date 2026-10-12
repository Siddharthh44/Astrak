import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { createApp } from '../src/app.js';
import { effectivePermissions, ROLE_PERMISSIONS, type HumanRole } from '../src/auth/policy.js';
import type { AstrakRepository, EquipmentRecord, ProjectRecord, ReadingRecord, SessionRecord, SessionUser, SiteRecord } from '../src/auth/repository.js';
import { ApiError } from '../src/http/errors.js';
import { calculateMaintenanceSummary } from '../src/readings/maintenance.js';
import { AIOrchestrator } from '../src/ai/orchestrator.js';
import { workOrderVerificationSchema } from '../src/http/schemas.js';

const ids = {
  engineer1: '11111111-1111-4111-8111-111111111111', engineer2: '22222222-2222-4222-8222-222222222222',
  manager: '33333333-3333-4333-8333-333333333333', project1: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  project2: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', site1: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  equipment: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
};
const password = 'Synthetic-Only-Password-123!';
const now = new Date('2026-10-11T10:00:00.000Z');

function user(id: string, email: string, role: HumanRole, projectIds: string[], siteIds: string[] = []): SessionUser {
  return { id, fullName: email.split('@')[0]!, email, role, status: 'ACTIVE', passwordHash: '', lastLoginAt: null, createdAt: now, updatedAt: now, projectIds, siteIds, grants: [] };
}
function project(id: string, code: string): ProjectRecord {
  return { id, code, name: `Project ${code}`, description: null, location: null, startDate: null, expectedEndDate: null, managerIds: [], status: 'ACTIVE', remarks: null, createdAt: now, updatedAt: now };
}
function equipment(): EquipmentRecord {
  return { id: ids.equipment, currentProjectId: ids.project1, currentSiteId: ids.site1, latestVerifiedHours: null, lastMaintenanceHours: 0, maintenanceIntervalHours: 250 };
}

class MemoryRepository implements AstrakRepository {
  users: SessionUser[] = [];
  sessions = new Map<string, SessionRecord>();
  readings = new Map<string, ReadingRecord>();
  auditEvents: { action: string; requestId: string; resourceId: string }[] = [];
  equipmentById = new Map([[ids.equipment, equipment()]]);
  projects = [project(ids.project1, 'A'), project(ids.project2, 'B')];
  sites: SiteRecord[] = [{ id: ids.site1, projectId: ids.project1, code: 'S1', name: 'Site One', location: null, supervisorIds: [], status: 'ACTIVE', createdAt: now, updatedAt: now }];
  async findUserByEmail(email: string) { return this.users.find((item) => item.email === email) ?? null; }
  async findUserById(id: string) { return this.users.find((item) => item.id === id) ?? null; }
  async updateLastLogin(userId: string, at: Date) { const item = this.users.find((candidate) => candidate.id === userId)!; item.lastLoginAt = at; }
  async createSession(session: SessionRecord) { this.sessions.set(session.idHash, session); }
  async rotateCsrfToken(idHash: string, csrfHash: string) { this.sessions.get(idHash)!.csrfHash = csrfHash; }
  async findSession(idHash: string) { return this.sessions.get(idHash) ?? null; }
  async touchSession(idHash: string, lastSeenAt: Date, idleExpiresAt: Date) {
    const session = this.sessions.get(idHash);
    if (!session || session.revokedAt || session.idleExpiresAt <= lastSeenAt || session.absoluteExpiresAt <= lastSeenAt) return false;
    session.lastSeenAt = lastSeenAt; session.idleExpiresAt = idleExpiresAt; return true;
  }
  async revokeSession(idHash: string, at: Date) { const session = this.sessions.get(idHash); if (session) session.revokedAt = at; }
  async listProjects(actor: { role: HumanRole; projectIds: string[] }, page: number, pageSize: number, filters: { q?: string; status?: string } = {}) {
    const rows = this.projects.filter((item) => (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || actor.projectIds.includes(item.id)) && (!filters.q || item.name.includes(filters.q) || item.code.includes(filters.q)) && (!filters.status || filters.status === item.status));
    return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length };
  }
  async listSites(actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, projectId: string | undefined, page: number, pageSize: number, status?: string) {
    const rows = this.sites.filter((item) => (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || actor.projectIds.includes(item.projectId)) && (actor.role !== 'SITE_SUPERVISOR' || actor.siteIds.includes(item.id)) && (!projectId || item.projectId === projectId) && (!status || item.status === status));
    return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length };
  }
  async findProjectInScope(projectId: string, actor: { role: HumanRole; projectIds: string[] }) { return this.projects.find((item) => item.id === projectId && (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || actor.projectIds.includes(item.id))) ?? null; }
  async findEquipmentInScope(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }) {
    const item = this.equipmentById.get(equipmentId);
    if (!item || actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && item.currentProjectId && !actor.projectIds.includes(item.currentProjectId) || (actor.siteIds.length > 0 || actor.role === 'SITE_SUPERVISOR') && item?.currentSiteId && !actor.siteIds.includes(item.currentSiteId)) return null;
    return item;
  }
  async listReadings(equipmentId: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, page: number, pageSize: number) {
    if (!await this.findEquipmentInScope(equipmentId, actor)) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    const rows = [...this.readings.values()].filter((item) => item.equipmentId === equipmentId && (actor.role === 'ADMINISTRATOR' || actor.role === 'PROJECT_DIRECTOR' || item.projectId !== null && actor.projectIds.includes(item.projectId)) && (actor.role !== 'SITE_SUPERVISOR' || item.siteId !== null && actor.siteIds.includes(item.siteId)));
    return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length };
  }
  async createReading(input: { equipmentId: string; readAt: Date; submittedHours: number; projectId: string | null; siteId: string | null; submittedById: string; source: ReadingRecord['source']; remarks: string | null; idempotencyKey: string; requestId: string }) {
    const item = this.equipmentById.get(input.equipmentId);
    if (!item) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    if (item.latestVerifiedHours !== null && input.submittedHours < item.latestVerifiedHours) throw new ApiError(422, 'INVALID_READING', 'Below latest verified value');
    const existing = [...this.readings.values()].find((row) => row.equipmentId === input.equipmentId && row.source === input.source && (row as any).idempotencyKey === input.idempotencyKey);
    if (existing) return existing;
    const reading: ReadingRecord = { id: crypto.randomUUID(), ...input, previousAcceptedHours: item.latestVerifiedHours, deltaHours: null, verifiedById: null, status: 'SUBMITTED', createdAt: now };
    (reading as any).idempotencyKey = input.idempotencyKey;
    this.readings.set(reading.id, reading);
    this.auditEvents.push({ action: 'OPERATING_HOURS_READING_SUBMITTED', requestId: input.requestId, resourceId: reading.id });
    return reading;
  }
  async findReadingInScope(id: string, actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }) {
    const item = this.readings.get(id);
    if (!item || actor.role !== 'ADMINISTRATOR' && actor.role !== 'PROJECT_DIRECTOR' && item.projectId && !actor.projectIds.includes(item.projectId) || actor.role === 'SITE_SUPERVISOR' && item?.siteId && !actor.siteIds.includes(item.siteId)) return null;
    return item;
  }
  async verifyReading(id: string, verifierId: string, decision: 'VERIFY' | 'REJECT', actor: { role: HumanRole; projectIds: string[]; siteIds: string[] }, _reason: string | null, requestId: string) {
    const item = await this.findReadingInScope(id, actor);
    if (!item) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    if (item.submittedById === verifierId) throw new ApiError(403, 'FORBIDDEN', 'Self verification');
    if (item.status !== 'SUBMITTED') throw new ApiError(409, 'INVALID_TRANSITION', 'Not submitted');
    if (decision === 'VERIFY') {
      const equipment = this.equipmentById.get(item.equipmentId)!;
      if (equipment.latestVerifiedHours !== null && item.submittedHours < equipment.latestVerifiedHours) throw new ApiError(409, 'CONFLICT', 'Below official hours');
      item.deltaHours = equipment.latestVerifiedHours === null ? null : item.submittedHours - equipment.latestVerifiedHours;
      equipment.latestVerifiedHours = item.submittedHours;
      item.status = 'VERIFIED';
    } else item.status = 'REJECTED';
    item.verifiedById = verifierId;
    this.auditEvents.push({ action: decision === 'VERIFY' ? 'OPERATING_HOURS_READING_VERIFIED' : 'OPERATING_HOURS_READING_REJECTED', requestId, resourceId: id });
    return item;
  }
}

let app: ReturnType<typeof createApp>;
let repo: MemoryRepository;
let engineerCookie: string;
let engineerCsrf: string;
let verifierCookie: string;
let verifierCsrf: string;
let managerCookie: string;

beforeAll(async () => {
  const hash = await argon2.hash(password, { timeCost: 1, memoryCost: 8192, parallelism: 1 });
  repo = new MemoryRepository();
  repo.users = [
    { ...user(ids.engineer1, 'engineer1@example.test', 'MAINTENANCE_ENGINEER', [ids.project1], [ids.site1]), passwordHash: hash },
    { ...user(ids.engineer2, 'engineer2@example.test', 'MAINTENANCE_ENGINEER', [ids.project1], [ids.site1]), passwordHash: hash },
    { ...user(ids.manager, 'manager@example.test', 'PROJECT_MANAGER', [ids.project1]), passwordHash: hash },
  ];
  app = createApp({ repository: repo, databaseReady: async () => undefined, logger: (await import('pino')).default({ level: 'silent' }) });
  const login = async (email: string) => {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(response.status).toBe(200);
    return { cookie: response.headers['set-cookie']?.[0]?.split(';')[0] ?? '', csrf: response.body.data.csrfToken as string };
  };
  ({ cookie: engineerCookie, csrf: engineerCsrf } = await login('engineer1@example.test'));
  ({ cookie: verifierCookie, csrf: verifierCsrf } = await login('engineer2@example.test'));
  ({ cookie: managerCookie } = await login('manager@example.test'));
});

describe('backend foundation vertical slice', () => {
  it('exposes exactly the six canonical roles and never an Auditor role', () => {
    expect(Object.keys(ROLE_PERMISSIONS)).toEqual(['ADMINISTRATOR', 'PROJECT_DIRECTOR', 'PROJECT_MANAGER', 'SITE_SUPERVISOR', 'MAINTENANCE_ENGINEER', 'MANAGEMENT']);
    expect(effectivePermissions('MAINTENANCE_ENGINEER', [])).toContain('readings.verify');
  });

  it('uses a server-side session cookie and returns the effective scoped session', async () => {
    const response = await request(app).get('/api/v1/auth/session').set('Cookie', engineerCookie);
    expect(response.status).toBe(200);
    expect(response.body.data.user.role).toBe('MAINTENANCE_ENGINEER');
    expect(response.body.data.scope).toEqual({ projectIds: [ids.project1], siteIds: [ids.site1] });
    expect(response.body.data.permissions).toContain('readings.verify');
    expect(response.body.data.csrfToken).toBeTruthy();
    expect(response.headers['set-cookie']).toBeUndefined();
    engineerCsrf = response.body.data.csrfToken as string;
  });

  it('returns contract-shaped liveness/readiness results and reports a database outage', async () => {
    const live = await request(app).get('/api/v1/health/live');
    expect(live.status).toBe(200);
    expect(live.body).toEqual({ status: 'ok' });
    const unavailableApp = createApp({ repository: repo, databaseReady: async () => { throw new Error('offline'); }, logger: (await import('pino')).default({ level: 'silent' }) });
    const ready = await request(unavailableApp).get('/api/v1/health/ready');
    expect(ready.status).toBe(503);
    expect(ready.body.error.code).toBe('DEPENDENCY_UNAVAILABLE');
  });

  it('returns the standardized authentication error when no session is present', async () => {
    const response = await request(app).get('/api/v1/projects');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('sets an opaque HttpOnly SameSite=Lax cookie and revokes it on CSRF-protected logout', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'manager@example.test', password });
    expect(login.status).toBe(200);
    const setCookie = login.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toMatch(/^astrak_session=/);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    const cookie = setCookie.split(';')[0]!;
    const session = await request(app).get('/api/v1/auth/session').set('Cookie', cookie);
    const logout = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie).set('X-CSRF-Token', session.body.data.csrfToken);
    expect(logout.status).toBe(204);
    const expired = await request(app).get('/api/v1/auth/session').set('Cookie', cookie);
    expect(expired.status).toBe(401);
  });

  it('enforces project scope in list and out-of-scope resource lookup', async () => {
    const list = await request(app).get('/api/v1/projects?page=1&pageSize=25').set('Cookie', managerCookie);
    expect(list.status).toBe(200);
    expect(list.body.data.map((item: any) => item.id)).toEqual([ids.project1]);
    const outside = await request(app).get(`/api/v1/projects/${ids.project2}`).set('Cookie', managerCookie);
    expect(outside.status).toBe(404);
    expect(outside.body.error.code).toBe('NOT_FOUND');
  });

  it('requires CSRF, leaves submitted readings unverified, blocks self-verification, then verifies and updates official hours', async () => {
    const body = { readAt: '2026-10-11T09:00:00Z', submittedHours: 250, projectId: ids.project1, siteId: ids.site1, source: 'MANUAL', idempotencyKey: 'synthetic-reading-001' };
    const csrfMissing = await request(app).post(`/api/v1/equipment/${ids.equipment}/hour-readings`).set('Cookie', engineerCookie).send(body);
    expect(csrfMissing.status).toBe(403);
    const outOfScope = await request(app).post(`/api/v1/equipment/${ids.equipment}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({ ...body, projectId: ids.project2, siteId: null, idempotencyKey: 'out-of-scope-reading' });
    expect(outOfScope.status).toBe(404);
    const submitted = await request(app).post(`/api/v1/equipment/${ids.equipment}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(body);
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.status).toBe('SUBMITTED');
    expect(repo.equipmentById.get(ids.equipment)!.latestVerifiedHours).toBeNull();
    const duplicate = await request(app).post(`/api/v1/equipment/${ids.equipment}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send(body);
    expect(duplicate.status).toBe(201);
    expect(duplicate.body.data.id).toBe(submitted.body.data.id);

    const managerSession = await request(app).get('/api/v1/auth/session').set('Cookie', managerCookie);
    const wrongRole = await request(app).post(`/api/v1/hour-readings/${submitted.body.data.id}/verify`).set('Cookie', managerCookie).set('X-CSRF-Token', managerSession.body.data.csrfToken).send({ decision: 'VERIFY' });
    expect(wrongRole.status).toBe(403);

    const self = await request(app).post(`/api/v1/hour-readings/${submitted.body.data.id}/verify`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({ decision: 'VERIFY' });
    expect(self.status).toBe(403);
    expect(self.body.error.message).toContain('cannot verify their own');

    const verified = await request(app).post(`/api/v1/hour-readings/${submitted.body.data.id}/verify`).set('Cookie', verifierCookie).set('X-CSRF-Token', verifierCsrf).send({ decision: 'VERIFY' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe('VERIFIED');
    expect(repo.equipmentById.get(ids.equipment)!.latestVerifiedHours).toBe(250);
    expect(calculateMaintenanceSummary(repo.equipmentById.get(ids.equipment)!).alertLevel).toBe('DUE');
    expect(repo.auditEvents.map((event) => event.action)).toEqual(['OPERATING_HOURS_READING_SUBMITTED', 'OPERATING_HOURS_READING_VERIFIED']);
    expect(repo.auditEvents.every((event) => event.requestId)).toBe(true);
  });

  it('validates unknown fields and invalid pagination before application logic', async () => {
    const invalid = await request(app).post(`/api/v1/equipment/${ids.equipment}/hour-readings`).set('Cookie', engineerCookie).set('X-CSRF-Token', engineerCsrf).send({ readAt: 'bad', submittedHours: -1, source: 'manual', idempotencyKey: '', extra: true });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    const page = await request(app).get('/api/v1/projects?pageSize=101').set('Cookie', managerCookie);
    expect(page.status).toBe(400);
  });

  it('requires and trims a non-empty reason only for work-order rejection', () => {
    expect(workOrderVerificationSchema.safeParse({ decision: 'REJECT' }).success).toBe(false);
    expect(workOrderVerificationSchema.safeParse({ decision: 'REJECT', reason: '' }).success).toBe(false);
    expect(workOrderVerificationSchema.safeParse({ decision: 'REJECT', reason: ' \t\n ' }).success).toBe(false);
    expect(workOrderVerificationSchema.safeParse({ decision: 'REJECT', reason: '  Rework required.  ' })).toMatchObject({
      success: true,
      data: { decision: 'REJECT', reason: 'Rework required.' },
    });
    expect(workOrderVerificationSchema.safeParse({ decision: 'VERIFY' }).success).toBe(true);
  });

  it('keeps AI provider choice behind an allowlist and falls back when output validation fails', async () => {
    const good = {
      status: 'COMPLETED', answer: 'One synthetic record is in scope.', recommendations: [],
      visualizations: [], missingInformation: [], uncertainty: null,
    };
    const provider = (alias: string, generate: () => Promise<unknown>) => ({ alias, generate: async () => generate() });
    const orchestrator = new AIOrchestrator({
      enabled: true,
      approvedAliases: ['primary', 'fallback'],
      fallbackOrder: ['primary', 'fallback'],
      providers: [provider('primary', async () => ({ invalid: true })), provider('fallback', async () => good)],
    });
    const answer = await orchestrator.run({ task: 'operations-assistant', question: 'Summarize this record.', records: [{ type: 'equipment', id: ids.equipment, facts: { hours: 250 } }], allowedRecordRefs: new Set([`equipment:${ids.equipment}`]) });
    expect(answer.answer).toBe(good.answer);
    expect(() => new AIOrchestrator({ enabled: true, approvedAliases: ['allowed'], fallbackOrder: ['unapproved'], providers: [] })).toThrow(/not on the approved provider allowlist/);
    await expect(orchestrator.run({ task: 'operations-assistant', question: 'leak', records: [{ type: 'equipment', id: ids.equipment, facts: {} }], allowedRecordRefs: new Set() })).rejects.toThrow(/outside the authorized scope/);
  });
});
