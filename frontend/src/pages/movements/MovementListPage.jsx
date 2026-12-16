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
import { useSearchParams } from 'react-router-dom';
import { SearchCombobox, equipmentOptionLabel, useDebouncedSearch } from '../../components/ui/SearchCombobox';

export function MovementListPage() {
  const { hasPermission, user } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('movementId');
  const [equipment, setEquipment] = useState(null);
  const [project, setProject] = useState(null);
  const [site, setSite] = useState(null);
  const [why, setWhy] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebouncedSearch(search);

  const rows = useQuery({
    queryKey: ['movements', page, statusFilter, q, linkedId],
    queryFn: ({ signal }) => apiClient.get(linkedId ? `/movements/${encodeURIComponent(linkedId)}` : '/movements', {
      signal,
      params: linkedId ? undefined : { page, pageSize: 25, status: statusFilter || undefined, q: q || undefined },
    }),
    enabled: !!linkedId || q === search.trim(),
  });
  const clearLink = () => setParams(current => {
    const next = new URLSearchParams(current);
    next.delete('movementId');
    return next;
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['movements'] });
    qc.invalidateQueries({ queryKey: ['equipment'] });
  };

  const create = useMutation({
    mutationFn: () =>
      apiClient.post('/movements', {
        equipmentId: equipment.id,
        from: {
          kind: equipment.currentSiteId ? 'SITE' : 'POOL',
          projectId: equipment.currentProjectId || null,
          siteId: equipment.currentSiteId || null,
          label: null,
        },
        to: {
          kind: site ? 'SITE' : 'POOL',
          projectId: project?.id || null,
          siteId: site?.id || null,
          label: null,
        },
        reason: why,
      }),
    onSuccess: () => {
      setWhy('');
      setEquipment(null);
      setProject(null);
      setSite(null);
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
    const names = [loc.projectName, loc.siteName].filter(Boolean);
    if (loc.label) names.push(loc.label);
    if (names.length) return names.join(' / ');
    return loc.projectId ? loc.projectId.slice(0, 8) : (loc.kind || 'POOL').toLowerCase().replaceAll('_', ' ');
  };

  const data = rows.data?.data?.data;
  const items = linkedId ? (data ? [data] : []) : data || [];
  const meta = rows.data?.data?.meta;

  const columns = [
    {
      key: 'equipmentId',
      label: 'Equipment',
      render: (r) => {
        const eq = r.equipment;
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
          hasPermission('movements.request') && hasPermission('equipment.read') && (
            <button className="btn btn-primary" onClick={() => { create.reset(); setShowCreate(true); }}>
              <Plus size={16} /> Request Movement
            </button>
          )
        }
      />

      <div className="filter-bar">
        {linkedId ? <button type="button" className="btn btn-secondary btn-sm" onClick={clearLink}>Show all movements</button> : <>
        <label className="filter-field">Search movement logs
          <input type="search" value={search} maxLength={200} placeholder="Equipment, origin, destination or status"
            onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </label>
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
        </>}
      </div>

      {action.error && (
        <p role="alert" style={{ color: 'var(--color-danger)', marginBottom: '0.75rem' }}>
          {action.error?.response?.status === 409
            ? 'The movement changed or conflicts with another operation. Refresh and review before retrying.'
            : action.error?.response?.data?.error?.message || 'Movement action failed.'}
        </p>
      )}

      <DataTable
        columns={columns}
        rows={items}
        loading={rows.isLoading || (!linkedId && q !== search.trim())}
        error={rows.error ? 'Movements unavailable.' : null}
        onRetry={() => rows.refetch()}
        emptyTitle="No movement logs found"
        emptyDescription={q || statusFilter ? "Change the search or status to see more movements." : "Equipment dispatches, transfers, and releases will appear here."}
        page={linkedId ? undefined : page}
        totalPages={meta?.totalPages || 1}
        total={meta?.total}
        onPageChange={setPage}
      />

      <Drawer
        open={showCreate}
        onClose={() => { if (!create.isPending) setShowCreate(false); }}
        title="Request Independent Movement"
        subtitle="Allocation-linked movements are controlled from the Allocations workspace."
      >
        <form
          id="create-movement-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (equipment && !create.isPending) create.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          {create.error && <p className="form-error" role="alert">{create.error.response?.data?.error?.details?.map(item => item.message).join(' ') || create.error.response?.data?.error?.message || 'Movement request failed.'}</p>}
          <SearchCombobox label="Equipment" endpoint="/movements/equipment-options" selected={equipment} onSelect={setEquipment}
            format={equipmentOptionLabel} required placeholder="Select equipment" disabled={create.isPending} />
          {equipment && <p><strong>Current location</strong> {formatLoc({ kind: 'POOL', ...equipment, projectId: equipment.currentProjectId })}</p>}
          <SearchCombobox label="Destination project" endpoint="/projects" params={{ pageSize: 20, sort: 'name', order: 'asc' }}
            selected={project} onSelect={(next) => { setProject(next); setSite(null); }}
            placeholder="Pool without project" clearLabel="Pool without project"
            disabled={create.isPending || !hasPermission('projects.read')} />
          <SearchCombobox key={project?.id || 'pool'} label="Destination site" endpoint="/sites"
            params={{ projectId: project?.id, pageSize: 20, sort: 'name', order: 'asc' }}
            selected={site} onSelect={setSite} placeholder={project ? 'Project pool' : 'Select a project first'} clearLabel="Project pool"
            disabled={create.isPending || !project || !hasPermission('sites.read')} />

          <label className="filter-field">
            Reason *
            <input required maxLength={4000} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Operational transfer reason" />
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={create.isPending || !equipment}>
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
