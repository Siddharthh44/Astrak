import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createSchedulerRouter } from '../src/notifications/scheduler-router.js';
import type { PrismaClient } from '@prisma/client';

describe('private scheduler route', () => {
  it('rejects unauthenticated invocation without touching the database', async () => {
    const transaction = vi.fn();
    const router = express();
    router.use(createSchedulerRouter({ $transaction: transaction } as unknown as PrismaClient, { token: 'a'.repeat(32), maxEvents: 2, maxDurationMs: 500 }));
    const response = await request(router).get('/internal/notifications/process');
    expect(response.status).toBe(401);
    expect(transaction).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain('must-not-be-logged');
  });

  it('executes an authenticated bounded batch without returning event payloads', async () => {
    const transaction = vi.fn(async () => false);
    const router = express();
    const db = { $transaction: transaction, equipment: { findMany: vi.fn(async () => []) }, allocation: { findMany: vi.fn(async () => []) } };
    router.use(createSchedulerRouter(db as unknown as PrismaClient, { token: 'b'.repeat(32), maxEvents: 2, maxDurationMs: 500 }));
    const response = await request(router).get('/internal/notifications/process').set('Authorization', `Bearer ${'b'.repeat(32)}`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'complete', processed: 0 });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(JSON.stringify(response.body)).not.toContain('private');
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
