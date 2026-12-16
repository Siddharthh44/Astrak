import { EquipmentOperations } from './EquipmentOperations';
import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, useSearchParams } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { equipmentApi } from '../../api/equipment.api';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { DataTable } from '../../components/ui/DataTable';
import { Drawer } from '../../components/ui/Drawer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/shadcn/tabs';
import toast from 'react-hot-toast';
import { EQUIPMENT_STATUS_LABELS } from '../../utils/constants';
import { useScopedOptions } from '../../api/scoped-options';
import { Search, Filter, Plus, Clock, Wrench, RefreshCw, Pencil } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

const emptyForm = { equipmentCode: '', name: '', type: '', specifications: '{}', currentStatus: 'AVAILABLE', currentProjectId: '', currentSiteId: '', maintenanceIntervalHours: '250' };

export function EquipmentListPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const activeTab = params.get('tab') === 'status' ? 'status' : 'registry';
  const selectedId = params.get('equipmentId');
  const canCreate = hasPermission(PERMISSIONS.EQUIPMENT_CREATE);
  const canEdit = hasPermission(PERMISSIONS.EQUIPMENT_UPDATE);
  const savingRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const changeTab = (tab) => setParams(current => {
    const next = new URLSearchParams(current);
    if (tab === 'registry') next.delete('tab');
    else next.set('tab', tab);
    return next;
  });
  const openDetails = (id) => setParams(current => {
    const next = new URLSearchParams(current);
    next.set('equipmentId', id);
    return next;
  });
  const linkedCode = params.get('q') || '';
  const [searchTerm, setSearchTerm] = useState(linkedCode);
  const [debouncedSearch, setDebouncedSearch] = useState(linkedCode);
  const selectedStatus = Object.hasOwn(EQUIPMENT_STATUS_LABELS, params.get('status')) ? params.get('status') : '';
  const availableToday = params.get('availability') === 'today';
  const deployedToday = params.get('deployment') === 'today';
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [siteId, setSiteId] = useState(params.get('siteId') || '');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState('equipmentCode');
  const [order, setOrder] = useState('asc');
  const [page, setPage] = useState(1);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const projects = useScopedOptions('scoped-projects', hasPermission(PERMISSIONS.PROJECTS_READ));
  const sites = useScopedOptions('scoped-sites', hasPermission(PERMISSIONS.SITES_READ));
  const projectNames = new Map(projects.data?.map(({ id, name }) => [id, name]));
  const siteNames = new Map(sites.data?.map(({ id, name }) => [id, name]));
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiClient.get('/equipment-categories', { params: { pageSize: 100 } }),
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  useEffect(() => { setSearchTerm(linkedCode); }, [linkedCode]);
  const { data, isPending: loading, isFetching, error: queryError, refetch: fetchEquipment } = useQuery({
    queryKey: ['equipment', 'list', debouncedSearch, selectedStatus, availableToday, deployedToday, projectId, siteId, categoryId, sort, order, page],
    enabled: activeTab === 'registry',
    queryFn: () => equipmentApi.getEquipmentList({
      q: debouncedSearch || undefined,
      status: selectedStatus || undefined,
      availableToday: availableToday ? 'true' : undefined,
      deployedToday: deployedToday ? 'true' : undefined,
      projectId: projectId || undefined,
      siteId: projectId && siteId ? siteId : undefined,
      categoryId: categoryId || undefined,
      sort, order, page, pageSize: 25,
    }),
  });
  const equipmentList = data?.data?.data || [];
  const totalPages = Math.max(data?.data?.meta?.totalPages || 0, 1);
  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages);
  }, [data, page, totalPages]);
  const error = queryError && (queryError.response?.data?.error?.message || queryError.message || 'Failed to load equipment list');

  const refreshEquipment = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        activeTab === 'registry' ? fetchEquipment() : queryClient.refetchQueries({ queryKey: ['fleet-categories'], type: 'active' }),
        ...(selectedId ? ['equipment-detail', 'equipment-timeline', 'equipment-availability'].map(
          (key) => queryClient.refetchQueries({ queryKey: [key, selectedId], type: 'active' }),
        ) : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const openForm = (eq) => {
    setEditingId(eq?.id || null);
    setForm(eq ? {
      ...emptyForm, equipmentCode: eq.equipmentCode, name: eq.name, type: eq.type || '',
      specifications: JSON.stringify(eq.specifications || {}), currentStatus: eq.currentStatus,
      currentProjectId: eq.currentProjectId || '', currentSiteId: eq.currentSiteId || '',
    } : emptyForm);
    setFormError(null);
    setShowCreateForm(true);
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (savingRef.current || !(editingId ? canEdit : canCreate)) return;
    savingRef.current = true;
    setFormError(null);
    setSaving(true);
    try {
      if (!form.name.trim() || (!editingId && !form.equipmentCode.trim())) {
        throw new Error('Enter an equipment code and name.');
      }
      let specifications;
      try {
        specifications = JSON.parse(form.specifications || '{}');
      } catch {
        throw new Error('Enter valid JSON for specifications.');
      }
      if (!specifications || Array.isArray(specifications) || typeof specifications !== 'object' || Object.values(specifications).some(v => v !== null && !['string','number','boolean'].includes(typeof v))) throw new Error('Specifications must be a JSON object with scalar values.');
      const payload = editingId
        ? {
            name: form.name.trim(),
            ...(form.type.trim() ? {type: form.type.trim()} : {}), specifications,
            currentProjectId: form.currentProjectId.trim() || null,
            currentSiteId: form.currentSiteId.trim() || null,
          }
        : {
            equipmentCode: form.equipmentCode.trim(),
            name: form.name.trim(),
            ...(form.type.trim() ? {type: form.type.trim()} : {}), specifications,
            currentStatus: form.currentStatus,
            currentProjectId: form.currentProjectId.trim() || null,
            currentSiteId: form.currentSiteId.trim() || null,
            maintenanceIntervalHours: Number(form.maintenanceIntervalHours),
          };
      if (editingId) {
        await equipmentApi.updateEquipment(editingId, payload);
      } else {
        await equipmentApi.createEquipment(payload);
      }
      setShowCreateForm(false);
      setEditingId(null);
      toast.success(editingId ? 'Equipment updated.' : 'Equipment registered.');
      setForm(emptyForm);
    } catch (err) {
      const failure = err.response?.data?.error;
      const details = failure?.details?.map(({ field, message }) => field ? `${field}: ${message}` : message);
      setFormError(details?.length ? details.join(' ') : failure?.message || err.message || 'Unable to save equipment.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const columns = [
    { key: 'equipmentCode', label: 'Equipment Code', render: (eq) => <button type="button" className="registry-detail-link" onClick={() => openDetails(eq.id)}>{eq.equipmentCode}</button> },
    { key: 'name', label: 'Equipment Name' },
    { key: 'location', label: 'Current Location', render: (eq) => <>{eq.currentSiteId ? siteNames.get(eq.currentSiteId) || 'Assigned site' : 'Site not assigned'}<small className="cell-caption">{eq.currentProjectId ? projectNames.get(eq.currentProjectId) || 'Assigned project' : 'Project not assigned'}</small></> },
    { key: 'currentStatus', label: 'Status', render: (eq) => <StatusBadge status={eq.currentStatus} /> },
    { key: 'actions', label: 'Actions', render: (eq) => (
      <div className="record-actions">
        {canEdit && <button className="btn btn-secondary btn-sm" type="button" onClick={() => openForm(eq)}><Pencil size={12} /> Edit</button>}
        {hasPermission(PERMISSIONS.ALLOCATIONS_READ) && <NavLink className="btn btn-secondary btn-sm" to={`/allocations?equipmentId=${eq.id}`}>Allocation history</NavLink>}
        {hasPermission(PERMISSIONS.READINGS_READ) && <NavLink className="btn btn-secondary btn-sm" to={`/operating-hours?equipmentId=${eq.id}`}><Clock size={12} /> Hours</NavLink>}
        {hasPermission(PERMISSIONS.MAINTENANCE_READ) && <NavLink className="btn btn-primary btn-sm" to={`/maintenance?equipmentId=${eq.id}`}><Wrench size={12} /> PM</NavLink>}
        {(hasPermission('attachments.read') || hasPermission('attachments.upload')) && <NavLink className="btn btn-secondary btn-sm" to={`/attachments?equipmentId=${eq.id}`}>Attachments</NavLink>}
      </div>
    ) },
  ];

  return (
    <div>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
            Equipment Master Inventory
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Centralized fleet registry across projects, sites, and central equipment pools
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {canCreate && (
            <button className="btn btn-primary btn-sm" onClick={() => openForm()}>
              <Plus size={14} />
              <span>Register Equipment</span>
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={refreshEquipment} disabled={refreshing || (activeTab === 'registry' && isFetching)} aria-busy={refreshing} title="Refresh equipment">
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          {hasPermission(PERMISSIONS.READINGS_READ) && <NavLink to="/operating-hours" className="btn btn-secondary btn-sm">
            <Clock size={14} />
            <span>Operating Hours</span>
          </NavLink>}
          {hasPermission(PERMISSIONS.MAINTENANCE_READ) && <NavLink to="/maintenance" className="btn btn-primary btn-sm">
            <Wrench size={14} />
            <span>250h Maintenance</span>
          </NavLink>}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={changeTab} activationMode="manual">
        <TabsList className="workspace-tabs" aria-label="Equipment workspace">
          <TabsTrigger value="registry">Equipment Registry</TabsTrigger>
          <TabsTrigger value="status">Equipment Status and Availability</TabsTrigger>
        </TabsList>
        <TabsContent value="registry">
      {/* Filter & Search Bar */}
      <div className="card" style={{ marginBottom: '1.25rem', padding: '1rem' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1', minWidth: '240px' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--color-text-muted)',
              }}
            />
            <input
              type="text"
              aria-label="Search equipment registry"
              maxLength={200}
              placeholder="Search by equipment code, name, or model…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem 0.5rem 2.25rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={16} style={{ color: 'var(--color-text-muted)' }} />
            <select
              value={selectedStatus}
              aria-label="Operational status"
              onChange={(e) => {
                const next = new URLSearchParams(params);
                if (e.target.value) next.set('status', e.target.value);
                else next.delete('status');
                setParams(next);
                setPage(1);
              }}
              style={{
                padding: '0.5rem 0.75rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
                outline: 'none',
              }}
            >
              <option value="">All Operational Statuses</option>
              {Object.entries(EQUIPMENT_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <label>Project <select value={projectId} onChange={e => { setProjectId(e.target.value); setSiteId(''); setPage(1); }}>
            <option value="">All projects</option>
            {projects.data?.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select></label>
          <label>Site <select value={siteId} disabled={!projectId} onChange={e => { setSiteId(e.target.value); setPage(1); }}>
            <option value="">All sites</option>
            {sites.data?.filter(site => site.projectId === projectId).map(site => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select></label>
          <label>Category <select value={categoryId} onChange={e => { setCategoryId(e.target.value); setPage(1); }}>
            <option value="">All categories</option>
            {categories.data?.data?.data?.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          <label>Sort by <select value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}>
            <option value="equipmentCode">Equipment code</option><option value="name">Name</option>
            <option value="currentStatus">Status</option><option value="updatedAt">Last update</option>
          </select></label>
          <label>Order <select value={order} onChange={e => { setOrder(e.target.value); setPage(1); }}>
            <option value="asc">Ascending</option><option value="desc">Descending</option>
          </select></label>
          {deployedToday && <button type="button" onClick={() => {
            const next = new URLSearchParams(params);
            next.delete('deployment');
            setParams(next);
            setPage(1);
          }}>Clear currently deployed filter</button>}
          <label><input type="checkbox" checked={availableToday} onChange={e => {
            const next = new URLSearchParams(params);
            if (e.target.checked) next.set('availability', 'today');
            else next.delete('availability');
            setParams(next);
            setPage(1);
          }} /> Available today</label>
        </div>
      </div>

          <DataTable columns={columns} rows={equipmentList} loading={loading} error={error}
            onRetry={fetchEquipment} emptyTitle="No equipment matches the current filters"
            emptyDescription="Change the search or filters to view more equipment."
            page={page} totalPages={totalPages} total={data?.data?.meta?.total}
            onPageChange={setPage} paginationLabel="Equipment pages" />
        </TabsContent>
        <TabsContent value="status" forceMount hidden={activeTab !== 'status'}>
          <EquipmentOperations active={activeTab === 'status'} projects={projects.data} sites={sites.data} />
        </TabsContent>
      </Tabs>

      <Drawer open={showCreateForm} onClose={() => { if (!savingRef.current) setShowCreateForm(false); }}
        title={editingId ? 'Edit Equipment' : 'Register Equipment'} subtitle="Enter the equipment identity and its current assignment.">
        <form className="workspace-form" onSubmit={handleCreate}>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <fieldset disabled={saving} className="workspace-form">
            {!editingId && <label>Equipment code<input required maxLength={80} value={form.equipmentCode} onChange={(e) => setForm({ ...form, equipmentCode: e.target.value })} /></label>}
            <label>Equipment name<input required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Equipment type<input maxLength={80} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} /></label>
            {!editingId && <label>Initial status<select value={form.currentStatus} onChange={(e) => setForm({ ...form, currentStatus: e.target.value })}>
              {Object.entries(EQUIPMENT_STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>}
            <label>Project<select aria-label="Project" value={form.currentProjectId} disabled={projects.isLoading} onChange={(e) => setForm({ ...form, currentProjectId: e.target.value, currentSiteId: '' })}>
              <option value="">No project</option>
              {form.currentProjectId && !projectNames.has(form.currentProjectId) && <option value={form.currentProjectId}>Current project</option>}
              {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.code} — {project.name}</option>)}
            </select></label>
            <label>Site<select aria-label="Site" value={form.currentSiteId} disabled={!form.currentProjectId || sites.isLoading} onChange={(e) => setForm({ ...form, currentSiteId: e.target.value })}>
              <option value="">No site</option>
              {form.currentSiteId && !siteNames.has(form.currentSiteId) && <option value={form.currentSiteId}>Current site</option>}
              {sites.data?.filter((site) => site.projectId === form.currentProjectId).map((site) => <option key={site.id} value={site.id}>{site.code} — {site.name}</option>)}
            </select></label>
            {(projects.error || sites.error) && <p role="alert">Could not load location options.</p>}
            {!editingId && hasPermission('maintenance.configure') && <label>Maintenance interval (hours)<input required type="number" min="0.01" max="100000" step="any" value={form.maintenanceIntervalHours} onChange={(e) => setForm({ ...form, maintenanceIntervalHours: e.target.value })} /></label>}
            <label>Specifications (JSON object)<textarea rows={3} value={form.specifications} onChange={(e) => setForm({ ...form, specifications: e.target.value })} /></label>
          </fieldset>
          <div className="form-actions">
            <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => setShowCreateForm(false)}>Cancel</button>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Equipment'}</button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
