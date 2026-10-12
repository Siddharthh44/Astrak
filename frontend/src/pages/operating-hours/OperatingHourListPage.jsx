import React from 'react';
import { Clock, Plus } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function OperatingHourListPage() {
  const { hasPermission } = useAuth();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Operating Hours & Utilization Readings</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Shift meter submissions, non-negative validation, and verification by Maintenance Engineers
          </p>
        </div>
        {hasPermission(PERMISSIONS.READINGS_SUBMIT) && (
          <button className="btn btn-primary">
            <Plus size={16} />
            <span>Submit Operating Reading</span>
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <Clock size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Verified Operating Meter Readings</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Only verified readings advance official operating hours and update the 250-hour preventive maintenance cycle calculations.
        </p>
        <span className="status-badge IN_USE">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
