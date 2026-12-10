import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { processOutboxBatch } from '../src/notifications/outbox.js';
import { startDedicatedOutboxWorker } from '../src/notifications/dedicated-worker.js';
import type { PrismaClient } from '@prisma/client';

describe('dedicated notification worker entrypoint', () => {
  it('fails closed when startup is disabled', () => {
    const start = vi.fn();
    expect(() => startDedicatedOutboxWorker({ $disconnect: vi.fn() } as unknown as Pick<PrismaClient, '$disconnect'>, { enabled: false, start })).toThrow(/OUTBOX_WORKER_ENABLED/);
    expect(start).not.toHaveBeenCalled();
  });

  it('starts without an HTTP server and drains once before shared Prisma disconnect', async () => {
    const signals = new EventEmitter();
    const stop = vi.fn(async () => {});
    const disconnect = vi.fn(async () => {});
    const worker = startDedicatedOutboxWorker({ $disconnect: disconnect } as unknown as Pick<PrismaClient, '$disconnect'>, {
      enabled: true, signals, start: () => stop,
    });
    signals.emit('SIGTERM');
    signals.emit('SIGINT');
    await worker.shutdown();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(signals.listenerCount('SIGTERM')).toBe(0);
  });

  it('handles shutdown failure without logging worker or event details', async () => {
    const signals = new EventEmitter();
    const onFailure = vi.fn();
    const disconnect = vi.fn(async () => {});
    const worker = startDedicatedOutboxWorker({ $disconnect: disconnect } as unknown as Pick<PrismaClient, '$disconnect'>, {
      enabled: true, signals, start: () => async () => { throw new Error('synthetic private failure detail'); }, onFailure,
    });
    signals.emit('SIGTERM');
    await worker.shutdown();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('synthetic private failure detail');
  });

  it('bounds each worker batch by event count and transaction time remaining', async () => {
    let now = 0;
    const processOne = vi.fn(async (timeoutMs: number) => { now += 125; return true; });
    await expect(processOutboxBatch({} as PrismaClient, { maxEvents: 100, maxDurationMs: 250, now: () => now, processOne })).resolves.toBe(2);
    expect(processOne).toHaveBeenCalledTimes(2);
    expect(processOne.mock.calls[0]?.[0]).toBe(250);
    expect(processOne.mock.calls[1]?.[0]).toBe(125);
    await expect(processOutboxBatch({} as PrismaClient, { maxEvents: 101 })).rejects.toThrow(/bounds/);
  });
});
