import { describe, expect, it } from 'vitest';
import { assertIndependentCompletion } from '../src/maintenance/verification-policy.js';

describe('independent maintenance verification', () => {
  it('rejects missing completion evidence and the completion submitter', () => {
    expect(() => assertIndependentCompletion(null, 'verifier')).toThrow('recorded completion submission');
    expect(() => assertIndependentCompletion('same', 'same')).toThrow('different user');
  });
  it('allows a different verifier', () => {
    expect(() => assertIndependentCompletion('submitter', 'verifier')).not.toThrow();
  });
});
