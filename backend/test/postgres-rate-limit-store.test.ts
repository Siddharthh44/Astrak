import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { PostgresRateLimitStore } from '../src/http/postgres-rate-limit-store.js';

describe('PostgreSQL rate limit store', () => {
  it('uses an atomic database counter and does not store the original key', async () => {
    const expires = new Date('2030-01-01T00:00:00Z');
    const query = vi.fn().mockResolvedValue([{ hits: 2, expires_at: expires }]);
    const db = { $queryRaw: query, $executeRaw: vi.fn() } as unknown as PrismaClient;
    const random = vi.spyOn(Math, 'random').mockReturnValue(1);
    try {
      const store = new PostgresRateLimitStore(db, 'auth', 60000);
      expect(await store.increment('private-client-key')).toEqual({ totalHits: 2, resetTime: expires });
      const args = query.mock.calls[0]!;
      expect(args[0].join('')).toMatch(/ON CONFLICT/);
      expect(args).not.toContain('private-client-key');
      expect(args.some((arg: unknown) => typeof arg === 'string' && /^[a-f0-9]{64}$/.test(arg))).toBe(true);
    } finally { random.mockRestore(); }
  });
  it('rejects invalid bucket names and windows', () => {
    const db = {} as PrismaClient;
    expect(() => new PostgresRateLimitStore(db, 'bad bucket', 1)).toThrow();
    expect(() => new PostgresRateLimitStore(db, 'valid', 0)).toThrow();
  });
});
