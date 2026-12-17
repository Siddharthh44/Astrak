import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { ChartCard, ChartEmpty, PALETTE, STATUS_COLORS, AVAILABILITY_BUCKETS, friendlyReason, formatHours } from './analytics-shared';
import { DonutChart, HorizontalBarChart, VerticalBarChart } from './charts';
import { SkeletonChart } from '../../components/ui/Skeleton';
import { ErrorState, EmptyState } from '../../components/ui/StateBoxes';
import { Info } from 'lucide-react';

function Notice({ children }) {
  return (
    <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'var(--color-surface-raised)', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
      <Info size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
      <span>{children}</span>
    </div>
  );
}

export function FleetOverviewTab({ params }) {
  const query = useQuery({
    queryKey: ['analytics', 'fleet', params],
    queryFn: () => apiClient.get('/analytics/fleet', { params }),
  });

  if (query.isLoading) return <SkeletonChart />;
  if (query.error) return <ErrorState message="Fleet overview could not be loaded." onRetry={() => query.refetch()} />;
  const data = query.data?.data?.data;
  if (!data) return <EmptyState title="No fleet data" description="No equipment records match the selected filters." />;

  const statusData = (data.statusDistribution || []).map((row) => ({ name: row.status, value: row.count }));
  const statusColorMap = Object.fromEntries(statusData.map((row) => [row.name, STATUS_COLORS[row.name] ?? PALETTE[statusData.indexOf(row) % PALETTE.length]]));
  const categoryData = (data.categoryDistribution || []).map((row, index) => ({ name: row.label, value: row.count, fill: PALETTE[index % PALETTE.length] }));
  const availabilityData = AVAILABILITY_BUCKETS.map((bucket) => ({ name: bucket.label, value: data.totals[bucket.key] ?? 0, fill: bucket.color })).filter((row) => row.value > 0);
  const topHours = (data.topEquipment || []).map((row) => ({ name: row.equipmentCode, value: row.periodHours, label: `${row.name} · ${row.currentStatus}` }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {data.totals?.unavailableReason && <Notice>{friendlyReason(data.totals.unavailableReason)}</Notice>}
      <div className="grid-cols-2">
        <ChartCard title="Equipment by Operational Status" subtitle="Current status projection within filters">
          {statusData.length ? <DonutChart data={statusData} colors={statusColorMap} height={280} /> : <ChartEmpty />}
        </ChartCard>
        <ChartCard title="Equipment by Category" subtitle="Count of units per equipment category">
          {categoryData.length ? <VerticalBarChart data={categoryData} valueKey="value" color="#991b1b" height={280} valueFormatter={(v) => `${v}`} nameFormatter={(v) => v} /> : <ChartEmpty />}
        </ChartCard>
      </div>
      <div className="grid-cols-2">
        <ChartCard title="Availability Split" subtitle="Available, deployed, maintenance and repair buckets">
          {availabilityData.length ? <DonutChart data={availabilityData} colors={Object.fromEntries(availabilityData.map((row) => [row.name, row.fill]))} height={280} /> : <ChartEmpty />}
        </ChartCard>
        <ChartCard title="Top 10 Units by Verified Hours" subtitle="Operating hours recorded in the selected period">
          {topHours.length ? <HorizontalBarChart data={topHours} valueFormatter={formatHours} height={280} /> : <ChartEmpty message="No verified hour readings in this period." />}
        </ChartCard>
      </div>
    </div>
  );
}
