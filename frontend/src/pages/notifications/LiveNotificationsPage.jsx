import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink } from 'react-router-dom';
import { notificationsApi } from '../../api/notifications.api';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState } from '../../components/ui/StateBoxes';
import { Bell, CheckCheck, ExternalLink, Wrench, CalendarCheck, Truck, ClipboardList } from 'lucide-react';

function resourceIcon(type) {
  if (type === 'WORK_ORDER' || type === 'EQUIPMENT') return Wrench;
  if (type === 'ALLOCATION') return CalendarCheck;
  if (type === 'MOVEMENT') return Truck;
  if (type === 'REQUIREMENT') return ClipboardList;
  return Bell;
}

export function LiveNotificationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');

  const list = useQuery({
    queryKey: ['notifications', 'list', page, status, category],
    queryFn: () => notificationsApi.getNotifications({ page, pageSize: 20, ...(status ? { status } : {}), ...(category ? { category } : {}) }),
    refetchInterval: 60_000,
  });


  const mutation = useMutation({
    mutationFn: (id) => (id ? notificationsApi.markRead(id) : notificationsApi.markAllRead()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const items = list.data?.data?.data || [];
  const meta = list.data?.data?.meta;

  const destination = (n) =>
    n.resourceType?.toUpperCase() === 'ALLOCATION'
      ? `/allocations?allocationId=${encodeURIComponent(n.resourceId)}`
      : n.resourceType?.toUpperCase() === 'WORK_ORDER'
        ? `/maintenance?workOrderId=${encodeURIComponent(n.resourceId)}`
        : n.resourceType?.toUpperCase() === 'EQUIPMENT'
          ? `/equipment?equipmentId=${encodeURIComponent(n.resourceId)}`
          : n.resourceType?.toUpperCase() === 'REQUIREMENT'
            ? `/requirements?requirementId=${encodeURIComponent(n.resourceId)}`
            : null;

  return (
    <div>
      <PageHeader
        title="Notification Centre"
        description="Operational alerts for requirements, allocations, movements, and preventive maintenance."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(null)}
          >
            <CheckCheck size={16} /> Mark All as Read
          </button>
        }
      />

      <Tabs
        active={status}
        onChange={(val) => {
          setStatus(val);
          setPage(1);
        }}
        tabs={[
          { value: '', label: 'All Notifications' },
          { value: 'UNREAD', label: 'Unread' },
          { value: 'READ', label: 'Read' },
        ]}
      />

      <Tabs
        active={category}
        onChange={(val) => { setCategory(val); setPage(1); }}
        tabs={[
          { value: '', label: 'All Types' },
          { value: 'MAINTENANCE', label: 'Maintenance' },
          { value: 'OVERDUE_MAINTENANCE', label: 'Overdue Maintenance' },
          { value: 'ALLOCATION', label: 'Allocations' },
          { value: 'REQUIREMENT', label: 'Requirements' },
        ]}
      />

      {mutation.error && (
        <p role="alert" style={{ color: 'var(--color-danger)', marginBottom: '0.75rem' }}>
          {mutation.error.response?.data?.error?.message || 'Unable to update notification.'}
        </p>
      )}

      {list.isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="card" style={{ padding: '1rem' }}>
              <div className="skeleton-line" style={{ width: '40%', height: '16px', marginBottom: '0.5rem' }} />
              <div className="skeleton-line" style={{ width: '75%', height: '14px' }} />
            </div>
          ))}
        </div>
      ) : list.error ? (
        <ErrorState message="Unable to load notifications. Please try again." onRetry={() => list.refetch()} />
      ) : !items.length ? (
        <EmptyState
          icon={Bell}
          title={status === 'UNREAD' ? 'No unread notifications' : category === 'OVERDUE_MAINTENANCE' ? 'No overdue maintenance alerts' : 'No notifications found'}
          description={category ? 'There are no notifications for this category in your authorized scope.' : 'You are up to date on all operational events.'}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {items.map((n) => {
            const Icon = resourceIcon(n.resourceType);
            const dest = destination(n);
            const isUnread = n.status === 'UNREAD';
            const isOverdue = n.kind?.includes('OVERDUE');
            const isComplete = n.kind?.includes('COMPLETED') || n.kind?.includes('SUCCEEDED');
            const borderColor = isOverdue ? '#dc2626' : n.kind?.startsWith('MAINTENANCE_') ? '#d97706' : isComplete ? '#16a34a' : isUnread ? 'var(--color-primary)' : 'var(--color-border)';
            return (
              <article
                key={n.id}
                className="card"
                style={{
                  padding: '1rem 1.25rem',
                  borderLeft: `4px solid ${borderColor}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', gap: '0.875rem', alignItems: 'flex-start', flex: 1 }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      background: isOverdue ? '#fef2f2' : n.kind?.startsWith('MAINTENANCE_') ? '#fffbeb' : isComplete ? '#f0fdf4' : isUnread ? 'var(--color-primary-light)' : 'var(--color-surface-raised)',
                      color: isOverdue ? '#dc2626' : n.kind?.startsWith('MAINTENANCE_') ? '#b45309' : isComplete ? '#16a34a' : isUnread ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={18} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {dest ? <NavLink to={dest} style={{ fontSize: '0.95rem', fontWeight: 700 }}>{n.title}</NavLink> : <strong style={{ fontSize: '0.95rem' }}>{n.title}</strong>}
                      <StatusBadge status={n.status} />
                      {n.severity && n.severity !== 'LOW' && <StatusBadge status={n.severity} />}
                    </div>
                    <p style={{ margin: '0.35rem 0', fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>{n.message}</p>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }} title={new Date(n.createdAt).toISOString()}>
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {isUnread && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate(n.id)}
                    >
                      Mark as read
                    </button>
                  )}
                  {dest && (
                    <NavLink to={dest} className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                      View <ExternalLink size={13} />
                    </NavLink>
                  )}
                </div>
              </article>
            );
          })}

          {meta && meta.totalPages > 1 && (
            <div className="table-pagination" style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}>
              <span>
                Page <strong>{page}</strong> of <strong>{Math.max(meta.totalPages || 0, 1)}</strong>
              </span>
              <div className="table-pagination-controls">
                <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <button className="btn btn-secondary btn-sm" disabled={page >= (meta.totalPages || 1)} onClick={() => setPage(page + 1)}>
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
