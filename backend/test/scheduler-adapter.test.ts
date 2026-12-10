import { describe, expect, it, vi } from 'vitest';
import { runScheduledOutboxBatch, schedulerTokenMatches } from '../src/notifications/scheduler-adapter.js';

describe('private bounded notification scheduler adapter', () => {
  it('requires an exact bearer token and rejects missing configuration', () => {
    expect(schedulerTokenMatches('Bearer abcdef0123456789abcdef0123456789', 'abcdef0123456789abcdef0123456789')).toBe(true);
    expect(schedulerTokenMatches(undefined, 'abcdef0123456789abcdef0123456789')).toBe(false);
    expect(schedulerTokenMatches('Bearer wrong', 'abcdef0123456789abcdef0123456789')).toBe(false);
    expect(schedulerTokenMatches('Bearer abc', '')).toBe(false);
  });

  it('stops at the configured batch cap and stops cleanly on an empty queue', async () => {
    const processOne = vi.fn(async () => true);
    await expect(runScheduledOutboxBatch(processOne, { maxEvents: 3, maxDurationMs: 1000 })).resolves.toMatchObject({ processed: 3 });
    expect(processOne).toHaveBeenCalledTimes(3);
    const empty = vi.fn(async () => false);
    await expect(runScheduledOutboxBatch(empty, { maxEvents: 3, maxDurationMs: 1000 })).resolves.toMatchObject({ processed: 0 });
    expect(empty).toHaveBeenCalledTimes(1);
  });

  it('enforces execution-duration and configuration bounds', async () => {
    let now = 0;
    const processOne = vi.fn(async () => { now += 125; return true; });
    await expect(runScheduledOutboxBatch(processOne, { maxEvents: 100, maxDurationMs: 200, now: () => now })).resolves.toMatchObject({ processed: 2, durationMs: 250, durationLimitReached: true });
    expect(processOne).toHaveBeenCalledTimes(2);
    await expect(runScheduledOutboxBatch(processOne, { maxEvents: 101, maxDurationMs: 200 })).rejects.toThrow(/batch limit/);
    await expect(runScheduledOutboxBatch(processOne, { maxEvents: 1, maxDurationMs: 31_000 })).rejects.toThrow(/duration limit/);
  });
});
