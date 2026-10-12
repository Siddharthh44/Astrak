import React from 'react';
import { useAuth } from '../../auth/useAuth';
import { ROLE_LABELS, ROLE_DESCRIPTIONS } from '../../utils/constants';
import { User, Shield, Key } from 'lucide-react';

export function ProfilePage() {
  const { user, role, permissions } = useAuth();

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>User Profile & Session Information</h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          Authenticated identity, role permissions, and active scope assignments
        </p>
      </div>

      <div className="grid-cols-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Account Details</h2>
            <span className="status-badge AVAILABLE">{user?.status || 'ACTIVE'}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.875rem' }}>
            <div>
              <span style={{ color: 'var(--color-text-muted)' }}>Full Name:</span>
              <div style={{ fontWeight: 600 }}>{user?.fullName}</div>
            </div>
            <div>
              <span style={{ color: 'var(--color-text-muted)' }}>Work Email:</span>
              <div style={{ fontWeight: 600 }}>{user?.email}</div>
            </div>
            <div>
              <span style={{ color: 'var(--color-text-muted)' }}>Canonical Role:</span>
              <div style={{ fontWeight: 600, color: 'var(--color-primary)' }}>
                {ROLE_LABELS[role]} ({role})
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                {ROLE_DESCRIPTIONS[role]}
              </div>
            </div>
            <div>
              <span style={{ color: 'var(--color-text-muted)' }}>Authentication Protocol:</span>
              <div style={{ fontWeight: 500 }}>Server-Side Session Cookie (HttpOnly, Secure, SameSite=Lax) + CSRF Header</div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Effective Permission Capabilities</h2>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
              {permissions?.length} Capabilities
            </span>
          </div>
          <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
            {permissions?.map((p) => (
              <span
                key={p}
                style={{
                  fontSize: '0.75rem',
                  fontFamily: 'monospace',
                  padding: '0.25rem 0.5rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--color-surface-hover)',
                  border: '1px solid var(--color-border)',
                }}
              >
                {p}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
