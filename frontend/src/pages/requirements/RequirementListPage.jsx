import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { requirementsApi } from '../../api/requirements.api';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { AIRecommendations } from '@/components/ui/AIRecommendations';
import { Alert } from '@/components/shadcn/alert';
import { Skeleton } from '@/components/shadcn/skeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Link, useSearchParams } from 'react-router-dom';

const statuses = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'PARTIALLY_FULFILLED', 'REJECTED', 'FULFILLED', 'CANCELLED'];
const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const initialForm = { projectId: '', siteId: '', categoryId: '', specifications: '{}', equipmentType: '', quantity: 1, requiredFrom: '', requiredThrough: '', priority: 'NORMAL', justification: '' };
const values = (query) => query.data?.data?.data || [];
const errorText = (error) => error.response?.data?.error?.message || error.message || 'Request failed.';

export function RequirementListPage() {
  const { user, hasPermission } = useAuth();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const linkedId = params.get('requirementId');
  const linked = useQuery({
    queryKey: ['requirement-link', linkedId],
    queryFn: () => apiClient.get(`/requirements/${encodeURIComponent(linkedId)}`),
    enabled: !!linkedId,
  });
  const linkedRequirement = linked.data?.data?.data;
  const [filters, setFilters] = useState({ projectId: params.get('projectId') || '', siteId: params.get('siteId') || '', status: params.get('status') || '', priority: '' });
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [review, setReview] = useState({});
  const categories = useQuery({queryKey:['categories','active'], queryFn:()=>apiClient.get('/equipment-categories',{params:{pageSize:100,active:true}})});
  const candidates = useMutation({mutationFn:id=>apiClient.post(`/requirements/${id}/allocation-recommendations`,{candidateLimit:6})});
  const [message, setMessage] = useState('');
  const projects = useQuery({ queryKey: ['project-options'], queryFn: () => apiClient.get('/projects', { params: { pageSize: 100 } }) });
  const sites = useQuery({ queryKey: ['site-options', form.projectId], queryFn: () => apiClient.get('/sites', { params: { pageSize: 100, projectId: form.projectId } }), enabled: !!form.projectId });
  const allSites = useQuery({ queryKey: ['site-options'], queryFn: () => apiClient.get('/sites', { params: { pageSize: 100 } }) });
  const rows = useQuery({ queryKey: ['requirements', filters, page], queryFn: () => requirementsApi.list({ page, pageSize: 20, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) }), enabled: hasPermission(PERMISSIONS.REQUIREMENTS_READ) });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['requirements'] }),
    qc.invalidateQueries({ queryKey: ['requirement-link'] }),
  ]);
  const mutation = (fn, success) => ({
    mutationFn: fn,
    onSuccess: () => {
      setMessage(success);
      setEditing(null);
      setForm(initialForm);
    },
    onError: (error) => {
      setMessage(errorText(error));
      if (error.response?.status === 409) return refresh();
    },
  });
  const create = useMutation(mutation(() => requirementsApi.create({ ...form, categoryId: form.categoryId || null, specifications: JSON.parse(form.specifications), siteId: form.siteId || null, requiredThrough: form.requiredThrough || null, quantity: Number(form.quantity) }), 'Draft requirement created.'));
  const update = useMutation(mutation(({ row, body }) => requirementsApi.update(row.id, { ...body, expectedVersion: row.version }), 'Draft updated.'));
  const submit = useMutation(mutation((row) => requirementsApi.submit(row.id, row.version), 'Requirement submitted.'));
  const cancel = useMutation({
    mutationFn: (row) => requirementsApi.cancel(row.id, row.version),
    onSuccess: () => { setCancelling(null); setMessage('Requirement cancelled.'); },
    onError: (error) => { if (error.response?.status === 409) return refresh(); },
  });
  const decide = useMutation(mutation(({ row, decision, reason }) => requirementsApi.review(row.id, { decision, reason, allocationIds: [], expectedVersion: row.version }), 'Review decision saved.'));
  const setField = (setter, field, value) => setter((current) => ({ ...current, [field]: value }));
  const list = values(rows);
  const meta = rows.data?.data?.meta;
  const recommendation = candidates.data?.data?.data;
  const projectNames = new Map(values(projects).map(project => [project.id, project.name]));
  const siteNames = new Map(values(allSites).map(site => [site.id, site.name]));
  const categoryNames = new Map(values(categories).map(category => [category.id, category.name]));

  return <div>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
      <div><h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Equipment Requirement Planning</h1><p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>Create, submit, review, and monitor project equipment demand.</p></div>
      <button className="btn btn-secondary btn-sm" onClick={() => rows.refetch()} disabled={rows.isFetching}>Refresh</button>
    </div>
    {message && <p role="status" aria-live="polite">{message}</p>}
    {linkedId && <section className="card"><h2>Related requirement</h2>
      {linked.isPending ? <p>Loading requirement…</p> : linked.error ? <p role="alert">Requirement is unavailable in your scope.</p>
        : <p>{linkedRequirement.equipmentType} · {linkedRequirement.status} · Quantity {linkedRequirement.quantity} · {linkedRequirement.justification}</p>}
    </section>}
    {!hasPermission(PERMISSIONS.REQUIREMENTS_READ) ? <p role="alert">You do not have permission to view requirements.</p> : rows.error?.response?.status === 403 ? <p role="alert">You do not have permission to view requirements.</p> : rows.error && <p role="alert">Unable to load requirements: {errorText(rows.error)}</p>}

    <section className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }} aria-label="Requirement filters">
      <label>Project <select value={filters.projectId} onChange={e => { setFilters({ ...filters, projectId: e.target.value, siteId: '' }); setPage(1); }}><option value="">All projects</option>{values(projects).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Site <select value={filters.siteId} onChange={e => { setFilters({ ...filters, siteId: e.target.value }); setPage(1); }}><option value="">All sites</option>{values(allSites).filter(s => !filters.projectId || s.projectId === filters.projectId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Status <select value={filters.status} onChange={e => { setFilters({ ...filters, status: e.target.value }); setPage(1); }}><option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Priority <select value={filters.priority} onChange={e => { setFilters({ ...filters, priority: e.target.value }); setPage(1); }}><option value="">All priorities</option>{priorities.map(p => <option key={p}>{p}</option>)}</select></label>
    </section>

    {hasPermission(PERMISSIONS.REQUIREMENTS_CREATE) && <form className="card" style={{ display: 'grid', gap: '.75rem', marginBottom: '1rem' }} onSubmit={e => { e.preventDefault(); try { const parsed = JSON.parse(form.specifications); if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object' || Object.values(parsed).some(v => v !== null && !['string','number','boolean'].includes(typeof v))) throw new Error(); } catch { setMessage('Specifications must be a JSON object with scalar values.'); return; } if (editing) update.mutate({ row: editing, body: { siteId: form.siteId || null, categoryId: form.categoryId || null, specifications: JSON.parse(form.specifications), equipmentType: form.equipmentType, quantity: Number(form.quantity), requiredFrom: form.requiredFrom, requiredThrough: form.requiredThrough || null, priority: form.priority, justification: form.justification } }); else create.mutate(); }}>
      <h2>{editing ? 'Edit draft requirement' : 'Create requirement'}</h2>
      <label>Project <select required disabled={!!editing} value={form.projectId} onChange={e => { setForm({ ...form, projectId: e.target.value, siteId: '' }); }}><option value="">Select project</option>{values(projects).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Site (optional) <select value={form.siteId} onChange={e => setField(setForm, 'siteId', e.target.value)}><option value="">No site</option>{values(sites).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Category <select value={form.categoryId} onChange={e => setField(setForm, 'categoryId', e.target.value)}><option value="">Uncategorized</option>{values(categories).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Specifications (JSON object) <textarea required value={form.specifications} onChange={e => setField(setForm, 'specifications', e.target.value)} /></label>
      <label>Equipment type <input required value={form.equipmentType} onChange={e => setField(setForm, 'equipmentType', e.target.value)} /></label>
      <label>Quantity <input required type="number" min="1" step="1" value={form.quantity} onChange={e => setField(setForm, 'quantity', e.target.value)} /></label>
      <label>Required from <input required type="date" value={form.requiredFrom} onChange={e => setField(setForm, 'requiredFrom', e.target.value)} /></label>
      <label>Required through (optional) <input type="date" min={form.requiredFrom || undefined} value={form.requiredThrough} onChange={e => setField(setForm, 'requiredThrough', e.target.value)} /></label>
      <label>Priority <select value={form.priority} onChange={e => setField(setForm, 'priority', e.target.value)}>{priorities.map(p => <option key={p}>{p}</option>)}</select></label>
      <label>Justification <textarea required value={form.justification} onChange={e => setField(setForm, 'justification', e.target.value)} /></label>
      {(projects.error || sites.error) && <p role="alert">Unable to load project or site options.</p>}
      {(create.error || update.error) && <p role="alert">{errorText(create.error || update.error)}</p>}
      <div><button className="btn btn-primary" disabled={create.isPending || update.isPending}>{create.isPending || update.isPending ? 'Saving…' : editing ? 'Save draft changes' : 'Create draft'}</button>{editing && <> <button type="button" onClick={() => { setEditing(null); setForm(initialForm); }}>Cancel edit</button></>}</div>
    </form>}

    {rows.isLoading ? <p role="status">Loading requirements…</p> : !rows.error && !list.length ? <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>No requirements found for these filters.</div> : !rows.error && <div className="table-container"><table className="data-table"><caption className="sr-only">Equipment requirements</caption><thead><tr><th scope="col">Equipment type</th><th scope="col">Project / site</th><th scope="col">Quantity</th><th scope="col">Required dates</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Available</th><th scope="col">Shortfall</th><th scope="col">Actions</th></tr></thead><tbody>{list.map(row => <tr key={row.id}>
      <td>{row.equipmentType}<br />{row.categoryId ? categoryNames.get(row.categoryId) || 'Assigned category' : 'Uncategorized'}</td><td>{projectNames.get(row.projectId) || 'Assigned project'}<br />{row.siteId ? siteNames.get(row.siteId) || 'Assigned site' : 'No site'}</td><td>{row.quantity}</td><td>{row.requiredFrom} – {row.requiredThrough || 'Open ended'}</td><td>{row.priority}</td><td><StatusBadge status={row.status} /></td><td>{row.availableQuantity ?? 'Not available'}</td><td>{row.shortfallQuantity ?? 'Not available'}</td><td>
        {hasPermission('ai.use') && hasPermission('equipment.read') && hasPermission('allocations.read') && hasPermission('maintenance.read') && <button type="button" disabled={candidates.isPending} onClick={() => candidates.mutate(row.id)}>Find candidates</button>}
        {hasPermission('allocations.request') && ['APPROVED', 'PARTIALLY_FULFILLED'].includes(row.status) &&
          <Link to={`/allocations?tab=allocations&requirementId=${encodeURIComponent(row.id)}`}>Create linked allocation</Link>}
        {row.status === 'DRAFT' && row.requestedById === user?.id && hasPermission(PERMISSIONS.REQUIREMENTS_CREATE) && <button disabled={update.isPending} onClick={() => { setEditing(row); setForm({ projectId: row.projectId, siteId: row.siteId || '', categoryId: row.categoryId || '', specifications: JSON.stringify(row.specifications || {}), equipmentType: row.equipmentType, quantity: row.quantity, requiredFrom: row.requiredFrom, requiredThrough: row.requiredThrough || '', priority: row.priority, justification: row.justification }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>}
        {row.status === 'DRAFT' && row.requestedById === user?.id && hasPermission(PERMISSIONS.REQUIREMENTS_SUBMIT) && <button disabled={update.isPending || submit.isPending || !Number.isInteger(row.version)} title={!Number.isInteger(row.version) ? 'Server response is missing the required version.' : undefined} onClick={() => submit.mutate(row)}>Submit</button>}
        {['DRAFT', 'SUBMITTED'].includes(row.status) && row.requestedById === user?.id && hasPermission(PERMISSIONS.REQUIREMENTS_SUBMIT) &&
          <button type="button" onClick={() => { cancel.reset(); setCancelling(row); }}>Cancel requirement</button>}
        {row.status === 'SUBMITTED' && hasPermission(PERMISSIONS.REQUIREMENTS_REVIEW) && <div style={{ display: 'grid', gap: '.35rem', minWidth: '12rem' }}><select aria-label={`Decision for ${row.equipmentType}`} value={review[row.id]?.decision || 'APPROVE'} onChange={e => setField(setReview, row.id, { ...review[row.id], decision: e.target.value })}><option value="APPROVE">Approve</option><option value="PARTIALLY_FULFILL">Partially fulfill</option><option value="REJECT">Reject</option></select><input aria-label={`Review reason for ${row.equipmentType}`} placeholder="Reason" value={review[row.id]?.reason || ''} onChange={e => setField(setReview, row.id, { ...review[row.id], reason: e.target.value })} /><button disabled={decide.isPending || !review[row.id]?.reason?.trim()} onClick={() => decide.mutate({ row, decision: review[row.id].decision || 'APPROVE', reason: review[row.id].reason.trim() })}>Save decision</button></div>}
      </td></tr>)}</tbody></table></div>}
    {candidates.variables && <section className="card grid gap-3" aria-label="Candidate recommendations">
      <h2>Candidate recommendations</h2>
      {candidates.isPending ? <Skeleton role="status" aria-label="Checking equipment eligibility" className="h-16" />
        : candidates.error ? <Alert variant="destructive">
          <p>{errorText(candidates.error)}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => candidates.mutate(candidates.variables)}>Retry</button>
        </Alert> : <>
          <p>{recommendation?.answer || 'No eligible equipment was identified.'}</p>
          <AIRecommendations recommendations={recommendation?.recommendations} />
          {recommendation?.provider?.alias && <small>Source · {recommendation.provider.alias} · {recommendation.provider.model}</small>}
        </>}
      <p><Link to={`/allocations?tab=requirements&requirementId=${candidates.variables}`}>Open source requirement</Link></p>
    </section>}
    <ConfirmDialog open={Boolean(cancelling)} onClose={() => setCancelling(null)} onConfirm={() => cancel.mutate(cancelling)}
      title="Cancel equipment requirement" description={cancelling?.equipmentType} confirmLabel="Cancel requirement"
      cancelLabel="Keep requirement" tone="danger" loading={cancel.isPending}>
      {cancel.error && <p role="alert">{errorText(cancel.error)}</p>}
    </ConfirmDialog>
    {([create, update, submit, decide].some(m => m.error)) && <p role="alert">{[create, update, submit, decide].find(m => m.error)?.error?.response?.status === 409 ? 'This requirement changed on the server. Refresh the list before retrying.' : 'The request was denied or failed. Check your permissions and try again.'}</p>}
    <div style={{ marginTop: '1rem' }}><button disabled={page <= 1 || rows.isFetching} onClick={() => setPage(page - 1)}>Previous</button> Page {page} of {Math.max(meta?.totalPages || 0, 1)} <button disabled={page >= (meta?.totalPages || 1) || rows.isFetching} onClick={() => setPage(page + 1)}>Next</button></div>
  </div>;
}
