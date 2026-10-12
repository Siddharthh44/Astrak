import React from 'react';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function MovementListPage() {
  const { hasPermission } = useAuth();

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Equipment Movement & Relocation History</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Append-only chronological tracking: Requested → Approved → In Transit → Received
          </p>
        </div>
        {hasPermission(PERMISSIONS.MOVEMENTS_REQUEST) && (
          <button className="btn btn-primary">
            <Plus size={16} />
            <span>Request Movement</span>
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <ArrowLeftRight size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Movement & Relocation Registry</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '500px', margin: '0.5rem auto 1.5rem' }}>
          Chronological record capturing origin and destination LocationRefs, dispatch confirmations, and destination receipt checks.
        </p>
        <span className="status-badge IN_TRANSPORT">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
