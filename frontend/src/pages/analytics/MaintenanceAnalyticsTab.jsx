import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { ChartCard, ChartEmpty, MAINTENANCE_STATES, formatHours, truncateLabel } from './analytics-shared';
import { DonutChart, HorizontalBarChart, MultiLineChart } from './charts';
import { SkeletonChart } from '../../components/ui/Skeleton';
import { ErrorState, EmptyState } from '../../components/ui/StateBoxes';
import { Info } from 'lucide-react';

function Notice({ children }) {
  return (
    <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'var(--color-surface-raised)', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
      <Info size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
      <span>{children}</span>
    </div>
  );
}

export function MaintenanceAnalyticsTab({ params }) {
  const query = useQuery({
    queryKey: ['analytics', 'maintenance', params],
    queryFn: () => apiClient.get('/analytics/maintenance', { params }),
  });

  const data = query.data?.data?.data;
  const charts = useMemo(() => {
    if (!data) return null;
    const stateData = MAINTENANCE_STATES.map((state) => ({ name: state.label, value: data.stateCounts?.[state.key] ?? 0, fill: state.color })).filter((row) => row.value > 0);
    const stateColorMap = Object.fromEntries(stateData.map((row) => [row.name, row.fill]));

    const priorityRows = [...(data.approachingThreshold || [])]
      .sort((a, b) => (a.hoursUntilNextMaintenance ?? Number.MAX_SAFE_INTEGER) - (b.hoursUntilNextMaintenance ?? Number.MAX_SAFE_INTEGER))
      .slice(0, 15)
      .map((row) => ({
        name: row.equipmentCode,
        label: `${truncateLabel(row.name, 30)} · ${row.alertLevel}`,
        value: row.hoursUntilNextMaintenance ?? 0,
        raw: row,
      }));

    const trends = data.trends || { labels: [], workOrdersCreated: [], workOrdersCompleted: [], breakdownsReported: [] };
    const trendRows = (trends.labels || []).map((label, index) => ({
      period: label,
      created: trends.workOrdersCreated?.[index]?.count ?? 0,
      completed: trends.workOrdersCompleted?.[index]?.count ?? 0,
      breakdowns: trends.breakdownsReported?.[index]?.count ?? 0,
    }));
    const trendHasData = trendRows.some((row) => row.created + row.completed + row.breakdowns > 0);

    const downtimeRows = [...(data.downtime?.comparison || [])]
      .sort((a, b) => b.downtimeHours - a.downtimeHours)
      .map((row) => ({ name: row.equipmentCode ?? 'Unknown', value: row.downtimeHours, orders: row.workOrders }));

    return { stateData, stateColorMap, priorityRows, trendRows, trendHasData, downtimeRows };
  }, [data]);

  if (query.isLoading) return <SkeletonChart />;
  if (query.error) return <ErrorState message="Maintenance analytics could not be loaded." onRetry={() => query.refetch()} />;
  if (!data) return <EmptyState title="No maintenance data" description="No maintenance records match the selected filters." />;

  const downtime = data.downtime || { recordedWorkOrders: 0, completedWorkOrders: 0, totalDowntimeHours: 0 };
  const coverage = downtime.completedWorkOrders > 0 ? `${downtime.recordedWorkOrders} of ${downtime.completedWorkOrders}` : '0';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {data.stateCounts?.NO_DATA > 0 && (
        <Notice>
          {data.stateCounts.NO_DATA} unit(s) have no recorded maintenance baseline (last service hours or interval), so their maintenance state cannot be determined. Record service history to include them in due/overdue tracking.
        </Notice>
      )}
      <div className="grid-cols-2">
        <ChartCard title="Maintenance State Distribution" subtitle={`${data.equipmentTracked ?? 0} tracked units`}>
          {charts.stateData.length ? <DonutChart data={charts.stateData} colors={charts.stateColorMap} height={280} /> : <ChartEmpty />}
        </ChartCard>
        <ChartCard title="Approaching Service Threshold" subtitle="Units closest to their next preventive service (negative = overdue)">
          {charts.priorityRows.length ? (
            <HorizontalBarChart
              data={charts.priorityRows}
              valueFormatter={(v) => (v < 0 ? `${Math.abs(v)} h overdue` : `${v} h left`)}
              height={Math.max(260, charts.priorityRows.length * 30)}
            />
          ) : (
            <ChartEmpty message="No units are approaching a service threshold." />
          )}
        </ChartCard>
      </div>
      <ChartCard title="Maintenance & Breakdown Trend" subtitle="Work orders created/completed and breakdowns reported per bucket" minHeight={300}>
        {charts.trendHasData ? (
          <MultiLineChart
            data={charts.trendRows}
            lines={[
              { key: 'created', name: 'Work orders created', color: '#991b1b' },
              { key: 'completed', name: 'Work orders completed', color: '#059669' },
              { key: 'breakdowns', name: 'Breakdowns reported', color: '#d97706' },
            ]}
            height={300}
          />
        ) : (
          <ChartEmpty message="No work orders or breakdowns in this period." />
        )}
      </ChartCard>
      <ChartCard title="Equipment Downtime" subtitle={`Recorded downtime: ${formatHours(downtime.totalDowntimeHours)} · coverage: ${coverage} completed work orders`} minHeight={280}>
        {charts.downtimeRows.length ? (
          <HorizontalBarChart data={charts.downtimeRows} valueFormatter={formatHours} color="#dc2626" height={Math.max(240, charts.downtimeRows.length * 32)} />
        ) : (
          <ChartEmpty message="Downtime hours are recorded on completed work orders; none are available for this period." />
        )}
      </ChartCard>
    </div>
  );
}
