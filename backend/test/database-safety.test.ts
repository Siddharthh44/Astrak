import { describe, expect, it } from 'vitest';
import { assertIntegrationTestDatabaseUrl, isLoopbackHost, readDatabaseTestConfig } from './helpers/database-safety.js';

describe('database integration safety guard', () => {
  it('recognizes only loopback hosts', () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('db.example.test')).toBe(false);
  });

  it('accepts only the explicitly approved regression database', () => {
    expect(assertIntegrationTestDatabaseUrl('postgresql://user:password@127.0.0.1:5433/astrak_phase7b_regression_test?schema=public').hostname).toBe('127.0.0.1');
  });

  it('rejects remote, malformed, and non-test database URLs', () => {
    expect(() => assertIntegrationTestDatabaseUrl('postgresql://user:password@neon.example/astrak_phase7b_regression_test')).toThrow(/PostgreSQL 19/);
    expect(() => assertIntegrationTestDatabaseUrl('not-a-url')).toThrow(/syntactically valid/);
    expect(() => assertIntegrationTestDatabaseUrl('postgresql://user:password@127.0.0.1:5433/astrak_test')).toThrow(/explicitly approved/);
    expect(() => assertIntegrationTestDatabaseUrl('postgresql://user:password@127.0.0.1:5432/astrak_phase7b_regression_test')).toThrow(/PostgreSQL 19/);
  });

  it('skips without opt-in and validates explicitly enabled configuration', () => {
    expect(readDatabaseTestConfig({ NODE_ENV: 'test' })).toMatchObject({ integrationEnabled: false });
    expect(() => readDatabaseTestConfig({ NODE_ENV: 'test', ASTRAK_DB_INTEGRATION: 'true', ASTRAK_SEED_PASSWORD: 'synthetic-password-123', DATABASE_URL: 'postgresql://user:password@neon.example/astrak_phase7b_regression_test' })).toThrow(/PostgreSQL 19/);
    expect(readDatabaseTestConfig({ NODE_ENV: 'test', ASTRAK_DB_INTEGRATION: 'true', ASTRAK_SEED_PASSWORD: 'synthetic-password-123', DATABASE_URL: 'postgresql://user:password@127.0.0.1:5433/astrak_phase7b_regression_test' })).toMatchObject({ integrationEnabled: true });
  });
});
