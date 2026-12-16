import { AttachmentPanel } from '../../components/ui/AttachmentPanel';
import { EquipmentOperations } from './EquipmentOperations';
import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, useSearchParams } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { equipmentApi } from '../../api/equipment.api';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { MaintenanceAlert } from '../../components/ui/MaintenanceAlert';
import { EQUIPMENT_STATUS_LABELS } from '../../utils/constants';
import { useScopedOptions } from '../../api/scoped-options';
import { getMaintenanceDisplay } from '../../utils/maintenanceCalc';
import { Search, Filter, Plus, Clock, Wrench, RefreshCw, AlertCircle, Pencil } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';

export function EquipmentListPage() {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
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
  const [form, setForm] = useState({ equipmentCode: '', name: '', type: '', specifications: '{}', currentStatus: 'AVAILABLE', currentProjectId: '', currentSiteId: '', maintenanceIntervalHours: '250' });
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
  const { data, isPending: loading, error: queryError, refetch: fetchEquipment } = useQuery({
    queryKey: ['equipment', 'list', debouncedSearch, selectedStatus, availableToday, deployedToday, projectId, siteId, categoryId, sort, order, page],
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

  const handleCreate = async (event) => {
    event.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const specifications = JSON.parse(form.specifications || '{}');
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
      setForm({ equipmentCode: '', name: '', type: '', specifications: '{}', currentStatus: 'AVAILABLE', currentProjectId: '', currentSiteId: '', maintenanceIntervalHours: '250' });
    } catch (err) {
      setFormError(err.response?.data?.error?.message || err.message || 'Failed to create equipment');
    } finally {
      setSaving(false);
    }
  };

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
          {hasPermission(PERMISSIONS.EQUIPMENT_CREATE) && (
            <button className="btn btn-primary btn-sm" onClick={() => { setFormError(null); setShowCreateForm(true); }}>
              <Plus size={14} />
              <span>Register Equipment</span>
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={fetchEquipment} disabled={loading} title="Refresh fleet registry">
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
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

      {error && (
        <div className="card" style={{ padding: '1rem', marginBottom: '1.25rem', backgroundColor: 'var(--color-status-repair-bg)', border: '1px solid var(--color-status-repair-border)', color: 'var(--color-status-repair-text)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <EquipmentOperations />
      {(hasPermission('attachments.read') || hasPermission('attachments.upload')) && <AttachmentPanel />}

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
              placeholder="Search by equipment code, name, or model..."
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

      {/* Equipment Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Equipment Code</th>
              <th>Equipment Name</th>
              <th>Current Location</th>
              <th>Status</th>
              <th>Operating Hours</th>
              <th>250h Preventive Threshold</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  Loading fleet registry...
                </td>
              </tr>
            ) : error ? (
              <tr><td colSpan="7">Equipment records are unavailable.</td></tr>
            ) : equipmentList.length === 0 ? (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  No equipment records matched the criteria.
                </td>
              </tr>
            ) : (
              equipmentList.map((eq) => {
                const maint = getMaintenanceDisplay(eq.maintenanceSummary);
                return (
                  <tr key={eq.id}>
                    <td>
                      <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{eq.equipmentCode}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{eq.name}</div>
                    </td>
                    <td>
                      <div>{eq.currentSiteId ? siteNames.get(eq.currentSiteId) || 'Assigned site' : 'Site not assigned'}</div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                        {eq.currentProjectId ? projectNames.get(eq.currentProjectId) || 'Assigned project' : 'Project not assigned'}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={eq.currentStatus} />
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{eq.latestVerifiedHours?.toLocaleString() ?? '—'} hrs</div>
                      <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Verified meter</span>
                    </td>
                    <td>
                      <MaintenanceAlert
                        level={maint.alertLevel}
                        hoursRemaining={maint.hoursRemaining}
                      />
                      {maint.nextThreshold && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.125rem' }}>
                          Next: {maint.nextThreshold}h
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.375rem' }}>
                        {hasPermission(PERMISSIONS.EQUIPMENT_UPDATE) && (
                          <button
                            className="btn btn-secondary btn-sm"
                            title="Edit equipment name and location"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                            onClick={() => {
                              setEditingId(eq.id);
                              setForm({ equipmentCode: eq.equipmentCode || '', name: eq.name || '', type: eq.type || '', specifications: JSON.stringify(eq.specifications || {}), currentStatus: eq.currentStatus || 'AVAILABLE', currentProjectId: eq.currentProjectId || '', currentSiteId: eq.currentSiteId || '', maintenanceIntervalHours: String(eq.maintenanceIntervalHours || 250) });
                              setFormError(null);
                              setShowCreateForm(true);
                            }}
                          >
                            <Pencil size={12} />
                            <span>Edit</span>
                          </button>
                        )}
                        {hasPermission(PERMISSIONS.ALLOCATIONS_READ) && <NavLink
                          to={`/allocations?equipmentId=${eq.id}`}
                          className="btn btn-secondary btn-sm"
                          title="View allocation history"
                        >Allocation history</NavLink>}
                        {hasPermission(PERMISSIONS.READINGS_READ) && <NavLink
                          to={`/operating-hours?equipmentId=${eq.id}`}
                          className="btn btn-secondary btn-sm"
                          title="View and submit operating hours"
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                        >
                          <Clock size={12} />
                          <span>Hours</span>
                        </NavLink>}
                        {hasPermission(PERMISSIONS.MAINTENANCE_READ) && <NavLink
                          to={`/maintenance?equipmentId=${eq.id}`}
                          className="btn btn-primary btn-sm"
                          title="View work orders & 250h threshold"
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                        >
                          <Wrench size={12} />
                          <span>PM</span>
                        </NavLink>}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Equipment pages">
        <button type="button" className="btn btn-secondary btn-sm" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        {' '}Page {page} of {totalPages}{' '}
        <button type="button" className="btn btn-secondary btn-sm" disabled={loading || page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </nav>

      {showCreateForm && (
        <div className="card" style={{ marginTop: '1.25rem', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700 }}>{editingId ? 'Edit Equipment' : 'Register Equipment'}</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowCreateForm(false)}>Cancel</button>
          </div>
          {formError && <div className="card" style={{ padding: '0.75rem', marginBottom: '1rem', color: 'var(--color-status-repair-text)', backgroundColor: 'var(--color-status-repair-bg)' }}>{formError}</div>}
          <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {!editingId && <input required placeholder="Equipment code" value={form.equipmentCode} onChange={(e) => setForm({ ...form, equipmentCode: e.target.value })} />}
            <input placeholder="Equipment type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
            <label>Specifications (JSON object)<textarea value={form.specifications} onChange={(e) => setForm({ ...form, specifications: e.target.value })} /></label>
            <input required placeholder="Equipment name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            {!editingId && <select value={form.currentStatus} onChange={(e) => setForm({ ...form, currentStatus: e.target.value })}>
              {Object.entries(EQUIPMENT_STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>}
            <label>Project <select value={form.currentProjectId} disabled={projects.isPending} onChange={(e) => setForm({ ...form, currentProjectId: e.target.value, currentSiteId: '' })}>
              <option value="">No project</option>
              {form.currentProjectId && !projectNames.has(form.currentProjectId) && <option value={form.currentProjectId}>Current project</option>}
              {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.code} — {project.name}</option>)}
            </select></label>
            <label>Site <select value={form.currentSiteId} disabled={!form.currentProjectId || sites.isPending} onChange={(e) => setForm({ ...form, currentSiteId: e.target.value })}>
              <option value="">No site</option>
              {form.currentSiteId && !siteNames.has(form.currentSiteId) && <option value={form.currentSiteId}>Current site</option>}
              {sites.data?.filter((site) => site.projectId === form.currentProjectId).map((site) => <option key={site.id} value={site.id}>{site.code} — {site.name}</option>)}
            </select></label>
            {(projects.error || sites.error) && <p role="alert">Could not load location options.</p>}
            {!editingId && <input type="number" min="0.01" step="0.01" placeholder="Maintenance interval (hours)" value={form.maintenanceIntervalHours} onChange={(e) => setForm({ ...form, maintenanceIntervalHours: e.target.value })} />}
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Equipment'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
