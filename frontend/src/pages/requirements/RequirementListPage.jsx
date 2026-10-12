import React from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function RequirementListPage() {
  const { hasPermission } = useAuth();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Equipment Requirement Planning</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Project equipment demand, required dates, priority levels, and AI candidate matching
          </p>
        </div>
        {hasPermission(PERMISSIONS.REQUIREMENTS_CREATE) && (
          <button className="btn btn-primary">
            <Plus size={16} />
            <span>Create Requirement</span>
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <ClipboardList size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Demand vs. Availability Planning</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Compare requested equipment against available fleet units. AI-powered ranking is advisory and grounded in backend business rules.
        </p>
        <span className="status-badge AWAITING_DEPLOYMENT">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
