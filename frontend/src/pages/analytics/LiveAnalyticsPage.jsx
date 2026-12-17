import React, { Suspense, lazy, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useScopedOptions } from '../../api/scoped-options';
import { PageHeader } from '../../components/ui/PageHeader';
import { KpiCard } from '../../components/ui/KpiCard';
import { Tabs } from '../../components/ui/Tabs';
import { Combobox } from '../../components/ui/Combobox';
import { SkeletonChart, SkeletonKpiCard } from '../../components/ui/Skeleton';
import { RefreshCw, Truck, Container, Wrench, Gauge, Clock } from 'lucide-react';
import { EQUIPMENT_STATUS_LABELS } from '../../utils/constants';
import { friendlyReason, formatHours } from './analytics-shared';
import { Info } from 'lucide-react';

const FleetOverviewTab = lazy(() => import('./FleetOverviewTab').then((module) => ({ default: module.FleetOverviewTab })));
const ProjectAnalyticsTab = lazy(() => import('./ProjectAnalyticsTab').then((module) => ({ default: module.ProjectAnalyticsTab })));
const SiteAnalyticsTab = lazy(() => import('./SiteAnalyticsTab').then((module) => ({ default: module.SiteAnalyticsTab })));
const MaintenanceAnalyticsTab = lazy(() => import('./MaintenanceAnalyticsTab').then((module) => ({ default: module.MaintenanceAnalyticsTab })));

const TABS = [
  { value: 'fleet', label: 'Fleet Overview' },
  { value: 'projects', label: 'Project Analytics' },
  { value: 'sites', label: 'Site Analytics' },
  { value: 'maintenance', label: 'Maintenance Analytics' },
];

const TAB_COMPONENTS = {
  fleet: FleetOverviewTab,
  projects: ProjectAnalyticsTab,
  sites: SiteAnalyticsTab,
  maintenance: MaintenanceAnalyticsTab,
};

function localDay(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return date.toLocaleDateString('en-CA');
}

function defaultFilters(projectId = '') {
  return {
    from: localDay(-30),
    through: localDay(0),
    projectId,
    siteId: '',
    categoryId: '',
    status: '',
  };
}

function toQueryParams(filters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== '' && value !== undefined && value !== null),
  );
}

export function LiveAnalyticsPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const initialProject = searchParams.get('projectId') || '';
  const [form, setForm] = useState(() => defaultFilters(initialProject));
  const [applied, setApplied] = useState(() => defaultFilters(initialProject));
  const [activeTab, setActiveTab] = useState('fleet');

  const params = useMemo(() => toQueryParams(applied), [applied]);

  const projectsQuery = useScopedOptions('scoped-projects');
  const sitesQuery = useScopedOptions('scoped-sites', true, applied.projectId ? { projectId: applied.projectId } : {});
  const categoriesQuery = useQuery({
    queryKey: ['equipment-categories', 'analytics-filter'],
    queryFn: () => apiClient.get('/equipment-categories', { params: { pageSize: 100, active: true } }),
  });

  const fleetQuery = useQuery({
    queryKey: ['analytics', 'fleet', params],
    queryFn: () => apiClient.get('/analytics/fleet', { params }),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['analytics'] });
    projectsQuery.refetch();
    sitesQuery.refetch();
    categoriesQuery.refetch();
  };

  const fleet = fleetQuery.data?.data?.data;
  const totals = fleet?.totals;
  const isFetching = fleetQuery.isFetching || projectsQuery.isFetching || sitesQuery.isFetching;

  const projectOptions = useMemo(() => [
    { value: '', label: 'All Projects' },
    ...(projectsQuery.data || []).map((project) => ({ value: project.id, label: `${project.name} (${project.code})`, hint: project.code })),
  ], [projectsQuery.data]);

  const siteOptions = useMemo(() => [
    { value: '', label: 'All Sites' },
    ...(sitesQuery.data || []).map((site) => ({ value: site.id, label: `${site.name} (${site.code})`, hint: site.code })),
  ], [sitesQuery.data]);

  const categoryRows = categoriesQuery.data?.data?.data || categoriesQuery.data?.data || [];
  const categoryOptions = useMemo(() => [
    { value: '', label: 'All Categories' },
    ...(Array.isArray(categoryRows) ? categoryRows : []).map((category) => ({ value: category.id, label: category.name || category.code, hint: category.code })),
  ], [categoryRows]);

  const ActiveTab = TAB_COMPONENTS[activeTab];

  return (
    <div>
      <PageHeader
        title="Utilization & Fleet Analytics"
        description="Fleet, project, site and maintenance metrics."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={refresh} disabled={isFetching}>
            <RefreshCw size={14} className={isFetching ? 'spin' : ''} />
            {isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      />

      <form
        className="filter-bar"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied({ ...form });
        }}
      >
        <label className="filter-field">
          From
          <input required type="date" value={form.from} onChange={(event) => setForm({ ...form, from: event.target.value })} />
        </label>
        <label className="filter-field">
          Through
          <input required type="date" min={form.from} value={form.through} onChange={(event) => setForm({ ...form, through: event.target.value })} />
        </label>
        <label className="filter-field">
          Project
          <Combobox value={form.projectId} onChange={(value) => setForm({ ...form, projectId: value, siteId: '' })} options={projectOptions} placeholder="All Projects" searchPlaceholder="Search projects…" loading={projectsQuery.isLoading} />
        </label>
        <label className="filter-field">
          Site
          <Combobox value={form.siteId} onChange={(value) => setForm({ ...form, siteId: value })} options={siteOptions} placeholder="All Sites" searchPlaceholder="Search sites…" loading={sitesQuery.isLoading} />
        </label>
        <label className="filter-field">
          Category
          <Combobox value={form.categoryId} onChange={(value) => setForm({ ...form, categoryId: value })} options={categoryOptions} placeholder="All Categories" searchPlaceholder="Search categories…" loading={categoriesQuery.isLoading} />
        </label>
        <label className="filter-field">
          Status
          <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
            <option value="">All Statuses</option>
            {Object.entries(EQUIPMENT_STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-sm">Apply Filters</button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            const defaults = defaultFilters(initialProject);
            setForm(defaults);
            setApplied(defaults);
          }}
        >
          Reset Filters
        </button>
      </form>

      {fleetQuery.isLoading ? (
        <div className="grid-cols-4" style={{ marginBottom: '1.5rem' }}>
          <SkeletonKpiCard /><SkeletonKpiCard /><SkeletonKpiCard /><SkeletonKpiCard />
        </div>
      ) : totals ? (
        <>
          <div className="grid-cols-4" style={{ marginBottom: '1.5rem' }}>
            <KpiCard label="Tracked Equipment" value={totals.equipment} icon={Truck} subtitle="Within selected filters" />
            <KpiCard label="Available & Idle" value={totals.available} icon={Container} tone="success" subtitle="Ready for deployment" />
            <KpiCard label="Deployed" value={totals.deployed} icon={Gauge} tone="info" subtitle="In use, allocated or in transport" />
            <KpiCard label="Under Repair" value={totals.underRepair} icon={Wrench} tone="danger" subtitle="Includes maintenance holds" />
            <KpiCard label="Verified Hours (period)" value={formatHours(totals.verifiedHoursInPeriod)} icon={Clock} subtitle="Recorded meter deltas" />
          </div>
          {totals.unavailableReason && (
            <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'var(--color-surface-raised)', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
              <span>{friendlyReason(totals.unavailableReason)}</span>
            </div>
          )}
        </>
      ) : null}


      <div style={{ marginTop: '1.5rem' }}>
        <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab} />
        <Suspense fallback={<SkeletonChart />}>
          <ActiveTab key={activeTab} params={params} />
        </Suspense>
      </div>
    </div>
  );
}
