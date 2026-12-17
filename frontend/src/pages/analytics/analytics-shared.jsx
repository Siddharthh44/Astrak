import React from 'react';

export const STATUS_COLORS = {
  AVAILABLE: '#059669',
  ALLOCATED: '#4f46e5',
  IN_USE: '#3730a3',
  IDLE: '#d97706',
  UNDER_INSPECTION: '#ca8a04',
  UNDER_REPAIR: '#dc2626',
  UNDER_PREVENTIVE_MAINTENANCE: '#9333ea',
  AWAITING_DEPLOYMENT: '#0284c7',
  IN_TRANSPORT: '#0891b2',
  DECOMMISSIONED: '#64748b',
};

export const PALETTE = ['#991b1b', '#b45309', '#15803d', '#1d4ed8', '#7c3aed', '#0e7490', '#be185d', '#475569', '#a16207', '#0f766e'];

export const AVAILABILITY_BUCKETS = [
  { key: 'available', label: 'Available & Idle', color: '#059669' },
  { key: 'deployed', label: 'Deployed', color: '#1d4ed8' },
  { key: 'underMaintenance', label: 'Under Maintenance', color: '#d97706' },
  { key: 'underRepair', label: 'Under Repair', color: '#dc2626' },
  { key: 'other', label: 'Other / Decommissioned', color: '#94a3b8' },
];

export const MAINTENANCE_STATES = [
  { key: 'NORMAL', label: 'Normal', color: '#059669' },
  { key: 'UPCOMING', label: 'Upcoming', color: '#ca8a04' },
  { key: 'DUE', label: 'Due', color: '#ea580c' },
  { key: 'OVERDUE', label: 'Overdue', color: '#dc2626' },
  { key: 'NO_DATA', label: 'No baseline', color: '#94a3b8' },
];

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: '8px',
  fontSize: '0.8rem',
};

export function ChartCard({ title, subtitle, action, children, minHeight = 260 }) {
  return (
    <section className="card" style={{ padding: '1.25rem' }}>
      <div className="card-header" style={{ marginBottom: '0.75rem', alignItems: 'flex-start' }}>
        <div>
          <h2 className="card-title" style={{ fontSize: '0.95rem' }}>{title}</h2>
          {subtitle && <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>{subtitle}</p>}
        </div>
        {action}
      </div>
      <div style={{ width: '100%', height: minHeight }}>{children}</div>
    </section>
  );
}

export function ChartEmpty({ message = 'No data for the selected filters.' }) {
  return (
    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '1rem' }}>
      {message}
    </div>
  );
}

const AXIS_TICK = { fontSize: 11, fill: 'var(--color-text-muted)' };

export function truncateLabel(label, max = 26) {
  const text = String(label ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function friendlyReason(code) {
  const messages = {
    SCHEDULED_SERVICEABLE_HOURS_NOT_CONFIGURED: 'Utilization percentages are unavailable because scheduled serviceable-hour baselines are not recorded for this fleet. Verified operating hours are shown instead.',
    SERVICEABLE_SCHEDULE_NOT_RECORDED: 'Utilization percentages are unavailable because serviceable schedule records are missing. Verified operating hours are shown instead.',
  };
  return messages[code] || 'Some metrics are unavailable for the selected filters; recorded figures are shown where available.';
}

export function formatHours(value) {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toLocaleString()} h`;
}
