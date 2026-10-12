import React from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function RepairListPage() {
  const { hasPermission } = useAuth();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Breakdowns & Corrective Repairs</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Site defect reports, safety holds, repair lifecycle, and return-to-service verifications
          </p>
        </div>
        {hasPermission(PERMISSIONS.REPAIRS_REPORT) && (
          <button className="btn btn-primary">
            <Plus size={16} />
            <span>Report Breakdown</span>
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <AlertTriangle size={36} style={{ color: 'var(--color-priority-high)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Breakdown & Repair Workflow</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Equipment under repair or safety hold cannot be allocated or returned to service until safety clearance is verified.
        </p>
        <span className="status-badge UNDER_REPAIR">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
