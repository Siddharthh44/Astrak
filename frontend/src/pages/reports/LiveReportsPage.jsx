import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useScopedOptions } from '../../api/scoped-options';
import { useAuth } from '../../auth/useAuth';
import { shouldPollJob, readExportResponse } from '../../api/jobs.js';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, formatEnumLabel } from '../../components/ui/StatusBadge';
import { Download } from 'lucide-react';

const types = [
  'EQUIPMENT_INVENTORY',
  'ALLOCATIONS',
  'MOVEMENTS',
  'OPERATING_HOURS',
  'UTILIZATION',
  'MAINTENANCE_DUE',
  'REPAIRS',
  'REQUIREMENTS',
  'IDLE_EQUIPMENT',
  'AUDIT_ACTIVITY',
];

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LiveReportsPage() {
  const { hasPermission } = useAuth();
  const [type, setType] = useState(types[0]);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({ from: '', through: '', projectId: '', siteId: '' });
  const [filters, setFilters] = useState({});
  const [format, setFormat] = useState('CSV');
  const [background, setBackground] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const jobId = searchParams.get('exportId') || '';
  const setJobId = id => setSearchParams(current => {
    const next = new URLSearchParams(current);
    if (id) next.set('exportId', id);
    else next.delete('exportId');
    return next;
  }, { replace: true });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const projects = useScopedOptions('scoped-projects', hasPermission('projects.read'));
  const sites = useScopedOptions('scoped-sites', hasPermission('sites.read'));

  const report = useQuery({
    queryKey: ['reports', type, page, filters],
    queryFn: () => apiClient.get('/reports', { params: { type, page, pageSize: 25, ...filters } }),
  });

  const job = useQuery({
    queryKey: ['report-export', jobId],
    queryFn: () => apiClient.get(`/report-exports/${jobId}`),
    enabled: !!jobId,
    refetchInterval: ({ state }) => state.status !== 'error' && shouldPollJob(state.data?.data?.data?.status) ? 3000 : false,
  });

  const exportReport = async () => {
    setBusy(true);
    setMessage('');
    try {
      const res = await apiClient.post('/report-exports', {
        type, format, filters, ...(background ? { delivery: 'JOB' } : {}),
      }, { responseType: 'blob' });
      const result = await readExportResponse(res);
      if (result.kind === 'job') {
        setJobId(result.job.id);
        setMessage('Export queued.');
      } else {
        download(result.blob, `astrak-${type.toLowerCase()}.${format.toLowerCase()}`);
        setJobId('');
      }
    } catch (e) {
      let body;
      try {
        body = JSON.parse(await e.response?.data?.text());
      } catch {}
      setMessage(body?.error?.message || e.message || 'Export unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const getDownload = async () => {
    const details = job.data?.data?.data;
    if (!details?.downloadAvailable) return;
    setBusy(true);
    try {
      const res = await apiClient.get(`/report-exports/${jobId}/download`, { responseType: 'blob' });
      download(res.data, `astrak-${details.type.toLowerCase()}.${details.format.toLowerCase()}`);
    } catch (error) {
      if (error.response?.status === 410) {
        setMessage('This export expired. Generate a new export to download the report.');
        void job.refetch();
      } else {
        setMessage('Download unavailable or access has changed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const data = report.data?.data?.data;
  const meta = report.data?.data?.meta;
  const j = job.data?.data?.data;
  const exportPending = !!jobId && !job.error && shouldPollJob(j?.status);

  const columns = (data?.columns || []).map((c) => ({
    key: c.key,
    label: c.label,
    render: (r) => (r[c.key] == null ? '—' : typeof r[c.key] === 'object' ? JSON.stringify(r[c.key]) : String(r[c.key])),
  }));

  return (
    <div>
      <PageHeader
        title="Operational Reports & Export"
        description="Dates are inclusive Asia/Kolkata business dates. Results follow your project and site access scope."
        actions={
          hasPermission('reports.export') && (
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <select
                aria-label="Export format"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                style={{ padding: '0.45rem 0.65rem', borderRadius: '6px', border: '1px solid var(--color-border)' }}
              >
                {['CSV', 'XLSX', 'PDF'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <label><input type="checkbox" checked={background} onChange={event => setBackground(event.target.checked)} /> Run in background</label>
              <button className="btn btn-primary" disabled={busy || exportPending || !!report.error} onClick={exportReport}>
                <Download size={15} /> {busy ? 'Exporting…' : 'Export'}
              </button>
            </div>
          )
        }
      />

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setFilters(Object.fromEntries(Object.entries(form).filter(([, v]) => v)));
        }}
      >
        <label className="filter-field">
          Report Type
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {formatEnumLabel(t)}
              </option>
            ))}
          </select>
        </label>
        {[
          ['from', 'From', 'date'],
          ['through', 'Through', 'date'],
        ].map(([k, l, t]) => (
          <label key={k} className="filter-field">
            {l}
            <input type={t} min={k === 'through' ? form.from || undefined : undefined} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
          </label>
        ))}
        <label className="filter-field">Project <select value={form.projectId} onChange={e => setForm({ ...form, projectId: e.target.value, siteId: '' })}>
          <option value="">All projects</option>
          {projects.data?.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <label className="filter-field">Site <select value={form.siteId} onChange={e => setForm({ ...form, siteId: e.target.value })}>
          <option value="">All sites</option>
          {sites.data?.filter(site => !form.projectId || site.projectId === form.projectId).map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
        </select></label>
        <button type="submit" className="btn btn-secondary btn-sm">
          Apply Filters
        </button>
      </form>

      {message && <p role="status" style={{ marginBottom: '0.75rem' }}>{message}</p>}

      {jobId && (
        <section className="card" style={{ padding: '1rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>Export Job</strong> · <StatusBadge status={j?.status || 'QUEUED'} /> · <code>{jobId}</code>
            {job.error && <p role="alert">Export status is unavailable. <button onClick={() => job.refetch()}>Retry status</button></p>}
            {j?.status === 'FAILED' && <p role="alert">Export processing failed. You can request a new export.</p>}
            {j?.status === 'EXPIRED' && <p role="status">This export expired. Generate a new export to download the report.</p>}
          </div>
          {j?.downloadAvailable && (
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={getDownload}>
              Download Export
            </button>
          )}
        </section>
      )}

      <DataTable
        columns={columns}
        rows={data?.rows || []}
        rowKey={(r, i) => r.id || i}
        loading={report.isLoading}
        error={report.error ? report.error.response?.data?.error?.message || 'Unable to load report.' : null}
        onRetry={() => report.refetch()}
        emptyTitle="No report records found"
        emptyDescription="Adjust the report type or date filters to view operational data."
        page={page}
        totalPages={meta?.totalPages || 1}
        total={meta?.total}
        onPageChange={setPage}
      />
    </div>
  );
}
