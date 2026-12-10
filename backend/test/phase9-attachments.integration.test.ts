import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { PrismaWorkOrderRepository } from '../src/maintenance/prisma-work-order-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
import { safeAttachmentName, validatedMedia } from '../src/attachments/storage.js';
import { ownerClosure, reconcileRetention, retentionDeadline } from '../src/attachments/retention.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 9 attachment metadata and upload security (opt-in)', () => {
    it('requires the guarded PostgreSQL target', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION/));
  });
} else {
  const db = new PrismaClient();
  const repository = new PrismaAstrakRepository(db);
  const workOrders = new PrismaWorkOrderRepository(db);
  let app: ReturnType<typeof createApp>;
  const requestIds: string[] = [];
  const attachmentIds: string[] = [];
  const sessionHashes: string[] = [];
  let cookie = '';
  let csrf = '';
  let quarantineDir = '';

  beforeAll(async () => {
    quarantineDir = await mkdtemp(join(tmpdir(), 'astrak-phase9-attachment-'));
    process.env.ASTRAK_ATTACHMENT_QUARANTINE_DIR = quarantineDir;
    app = createApp({ db, repository, workOrders, databaseReady: async () => { await db.$queryRaw`SELECT 1`; }, logger: pino({ level: 'silent' }) });
    await db.$connect();
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.test', password: process.env.ASTRAK_SEED_PASSWORD });
    expect(login.status).toBe(200);
    cookie = login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    csrf = login.body.data.csrfToken;
    sessionHashes.push(sha256(cookie.split('=').slice(1).join('=')));
  });

  afterAll(async () => {
    try {
      if (attachmentIds.length) {
        await db.auditEvent.deleteMany({ where: { resourceType: 'ATTACHMENT', resourceId: { in: attachmentIds } } });
        await db.attachment.deleteMany({ where: { id: { in: attachmentIds } } });
      }
      if (requestIds.length) await db.auditEvent.deleteMany({ where: { requestId: { in: requestIds } } });
      if (sessionHashes.length) await db.session.deleteMany({ where: { idHash: { in: sessionHashes } } });
    } finally {
      await db.$disconnect();
      if (quarantineDir) {
        for (const name of await readdir(quarantineDir)) await unlink(join(quarantineDir, name));
        await rmdir(quarantineDir);
      }
      delete process.env.ASTRAK_ATTACHMENT_QUARANTINE_DIR;
    }
  });

  it('persists quarantined metadata, blocks download, validates content, and soft deletes', async () => {
    const equipmentId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
    const noCsrf = await request(app).post('/api/v1/attachments').set('Cookie', cookie)
      .field('ownerType', 'EQUIPMENT').field('ownerId', equipmentId).attach('file', pdf, { filename: 'synthetic.pdf', contentType: 'application/pdf' });
    expect(noCsrf.status).toBe(403);
    const wrongSignature = await request(app).post('/api/v1/attachments').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('ownerType', 'EQUIPMENT').field('ownerId', equipmentId).attach('file', Buffer.from('not-a-pdf'), { filename: 'fake.pdf', contentType: 'application/pdf' });
    expect(wrongSignature.status, JSON.stringify(wrongSignature.body)).toBe(415);
    const foreign = await request(app).post('/api/v1/attachments').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('ownerType', 'EQUIPMENT').field('ownerId', randomUUID()).attach('file', pdf, { filename: 'synthetic.pdf', contentType: 'application/pdf' });
    expect(foreign.status).toBe(404);

    const upload = await request(app).post('/api/v1/attachments').set('Cookie', cookie).set('X-CSRF-Token', csrf)
      .field('ownerType', 'EQUIPMENT').field('ownerId', equipmentId).attach('file', pdf, { filename: 'synthetic.pdf', contentType: 'application/pdf' });
    expect(upload.status).toBe(201);
    expect(upload.body.data).toMatchObject({ ownerType: 'EQUIPMENT', ownerId: equipmentId, fileName: 'synthetic.pdf', mediaType: 'application/pdf', sizeBytes: pdf.length, scanStatus: 'QUARANTINED', retentionUntil: null });
    expect(upload.body.data).not.toHaveProperty('storageKey');
    expect(upload.body.data).not.toHaveProperty('sha256');
    const id = upload.body.data.id as string;
    attachmentIds.push(id);
    requestIds.push(upload.body.meta.requestId);
    const persisted = await db.attachment.findUniqueOrThrow({ where: { id } });
    expect(persisted.scanStatus).toBe('QUARANTINED');
    expect(persisted.storageKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect((await readdir(quarantineDir)).length).toBe(1);
    const metadata = await request(app).get(`/api/v1/attachments/${id}`).set('Cookie', cookie);
    expect(metadata.status).toBe(200);
    const download = await request(app).get(`/api/v1/attachments/${id}/download`).set('Cookie', cookie);
    expect(download.status).toBe(409);
    expect(download.body.error.code).toBe('ATTACHMENT_NOT_CLEAN');
    const deleted = await request(app).delete(`/api/v1/attachments/${id}`).set('Cookie', cookie).set('X-CSRF-Token', csrf).send({ reason: 'Synthetic acceptance cleanup.' });
    expect(deleted.status).toBe(204);
    expect((await db.attachment.findUniqueOrThrow({ where: { id } })).deletedAt).not.toBeNull();
    expect((await request(app).get(`/api/v1/attachments/${id}`).set('Cookie', cookie)).status).toBe(404);
  }, 30_000);
}

describe('Attachment content and filename validation', () => {
  it('rejects traversal and forged image signatures', () => {
    expect(() => safeAttachmentName('..\\private.pdf')).toThrow();
    expect(() => safeAttachmentName('../private.pdf')).toThrow();
    expect(() => validatedMedia('fake.png', 'image/png', Buffer.from('not-a-png'))).toThrow();
  });
});

describe('Attachment retention', () => {
  it('starts 365 days after closure, clears on legal hold, and audits reconciliation', async () => {
    const closedAt = new Date('2026-01-01T00:00:00.000Z');
    const deadline = retentionDeadline(closedAt, false);
    expect(deadline?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(retentionDeadline(closedAt, true)).toBeNull();
    const updates: unknown[] = [];
    const audits: unknown[] = [];
    const fakeDb = {
      workOrder: { findUnique: async () => ({ status: 'COMPLETED', completedAt: closedAt, updatedAt: closedAt }) },
      attachment: { update: async (input: unknown) => { updates.push(input); } },
      auditEvent: { create: async (input: unknown) => { audits.push(input); } },
    } as any;
    expect((await ownerClosure(fakeDb, 'WORK_ORDER', randomUUID())).closedAt).toEqual(closedAt);
    const row: { id: string; ownerType: string; ownerId: string; legalHold: boolean; retentionUntil: Date | null } = { id: randomUUID(), ownerType: 'WORK_ORDER', ownerId: randomUUID(), legalHold: false, retentionUntil: null };
    expect(await reconcileRetention(fakeDb, row, 'retention-unit')).toEqual(deadline);
    expect(updates).toHaveLength(1);
    expect(audits).toHaveLength(1);
    row.retentionUntil = deadline;
    expect(await reconcileRetention(fakeDb, row, 'retention-unit')).toEqual(deadline);
    expect(updates).toHaveLength(1);
    row.legalHold = true;
    expect(await reconcileRetention(fakeDb, row, 'retention-unit')).toBeNull();
    expect(updates).toHaveLength(2);
    expect(audits).toHaveLength(2);
  });
});
