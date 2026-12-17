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
import { Search, Filter, Plus, Clock, Wrench, RefreshCw, AlertCircle, Pencil, X, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { Modal } from '../../components/ui/Modal';
import { Tabs } from '../../components/ui/Tabs';

const EMPTY_FORM = {
  equipmentCode: '', name: '', categoryId: '', type: '', manufacturer: '', model: '',
  serialNumber: '', ownershipType: '', specifications: '{}', currentStatus: 'AVAILABLE',
  currentProjectId: '', currentSiteId: '', maintenanceIntervalHours: '250', remarks: '',
};
const OWNERSHIP_TYPES = ['OWNED', 'LEASED', 'HIRED'];

export function EquipmentListPage() {
  const { hasPermission } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const selectedStatus = Object.hasOwn(EQUIPMENT_STATUS_LABELS, params.get('status')) ? params.get('status') : '';
  const availableToday = params.get('availability') === 'today';
  const deployedToday = params.get('deployment') === 'today';
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [siteId, setSiteId] = useState(params.get('siteId') || '');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState('equipmentCode');
  const [order, setOrder] = useState('asc');
  const [page, setPage] = useState(1);
  const [activeTab, setActiveTab] = useState(() => (params.get('tab') === 'management' ? 'management' : 'details'));
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formError, setFormError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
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
  const { data, isFetching: loading, error: queryError, refetch: fetchEquipment } = useQuery({
    queryKey: ['equipment', 'list', debouncedSearch, selectedStatus, availableToday, deployedToday, projectId, siteId, categoryId, sort, order, page],
    queryFn: () => equipmentApi.getEquipmentList({
      q: debouncedSearch || undefined,
      status: selectedStatus || undefined,
      availableToday: availableToday ? 'true' : undefined,
      deployedToday: deployedToday ? 'true' : undefined,
      projectId: projectId || undefined,
      siteId: projectId && siteId ? siteId : undefined,
      categoryId: categoryId || undefined,
      sort, order, page, pageSize: 10,
    }),
  });
  const equipmentList = data?.data?.data || [];
  const categoryRows = categories.data?.data?.data || [];
  const totalPages = Math.max(data?.data?.meta?.totalPages || 0, 1);
  const totalRecords = data?.data?.meta?.total ?? 0;
  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages);
  }, [data, page, totalPages]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const error = queryError && (queryError.response?.data?.error?.message || queryError.message || 'Failed to load equipment list');

  const openCreateDialog = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowCreateForm(true);
  };

  const openEditDialog = (eq) => {
    setEditingId(eq.id);
    setForm({
      ...EMPTY_FORM,
      equipmentCode: eq.equipmentCode || '',
      name: eq.name || '',
      categoryId: eq.categoryId || '',
      type: eq.type || '',
      manufacturer: eq.manufacturer || '',
      model: eq.model || '',
      serialNumber: eq.serialNumber || '',
      ownershipType: eq.ownershipType || '',
      specifications: JSON.stringify(eq.specifications || {}),
      currentStatus: eq.currentStatus || 'AVAILABLE',
      currentProjectId: eq.currentProjectId || '',
      currentSiteId: eq.currentSiteId || '',
      maintenanceIntervalHours: String(eq.maintenanceIntervalHours || 250),
      remarks: eq.remarks || '',
    });
    setFormError(null);
    setShowCreateForm(true);
  };

  const closeDialog = () => {
    if (saving) return;
    setShowCreateForm(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const specifications = JSON.parse(form.specifications || '{}');
      if (!specifications || Array.isArray(specifications) || typeof specifications !== 'object' || Object.values(specifications).some(v => v !== null && !['string','number','boolean'].includes(typeof v))) throw new Error('Specifications must be a JSON object with scalar values.');
      const intervalHours = Number(form.maintenanceIntervalHours);
      if (!Number.isFinite(intervalHours) || intervalHours <= 0 || intervalHours > 100000) throw new Error('Maintenance interval must be a number between 0 and 100,000 hours.');
      const text = (value) => value.trim() || null;
      const shared = {
        name: form.name.trim(),
        categoryId: form.categoryId || null,
        ...(text(form.type) ? { type: text(form.type) } : {}),
        manufacturer: text(form.manufacturer),
        model: text(form.model),
        serialNumber: text(form.serialNumber),
        ownershipType: form.ownershipType || null,
        specifications,
        currentProjectId: form.currentProjectId || null,
        currentSiteId: form.currentProjectId ? form.currentSiteId || null : null,
        maintenanceIntervalHours: intervalHours,
        remarks: text(form.remarks),
      };
      if (editingId) {
        await equipmentApi.updateEquipment(editingId, shared);
        setNotice({ kind: 'success', text: `Equipment "${form.name.trim()}" updated successfully.` });
      } else {
        await equipmentApi.createEquipment({
          ...shared,
          equipmentCode: form.equipmentCode.trim(),
          currentStatus: form.currentStatus,
        });
        setNotice({ kind: 'success', text: `Equipment "${form.name.trim()}" registered successfully.` });
      }
      setShowCreateForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      setFormError(err.response?.data?.error?.message || err.message || 'Failed to save equipment');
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
            <button className="btn btn-primary btn-sm" onClick={openCreateDialog}>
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

      {notice && (
        <div
          role="status"
          style={{
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            backgroundColor: notice.kind === 'success' ? 'var(--color-status-available-bg)' : 'var(--color-status-repair-bg)',
            border: `1px solid ${notice.kind === 'success' ? 'var(--color-status-available-border)' : 'var(--color-status-repair-border)'}`,
            color: notice.kind === 'success' ? 'var(--color-status-available-text)' : 'var(--color-status-repair-text)',
            fontSize: '0.875rem',
            fontWeight: 600,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={16} />
            {notice.text}
          </span>
          <button type="button" className="btn-icon" style={{ padding: '0.25rem' }} onClick={() => setNotice(null)} aria-label="Dismiss notification">
            <X size={14} />
          </button>
        </div>
      )}

      <Tabs
        active={activeTab}
        onChange={setActiveTab}
        tabs={[
          { value: 'management', label: 'Equipment Status & Management' },
          { value: 'details', label: 'Categories, Details & Availability' },
        ]}
      />

      <div style={{ display: activeTab === 'management' ? 'block' : 'none' }}>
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
            {categoryRows.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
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
      <div className="table-wrapper">
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '13%' }}>Equipment Code</th>
              <th style={{ width: '25%' }}>Equipment Name</th>
              <th style={{ width: '13%' }}>Status</th>
              <th style={{ width: '17%' }}>Operating Hours</th>
              <th style={{ width: '20%' }}>250h Preventive Threshold</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  Loading fleet registry...
                </td>
              </tr>
            ) : error ? (
              <tr><td colSpan="6">Equipment records are unavailable.</td></tr>
            ) : equipmentList.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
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
                            onClick={() => openEditDialog(eq)}
                          >
                            <Pencil size={12} />
                            <span>Edit</span>
                          </button>
                        )}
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
      <div className="table-pagination">
        <span className="table-pagination-info">
          Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          {totalRecords > 0 && <> · {totalRecords} total</>}
        </span>
        <div className="table-pagination-controls">
          <button type="button" className="btn btn-secondary btn-sm" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={loading || page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
      </div>
      </div>

      <div style={{ display: activeTab === 'details' ? 'block' : 'none' }}>
        <EquipmentOperations />
      </div>

      <Modal
        open={showCreateForm}
        onClose={closeDialog}
        title={editingId ? 'Edit Equipment' : 'Register Equipment'}
        subtitle={editingId ? 'Update asset details, category, and location.' : 'Add a new asset to the fleet registry.'}
        maxWidth="640px"
        busy={saving}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={closeDialog} disabled={saving}>Cancel</button>
            <button className="btn btn-primary" type="submit" form="equipment-form" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Register equipment'}</button>
          </>
        }
      >
        <form id="equipment-form" onSubmit={handleCreate}>
          {formError && (
            <div role="alert" style={{ padding: '0.75rem', marginBottom: '1rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--color-status-repair-bg)', border: '1px solid var(--color-status-repair-border)', color: 'var(--color-status-repair-text)', fontSize: '0.85rem' }}>
              {formError}
            </div>
          )}
          <div style={{ display: 'grid', gap: '0.875rem', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Equipment code *
                    <input required disabled={!!editingId} maxLength={80} placeholder="e.g. EX-200" value={form.equipmentCode} onChange={(e) => setForm({ ...form, equipmentCode: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Equipment name *
                    <input required maxLength={200} placeholder="e.g. CAT 320 Excavator" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Category
                    <select value={form.categoryId} disabled={categories.isPending} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} style={inputStyle}>
                      <option value="">Uncategorized</option>
                      {form.categoryId && !categoryRows.some((c) => c.id === form.categoryId) && <option value={form.categoryId}>Current category</option>}
                      {categoryRows.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Type / class
                    <input maxLength={80} placeholder="e.g. Excavator" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Manufacturer
                    <input maxLength={200} placeholder="e.g. Caterpillar" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Model
                    <input maxLength={200} placeholder="e.g. 320 GC" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Serial number
                    <input maxLength={120} value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Ownership
                    <select value={form.ownershipType} onChange={(e) => setForm({ ...form, ownershipType: e.target.value })} style={inputStyle}>
                      <option value="">Not specified</option>
                      {OWNERSHIP_TYPES.map((value) => <option key={value} value={value}>{value.charAt(0) + value.slice(1).toLowerCase()}</option>)}
                    </select>
                  </label>
                  {!editingId && (
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                      Initial status
                      <select value={form.currentStatus} onChange={(e) => setForm({ ...form, currentStatus: e.target.value })} style={inputStyle}>
                        {Object.entries(EQUIPMENT_STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                    </label>
                  )}
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Project
                    <select value={form.currentProjectId} disabled={projects.isPending} onChange={(e) => setForm({ ...form, currentProjectId: e.target.value, currentSiteId: '' })} style={inputStyle}>
                      <option value="">No project</option>
                      {form.currentProjectId && !projectNames.has(form.currentProjectId) && <option value={form.currentProjectId}>Current project</option>}
                      {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.code} — {project.name}</option>)}
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Site
                    <select value={form.currentSiteId} disabled={!form.currentProjectId || sites.isPending} onChange={(e) => setForm({ ...form, currentSiteId: e.target.value })} style={inputStyle}>
                      <option value="">No site</option>
                      {form.currentSiteId && !siteNames.has(form.currentSiteId) && <option value={form.currentSiteId}>Current site</option>}
                      {sites.data?.filter((site) => site.projectId === form.currentProjectId).map((site) => <option key={site.id} value={site.id}>{site.code} — {site.name}</option>)}
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    PM interval (hours)
                    <input type="number" min="0.01" max="100000" step="0.01" required value={form.maintenanceIntervalHours} onChange={(e) => setForm({ ...form, maintenanceIntervalHours: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                    Remarks
                    <input maxLength={2000} placeholder="Optional notes" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary)', gridColumn: '1 / -1' }}>
                    Specifications (JSON object)
                    <textarea rows={3} value={form.specifications} onChange={(e) => setForm({ ...form, specifications: e.target.value })} style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '0.8rem', resize: 'vertical' }} />
                  </label>
                </div>
                {(projects.error || sites.error || categories.error) && <p role="alert" style={{ color: 'var(--color-status-repair-text)', fontSize: '0.8rem', marginTop: '0.75rem' }}>Could not load some form options.</p>}
        </form>
      </Modal>
    </div>
  );
}

const inputStyle = {
  width: '100%',
  padding: '0.5rem 0.75rem',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border)',
  backgroundColor: 'var(--color-surface)',
  color: 'var(--color-text-primary)',
  fontSize: '0.875rem',
  fontWeight: 400,
  outline: 'none',
};
