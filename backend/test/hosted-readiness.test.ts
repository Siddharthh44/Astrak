import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertHostedInfrastructureReady } from '../src/config/hosted-readiness.js';

describe('hosted release gate', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('rejects local storage paths in serverless deployments', () => {
    vi.stubEnv('ASTRAK_ATTACHMENT_QUARANTINE_DIR', '/tmp/private');
    expect(() => assertHostedInfrastructureReady()).toThrow(/Local file storage/);
  });
  it('allows unavailable optional storage without weakening the configuration', () => {
    vi.stubEnv('ASTRAK_ATTACHMENT_QUARANTINE_DIR', '');
    vi.stubEnv('ASTRAK_REPORT_EXPORT_DIR', '');
    expect(() => assertHostedInfrastructureReady()).not.toThrow();
  });
});
