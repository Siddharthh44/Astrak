import { RegistryManagement } from '../../components/ui/RegistryManagement';
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { useScopedOptions } from '../../api/scoped-options';
import { MapPin, RefreshCw, Layers } from 'lucide-react';
import { ApiErrorState } from '../../components/ui/ApiErrorState';

export function SiteListPage() {
  const { hasPermission } = useAuth();
  const [params] = useSearchParams();
  const query = useScopedOptions('scoped-sites');
  const projects = useScopedOptions('scoped-projects', hasPermission('projects.read'));
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const names = new Map(projects.data?.map(project => [project.id, project.name]));
  const needle = search.trim().toLowerCase();
  const sites = (query.data || []).filter(site => (!projectId || site.projectId === projectId) &&
    (!status || site.status === status) && `${site.code} ${site.name}`.toLowerCase().includes(needle));
  const { isPending: loading, error, refetch: fetchSites } = query;

  return (
    <div>
      <RegistryManagement kind="site" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Project Sites & Equipment Yards</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Geographical locations, central equipment pools, and on-site supervisor registers
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={fetchSites} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>
      <div className="filter-bar">
        <label>Search sites <input value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label>Project <select value={projectId} onChange={e => setProjectId(e.target.value)}>
          <option value="">All projects</option>
          {projects.data?.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <label>Status <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['ACTIVE', 'INACTIVE', 'CLOSED'].map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>

      {error ? <ApiErrorState error={error} onRetry={fetchSites} title="Sites unavailable" /> : null}

      {!error && <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Site Code</th>
              <th>Site / Yard Name</th>
              <th>Associated project</th>
              <th>Location</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  Loading sites from backend...
                </td>
              </tr>
            ) : sites.length === 0 ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  <Layers size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                  <div>No matching sites</div>
                </td>
              </tr>
            ) : (
              sites.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{s.code}</span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{s.name}<div>{s.supervisorIds?.length || 0} assigned supervisors</div>
                    {hasPermission('equipment.read') && <Link to={`/equipment?projectId=${s.projectId}&siteId=${s.id}`}>Site equipment</Link>}
                  </td>
                  <td>
                    {names.get(s.projectId) || 'Assigned project'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <MapPin size={14} style={{ color: 'var(--color-text-muted)' }} />
                      <span>{s.location || 'Not specified'}</span>
                    </div>
                  </td>
                  <td>
                    <span className={`status-badge ${s.status}`}>{s.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>}
    </div>
  );
}
