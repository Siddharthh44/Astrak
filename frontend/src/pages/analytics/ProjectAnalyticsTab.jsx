import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { ChartCard, ChartEmpty, PALETTE, STATUS_COLORS, friendlyReason, formatHours, truncateLabel } from './analytics-shared';
import { HorizontalBarChart, GroupedBarChart, MultiLineChart, StackedBarChart } from './charts';
import { SkeletonChart } from '../../components/ui/Skeleton';
import { ErrorState, EmptyState } from '../../components/ui/StateBoxes';
import { DataTable } from '../../components/ui/DataTable';
import { Info } from 'lucide-react';

const STACK_PRIORITY = ['IN_USE', 'AVAILABLE', 'IDLE', 'IN_TRANSPORT', 'UNDER_REPAIR', 'UNDER_PREVENTIVE_MAINTENANCE', 'UNDER_INSPECTION', 'ALLOCATED', 'AWAITING_DEPLOYMENT', 'DECOMMISSIONED'];

function Notice({ children }) {
  return (
    <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'var(--color-surface-raised)', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
      <Info size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
      <span>{children}</span>
    </div>
  );
}

export function ProjectAnalyticsTab({ params }) {
  const query = useQuery({
    queryKey: ['analytics', 'projects', params],
    queryFn: () => apiClient.get('/analytics/projects', { params }),
  });

  const data = query.data?.data?.data;
  const charts = useMemo(() => {
    if (!data) return null;
    const projects = data.projects || [];
    const byCount = [...projects].sort((a, b) => b.equipmentCount - a.equipmentCount || a.label.localeCompare(b.label));
    const equipmentRows = byCount.map((row) => ({ name: truncateLabel(row.label, 30), full: row.label, value: row.equipmentCount }));

    const statusKeys = [...new Set(projects.flatMap((row) => Object.keys(row.statusCounts || {})))];
    const ordered = [...STACK_PRIORITY.filter((key) => statusKeys.includes(key)), ...statusKeys.filter((key) => !STACK_PRIORITY.includes(key)).sort()];
    const segments = ordered.slice(0, 7).map((key, index) => ({
      key,
      name: key.replace(/_/g, ' '),
      color: STATUS_COLORS[key] ?? PALETTE[index % PALETTE.length],
    }));
    const stackedRows = byCount.map((row) => {
      const entry = { name: truncateLabel(row.label, 18), full: row.label };
      for (const segment of segments) entry[segment.key] = row.statusCounts?.[segment.key] ?? 0;
      const other = Object.entries(row.statusCounts || {}).filter(([key]) => !segments.some((segment) => segment.key === key)).reduce((sum, [, value]) => sum + value, 0);
      entry.Other = other;
      return entry;
    });
    if (ordered.length > 7) segments.push({ key: 'Other', name: 'Other', color: '#94a3b8' });

    const trend = data.utilizationTrend || { labels: [], series: [] };
    const trendRows = (trend.labels || []).map((label, index) => {
      const row = { period: label };
      for (const series of trend.series || []) row[series.projectId] = series.points?.[index]?.hours ?? 0;
      return row;
    });
    const trendLines = (trend.series || []).map((series, index) => ({ key: series.projectId, name: truncateLabel(series.label, 26), color: PALETTE[index % PALETTE.length] }));

    const demandRows = [...(data.demandVsAvailability || [])]
      .sort((a, b) => (b.shortfallQuantity + b.requiredQuantity) - (a.shortfallQuantity + a.requiredQuantity))
      .slice(0, 12)
      .map((row) => ({ name: truncateLabel(row.label, 22), full: row.label, required: row.requiredQuantity, confirmed: row.confirmedQuantity, shortfall: row.shortfallQuantity }));

    const shortfallRows = (data.demandVsAvailability || []).filter((row) => row.shortfallQuantity > 0)
      .sort((a, b) => b.shortfallQuantity - a.shortfallQuantity);

    return { equipmentRows, stackedRows, segments, trendRows, trendLines, demandRows, shortfallRows, projects };
  }, [data]);

  if (query.isLoading) return <SkeletonChart />;
  if (query.error) return <ErrorState message="Project analytics could not be loaded." onRetry={() => query.refetch()} />;
  if (!data) return <EmptyState title="No project data" description="No projects match the selected filters." />;

  const anyUtilization = (data.projects || []).some((row) => row.utilizationPercent !== null && row.utilizationPercent !== undefined);
  const trendHasData = charts?.trendRows?.some((row) => Object.keys(row).some((key) => key !== 'period' && row[key] > 0));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {data.period?.bucket && (
        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
          Trend buckets: {data.period.bucket === 'week' ? 'weekly' : 'monthly'} · Period {data.period.from || 'start'} → {data.period.through || 'present'}
        </p>
      )}
      {!anyUtilization && <Notice>{friendlyReason('SCHEDULED_SERVICEABLE_HOURS_NOT_CONFIGURED')}</Notice>}
      <div className="grid-cols-2">
        <ChartCard title="Equipment Allocated per Project" subtitle="Units currently assigned to each project" minHeight={300}>
          {charts.equipmentRows.length ? <HorizontalBarChart data={charts.equipmentRows} valueFormatter={(v) => `${v} units`} height={Math.max(260, charts.equipmentRows.length * 34)} /> : <ChartEmpty />}
        </ChartCard>
        <ChartCard title="Demand vs Confirmed Supply" subtitle="Required vs confirmed equipment per project" minHeight={300}>
          {charts.demandRows.length ? <GroupedBarChart data={charts.demandRows} bars={[{ key: 'required', name: 'Required', color: '#991b1b' }, { key: 'confirmed', name: 'Confirmed', color: '#059669' }, { key: 'shortfall', name: 'Shortfall', color: '#dc2626' }]} height={Math.max(260, charts.demandRows.length * 46)} /> : <ChartEmpty />}
        </ChartCard>
      </div>
      <ChartCard title="Equipment Status Across Projects" subtitle="Stacked operational status per project" minHeight={320}>
        {charts.stackedRows.length ? <StackedBarChart data={charts.stackedRows} segments={charts.segments} height={Math.max(280, charts.stackedRows.length * 52)} /> : <ChartEmpty />}
      </ChartCard>
      <ChartCard title="Project-wise Verified Hours Trend" subtitle="Verified operating hours per bucket" minHeight={300}>
        {trendHasData ? <MultiLineChart data={charts.trendRows} lines={charts.trendLines} height={300} valueFormatter={formatHours} /> : <ChartEmpty message="No verified hour readings in this period." />}
      </ChartCard>
      {charts.shortfallRows.length > 0 && (
        <section className="card" style={{ padding: '1.25rem' }}>
          <div className="card-header" style={{ marginBottom: '0.75rem' }}>
            <div>
              <h2 className="card-title" style={{ fontSize: '0.95rem' }}>Requirement Shortfalls</h2>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Projects where confirmed supply is below recorded demand</p>
            </div>
          </div>
          <div style={{ maxHeight: 320, overflowY: 'auto' }}>
            <DataTable
              columns={[
                { key: 'label', label: 'Project' },
                { key: 'requiredQuantity', label: 'Required', align: 'right' },
                { key: 'confirmedQuantity', label: 'Confirmed', align: 'right' },
                { key: 'shortfallQuantity', label: 'Shortfall', align: 'right', render: (row) => <strong style={{ color: '#dc2626' }}>{row.shortfallQuantity}</strong> },
              ]}
              rows={charts.shortfallRows}
              rowKey={(row) => row.projectId}
            />
          </div>
        </section>
      )}
    </div>
  );
}
