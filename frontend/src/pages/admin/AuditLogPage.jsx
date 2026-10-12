import React from 'react';
import { ShieldCheck } from 'lucide-react';

export function AuditLogPage() {
  const sampleAuditEvents = [
    {
      id: 'aud-1',
      occurredAt: '2026-10-11T09:15:00Z',
      actorType: 'USER',
      actor: 'Rajesh Sharma (ADMINISTRATOR)',
      action: 'users.login',
      resourceType: 'SESSION',
      resourceId: 'sess_9921',
      outcome: 'SUCCESS',
    },
    {
      id: 'aud-2',
      occurredAt: '2026-10-11T08:00:00Z',
      actorType: 'SYSTEM',
      actor: 'Background Worker',
      action: 'maintenance.alert_threshold_exceeded',
      resourceType: 'EQUIPMENT',
      resourceId: 'eq-003-piling',
      outcome: 'ALERT_ENQUEUED',
    },
    {
      id: 'aud-3',
      occurredAt: '2026-10-10T14:30:00Z',
      actorType: 'USER',
      actor: 'Arun Nair (MAINTENANCE_ENGINEER)',
      action: 'readings.verify',
      resourceType: 'HOUR_READING',
      resourceId: 'rdg-1485',
      outcome: 'VERIFIED',
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Immutable System Audit Log</h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          Chronological audit trail of privileged operations, approvals, security events, and threshold alerts
        </p>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Timestamp (UTC)</th>
              <th>Actor</th>
              <th>Action / Event</th>
              <th>Resource Type</th>
              <th>Resource ID</th>
              <th>Outcome</th>
            </tr>
          </thead>
          <tbody>
            {sampleAuditEvents.map((evt) => (
              <tr key={evt.id}>
                <td style={{ fontSize: '0.75rem', fontFamily: 'monospace' }}>{evt.occurredAt}</td>
                <td>
                  <span style={{ fontWeight: 600 }}>{evt.actor}</span>
                </td>
                <td>
                  <code>{evt.action}</code>
                </td>
                <td>{evt.resourceType}</td>
                <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{evt.resourceId}</td>
                <td>
                  <span className="status-badge AVAILABLE">{evt.outcome}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
