import React, { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge, formatEnumLabel } from '../../components/ui/StatusBadge';
import { Drawer } from '../../components/ui/Drawer';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState, ErrorState } from '../../components/ui/StateBoxes';
import { Plus, CalendarCheck, History, Info } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { MaintenanceAlert } from '../../components/ui/MaintenanceAlert';
import { EQUIPMENT_STATUS_LABELS } from '../../utils/constants';
import { getMaintenanceDisplay } from '../../utils/maintenanceCalc';
import { EquipmentStateActions } from './EquipmentStateActions';

export function EquipmentOperations({ active, projects = [], sites = [] }) {
  const { hasPermission } = useAuth();
  const [category, setCategory] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('equipmentId') || '';
  const setSelectedId = (id) => setParams(current => {
    const next = new URLSearchParams(current);
    if (id) next.set('equipmentId', id);
    else next.delete('equipmentId');
    return next;
  });
  const [drawerTab, setDrawerTab] = useState('overview');
  const [assignment, setAssignment] = useState(null);
  const [dates, setDates] = useState({ from: '', through: '' });
  const [range, setRange] = useState(null);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ status: '', projectId: '', siteId: '', availability: '' });
  const updateFilters = (next) => {
    setFilters(current => ({ ...current, ...next }));
    setPage(1);
  };
  const projectNames = new Map(projects.map(project => [project.id, project.name]));
  const siteNames = new Map(sites.map(site => [site.id, site.name]));

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiClient.get('/equipment-categories', { params: { pageSize: 100 } }),
  });

  const fleet = useQuery({
    queryKey: ['fleet-categories', category, filters, page],
    enabled: active,
    queryFn: () => apiClient.get('/equipment', { params: {
      page, pageSize: 25, categoryId: category || undefined,
      status: filters.status || undefined, projectId: filters.projectId || undefined, siteId: filters.siteId || undefined,
      availableToday: filters.availability === 'available' ? 'true' : undefined,
      deployedToday: filters.availability === 'deployed' ? 'true' : undefined,
    } }),
  });

  const detail = useQuery({
    queryKey: ['equipment-detail', selectedId],
    queryFn: () => apiClient.get(`/equipment/${selectedId}`),
    enabled: !!selectedId,
  });

  const timeline = useQuery({
    queryKey: ['equipment-timeline', selectedId],
    queryFn: () => apiClient.get(`/equipment/${selectedId}/timeline`, { params: { pageSize: 100 } }),
    enabled: !!selectedId,
  });

  const availability = useQuery({
    queryKey: ['equipment-availability', selectedId, range],
    queryFn: () => apiClient.get(`/equipment/${selectedId}/availability`, { params: range }),
    enabled: !!selectedId && !!range,
  });

  const createCategory = useMutation({
    mutationFn: () => apiClient.post('/equipment-categories', { code, name }),
    onSuccess: () => {
      setCode('');
      setName('');
    },
  });

  const assignCategory = useMutation({
    mutationFn: () => apiClient.patch(`/equipment/${selectedId}`, { categoryId: assignment || null }),
    onSuccess: () => setAssignment(null),
  });

  const rows = fleet.data?.data?.data || [];
  const meta = fleet.data?.data?.meta;
  const cats = categories.data?.data?.data || [];
  const catNameById = Object.fromEntries(cats.map((c) => [c.id, c.name]));
  const item = detail.data?.data?.data;
  const timelineItems = timeline.data?.data?.data || [];
  const availData = availability.data?.data?.data;

  const columns = [
    { key: 'equipmentCode', label: 'Equipment ID', render: (r) => <strong>{r.equipmentCode}</strong> },
    { key: 'name', label: 'Equipment Name' },
    { key: 'categoryId', label: 'Category', render: (r) => catNameById[r.categoryId] || r.type || 'Uncategorized' },
    { key: 'location', label: 'Project / Site', render: (r) => <>
      {r.currentProjectId ? projectNames.get(r.currentProjectId) || 'Assigned project' : 'Project not assigned'}
      <small className="cell-caption">{r.currentSiteId ? siteNames.get(r.currentSiteId) || 'Assigned site' : 'Site not assigned'}</small>
    </> },
    {
      key: 'manufacturer',
      label: 'Make / Model',
      render: (r) => [r.manufacturer || r.make, r.model].filter(Boolean).join(' ') || '—',
    },
    { key: 'currentStatus', label: 'Status', render: (r) => <StatusBadge status={r.currentStatus} /> },
    {
      key: 'latestVerifiedHours',
      label: 'Verified Hours',
      align: 'right',
      render: (r) => (r.latestVerifiedHours != null ? `${Number(r.latestVerifiedHours).toLocaleString()} hrs` : '—'),
    },
    { key: 'maintenanceSummary', label: 'Preventive Threshold', render: (row) => {
      const { alertLevel, hoursRemaining, nextThreshold } = getMaintenanceDisplay(row.maintenanceSummary);
      return <><MaintenanceAlert level={alertLevel} hoursRemaining={hoursRemaining} />
        {nextThreshold != null && <small className="cell-caption">Next: {nextThreshold}h</small>}</>;
    } },
    { key: 'availability', label: 'Availability', render: (row) =>
      <button className="btn btn-secondary btn-sm" type="button" onClick={(event) => {
        event.stopPropagation();
        setSelectedId(row.id);
        setRange(null);
        setDrawerTab('availability');
      }}>Check dates</button> },
  ];

  return (
    <>
    {active && <section className="card" style={{ marginTop: '1.5rem', padding: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Categories, Details & Availability</h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
            Filter fleet assets by category, inspect specifications, check date-range availability, and view operational timelines.
          </p>
        </div>
      </div>

      <div className="filter-bar">
        <label className="filter-field">Operational status
          <select value={filters.status} onChange={(event) => updateFilters({ status: event.target.value })}>
            <option value="">All statuses</option>
            {Object.entries(EQUIPMENT_STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
        </label>
        <label className="filter-field">Availability
          <select aria-label="Availability" value={filters.availability} onChange={(event) => updateFilters({ availability: event.target.value })}>
            <option value="">All equipment</option>
            <option value="available">Available today</option>
            <option value="deployed">Deployed today</option>
          </select>
        </label>
        <label className="filter-field">Project
          <select value={filters.projectId} onChange={(event) => updateFilters({ projectId: event.target.value, siteId: '' })}>
            <option value="">All projects</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label className="filter-field">Site
          <select value={filters.siteId} disabled={!filters.projectId} onChange={(event) => updateFilters({ siteId: event.target.value })}>
            <option value="">All sites</option>
            {sites.filter(site => site.projectId === filters.projectId).map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select>
        </label>
        <label className="filter-field">
          Category Filter
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </label>

        {hasPermission('settings.manage') && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCategory.mutate();
            }}
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end', marginLeft: 'auto' }}
          >
            <label className="filter-field" style={{ minWidth: '130px' }}>
              New Category Code
              <input required placeholder="e.g. EARTHMOVING" value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            <label className="filter-field" style={{ minWidth: '160px' }}>
              Category Name
              <input required placeholder="e.g. Earthmoving" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-secondary btn-sm" disabled={createCategory.isPending}>
              <Plus size={14} /> {createCategory.isPending ? 'Creating…' : 'Create Category'}
            </button>
          </form>
        )}
      </div>

      {(categories.error || createCategory.error || assignCategory.error) && (
        <p role="alert" style={{ color: 'var(--color-danger)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
          {(createCategory.error || assignCategory.error)?.response?.data?.error?.message || 'Category operation failed.'}
        </p>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        loading={fleet.isLoading}
        error={fleet.error ? 'Unable to load equipment list.' : null}
        onRetry={() => fleet.refetch()}
        emptyTitle="No equipment matches these operating filters"
        emptyDescription="Change the filters to see more fleet assets."
        onRowClick={(r) => {
          setSelectedId(r.id);
          setAssignment(r.categoryId || '');
          setRange(null);
          setDrawerTab('overview');
        }}
        page={page}
        totalPages={meta?.totalPages || 1}
        paginationLabel="Equipment status pages"
        total={meta?.total}
        onPageChange={setPage}
      />
    </section>}

      <Drawer
        open={!!selectedId}
        onClose={() => { setSelectedId(''); setAssignment(null); setRange(null); setDrawerTab('overview'); }}
        title={item ? `${item.equipmentCode} — ${item.name}` : 'Equipment Details'}
        subtitle={item ? `${catNameById[item.categoryId] || item.type || 'Asset'} · ${formatEnumLabel(item.currentStatus)}` : undefined}
      >
        {detail.isLoading ? (
          <p>Loading equipment details…</p>
        ) : detail.error ? (
          <ErrorState message="Unable to load equipment details." onRetry={() => detail.refetch()} />
        ) : (
          item && (
            <>
              <Tabs
                active={drawerTab}
                onChange={setDrawerTab}
                tabs={[
                  { value: 'overview', label: 'Overview' },
                  { value: 'availability', label: 'Availability' },
                  { value: 'timeline', label: 'Timeline', count: timelineItems.length },
                ]}
              />

              {drawerTab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
                    <div>
                      <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>Status</div>
                      <div style={{ marginTop: '0.25rem' }}><StatusBadge status={item.currentStatus} /></div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>Verified Hours</div>
                      <div style={{ fontWeight: 600 }}>{item.latestVerifiedHours != null ? `${item.latestVerifiedHours} hrs` : '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>Manufacturer / Make</div>
                      <div style={{ fontWeight: 600 }}>{item.manufacturer || item.make || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>Model</div>
                      <div style={{ fontWeight: 600 }}>{item.model || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>Serial Number</div>
                      <div style={{ fontWeight: 600 }}>{item.serialNumber || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem' }}>PM Interval</div>
                      <div style={{ fontWeight: 600 }}>{item.maintenanceIntervalHours || 250} hrs</div>
                    </div>
                  </div>

                  {hasPermission('equipment.update') && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        assignCategory.mutate();
                      }}
                      style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}
                    >
                      <label className="filter-field" style={{ flex: 1 }}>
                        Assigned Category
                        <select value={assignment ?? item.categoryId ?? ''} onChange={(e) => setAssignment(e.target.value)}>
                          <option value="">Uncategorized</option>
                          {cats
                            .filter((c) => c.active || c.id === assignment)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={assignCategory.isPending || assignment === null}>
                        {assignCategory.isPending ? 'Saving…' : 'Save Category'}
                      </button>
                    </form>
                  )}
                  {assignCategory.error && <p role="alert">{assignCategory.error.response?.data?.error?.message || 'Unable to save category.'}</p>}
                  <EquipmentStateActions key={item.id} equipment={item} reload={detail.refetch} />
                  {(hasPermission('attachments.read') || hasPermission('attachments.upload')) &&
                    <Link to={`/attachments?equipmentId=${item.id}`}>View equipment attachments</Link>}

                  <div>
                    <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.75rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Info size={13} /> Technical Specifications
                    </div>
                    <pre style={{ background: 'var(--color-surface-raised)', padding: '0.75rem', borderRadius: '8px', fontSize: '0.8rem', whiteSpace: 'pre-wrap', margin: 0 }}>
                      {item.specifications && Object.keys(item.specifications).length > 0 ? JSON.stringify(item.specifications, null, 2) : 'No specifications recorded.'}
                    </pre>
                  </div>
                </div>
              )}

              {drawerTab === 'availability' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setRange({ ...dates });
                    }}
                    style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}
                  >
                    <label className="filter-field">
                      From
                      <input required type="date" value={dates.from} onChange={(e) => setDates({ ...dates, from: e.target.value })} />
                    </label>
                    <label className="filter-field">
                      Through
                      <input required type="date" min={dates.from} value={dates.through} onChange={(e) => setDates({ ...dates, through: e.target.value })} />
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm">
                      <CalendarCheck size={14} /> Check Availability
                    </button>
                  </form>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', margin: 0 }}>
                    Dates are inclusive; a released unit can be redeployed on the next business date, subject to backend checks.
                  </p>
                  {availability.isFetching ? (
                    <p>Checking availability…</p>
                  ) : availability.error ? (
                    <ErrorState message={availability.error.response?.data?.error?.message || 'Availability check failed.'} />
                  ) : (
                    range &&
                    availData && (
                      <div className="card" style={{ padding: '1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                          <strong>Availability Result</strong>
                          <StatusBadge status={availData.confirmedAvailability ? 'AVAILABLE' : 'UNAVAILABLE'} />
                        </div>
                        {availData.blockingReasons?.length > 0 && <ul>
                          {availData.blockingReasons.map(reason => <li key={reason}>{reason}</li>)}
                        </ul>}
                        {availData.commitments?.length > 0 && <ul aria-label="Allocation commitments">
                          {availData.commitments.map(commitment => <li key={commitment.id}>
                            {commitment.plannedDeploymentDate.slice(0, 10)} to {commitment.expectedReleaseDate?.slice(0, 10) || 'open ended'}
                            {' · '}{formatEnumLabel(commitment.status)}
                            {hasPermission('allocations.read') && <> · <Link to={`/allocations?allocationId=${commitment.id}`}>Open allocation</Link></>}
                          </li>)}
                        </ul>}
                      </div>
                    )
                  )}
                </div>
              )}

              {drawerTab === 'timeline' && (
                <div>
                  {timeline.isLoading ? (
                    <p>Loading timeline…</p>
                  ) : timeline.error ? (
                    <ErrorState message="Timeline unavailable." onRetry={() => timeline.refetch()} />
                  ) : !timelineItems.length ? (
                    <EmptyState icon={History} title="No timeline events" description="No lifecycle events have been recorded for this asset yet." />
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {timelineItems.map((ev) => (
                        <div key={ev.id} style={{ padding: '0.75rem', borderLeft: '3px solid var(--color-primary)', background: 'var(--color-surface-raised)', borderRadius: '0 8px 8px 0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                            <strong>{formatEnumLabel(ev.eventType)}</strong>
                            <span style={{ color: 'var(--color-text-secondary)' }}>{new Date(ev.occurredAt).toLocaleString()}</span>
                          </div>
                          {ev.sourceRecord?.type && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', marginTop: '0.25rem' }}>
                              Source: {formatEnumLabel(ev.sourceRecord.type)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )
        )}
      </Drawer>
    </>
  );
}
