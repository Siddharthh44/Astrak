import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { KpiCard } from '../../components/ui/KpiCard';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState } from '../../components/ui/StateBoxes';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/shadcn/chart';
import { Skeleton } from '@/components/shadcn/skeleton';
import { Clock, Wrench, Truck, AlertTriangle, Info } from 'lucide-react';

function defaultDates() {
  const through = new Date();
  const from = new Date(through.getTime() - 30 * 86400000);
  return {
    from: from.toISOString().slice(0, 10),
    through: through.toISOString().slice(0, 10),
    projectId: '',
    siteId: '',
  };
}

export function LiveAnalyticsPage() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(() => ({ ...defaultDates(), projectId: searchParams.get('projectId') || '', siteId: searchParams.get('siteId') || '' }));
  const [params, setParams] = useState(() => {
    const d = defaultDates();
    return { from: d.from, through: d.through, projectId: searchParams.get('projectId') || undefined, siteId: searchParams.get('siteId') || undefined };
  });
  const [type, setType] = useState('utilization');
  const { siteId, ...period } = params;
  const filteredPeriod = type === 'utilization' ? { ...period, siteId } : period;

  const query = useQuery({
    queryKey: ['analytics', type, filteredPeriod],
    queryFn: ({ signal }) =>
      apiClient.get(`/analytics/${type}`, {
        signal,
        params:
          type === 'idle'
            ? { ...(params.projectId ? { projectId: params.projectId } : {}), asOf: params.through }
            : type === 'availability' && params.from < new Date().toISOString().slice(0, 10)
              ? { ...period, from: new Date().toISOString().slice(0, 10) }
              : filteredPeriod,
      }),
    enabled: !!params,
  });

  const projectsQuery = useQuery({
    queryKey: ['project-options'],
    queryFn: () => apiClient.get('/projects', { params: { pageSize: 100 } }),
  });

  const sitesQuery = useQuery({
    queryKey: ['site-options', form.projectId],
    queryFn: () => apiClient.get('/sites', { params: { pageSize: 100, projectId: form.projectId } }),
    enabled: type === 'utilization' && Boolean(form.projectId),
  });
  const data = query.data?.data?.data;
  const projects = projectsQuery.data?.data?.data || [];
  const sites = sitesQuery.data?.data?.data || [];
  const chartData = (data?.series ?? []).map(({ label, operatingHours }) => ({ name: label, hours: operatingHours }));
  const totalVerifiedHours = chartData.reduce((sum, row) => sum + row.hours, 0);

  return (
    <div>
      <PageHeader
        title="Utilization & Fleet Analytics"
        description="Backend-calculated operational metrics, verified operating hours, and demand shortfall analysis."
      />

      <form
        className="filter-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setParams(Object.fromEntries(Object.entries(form).filter(([, v]) => v)));
        }}
      >
        <label className="filter-field">
          Analysis View
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {[
              { value: 'utilization', label: 'Utilization Summary' },
              { value: 'idle', label: 'Idle & Availability Class' },
              { value: 'availability', label: 'Forward Availability' },
              { value: 'demand', label: 'Requirement Shortfalls' },
            ].map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-field">
          From
          <input required type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        </label>
        <label className="filter-field">
          Through
          <input required type="date" min={form.from} value={form.through} onChange={(e) => setForm({ ...form, through: e.target.value })} />
        </label>
        <label className="filter-field">
          Project
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, siteId: '' })}>
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </label>
        {type === 'utilization' && <label className="filter-field">
          Site
          <select value={form.siteId} disabled={!form.projectId || sitesQuery.isPending} onChange={(event) => setForm({ ...form, siteId: event.target.value })}>
            <option value="">All sites</option>
            {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select>
        </label>}
        <button type="submit" className="btn btn-primary btn-sm">
          Apply Filters
        </button>
      </form>

      {type === 'utilization' && data && <div className="kpi-grid">
        <KpiCard
          label="Total Verified Hours"
          value={chartData.length ? totalVerifiedHours.toLocaleString() : '—'}
          icon={Clock}
          subtitle="Verified meter deltas in the selected period"
          tone="info"
        />
        <KpiCard
          label="Tracked Assets"
          value={data.trackedEquipmentCount}
          icon={Truck}
          subtitle="In selected project scope"
        />
            <KpiCard label="Unallocated Assets" value={data.unallocatedCount ?? 0} icon={AlertTriangle} tone="warning" subtitle="In selected period" />
            <KpiCard label="Under Maintenance" value={data.underMaintenanceCount ?? 0} icon={Wrench} tone="danger" subtitle="Current projection" />
      </div>}

      {chartData.length > 0 && (
        <section className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1rem', margin: '0 0 1rem' }}>Verified Operating Hours by Equipment</h2>
          <div style={{ width: '100%', height: 280 }}>
            <ChartContainer className="h-full w-full aspect-auto" config={{ hours: { label: 'Verified hours', color: 'var(--color-primary)' } }}>
              <BarChart accessibilityLayer data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="hours" fill="var(--color-hours)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </div>
        </section>
      )}

      {query.isPending ? (
        <div className="card" style={{ padding: '1.5rem' }}>
          <Skeleton role="status" aria-label="Loading analytics" className="mb-3 h-5 w-1/2" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ) : query.error ? (
        <ErrorState
          message={query.error.response?.data?.error?.message || 'Analytics unavailable.'}
          onRetry={() => query.refetch()}
        />
      ) : (
        data && (
          <section className="card" style={{ padding: '1.25rem' }}>
            {data.unavailableReason && ['utilization', 'idle'].includes(type) && (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', padding: '0.75rem', borderRadius: '8px', background: 'var(--color-surface-raised)', marginBottom: '1rem', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                <Info size={16} />
                <span>{type === 'utilization' ? 'Utilization percentage requires a recorded serviceable schedule.' : 'Historical idle duration requires continuous equipment eligibility evidence.'}</span>
              </div>
            )}

            {type === 'idle' && Array.isArray(data.items) ? (
              <DataTable
                columns={[
                  { key: 'code', label: 'Equipment ID', render: (r) => <strong>{r.equipment?.equipmentCode}</strong> },
                  { key: 'name', label: 'Equipment Name', render: (r) => r.equipment?.name },
                  { key: 'status', label: 'Current Status', render: (r) => <StatusBadge status={r.equipment?.currentStatus} /> },
                  { key: 'availabilityClass', label: 'Availability Class', render: (r) => <StatusBadge status={r.availabilityClass} /> },
                  { key: 'hours', label: 'Verified Hours', align: 'right', render: (r) => `${r.equipment?.latestVerifiedHours ?? 0} hrs` },
                ]}
                rows={data.items}
                rowKey={(r) => r.equipment?.id}
              />
            ) : type === 'demand' && Array.isArray(data.shortfalls) ? (
              <DataTable
                columns={[
                  { key: 'equipmentType', label: 'Equipment Type' },
                  { key: 'requiredQuantity', label: 'Required', align: 'right' },
                  { key: 'confirmedQuantity', label: 'Confirmed', align: 'right' },
                  { key: 'shortfallQuantity', label: 'Shortfall', align: 'right' },
                ]}
                rows={data.shortfalls}
                rowKey={(r) => r.requirementId}
                emptyTitle="No requirement shortfalls"
                emptyDescription="All active requirements in this period are covered."
              />
            ) : type === 'utilization' ? (
              !chartData.length && <p>No verified operating-hour deltas were recorded in the selected period.</p>
            ) : (
              <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.85rem', margin: 0 }}>{JSON.stringify(data, null, 2)}</pre>
            )}
          </section>
        )
      )}
    </div>
  );
}
