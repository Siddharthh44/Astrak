import React from 'react';
import { MAINTENANCE_ALERT_LABELS } from '../../utils/constants';

export function MaintenanceAlert({ level, hoursRemaining }) {
  if (!level) return null;
  const label = MAINTENANCE_ALERT_LABELS[level] || level;

  return (
    <span className={`maintenance-badge ${level}`} title={label}>
      {level === 'OVERDUE' && '⚠️ '}
      {level === 'DUE' && '🔔 '}
      {level === 'UPCOMING' && '⏳ '}
      {label}
      {hoursRemaining != null && ` (${hoursRemaining}h)`}
    </span>
  );
}
