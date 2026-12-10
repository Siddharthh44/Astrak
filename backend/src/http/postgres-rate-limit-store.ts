import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Store } from 'express-rate-limit';

/** Atomic, shared counters; keys are hashed and expired rows are removed in bounded batches. */
export class PostgresRateLimitStore implements Store {
  readonly localKeys = false;
  readonly prefix: string;
  constructor(private readonly db: PrismaClient, private readonly bucket: string, private readonly windowMs: number) {
    if (!/^[a-z0-9_-]{1,32}$/.test(bucket) || !Number.isSafeInteger(windowMs) || windowMs < 1) throw new Error('Invalid rate-limit configuration.');
    this.prefix = `${bucket}:`;
  }
  private digest(key: string) { return createHash('sha256').update(key).digest('hex'); }
  async increment(key: string) {
    const digest = this.digest(key);
    const rows = await this.db.$queryRaw<Array<{ hits: number; expires_at: Date }>>`
      INSERT INTO api_rate_limits (bucket, key_hash, hits, expires_at)
      VALUES (${this.bucket}, ${digest}, 1, CURRENT_TIMESTAMP + (${this.windowMs} * INTERVAL '1 millisecond'))
      ON CONFLICT (bucket, key_hash) DO UPDATE SET
        hits = CASE WHEN api_rate_limits.expires_at <= CURRENT_TIMESTAMP THEN 1 ELSE api_rate_limits.hits + 1 END,
        expires_at = CASE WHEN api_rate_limits.expires_at <= CURRENT_TIMESTAMP THEN EXCLUDED.expires_at ELSE api_rate_limits.expires_at END
      RETURNING hits, expires_at`;
    if (!rows[0]) throw new Error('Rate-limit counter unavailable.');
    if (Math.random() < 0.01) await this.db.$executeRaw`DELETE FROM api_rate_limits WHERE (bucket, key_hash) IN (SELECT bucket, key_hash FROM api_rate_limits WHERE expires_at < CURRENT_TIMESTAMP ORDER BY expires_at LIMIT 100)`;
    return { totalHits: rows[0].hits, resetTime: rows[0].expires_at };
  }
  async decrement(key: string) {
    const digest = this.digest(key);
    await this.db.$executeRaw`UPDATE api_rate_limits SET hits = GREATEST(0, hits - 1) WHERE bucket = ${this.bucket} AND key_hash = ${digest}`;
  }
  async resetKey(key: string) {
    const digest = this.digest(key);
    await this.db.$executeRaw`DELETE FROM api_rate_limits WHERE bucket = ${this.bucket} AND key_hash = ${digest}`;
  }
}
