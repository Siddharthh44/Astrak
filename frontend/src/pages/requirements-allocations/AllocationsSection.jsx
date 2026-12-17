import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { useScopedOptions } from '../../api/scoped-options';
import { useSearchParams } from 'react-router-dom';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { Combobox } from '../../components/ui/Combobox';
import { Search } from 'lucide-react';

const ALL_STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED', 'RELEASED', 'REJECTED', 'CANCELLED'];
const errorMessage = (error, fallback = 'The request could not be completed.') =>
  error?.response?.status === 409
    ? 'Allocation changed or conflicts with current availability. Refresh and review before retrying.'
    : error?.message?.startsWith('Draft ') ? error.message : error?.response?.data?.error?.message || error?.message || fallback;

const emptyForm = (overrides = {}) => ({
  equipmentId: '', projectId: '', siteId: '', plannedDeploymentDate: '', expectedReleaseDate: '', reason: '', ...overrides,
});

export function AllocationsSection({ active, formOpen, setFormOpen }) {
  const { role, user, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const selectedId = searchParams.get('allocationId');
  const requirementId = searchParams.get('requirementId');
  const canRead = hasPermission('allocations.read');
  const canRequest = role === 'PROJECT_MANAGER' && hasPermission('allocations.request');
  const optionsEnabled = active && (canRead || canRequest);

  const [form, setForm] = useState(() => emptyForm({ equipmentId: searchParams.get('equipmentId') || '' }));
  const [reasons, setReasons] = useState({});
  const [message, setMessage] = useState('');
  const [filters, setFilters] = useState({
    status: searchParams.get('status') || '',
    projectId: searchParams.get('projectId') || '',
    siteId: searchParams.get('siteId') || '',
    equipmentId: searchParams.get('equipmentId') || '',
    q: '',
  });
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [siteChoices, setSiteChoices] = useState({});

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => ({ ...current, q: searchText.trim() }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const rows = useQuery({
    queryKey: ['allocations', filters, page],
    queryFn: () => apiClient.get('/allocations', { params: { page, pageSize: 10, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) } }),
    enabled: active && canRead,
  });
  const selected = useQuery({
    queryKey: ['allocations', 'detail', selectedId],
    queryFn: () => apiClient.get(`/allocations/${encodeURIComponent(selectedId)}`),
    enabled: !!selectedId && active && canRead,
  });
  const requirement = useQuery({
    queryKey: ['requirement-link', requirementId],
    queryFn: () => apiClient.get(`/requirements/${encodeURIComponent(requirementId)}`),
    enabled: !!requirementId && active,
  });
  const projects = useScopedOptions('scoped-projects', optionsEnabled);
  const equipment = useScopedOptions('scoped-equipment', optionsEnabled);
  const formSites = useScopedOptions('scoped-sites', optionsEnabled && canRequest && !!form.projectId, { projectId: form.projectId });
  const allSites = useScopedOptions('scoped-sites', optionsEnabled);

  useEffect(() => {
    const r = requirement.data?.data?.data;
    if (r) setForm((f) => ({ ...f, projectId: r.projectId, siteId: r.siteId || '', plannedDeploymentDate: r.requiredFrom, expectedReleaseDate: r.requiredThrough || '' }));
  }, [requirement.data]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['allocations'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const send = useMutation({
    mutationFn: async () => {
      const response = await apiClient.post('/allocations', {
        ...form,
        requirementId: requirementId || null,
        siteId: form.siteId || null,
        expectedReleaseDate: form.expectedReleaseDate || null,
        responsibleUserIds: [user.id],
      });
      const draft = response.data.data;
      try {
        await apiClient.post(`/allocations/${draft.id}/submit`, { expectedVersion: draft.version });
        return { submitted: true };
      } catch (error) {
        return { submitted: false, draft, error };
      }
    },
    onSuccess: ({ submitted, draft, error }) => {
      setForm(emptyForm());
      setFormOpen(false);
      if (submitted) {
        setMessage('Request submitted.');
      } else {
        setFilters((current) => ({ ...current, status: 'DRAFT', projectId: draft.projectId, siteId: '', equipmentId: '' }));
        setSearchText(draft.reason);
        setPage(1);
        setMessage(`Draft saved. Use Submit draft to retry submission. ${error.response?.data?.error?.message || ''}`.trim());
      }
      refresh();
    },
    onError: (error) => setMessage(errorMessage(error, 'The allocation request could not be saved.')),
  });

  const decide = useMutation({
    mutationFn: ({ row, decision }) => apiClient.post(`/allocations/${row.id}/review`, { decision, reason: reasons[row.id].trim(), expectedVersion: row.version }),
    onSuccess: () => { setMessage('Decision saved.'); refresh(); },
    onError: (e) => { setMessage(errorMessage(e)); refresh(); },
  });
  const submitDraft = useMutation({
    mutationFn: (row) => apiClient.post(`/allocations/${row.id}/submit`, { expectedVersion: row.version }),
    onSuccess: () => { setMessage('Draft submitted.'); refresh(); },
    onError: (e) => { setMessage(errorMessage(e)); refresh(); },
  });
  const editDraft = useMutation({
    mutationFn: (row) => apiClient.patch(`/allocations/${row.id}/draft`, { reason: reasons[row.id].trim() }),
    onSuccess: () => { setMessage('Draft updated.'); refresh(); },
    onError: (e) => { setMessage(errorMessage(e)); refresh(); },
  });
  const act = useMutation({
    mutationFn: ({ row, action }) => {
      const reason = reasons[row.id]?.trim();
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const body = action === 'schedule'
        ? { allocationDate: today, plannedDeploymentDate: row.plannedDeploymentDate, expectedReleaseDate: row.expectedReleaseDate }
        : action === 'deploy'
          ? { siteId: siteChoices[row.id] || row.siteId }
          : action === 'release'
            ? { releasedAt: new Date().toISOString(), location: { kind: 'POOL', projectId: null, siteId: null, label: 'Equipment pool' }, reason, expectedVersion: row.version }
            : action === 'request-release' || action === 'cancel'
              ? { reason }
              : {};
      return apiClient.post(`/allocations/${row.id}/${action}`, body);
    },
    onSuccess: () => { setMessage('Allocation updated.'); refresh(); },
    onError: (e) => { setMessage(errorMessage(e)); refresh(); },
  });

  const field = (key, value) => setForm((f) => ({ ...f, [key]: value, ...(key === 'projectId' ? { siteId: '' } : {}) }));

  const list = rows.data?.data?.data || [];
  const meta = rows.data?.data?.meta;
  const equipmentRows = equipment.data || [];
  const projectRows = projects.data || [];
  const siteRows = allSites.data || [];
  const formSiteRows = formSites.data || [];

  const equipmentOptions = [
    { value: '', label: 'All equipment' },
    ...equipmentRows.map((e) => ({ value: e.id, label: `${e.equipmentCode} — ${e.name}`, hint: e.currentStatus })),
  ];
  const filterProjectOptions = [
    { value: '', label: 'All projects' },
    ...projectRows.map((p) => ({ value: p.id, label: p.name })),
  ];
  const filterSiteOptions = [
    { value: '', label: 'All sites' },
    ...siteRows.map((s) => ({ value: s.id, label: s.name })),
  ];
  const statusOptions = [
    { value: '', label: 'All statuses' },
    { value: 'PENDING_REVIEW', label: 'Pending review' },
    ...ALL_STATUSES.map((s) => ({ value: s, label: s })),
  ];
  const formProjectOptions = [
    { value: '', label: 'Select project' },
    ...projectRows.map((p) => ({ value: p.id, label: `${p.code ? `${p.code} — ` : ''}${p.name}` })),
  ];
  const formSiteOptions = [
    { value: '', label: 'No site' },
    ...formSiteRows.map((s) => ({ value: s.id, label: s.name })),
  ];
  const formEquipmentOptions = [
    { value: '', label: 'Select equipment' },
    ...equipmentRows.map((e) => ({ value: e.id, label: `${e.equipmentCode} — ${e.name}`, hint: e.currentStatus })),
  ];

  const closeForm = () => setFormOpen(false);

  const columns = [
    {
      key: 'equipment',
      label: 'Equipment',
      render: (row) => (
        <div>
          <strong>{row.equipmentCode || row.equipmentId}</strong>
          {equipmentRows.find((e) => e.id === row.equipmentId)?.name && (
            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>{equipmentRows.find((e) => e.id === row.equipmentId).name}</div>
          )}
        </div>
      ),
    },
    {
      key: 'scope',
      label: 'Project / site',
      render: (row) => (
        <div>
          <div>{row.projectName || row.projectId}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>{row.siteName || 'No site'}</div>
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'Dates',
      render: (row) => `${row.plannedDeploymentDate} – ${row.expectedReleaseDate || 'open ended'}`,
    },
    { key: 'status', label: 'Status' },
    {
      key: 'reason',
      label: 'Reason',
      render: (row) => <div style={{ maxWidth: '240px' }}>{row.reason}</div>,
    },
    {
      key: 'decision',
      label: 'Decision',
      render: (row) => {
        if (role === 'PROJECT_DIRECTOR' && hasPermission('allocations.approve') && ['SUBMITTED', 'UNDER_REVIEW'].includes(row.status)) {
          return (
            <div style={{ display: 'grid', gap: '0.35rem', minWidth: '11rem' }}>
              <input aria-label="Decision reason" placeholder="Decision reason" value={reasons[row.id] || ''} onChange={(e) => setReasons({ ...reasons, [row.id]: e.target.value })} />
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button className="btn btn-primary btn-sm" disabled={!reasons[row.id]?.trim() || decide.isPending} onClick={() => decide.mutate({ row, decision: 'APPROVE' })}>Approve</button>
                <button className="btn btn-secondary btn-sm" disabled={!reasons[row.id]?.trim() || decide.isPending} onClick={() => decide.mutate({ row, decision: 'REJECT' })}>Reject</button>
              </div>
            </div>
          );
        }
        if (role === 'PROJECT_MANAGER' && hasPermission('allocations.request') && row.status === 'DRAFT' && row.requestedById === user.id) {
          return <button className="btn btn-primary btn-sm" disabled={submitDraft.isPending} onClick={() => submitDraft.mutate(row)}>Submit draft</button>;
        }
        return <span style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>{row.decisionReason || '—'}</span>;
      },
    },
  ];

  const linkedRequirementBlocked = !!requirementId && (requirement.isLoading || !!requirement.error || !['APPROVED', 'PARTIALLY_FULFILLED'].includes(requirement.data?.data?.data?.status));

  return (
    <div>
      {message && <p role="status" aria-live="polite" style={{ marginBottom: '0.75rem' }}>{message}</p>}

      {selectedId && (
        <section className="card" style={{ marginBottom: '1rem', padding: '1rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>Related allocation</h2>
          {selected.isLoading ? <p>Loading allocation…</p> : selected.error ? <p role="alert">The allocation is unavailable or outside your scope.</p>
            : <p style={{ margin: 0 }}>{selected.data?.data?.data?.status} · {selected.data?.data?.data?.plannedDeploymentDate} – {selected.data?.data?.data?.expectedReleaseDate || 'open ended'} · {selected.data?.data?.data?.reason}</p>}
        </section>
      )}

      {requirementId && (
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
          {requirement.isLoading
            ? 'Loading linked requirement…'
            : requirement.error
              ? 'Linked requirement unavailable.'
              : `Linked requirement: ${requirement.data?.data?.data?.equipmentType}. Only approved or partially fulfilled requirements can be linked; the backend checks category, specifications, scope and availability.`}
        </p>
      )}

      <div className="filter-bar">
        <label className="filter-field" style={{ flex: '1 1 240px' }}>
          Search
          <span style={{ position: 'relative', display: 'block' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search request reason…"
              style={{ width: '100%', paddingLeft: '1.9rem' }}
            />
          </span>
        </label>
        <label className="filter-field">
          Status
          <Combobox
            value={filters.status}
            onChange={(value) => { setFilters({ ...filters, status: value }); setPage(1); }}
            options={statusOptions}
            placeholder="All statuses"
            searchPlaceholder="Search statuses…"
            emptyText="No statuses found."
          />
        </label>
        <label className="filter-field">
          Project
          <Combobox
            value={filters.projectId}
            onChange={(value) => { setFilters({ ...filters, projectId: value, siteId: '' }); setPage(1); }}
            options={filterProjectOptions}
            placeholder="All projects"
            searchPlaceholder="Search projects…"
            emptyText="No projects found."
            loading={projects.isLoading}
          />
        </label>
        <label className="filter-field">
          Site
          <Combobox
            value={filters.siteId}
            onChange={(value) => { setFilters({ ...filters, siteId: value }); setPage(1); }}
            options={filterSiteOptions}
            placeholder="All sites"
            searchPlaceholder="Search sites…"
            emptyText="No sites found."
            loading={allSites.isLoading}
          />
        </label>
        <label className="filter-field">
          Equipment
          <Combobox
            value={filters.equipmentId}
            onChange={(value) => { setFilters({ ...filters, equipmentId: value }); setPage(1); }}
            options={equipmentOptions}
            placeholder="All equipment"
            searchPlaceholder="Search name or code…"
            emptyText="No equipment found."
            loading={equipment.isLoading}
          />
        </label>
      </div>

      {!canRead ? (
        <p role="alert">You do not have permission to view allocations.</p>
      ) : rows.isLoading ? (
        <p role="status">Loading allocations…</p>
      ) : rows.error ? (
        <p role="alert">Unable to load allocations.</p>
      ) : (
        <DataTable
          columns={columns}
          rows={list}
          loading={false}
          emptyTitle="No allocations found"
          emptyDescription="Allocation requests and deployments will appear here."
          page={page}
          totalPages={meta?.totalPages || 1}
          total={meta?.total}
          onPageChange={setPage}
        />
      )}

      {list.map((row) => (
        <div className="card" key={`actions-${row.id}`} style={{ marginTop: '1rem', padding: '1rem' }}>
          <strong>{row.equipmentCode || row.equipmentId} — {row.projectName || row.projectId} / {row.siteName || 'No site'} — {row.status}</strong>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
            Requested by {row.requesterName || row.requestedById}; reviewed by {row.reviewerName || 'Not reviewed'}.
          </p>
          <details>
            <summary>Allocation history</summary>
            {row.history?.length
              ? row.history.map((h, i) => <p key={i} style={{ fontSize: '0.85rem' }}>{new Date(h.occurredAt).toLocaleString()} — {h.action}{h.reason ? `: ${h.reason}` : ''}</p>)
              : <p style={{ fontSize: '0.85rem' }}>No history available.</p>}
          </details>
          {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SCHEDULED', 'DISPATCHED', 'DEPLOYED', 'RELEASE_REQUESTED'].includes(row.status) && (
            <label className="filter-field" style={{ marginTop: '0.75rem', maxWidth: '320px' }}>
              Action reason
              <input value={reasons[row.id] || ''} onChange={(e) => setReasons({ ...reasons, [row.id]: e.target.value })} />
            </label>
          )}
          {row.status === 'DRAFT' && row.requestedById === user.id && role === 'PROJECT_MANAGER' && hasPermission('allocations.request') && (
            <button className="btn btn-secondary btn-sm" style={{ marginTop: '0.5rem' }} disabled={editDraft.isPending || !reasons[row.id]?.trim()} onClick={() => editDraft.mutate(row)}>Update draft reason</button>
          )}
          {row.status === 'APPROVED' && hasPermission('allocations.dispatch') && (
            <button className="btn btn-primary btn-sm" style={{ marginTop: '0.5rem' }} disabled={act.isPending} onClick={() => act.mutate({ row, action: 'schedule' })}>Schedule</button>
          )}
          {row.status === 'SCHEDULED' && hasPermission('allocations.dispatch') && (
            <button className="btn btn-primary btn-sm" style={{ marginTop: '0.5rem' }} disabled={act.isPending} onClick={() => act.mutate({ row, action: 'dispatch' })}>Dispatch</button>
          )}
          {row.status === 'DISPATCHED' && hasPermission('allocations.deploy') && (
            <span style={{ display: 'inline-flex', gap: '0.5rem', alignItems: 'flex-end', marginTop: '0.5rem' }}>
              <label className="filter-field" style={{ minWidth: '180px' }}>
                Deployment site
                <select aria-label="Deployment site" value={siteChoices[row.id] || row.siteId || ''} onChange={(e) => setSiteChoices({ ...siteChoices, [row.id]: e.target.value })}>
                  <option value="">Select site</option>
                  {siteRows.filter((s) => s.projectId === row.projectId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <button className="btn btn-primary btn-sm" disabled={act.isPending || !(siteChoices[row.id] || row.siteId)} onClick={() => act.mutate({ row, action: 'deploy' })}>Deploy</button>
            </span>
          )}
          {row.status === 'DEPLOYED' && hasPermission('allocations.release') && (
            <button className="btn btn-primary btn-sm" style={{ marginTop: '0.5rem' }} disabled={act.isPending || !reasons[row.id]?.trim()} onClick={() => act.mutate({ row, action: 'request-release' })}>Request release</button>
          )}
          {row.status === 'RELEASE_REQUESTED' && hasPermission('allocations.release') && (
            <button className="btn btn-primary btn-sm" style={{ marginTop: '0.5rem' }} disabled={act.isPending || !reasons[row.id]?.trim()} onClick={() => act.mutate({ row, action: 'release' })}>Release to pool</button>
          )}
          {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SCHEDULED'].includes(row.status) && row.requestedById === user.id && hasPermission('allocations.request') && (
            <button className="btn btn-secondary btn-sm" style={{ marginTop: '0.5rem' }} disabled={act.isPending || !reasons[row.id]?.trim()} onClick={() => act.mutate({ row, action: 'cancel' })}>Cancel</button>
          )}
        </div>
      ))}

      {canRequest && (
        <Modal
          open={formOpen}
          onClose={closeForm}
          title="Request Allocation"
          subtitle={requirementId ? 'Linked to the selected requirement; the backend validates scope and availability.' : 'Request equipment for a project or site.'}
          maxWidth="560px"
          busy={send.isPending}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={closeForm} disabled={send.isPending}>Cancel</button>
              <button
                type="submit"
                form="allocation-form"
                className="btn btn-primary"
                disabled={send.isPending || !form.projectId || !form.equipmentId || !form.plannedDeploymentDate || !form.reason.trim() || linkedRequirementBlocked}
              >
                {send.isPending ? 'Submitting…' : 'Submit request'}
              </button>
            </>
          }
        >
          <form
            id="allocation-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (form.projectId && form.equipmentId && form.plannedDeploymentDate && form.reason.trim() && !linkedRequirementBlocked) send.mutate();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            <label className="filter-field">
              Project *
              <Combobox
                value={form.projectId}
                onChange={(value) => field('projectId', value)}
                options={formProjectOptions}
                placeholder="Select project"
                searchPlaceholder="Search projects…"
                emptyText="No projects found."
                loading={projects.isLoading}
                disabled={!!requirementId}
              />
            </label>
            <label className="filter-field">
              Site
              <Combobox
                value={form.siteId}
                onChange={(value) => field('siteId', value)}
                options={formSiteOptions}
                placeholder={form.projectId ? 'No site' : 'Select a project first'}
                searchPlaceholder="Search sites…"
                emptyText="No sites found."
                loading={formSites.isLoading}
                disabled={!form.projectId || !!requirementId}
              />
            </label>
            <label className="filter-field">
              Equipment *
              <Combobox
                value={form.equipmentId}
                onChange={(value) => field('equipmentId', value)}
                options={formEquipmentOptions}
                placeholder="Select equipment"
                searchPlaceholder="Search name or code…"
                emptyText="No equipment found."
                loading={equipment.isLoading}
              />
            </label>
            <label className="filter-field">
              Start date *
              <input required type="date" value={form.plannedDeploymentDate} onChange={(e) => field('plannedDeploymentDate', e.target.value)} />
            </label>
            <label className="filter-field">
              End date
              <input type="date" min={form.plannedDeploymentDate} value={form.expectedReleaseDate} onChange={(e) => field('expectedReleaseDate', e.target.value)} />
            </label>
            <label className="filter-field">
              Reason *
              <input required value={form.reason} onChange={(e) => field('reason', e.target.value)} />
            </label>
            {(projects.error || formSites.error || equipment.error) && (
              <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.85rem', margin: 0 }}>Unable to load selection data.</p>
            )}
            {linkedRequirementBlocked && (
              <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.85rem', margin: 0 }}>
                The linked requirement is unavailable or not approved for allocation.
              </p>
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}
