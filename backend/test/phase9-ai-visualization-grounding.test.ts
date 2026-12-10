import { describe, expect, it } from 'vitest';
import type { ScopedRecord } from '../src/ai/contracts.js';
import { aiResultSchema, visualizationsGrounded } from '../src/ai/orchestrator.js';

const records: ScopedRecord[] = [
  { type: 'HOUR_READING', id: '90000000-0000-4000-8000-000000000001', facts: { readAt: '2026-11-01', hours: 100, equipmentCode: 'EQ-A' } },
  { type: 'HOUR_READING', id: '90000000-0000-4000-8000-000000000002', facts: { readAt: '2026-11-02', hours: 120, equipmentCode: 'EQ-B' } },
];

const table = {
  kind: 'TABLE', title: 'Verified hours',
  columns: [{ key: 'equipmentCode', label: 'Equipment', unit: null }, { key: 'hours', label: 'Hours', unit: 'h' }],
  rows: [{ equipmentCode: 'EQ-A', hours: 100 }, { equipmentCode: 'EQ-B', hours: 120 }],
};
const chart = {
  kind: 'CHART', title: 'Verified hours', chartType: 'LINE', xKey: 'readAt',
  series: [{ key: 'hours', label: 'Hours', unit: 'h', points: [{ x: '2026-11-01', y: 100 }, { x: '2026-11-02', y: 120 }] }],
};

function parseVisualizations(value: unknown) {
  return aiResultSchema.parse({ status: 'COMPLETED', answer: null, recommendations: [], visualizations: value, missingInformation: [], uncertainty: null }).visualizations;
}

describe('AI table and chart source grounding', () => {
  it('accepts cells and points that retain their keys and source records', () => {
    expect(visualizationsGrounded(parseVisualizations([table, chart]), records)).toBe(true);
  });

  it('rejects a row assembled from separate authorized records', () => {
    const mixed = { ...table, rows: [{ equipmentCode: 'EQ-A', hours: 120 }] };
    expect(visualizationsGrounded(parseVisualizations([mixed]), records)).toBe(false);
  });

  it('rejects chart points with x and y from separate authorized records', () => {
    const mixed = { ...chart, series: [{ ...chart.series[0], points: [{ x: '2026-11-01', y: 120 }] }] };
    expect(visualizationsGrounded(parseVisualizations([mixed]), records)).toBe(false);
  });

  it('rejects relabeled fact keys even when the scalar value exists', () => {
    const renamed = { ...table, columns: [{ key: 'claimedHours', label: 'Hours', unit: 'h' }], rows: [{ claimedHours: 100 }] };
    expect(visualizationsGrounded(parseVisualizations([renamed]), records)).toBe(false);
  });
});
