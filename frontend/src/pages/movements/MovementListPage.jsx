import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { useScopedOptions } from '../../api/scoped-options';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { Combobox } from '../../components/ui/Combobox';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Plus, ArrowRight, Search } from 'lucide-react';

const MOVABLE_STATUSES = ['AVAILABLE', 'IDLE'];

export function MovementListPage() {
  const { hasPermission, user } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [equipmentId, setEquipmentId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [why, setWhy] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const rows = useQuery({
    queryKey: ['movements', page, statusFilter, debouncedSearch],
    queryFn: () => apiClient.get('/movements', {
      params: {
        page,
        pageSize: 10,
        q: debouncedSearch || undefined,
        ...(statusFilter ? { status: statusFilter } : {}),
      },
    }),
  });
  const equipment = useScopedOptions('scoped-equipment', hasPermission('equipment.read'));
  const projects = useScopedOptions('scoped-projects', hasPermission('projects.read'));
  const sites = useScopedOptions('scoped-sites', !!projectId && hasPermission('sites.read'), { projectId });

  const equipmentRows = equipment.data || [];
  const eqMap = Object.fromEntries(equipmentRows.map((e) => [e.id, e]));
  const projMap = Object.fromEntries((projects.data || []).map((p) => [p.id, p]));
  const selected = eqMap[equipmentId];

  const eligibleEquipment = equipmentRows.filter((e) => MOVABLE_STATUSES.includes(e.currentStatus));
  const equipmentOptions = eligibleEquipment.map((e) => ({
    value: e.id,
    label: `${e.equipmentCode} — ${e.name}`,
  }));
  const projectOptions = [
    { value: '', label: 'Pool without project' },
    ...(projects.data || []).map((p) => ({ value: p.id, label: p.name, hint: p.code })),
  ];
  const siteOptions = [
    { value: '', label: 'Project pool' },
    ...(sites.data || []).map((s) => ({ value: s.id, label: s.name, hint: s.code })),
  ];

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['movements'] });
    qc.invalidateQueries({ queryKey: ['equipment'] });
    qc.invalidateQueries({ queryKey: ['scoped-equipment'] });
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
      refresh();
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

  const items = rows.data?.data?.data || [];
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
        <label className="filter-field" style={{ flex: '1 1 280px' }}>
          Search
          <span style={{ position: 'relative', display: 'block' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '0.6rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--color-text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Equipment code, name, project, site, or reference…"
              style={{ width: '100%', paddingLeft: '1.9rem' }}
            />
          </span>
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

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Request Independent Movement"
        subtitle="Allocation-linked movements are controlled from the Allocations workspace."
        maxWidth="560px"
        busy={create.isPending}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)} disabled={create.isPending}>
              Cancel
            </button>
            <button type="submit" form="create-movement-form" className="btn btn-primary" disabled={create.isPending || !selected || !eligibleEquipment.some((e) => e.id === equipmentId)}>
              {create.isPending ? 'Submitting…' : 'Request Movement'}
            </button>
          </>
        }
      >
        <form
          id="create-movement-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected && eligibleEquipment.some((e) => e.id === equipmentId) && why.trim()) create.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          <label className="filter-field">
            Equipment *
            <Combobox
              value={equipmentId}
              onChange={setEquipmentId}
              options={equipmentOptions}
              placeholder={equipment.isLoading ? 'Loading equipment…' : 'Select equipment'}
              searchPlaceholder="Search name or code…"
              emptyText="No eligible equipment found."
              loading={equipment.isLoading}
            />
          </label>
          {equipment.error && (
            <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.8rem', margin: 0 }}>
              Unable to load equipment options.
            </p>
          )}

          {selected && (
            <div style={{ padding: '0.75rem', background: 'var(--color-surface-raised)', borderRadius: '8px', fontSize: '0.85rem' }}>
              <strong>Current Location:</strong>{' '}
              {selected.currentProjectId ? projMap[selected.currentProjectId]?.name || selected.currentProjectId : 'Equipment Pool'}
            </div>
          )}

          <label className="filter-field">
            Destination Project
            <Combobox
              value={projectId}
              onChange={(value) => {
                setProjectId(value);
                setSiteId('');
              }}
              options={projectOptions}
              placeholder="Pool without project"
              searchPlaceholder="Search project name or code…"
              emptyText="No projects found."
              loading={projects.isLoading}
            />
          </label>
          {projects.error && (
            <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.8rem', margin: 0 }}>
              Unable to load project options.
            </p>
          )}

          <label className="filter-field">
            Destination Site
            <Combobox
              value={siteId}
              onChange={setSiteId}
              options={siteOptions}
              placeholder={projectId ? 'Project pool' : 'Select a project first'}
              searchPlaceholder="Search site name or code…"
              emptyText="No sites found."
              loading={sites.isLoading}
              disabled={!projectId}
            />
          </label>
          {sites.error && (
            <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.8rem', margin: 0 }}>
              Unable to load site options.
            </p>
          )}

          <label className="filter-field">
            Reason *
            <input required value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Operational transfer reason" />
          </label>
        </form>
      </Modal>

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
