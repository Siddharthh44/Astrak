import { describe, expect, it } from 'vitest';
import { assertPhase9DemoDatabaseUrl, phase9Demo, validatePhase9DemoData } from '../prisma/phase9-demo-data.js';

describe('Phase 9 isolated synthetic demo seed', () => {
  it('contains coherent fixed relational fixtures without any database connection', () => {
    expect(() => validatePhase9DemoData()).not.toThrow();
    expect(phase9Demo.categories).toHaveLength(3);
    expect(phase9Demo.equipment.map((item) => item.ownershipType)).toEqual(expect.arrayContaining(['OWNED', 'LEASED', 'HIRED']));
    expect(phase9Demo.equipment.some((item) => item.status === 'AVAILABLE' && item.hours >= 250)).toBe(true);
    expect(phase9Demo.requirements.map((item) => item.status)).toEqual(expect.arrayContaining(['SUBMITTED', 'APPROVED', 'FULFILLED']));
    expect(phase9Demo.allocations.map((item) => item.status)).toEqual(expect.arrayContaining(['APPROVED', 'DEPLOYED']));
  });

  it('rejects the retained regression database and remote hosts before the bulk seed can connect', () => {
    expect(() => assertPhase9DemoDatabaseUrl('postgresql://synthetic:synthetic@127.0.0.1:5433/astrak_phase9_demo')).not.toThrow();
    expect(() => assertPhase9DemoDatabaseUrl('postgresql://synthetic:synthetic@127.0.0.1:5433/astrak_phase7b_regression_test')).toThrow(/restricted/);
    expect(() => assertPhase9DemoDatabaseUrl('postgresql://synthetic:synthetic@example.invalid:5433/astrak_phase9_demo')).toThrow(/restricted/);
    expect(() => assertPhase9DemoDatabaseUrl(undefined)).toThrow(/explicit/);
  });
});
