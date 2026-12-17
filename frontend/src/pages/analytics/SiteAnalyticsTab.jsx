import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useScopedOptions } from '../../api/scoped-options';
import { ChartCard, ChartEmpty, friendlyReason, formatHours, truncateLabel } from './analytics-shared';
import { HorizontalBarChart } from './charts';
import { SkeletonChart } from '../../components/ui/Skeleton';
import { ErrorState, EmptyState } from '../../components/ui/StateBoxes';
import { DataTable } from '../../components/ui/DataTable';
import { Info } from 'lucide-react';

function Notice({ children }) {
  return (
    <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'var(--color-surface-raised)', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
      <Info size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
      <span>{children}</span>
    </div>
  );
}

const unitColumns = (siteLabel, projectLabel) => [
  { key: 'equipmentCode', label: 'Unit', render: (row) => <strong>{row.equipmentCode}</strong> },
  { key: 'name', label: 'Name', render: (row) => <span style={{ fontSize: '0.85rem' }}>{truncateLabel(row.name, 34)}</span> },
  { key: 'currentStatus', label: 'Status' },
  { key: 'site', label: 'Site', render: (row) => siteLabel(row.siteId) },
  { key: 'project', label: 'Project', render: (row) => projectLabel(row.projectId) },
  { key: 'periodHours', label: 'Verified Hours', align: 'right', render: (row) => formatHours(row.periodHours) },
];

export function SiteAnalyticsTab({ params }) {
  const query = useQuery({
    queryKey: ['analytics', 'sites', params],
    queryFn: () => apiClient.get('/analytics/sites', { params }),
  });
  const projectsQuery = useScopedOptions('scoped-projects');
  const sitesOptionsQuery = useScopedOptions('scoped-sites');

  const data = query.data?.data?.data;
  const charts = useMemo(() => {
    if (!data) return null;
    const sites = [...(data.sites || [])].sort((a, b) => b.equipmentCount - a.equipmentCount || b.verifiedHours - a.verifiedHours);
    const countRows = sites.map((row) => ({ name: truncateLabel(row.label, 26), full: row.label, value: row.equipmentCount }));
    const hoursRows = [...sites].sort((a, b) => b.verifiedHours - a.verifiedHours).map((row) => ({ name: truncateLabel(row.label, 26), full: row.label, value: row.verifiedHours }));
    const intensityRows = sites.filter((row) => row.equipmentCount > 0)
      .map((row) => ({ name: truncateLabel(row.label, 26), full: row.label, value: Math.round((row.verifiedHours / row.equipmentCount) * 10) / 10 }))
      .sort((a, b) => b.value - a.value);
    return { countRows, hoursRows, intensityRows, sites };
  }, [data]);

  const labels = useMemo(() => {
    const siteNames = new Map((sitesOptionsQuery.data || []).map((site) => [site.id, `${site.name} (${site.code})`]));
    const projectNames = new Map((projectsQuery.data || []).map((project) => [project.id, `${project.name} (${project.code})`]));
    return {
      site: (id) => (id ? siteNames.get(id) ?? 'Unassigned' : 'Unassigned'),
      project: (id) => (id ? projectNames.get(id) ?? '—' : '—'),
    };
  }, [sitesOptionsQuery.data, projectsQuery.data]);

  if (query.isLoading) return <SkeletonChart />;
  if (query.error) return <ErrorState message="Site analytics could not be loaded." onRetry={() => query.refetch()} />;
  if (!data) return <EmptyState title="No site data" description="No sites match the selected filters." />;

  const idleRows = data.idleEquipment || [];
  const underRows = data.underutilizedEquipment || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <Notice>
        {friendlyReason('SCHEDULED_SERVICEABLE_HOURS_NOT_CONFIGURED')} Site utilization percentages require serviceable-hour baselines; average verified hours per unit are shown as a proxy.
        {data.unassignedSiteEquipment > 0 && ` ${data.unassignedSiteEquipment} unit(s) have no current site assignment.`}
      </Notice>
      <div className="grid-cols-2">
        <ChartCard title="Equipment per Site" subtitle="Units currently assigned to each site" minHeight={300}>
          {charts.countRows.length ? <HorizontalBarChart data={charts.countRows} valueFormatter={(v) => `${v} units`} height={Math.max(260, charts.countRows.length * 34)} /> : <ChartEmpty />}
        </ChartCard>
        <ChartCard title="Operating Hours per Site" subtitle="Total verified hours recorded in the period" minHeight={300}>
          {charts.hoursRows.length ? <HorizontalBarChart data={charts.hoursRows} valueFormatter={formatHours} color="#1d4ed8" height={Math.max(260, charts.hoursRows.length * 34)} /> : <ChartEmpty message="No verified hour readings in this period." />}
        </ChartCard>
      </div>
      <ChartCard title="Average Verified Hours per Unit" subtitle="Period hours divided by units on site — utilization proxy" minHeight={300}>
        {charts.intensityRows.length ? <HorizontalBarChart data={charts.intensityRows} valueFormatter={(v) => `${v} h/unit`} color="#b45309" height={Math.max(260, charts.intensityRows.length * 34)} /> : <ChartEmpty message="No verified hour readings in this period." />}
      </ChartCard>
      <div className="grid-cols-2">
        <section className="card" style={{ padding: '1.25rem' }}>
          <div className="card-header" style={{ marginBottom: '0.75rem' }}>
            <div>
              <h2 className="card-title" style={{ fontSize: '0.95rem' }}>Idle Equipment</h2>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Available or idle units with no verified hours in the period</p>
            </div>
          </div>
          {idleRows.length ? (
            <div style={{ maxHeight: 320, overflowY: 'auto' }}><DataTable columns={unitColumns(labels.site, labels.project)} rows={idleRows} rowKey={(row) => row.equipmentId} /></div>
          ) : (
            <ChartEmpty message="No idle units detected for the selected filters." />
          )}
        </section>
        <section className="card" style={{ padding: '1.25rem' }}>
          <div className="card-header" style={{ marginBottom: '0.75rem' }}>
            <div>
              <h2 className="card-title" style={{ fontSize: '0.95rem' }}>Underutilized Deployed Units</h2>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Deployed units with the lowest verified hours in the period</p>
            </div>
          </div>
          {underRows.length ? (
            <div style={{ maxHeight: 320, overflowY: 'auto' }}><DataTable columns={unitColumns(labels.site, labels.project)} rows={underRows} rowKey={(row) => row.equipmentId} /></div>
          ) : (
            <ChartEmpty message="No deployed units match the selected filters." />
          )}
        </section>
      </div>
    </div>
  );
}
