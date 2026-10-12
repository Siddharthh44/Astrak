import React from 'react';
import { EQUIPMENT_STATUS_LABELS } from '../../utils/constants';

export function StatusBadge({ status }) {
  if (!status) return null;
  const label = EQUIPMENT_STATUS_LABELS[status] || status;
  return (
    <span className={`status-badge ${status}`} title={`Equipment Status: ${label}`}>
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: 'currentColor',
          display: 'inline-block',
        }}
      />
      {label}
    </span>
  );
}
