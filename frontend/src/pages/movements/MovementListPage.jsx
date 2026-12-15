import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Drawer } from '../../components/ui/Drawer';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Plus, ArrowRight } from 'lucide-react';

export function MovementListPage() {
  const { hasPermission, user } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [equipmentId, setEquipmentId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [why, setWhy] = useState('');

  const rows = useQuery({
    queryKey: ['movements', page, statusFilter],
    queryFn: () => apiClient.get('/movements', { params: { page, pageSize: 25, ...(statusFilter ? { status: statusFilter } : {}) } }),
  });
  const equipment = useQuery({
    queryKey: ['movement-equipment'],
    queryFn: () => apiClient.get('/equipment', { params: { pageSize: 100 } }),
    enabled: hasPermission('equipment.read'),
  });
  const projects = useQuery({
    queryKey: ['movement-projects'],
    queryFn: () => apiClient.get('/projects', { params: { pageSize: 100 } }),
    enabled: hasPermission('projects.read'),
  });
  const sites = useQuery({
    queryKey: ['movement-sites', projectId],
    queryFn: () => apiClient.get('/sites', { params: { pageSize: 100, projectId } }),
    enabled: !!projectId && hasPermission('sites.read'),
  });

  const list = (q) => q.data?.data?.data || [];
  const eqMap = Object.fromEntries(list(equipment).map((e) => [e.id, e]));
  const projMap = Object.fromEntries(list(projects).map((p) => [p.id, p]));
  const selected = eqMap[equipmentId];

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['movements'] });
    qc.invalidateQueries({ queryKey: ['equipment'] });
  };

  const create = useMutation({
    mutationFn: () =>
      apiClient.post('/movements', {
        equipmentId,
        from: {
          kind: selected.currentSiteId ? 'SITE' : 'POOL',
          projectId: selected.currentProjectId || null,
          siteId: selected.currentSiteId || null,
          label: null,
        },
        to: {
          kind: siteId ? 'SITE' : 'POOL',
          projectId: projectId || null,
          siteId: siteId || null,
          label: null,
        },
        reason: why,
      }),
    onSuccess: () => {
      setWhy('');
      setEquipmentId('');
      setProjectId('');
      setSiteId('');
      setShowCreate(false);
    },
  });

  const action = useMutation({
    mutationFn: ({ row, act, reasonText }) =>
      apiClient.post(`/movements/${row.id}/${act}`, {
        expectedVersion: row.version,
        ...(act === 'cancel' ? { reason: reasonText } : {}),
      }),
    onSuccess: () => {
      setCancelTarget(null);
      setCancelReason('');
    },
    onError: (error) => { if (error.response?.status === 409) refresh(); },
  });

  const formatLoc = (loc) => {
    if (!loc) return 'Pool';
    if (loc.projectName || loc.siteName) return [loc.projectName, loc.siteName].filter(Boolean).join(' / ');
    const pName = loc.projectId ? projMap[loc.projectId]?.name || loc.projectId.slice(0, 8) : 'Pool';
    return loc.siteId ? `${pName} / ${loc.siteId.slice(0, 8)}` : pName;
  };

  const items = list(rows);
  const meta = rows.data?.data?.meta;

  const columns = [
    {
      key: 'equipmentId',
      label: 'Equipment',
      render: (r) => {
        const eq = eqMap[r.equipmentId];
        return eq ? (
          <div>
            <strong>{eq.equipmentCode}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>{eq.name}</div>
          </div>
        ) : (
          <span>{r.equipmentId?.slice(0, 8)}</span>
        );
      },
    },
    {
      key: 'route',
      label: 'Origin → Destination',
      render: (r) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <span>{formatLoc(r.from || r.fromLocation)}</span>
          <ArrowRight size={13} style={{ color: 'var(--color-text-muted)' }} />
          <strong>{formatLoc(r.to || r.toLocation)}</strong>
        </span>
      ),
    },
    {
      key: 'reason',
      label: 'Reason / Notes',
      render: (r) => (
        <div style={{ maxWidth: '280px' }}>
          <div>{r.reason}</div>
          {r.allocationId && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
              Linked Allocation: {r.allocationId.slice(0, 8)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'movementAt',
      label: 'Timestamp',
      render: (r) => (r.movementAt || r.createdAt ? new Date(r.movementAt || r.createdAt).toLocaleString() : '—'),
    },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => {
        if (r.allocationId) return <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Managed in Allocations</span>;
        return (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {r.status === 'REQUESTED' && hasPermission('movements.approve') && (
              <button className="btn btn-primary btn-sm" disabled={action.isPending} onClick={() => action.mutate({ row: r, act: 'approve' })}>
                Approve
              </button>
            )}
            {r.status === 'APPROVED' && hasPermission('movements.dispatch') && (
              <button className="btn btn-primary btn-sm" disabled={action.isPending} onClick={() => action.mutate({ row: r, act: 'dispatch' })}>
                Dispatch
              </button>
            )}
            {r.status === 'IN_TRANSIT' && hasPermission('movements.receive') && (
              <button className="btn btn-primary btn-sm" disabled={action.isPending} onClick={() => action.mutate({ row: r, act: 'receive' })}>
                Receive
              </button>
            )}
            {r.status === 'REQUESTED' &&
              hasPermission('movements.request') &&
              (r.requestedById === user?.id || hasPermission('movements.approve')) && (
                <button className="btn btn-secondary btn-sm" onClick={() => setCancelTarget(r)}>
                  Cancel
                </button>
              )}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Movement Logs"
        description="Track equipment dispatches, site transfers, deployments, and releases across projects."
        actions={
          hasPermission('movements.request') && (
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Request Movement
            </button>
          )
        }
      />

      <div className="filter-bar">
        <label className="filter-field">
          Status
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            {['REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      {(create.error || action.error) && (
        <p role="alert" style={{ color: 'var(--color-danger)', marginBottom: '0.75rem' }}>
          {(create.error || action.error)?.response?.status === 409
            ? 'The movement changed or conflicts with another operation. Refresh and review before retrying.'
            : (create.error || action.error)?.response?.data?.error?.message || 'Movement action failed.'}
        </p>
      )}

      <DataTable
        columns={columns}
        rows={items}
        loading={rows.isLoading}
        error={rows.error ? 'Movements unavailable.' : null}
        onRetry={() => rows.refetch()}
        emptyTitle="No movement logs found"
        emptyDescription="Equipment dispatches, transfers, and releases will appear here."
        page={page}
        totalPages={meta?.totalPages || 1}
        total={meta?.total}
        onPageChange={setPage}
      />

      <Drawer
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Request Independent Movement"
        subtitle="Allocation-linked movements are controlled from the Allocations workspace."
      >
        <form
          id="create-movement-form"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          <label className="filter-field">
            Equipment *
            <select required value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
              <option value="">Select equipment</option>
              {list(equipment).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.equipmentCode} — {e.name}
                </option>
              ))}
            </select>
          </label>

          {selected && (
            <div style={{ padding: '0.75rem', background: 'var(--color-surface-raised)', borderRadius: '8px', fontSize: '0.85rem' }}>
              <strong>Current Location:</strong>{' '}
              {selected.currentProjectId ? projMap[selected.currentProjectId]?.name || selected.currentProjectId : 'Equipment Pool'}
            </div>
          )}

          <label className="filter-field">
            Destination Project
            <select
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setSiteId('');
              }}
            >
              <option value="">Pool without project</option>
              {list(projects).map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            Destination Site
            <select value={siteId} onChange={(e) => setSiteId(e.target.value)} disabled={!projectId}>
              <option value="">Project pool</option>
              {list(sites).map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            Reason *
            <input required value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Operational transfer reason" />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={create.isPending || !selected}>
              {create.isPending ? 'Submitting…' : 'Request Movement'}
            </button>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={!!cancelTarget}
        onClose={() => {
          setCancelTarget(null);
          setCancelReason('');
        }}
        onConfirm={() => action.mutate({ row: cancelTarget, act: 'cancel', reasonText: cancelReason })}
        title="Cancel Movement Request"
        description="Provide a reason for cancelling this movement request."
        confirmLabel="Cancel Movement"
        tone="danger"
        loading={action.isPending}
      >
        <label className="filter-field">
          Cancellation Reason *
          <input required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Reason for cancellation" />
        </label>
      </ConfirmDialog>
    </div>
  );
}
