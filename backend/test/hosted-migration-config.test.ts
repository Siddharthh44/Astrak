import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
const check = (direct?: string) => spawnSync(process.execPath, [resolve(process.cwd(), 'scripts/check-hosted-migration.mjs')], {
  env: { ...process.env, DIRECT_URL: direct ?? '' }, encoding: 'utf8',
});
describe('hosted migration target guard', () => {
  it('requires a non-loopback direct endpoint with TLS', () => {
    for (const url of ['', 'postgresql://u@127.0.0.1/db?sslmode=require', 'postgresql://u@x-pooler.example.test/db?sslmode=require', 'postgresql://u@x.example.test/db', 'postgresql://u@x.example.test/db?sslmode=require&host=localhost']) expect(check(url).status).not.toBe(0);
    expect(check('postgresql://u@x.example.test/db?sslmode=verify-full').status).toBe(0);
  });
});
