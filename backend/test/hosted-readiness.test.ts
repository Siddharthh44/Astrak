import { describe, expect, it } from 'vitest';
import { assertHostedInfrastructureReady } from '../src/config/hosted-readiness.js';

describe('hosted release gate', () => {
  it('fails closed until shared security and durable storage adapters are implemented', () => {
    expect(() => assertHostedInfrastructureReady()).toThrow(/distributed rate limits.*durable storage/);
  });
});
