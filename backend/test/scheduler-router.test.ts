import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createSchedulerRouter } from '../src/notifications/scheduler-router.js';
import type { PrismaClient } from '@prisma/client';

vi.mock('../src/imports/worker.js', () => ({ processNextImportJob: vi.fn(async () => null) }));
vi.mock('../src/reports/jobs.js', () => ({ processNextReportExportJob: vi.fn(async () => null), recoverStaleReportExportJobs: vi.fn(async () => undefined) }));

describe('private scheduler route', () => {
  it('rejects unauthenticated invocation without touching the database', async () => {
    const transaction = vi.fn();
    const router = express();
    const createAudit = vi.fn();
    router.use(createSchedulerRouter({ $transaction: transaction, auditEvent: { create: createAudit } } as unknown as PrismaClient, { token: 'a'.repeat(32), maxEvents: 2, maxDurationMs: 500 }));
    const response = await request(router).get('/internal/notifications/process');
    expect(response.status).toBe(401);
    expect(transaction).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain('must-not-be-logged');
  });

  it('executes an authenticated bounded batch without returning event payloads', async () => {
    const transaction = vi.fn(async () => false);
    const createAudit = vi.fn(async (_arg: { data: Record<string, any> }) => ({}));
    const router = express();
    const db = { $transaction: transaction, auditEvent: { create: createAudit }, equipment: { findMany: vi.fn(async () => []) }, allocation: { findMany: vi.fn(async () => []) } };
    router.use(createSchedulerRouter(db as unknown as PrismaClient, { token: 'b'.repeat(32), maxEvents: 2, maxDurationMs: 500 }));
    const response = await request(router).get('/internal/notifications/process').set('Authorization', `Bearer ${'b'.repeat(32)}`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'complete', processed: 0 });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(JSON.stringify(response.body)).not.toContain('private');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(createAudit).toHaveBeenCalledTimes(2);
    const [started, completed] = createAudit.mock.calls.map(([arg]) => arg?.data);
    expect([started?.action, completed?.action]).toEqual(['SCHEDULER_EXECUTION_STARTED', 'SCHEDULER_EXECUTION_SUCCEEDED']);
    expect(started?.after).toMatchObject({ workerCategory: 'NOTIFICATIONS', invocationSource: 'AUTHENTICATED_HTTP' });
    expect(completed?.after).toMatchObject({ processedItems: 0, invocationSource: 'AUTHENTICATED_HTTP' });
  });

  it('persists sanitized failure telemetry without returning the underlying error', async () => {
    const createAudit = vi.fn(async (_arg: { data: Record<string, any> }) => ({}));
    const db = { $transaction: vi.fn(async () => { throw new Error('private database detail'); }), auditEvent: { create: createAudit }, equipment: { findMany: vi.fn(async () => []) }, allocation: { findMany: vi.fn(async () => []) } };
    const router = express();
    router.use(createSchedulerRouter(db as unknown as PrismaClient, { token: 'c'.repeat(32), maxEvents: 2, maxDurationMs: 500 }));
    const response = await request(router).get('/internal/notifications/process').set('Authorization', `Bearer ${'c'.repeat(32)}`);
    expect(response.status).toBe(503);
    expect(JSON.stringify(response.body)).not.toContain('private database detail');
    expect(createAudit).toHaveBeenCalledTimes(2);
    const failed = createAudit.mock.calls[1]?.[0]?.data;
    expect(failed).toMatchObject({ action: 'SCHEDULER_EXECUTION_FAILED', outcome: 'FAILED', after: { errorCategory: 'SCHEDULER_PHASE_DELIVER', processedItems: null } });
  });

  it('records import/export route category without claiming scheduled origin', async () => {
    const createAudit = vi.fn(async (_arg: { data: Record<string, any> }) => ({}));
    const router = express();
    router.use(createSchedulerRouter({ auditEvent: { create: createAudit } } as unknown as PrismaClient, { token: 'd'.repeat(32), maxEvents: 2, maxDurationMs: 500 }));
    const response = await request(router).get('/internal/jobs/process').set('Authorization', `Bearer ${'d'.repeat(32)}`);
    expect(response.status).toBe(200);
    const [started, completed] = createAudit.mock.calls.map(([arg]) => arg?.data);
    expect(started?.after).toMatchObject({ workerCategory: 'IMPORT_EXPORT', invocationSource: 'AUTHENTICATED_HTTP' });
    expect(completed?.after).toMatchObject({ processedItems: 0, invocationSource: 'AUTHENTICATED_HTTP' });
  });
});
