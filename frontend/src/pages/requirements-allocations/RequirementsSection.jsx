import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { requirementsApi } from '../../api/requirements.api';
import { useScopedOptions } from '../../api/scoped-options';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { Combobox } from '../../components/ui/Combobox';
import { Plus, Search, X } from 'lucide-react';

const statuses = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'PARTIALLY_FULFILLED', 'REJECTED', 'FULFILLED', 'CANCELLED'];
const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const errorText = (error) => error.response?.data?.error?.message || error.message || 'Request failed.';

const emptyForm = () => ({
  projectId: '', siteId: '', categoryId: '', specEntries: [], equipmentType: '',
  quantity: 1, requiredFrom: '', requiredThrough: '', priority: 'NORMAL', justification: '',
});

const specsToEntries = (specs) =>
  Object.entries(specs || {}).map(([key, value]) => ({
    key,
    value: typeof value === 'string' ? value : JSON.stringify(value),
  }));

const entriesToSpecs = (entries) => {
  const specs = {};
  for (const { key, value } of entries) {
    const trimmedKey = key.trim();
    const trimmedValue = value.trim();
    if (!trimmedKey || trimmedValue === '') continue;
    try {
      specs[trimmedKey] = JSON.parse(trimmedValue);
    } catch {
      specs[trimmedKey] = trimmedValue;
    }
  }
  return specs;
};

function SpecFields({ entries, onChange }) {
  const update = (index, field, value) =>
    onChange(entries.map((entry, i) => (i === index ? { ...entry, [field]: value } : entry)));
  return (
    <div className="filter-field" style={{ minWidth: 0 }}>
      Specifications
      {entries.map((entry, index) => (
        <div key={index} style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
          <input
            aria-label={`Specification key ${index + 1}`}
            placeholder="Key (e.g. boom_length)"
            value={entry.key}
            onChange={(e) => update(index, 'key', e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          />
          <input
            aria-label={`Specification value ${index + 1}`}
            placeholder="Value (text, number, true/false)"
            value={entry.value}
            onChange={(e) => update(index, 'value', e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button
            type="button"
            className="btn-icon"
            aria-label={`Remove specification ${index + 1}`}
            onClick={() => onChange(entries.filter((_, i) => i !== index))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        style={{ marginTop: '0.5rem', alignSelf: 'flex-start' }}
        onClick={() => onChange([...entries, { key: '', value: '' }])}
      >
        <Plus size={13} /> Add specification
      </button>
    </div>
  );
}

export function RequirementsSection({ active, formOpen, setFormOpen }) {
  const { user, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const linkedId = params.get('requirementId');
  const canRead = hasPermission(PERMISSIONS.REQUIREMENTS_READ);
  const canCreate = hasPermission(PERMISSIONS.REQUIREMENTS_CREATE);
  const optionsEnabled = active && (canRead || canCreate);

  const linked = useQuery({
    queryKey: ['requirement-link', linkedId],
    queryFn: () => apiClient.get(`/requirements/${encodeURIComponent(linkedId)}`),
    enabled: !!linkedId && active && canRead,
  });
  const linkedRequirement = linked.data?.data?.data;

  const [filters, setFilters] = useState({
    projectId: params.get('projectId') || '',
    siteId: params.get('siteId') || '',
    categoryId: '',
    status: '',
    priority: '',
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [review, setReview] = useState({});
  const [candidateId, setCandidateId] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const categories = useQuery({
    queryKey: ['categories', 'active'],
    queryFn: () => apiClient.get('/equipment-categories', { params: { pageSize: 100, active: true } }),
    enabled: optionsEnabled,
  });
  const candidates = useMutation({ mutationFn: (id) => apiClient.post(`/requirements/${id}/allocation-recommendations`, { candidateLimit: 20 }) });
  const projects = useScopedOptions('scoped-projects', optionsEnabled);
  const allSites = useScopedOptions('scoped-sites', optionsEnabled);
  const formSites = useScopedOptions('scoped-sites', optionsEnabled && canCreate && !!form.projectId, { projectId: form.projectId });

  const filterParams = Object.fromEntries(
    Object.entries({ ...filters, q: debouncedSearch || undefined }).filter(([, value]) => value)
  );
  const rows = useQuery({
    queryKey: ['requirements', filters, debouncedSearch, page],
    queryFn: () => requirementsApi.list({ page, pageSize: 10, ...filterParams }),
    enabled: active && canRead,
  });

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['requirements'] }),
    qc.invalidateQueries({ queryKey: ['requirement-link'] }),
  ]);
  const mutation = (fn, success, closeForm = false) => ({
    mutationFn: fn,
    onSuccess: async () => {
      await refresh();
      setMessage(success);
      if (closeForm) {
        setFormOpen(false);
        setEditing(null);
        setForm(emptyForm());
      }
    },
    onError: (error) => {
      setMessage(errorText(error));
      if (error.response?.status === 409) return refresh();
    },
  });
  const create = useMutation(mutation(
    () => {
      const { specEntries, ...payload } = form;
      return requirementsApi.create({
        ...payload,
        projectId: form.projectId,
        siteId: form.siteId || null,
        categoryId: form.categoryId || null,
        specifications: entriesToSpecs(specEntries),
        quantity: Number(form.quantity),
        requiredThrough: form.requiredThrough || null,
      });
    },
    'Draft requirement created.',
    true
  ));
  const update = useMutation(mutation(
    ({ row, body }) => requirementsApi.update(row.id, { ...body, expectedVersion: row.version }),
    'Draft updated.',
    true
  ));
  const submit = useMutation(mutation((row) => requirementsApi.submit(row.id, row.version), 'Requirement submitted.'));
  const decide = useMutation(mutation(
    ({ row, decision, reason }) => requirementsApi.review(row.id, { decision, reason, allocationIds: [], expectedVersion: row.version }),
    'Review decision saved.'
  ));
  const setField = (setter, field, value) => setter((current) => ({ ...current, [field]: value }));

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setForm(emptyForm());
    setMessage('');
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      projectId: row.projectId,
      siteId: row.siteId || '',
      categoryId: row.categoryId || '',
      specEntries: specsToEntries(row.specifications),
      equipmentType: row.equipmentType,
      quantity: row.quantity,
      requiredFrom: row.requiredFrom,
      requiredThrough: row.requiredThrough || '',
      priority: row.priority,
      justification: row.justification,
    });
    setFormOpen(true);
  };

  const handleSubmitForm = (e) => {
    e.preventDefault();
    if (!form.projectId || !form.equipmentType.trim() || !form.justification.trim()) return;
    if (editing) {
      update.mutate({
        row: editing,
        body: {
          siteId: form.siteId || null,
          categoryId: form.categoryId || null,
          specifications: entriesToSpecs(form.specEntries),
          equipmentType: form.equipmentType,
          quantity: Number(form.quantity),
          requiredFrom: form.requiredFrom,
          requiredThrough: form.requiredThrough || null,
          priority: form.priority,
          justification: form.justification,
        },
      });
    } else {
      create.mutate();
    }
  };

  const list = rows.data?.data?.data || [];
  const meta = rows.data?.data?.meta;
  const categoryRows = categories.data?.data?.data || [];
  const projectRows = projects.data || [];
  const siteRows = allSites.data || [];
  const formSiteRows = formSites.data || [];
  const projectNames = new Map(projectRows.map((project) => [project.id, project.name]));
  const siteNames = new Map(siteRows.map((site) => [site.id, site.name]));
  const categoryNames = new Map(categoryRows.map((category) => [category.id, category.name]));

  const projectOptions = [
    { value: '', label: 'All projects' },
    ...projectRows.map((p) => ({ value: p.id, label: p.name })),
  ];
  const siteFilterOptions = [
    { value: '', label: 'All sites' },
    ...siteRows.filter((s) => !filters.projectId || s.projectId === filters.projectId).map((s) => ({ value: s.id, label: s.name })),
  ];
  const categoryOptions = [
    { value: '', label: 'All categories' },
    ...categoryRows.map((c) => ({ value: c.id, label: c.name })),
  ];
  const statusOptions = [
    { value: '', label: 'All statuses' },
    ...statuses.map((s) => ({ value: s, label: s })),
  ];
  const priorityOptions = [
    { value: '', label: 'All priorities' },
    ...priorities.map((p) => ({ value: p, label: p })),
  ];
  const formProjectOptions = [
    { value: '', label: 'Select project' },
    ...projectRows.map((p) => ({ value: p.id, label: `${p.code ? `${p.code} — ` : ''}${p.name}` })),
  ];
  const formSiteOptions = [
    { value: '', label: 'No site' },
    ...formSiteRows.map((s) => ({ value: s.id, label: s.name })),
  ];
  const formCategoryOptions = [
    { value: '', label: 'Uncategorized' },
    ...categoryRows.map((c) => ({ value: c.id, label: c.name })),
  ];

  const columns = [
    {
      key: 'equipmentType',
      label: 'Equipment type',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.equipmentType}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
            {row.categoryId ? categoryNames.get(row.categoryId) || 'Assigned category' : 'Uncategorized'}
          </div>
        </div>
      ),
    },
    {
      key: 'scope',
      label: 'Project / site',
      render: (row) => (
        <div>
          <div>{projectNames.get(row.projectId) || 'Assigned project'}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
            {row.siteId ? siteNames.get(row.siteId) || 'Assigned site' : 'No site'}
          </div>
        </div>
      ),
    },
    { key: 'quantity', label: 'Qty', align: 'right' },
    {
      key: 'requiredFrom',
      label: 'Required dates',
      render: (row) => `${row.requiredFrom} – ${row.requiredThrough || 'Open ended'}`,
    },
    { key: 'priority', label: 'Priority' },
    { key: 'status', label: 'Status' },
    {
      key: 'availableQuantity',
      label: 'Available',
      align: 'right',
      render: (row) => row.availableQuantity ?? '—',
    },
    {
      key: 'shortfallQuantity',
      label: 'Shortfall',
      align: 'right',
      render: (row) => row.shortfallQuantity ?? '—',
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: '11rem' }}>
          {hasPermission('ai.use') && hasPermission('equipment.read') && hasPermission('allocations.read') && hasPermission('maintenance.read') && (
            <button className="btn btn-secondary btn-sm" onClick={() => { setCandidateId(row.id); candidates.mutate(row.id); }}>
              Find candidates
            </button>
          )}
          {hasPermission('allocations.request') && ['APPROVED', 'PARTIALLY_FULFILLED'].includes(row.status) && (
            <Link className="btn btn-secondary btn-sm" to={`/allocations?tab=allocations&requirementId=${encodeURIComponent(row.id)}`}>
              Create linked allocation
            </Link>
          )}
          {row.status === 'DRAFT' && row.requestedById === user?.id && canCreate && (
            <button className="btn btn-secondary btn-sm" disabled={update.isPending} onClick={() => openEdit(row)}>
              Edit
            </button>
          )}
          {row.status === 'DRAFT' && row.requestedById === user?.id && hasPermission(PERMISSIONS.REQUIREMENTS_SUBMIT) && (
            <button
              className="btn btn-primary btn-sm"
              disabled={update.isPending || submit.isPending || !Number.isInteger(row.version)}
              title={!Number.isInteger(row.version) ? 'Server response is missing the required version.' : undefined}
              onClick={() => submit.mutate(row)}
            >
              Submit
            </button>
          )}
          {row.status === 'SUBMITTED' && hasPermission(PERMISSIONS.REQUIREMENTS_REVIEW) && (
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <select
                aria-label={`Decision for ${row.equipmentType}`}
                value={review[row.id]?.decision || 'APPROVE'}
                onChange={(e) => setField(setReview, row.id, { ...review[row.id], decision: e.target.value })}
              >
                <option value="APPROVE">Approve</option>
                <option value="PARTIALLY_FULFILL">Partially fulfill</option>
                <option value="REJECT">Reject</option>
              </select>
              <input
                aria-label={`Review reason for ${row.equipmentType}`}
                placeholder="Reason"
                value={review[row.id]?.reason || ''}
                onChange={(e) => setField(setReview, row.id, { ...review[row.id], reason: e.target.value })}
              />
              <button
                className="btn btn-primary btn-sm"
                disabled={decide.isPending || !review[row.id]?.reason?.trim()}
                onClick={() => decide.mutate({ row, decision: review[row.id].decision || 'APPROVE', reason: review[row.id].reason.trim() })}
              >
                Save decision
              </button>
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      {message && <p role="status" aria-live="polite" style={{ marginBottom: '0.75rem' }}>{message}</p>}

      {linkedId && (
        <section className="card" style={{ marginBottom: '1rem', padding: '1rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>Related requirement</h2>
          {linked.isPending ? (
            <p>Loading requirement…</p>
          ) : linked.error ? (
            <p role="alert">Requirement is unavailable in your scope.</p>
          ) : (
            <div style={{ fontSize: '0.85rem' }}>
              <p style={{ margin: 0 }}>
                {linkedRequirement.equipmentType} · {linkedRequirement.status} · Quantity {linkedRequirement.quantity} · {linkedRequirement.justification}
              </p>
              {Array.isArray(linkedRequirement.allocations) && linkedRequirement.allocations.length > 0 && (
                <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem' }}>
                  {linkedRequirement.allocations.map((allocation) => (
                    <li key={allocation.id}>
                      <Link to={`/allocations?tab=allocations&allocationId=${encodeURIComponent(allocation.id)}`}>
                        {allocation.equipmentCode || allocation.equipmentId} — {allocation.status}
                      </Link>
                      {allocation.plannedDeploymentDate ? ` · ${allocation.plannedDeploymentDate}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {!canRead ? (
        <p role="alert">You do not have permission to view requirements.</p>
      ) : rows.error?.response?.status === 403 ? (
        <p role="alert">You do not have permission to view requirements.</p>
      ) : rows.error ? (
        <p role="alert">Unable to load requirements: {errorText(rows.error)}</p>
      ) : (
        <>
          <div className="filter-bar">
            <label className="filter-field" style={{ flex: '1 1 240px' }}>
              Search
              <span style={{ position: 'relative', display: 'block' }}>
                <Search
                  size={14}
                  style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }}
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Equipment type or justification…"
                  style={{ width: '100%', paddingLeft: '1.9rem' }}
                />
              </span>
            </label>
            <label className="filter-field">
              Project
              <Combobox
                value={filters.projectId}
                onChange={(value) => { setFilters({ ...filters, projectId: value, siteId: '' }); setPage(1); }}
                options={projectOptions}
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
                options={siteFilterOptions}
                placeholder="All sites"
                searchPlaceholder="Search sites…"
                emptyText="No sites found."
                loading={allSites.isLoading}
              />
            </label>
            <label className="filter-field">
              Category
              <Combobox
                value={filters.categoryId}
                onChange={(value) => { setFilters({ ...filters, categoryId: value }); setPage(1); }}
                options={categoryOptions}
                placeholder="All categories"
                searchPlaceholder="Search categories…"
                emptyText="No categories found."
                loading={categories.isLoading}
              />
            </label>
            <label className="filter-field">
              Status
              <select value={filters.status} onChange={(e) => { setFilters({ ...filters, status: e.target.value }); setPage(1); }}>
                {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="filter-field">
              Priority
              <select value={filters.priority} onChange={(e) => { setFilters({ ...filters, priority: e.target.value }); setPage(1); }}>
                {priorityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
          </div>

          <DataTable
            columns={columns}
            rows={list}
            loading={rows.isLoading}
            error={null}
            emptyTitle="No requirements found"
            emptyDescription="Adjust the filters or create a new equipment requirement."
            page={page}
            totalPages={meta?.totalPages || 1}
            total={meta?.total}
            onPageChange={setPage}
          />
        </>
      )}

      {candidateId && (
        <section className="card" style={{ marginTop: '1rem', padding: '1rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>Candidate recommendations</h2>
          {candidates.isPending ? <p>Loading…</p> : candidates.error ? <p role="alert">Recommendations unavailable: {errorText(candidates.error)}</p> : <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(candidates.data?.data?.data, null, 2)}</pre>}
          <p>Recommendations do not approve or reserve equipment.</p>
        </section>
      )}
      {([create, update, submit, decide].some((m) => m.error)) && (
        <p role="alert" style={{ marginTop: '0.75rem' }}>
          {[create, update, submit, decide].find((m) => m.error)?.error?.response?.status === 409
            ? 'This requirement changed on the server. Refresh the list before retrying.'
            : 'The request was denied or failed. Check your permissions and try again.'}
        </p>
      )}

      {canCreate && (
        <Modal
          open={formOpen}
          onClose={closeForm}
          title={editing ? 'Edit draft requirement' : 'Create requirement'}
          subtitle={editing ? 'Update the draft requirement details.' : 'Define project equipment demand.'}
          maxWidth="600px"
          busy={create.isPending || update.isPending}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={closeForm} disabled={create.isPending || update.isPending}>Cancel</button>
              <button type="submit" form="requirement-form" className="btn btn-primary" disabled={create.isPending || update.isPending || !form.projectId || !form.equipmentType.trim() || !form.justification.trim()}>
                {create.isPending || update.isPending ? 'Saving…' : editing ? 'Save draft changes' : 'Create draft'}
              </button>
            </>
          }
        >
          <form id="requirement-form" onSubmit={handleSubmitForm} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <label className="filter-field">
              Project *
              <Combobox
                value={form.projectId}
                onChange={(value) => setForm({ ...form, projectId: value, siteId: '' })}
                options={formProjectOptions}
                placeholder="Select project"
                searchPlaceholder="Search projects…"
                emptyText="No projects found."
                loading={projects.isLoading}
                disabled={!!editing}
              />
            </label>
            <label className="filter-field">
              Site (optional)
              <Combobox
                value={form.siteId}
                onChange={(value) => setForm({ ...form, siteId: value })}
                options={formSiteOptions}
                placeholder={form.projectId ? 'No site' : 'Select a project first'}
                searchPlaceholder="Search sites…"
                emptyText="No sites found."
                loading={formSites.isLoading}
                disabled={!form.projectId || !!editing}
              />
            </label>
            <label className="filter-field">
              Category
              <Combobox
                value={form.categoryId}
                onChange={(value) => setForm({ ...form, categoryId: value })}
                options={formCategoryOptions}
                placeholder="Uncategorized"
                searchPlaceholder="Search categories…"
                emptyText="No categories found."
                loading={categories.isLoading}
              />
            </label>
            <SpecFields entries={form.specEntries} onChange={(specEntries) => setForm({ ...form, specEntries })} />
            <label className="filter-field">
              Equipment type *
              <input required value={form.equipmentType} onChange={(e) => setField(setForm, 'equipmentType', e.target.value)} />
            </label>
            <label className="filter-field">
              Quantity *
              <input required type="number" min="1" step="1" value={form.quantity} onChange={(e) => setField(setForm, 'quantity', e.target.value)} />
            </label>
            <label className="filter-field">
              Required from *
              <input required type="date" value={form.requiredFrom} onChange={(e) => setField(setForm, 'requiredFrom', e.target.value)} />
            </label>
            <label className="filter-field">
              Required through (optional)
              <input type="date" min={form.requiredFrom || undefined} value={form.requiredThrough} onChange={(e) => setField(setForm, 'requiredThrough', e.target.value)} />
            </label>
            <label className="filter-field">
              Priority
              <select value={form.priority} onChange={(e) => setField(setForm, 'priority', e.target.value)}>
                {priorities.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="filter-field">
              Justification *
              <textarea required rows={3} value={form.justification} onChange={(e) => setField(setForm, 'justification', e.target.value)} />
            </label>
            {(projects.error || formSites.error || categories.error) && (
              <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.85rem', margin: 0 }}>Unable to load project, site or category options.</p>
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}
