import React from 'react';
import { BarChart3 } from 'lucide-react';

export function AnalyticsPage() {
  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Fleet Utilization & Demand Analytics</h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          Serviceable utilization percentages, verified idle equipment analysis, and project-wise distribution
        </p>
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <BarChart3 size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Analytics & Demand Forecasting</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Deterministic calculations using verified operating hour deltas divided by scheduled serviceable shift calendars.
        </p>
        <span className="status-badge AVAILABLE">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
