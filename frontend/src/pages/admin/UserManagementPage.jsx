import React, { useState } from 'react';
import { mockUsers } from '../../mocks/users.mock';
import { ROLE_LABELS } from '../../utils/constants';
import { Users, UserPlus } from 'lucide-react';

export function UserManagementPage() {
  const [users] = useState(mockUsers);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>User & Access Administration</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Account statuses, canonical roles, project/site assignments, and least-privilege permissions
          </p>
        </div>
        <button className="btn btn-primary">
          <UserPlus size={16} />
          <span>Invite New User</span>
        </button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Full Name</th>
              <th>Work Email</th>
              <th>Canonical Role</th>
              <th>Account Status</th>
              <th>Scope Assignments</th>
              <th>Last Login</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <span style={{ fontWeight: 600 }}>{u.fullName}</span>
                </td>
                <td>{u.email}</td>
                <td>
                  <span className="status-badge ALLOCATED">{ROLE_LABELS[u.role] || u.role}</span>
                </td>
                <td>
                  <span className="status-badge AVAILABLE">{u.status}</span>
                </td>
                <td>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    {u.projectIds?.length ? `${u.projectIds.length} Project(s)` : 'Organization-Wide / Pool'}
                  </span>
                </td>
                <td style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                  {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
