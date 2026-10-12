import React from 'react';
import { CalendarCheck, Plus } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function AllocationListPage() {
  const { hasPermission } = useAuth();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Equipment Allocations & Deployments</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Multi-stage allocation workflows: Draft → Submitted → Under Review → Approved → Deployed → Released
          </p>
        </div>
        {hasPermission(PERMISSIONS.ALLOCATIONS_REQUEST) && (
          <button className="btn btn-primary">
            <Plus size={16} />
            <span>New Allocation Request</span>
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <CalendarCheck size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Active Allocation Management</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Equipment allocations link project requirements to specific fleet units, enforce non-overlapping commitments, and support atomic director approvals.
        </p>
        <span className="status-badge ALLOCATED">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
