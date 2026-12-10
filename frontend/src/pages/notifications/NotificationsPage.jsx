import React, { useState, useEffect } from 'react';
import { notificationsApi } from '../../api/notifications.api';
import { Bell, CheckCircle2, Clock } from 'lucide-react';

export function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(null);
    notificationsApi.getNotifications().then((res) => {
      if (isMounted) {
        setNotifications(res.data?.data || []);
        setLoading(false);
      }
    }).catch((err) => {
      if (isMounted) {
        setError(err.response?.data?.error?.message || err.message || 'Notifications endpoint is currently unavailable.');
        setLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Notifications & Maintenance Alerts</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            250-hour preventive maintenance notifications, prolonged idle warnings, and workflow updates
          </p>
        </div>
        <button className="btn btn-secondary btn-sm">
          <CheckCircle2 size={14} />
          <span>Mark All as Read</span>
        </button>
      </div>

      {error ? (
        <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-status-repair-text)', backgroundColor: 'var(--color-status-repair-bg)' }}>
          <h3 style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Notifications Service Unavailable</h3>
          <p style={{ fontSize: '0.875rem' }}>{error}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {loading ? (
            <div>Loading alerts...</div>
          ) : notifications.length === 0 ? (
            <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              No notifications found.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className="card"
                style={{
                  borderLeft: `4px solid ${
                    n.severity === 'HIGH'
                      ? 'var(--color-priority-urgent)'
                      : n.severity === 'MEDIUM'
                      ? 'var(--color-priority-high)'
                      : 'var(--color-priority-normal)'
                  }`,
                  backgroundColor: n.status === 'UNREAD' ? 'var(--color-surface)' : 'var(--color-surface-hover)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.375rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Bell size={16} style={{ color: n.severity === 'HIGH' ? 'var(--color-priority-urgent)' : 'var(--color-primary)' }} />
                    <h3 style={{ fontSize: '0.9375rem', fontWeight: 600 }}>{n.title}</h3>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginBottom: '0.75rem' }}>
                  {n.message}
                </p>
                {n.suggestedAction && (
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-primary)' }}>
                    Action: {n.suggestedAction}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
