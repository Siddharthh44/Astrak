import { RegistryManagement } from '../../components/ui/RegistryManagement';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { useScopedOptions } from '../../api/scoped-options';
import { Briefcase, Calendar, MapPin, RefreshCw } from 'lucide-react';
import { ApiErrorState } from '../../components/ui/ApiErrorState';

export function ProjectListPage() {
  const { hasPermission } = useAuth();
  const query = useScopedOptions('scoped-projects');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const needle = search.trim().toLowerCase();
  const projects = (query.data || []).filter(project => (!status || project.status === status) &&
    `${project.code} ${project.name}`.toLowerCase().includes(needle));
  const { isPending: loading, error, refetch: fetchProjects } = query;

  return (
    <div>
      <RegistryManagement kind="project" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Projects & Infrastructure Packages</h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
            Active and planned engineering projects managing deployed equipment fleets
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={fetchProjects} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>
      <div className="filter-bar">
        <label>Search projects <input value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label>Status <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>

      {error ? <ApiErrorState error={error} onRetry={fetchProjects} title="Projects unavailable" /> : null}

      {!error && loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          Loading projects from backend...
        </div>
      ) : !error && projects.length === 0 ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          <Briefcase size={36} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
          <h3>No matching projects</h3>
          <p style={{ fontSize: '0.875rem', marginTop: '0.5rem' }}>
            Review the current search and status filters.
          </p>
        </div>
      ) : !error ? (
        <div className="grid-cols-2">
          {projects.map((p) => (
            <div key={p.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-primary)' }}>{p.code}</span>
                  <h2 style={{ fontSize: '1.125rem', fontWeight: 600, marginTop: '0.125rem' }}>{p.name}</h2>
                </div>
                <span className={`status-badge ${p.status}`}>{p.status}</span>
              </div>
              <p>{p.managerIds?.length || 0} assigned project managers</p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {hasPermission('sites.read') && <Link to={`/sites?projectId=${p.id}`}>Sites</Link>}
                {hasPermission('equipment.read') && <Link to={`/equipment?projectId=${p.id}`}>Equipment</Link>}
                {hasPermission('requirements.read') && <Link to={`/requirements?projectId=${p.id}`}>Requirements</Link>}
                {hasPermission('allocations.read') && <Link to={`/allocations?projectId=${p.id}`}>Allocations</Link>}
                {hasPermission('reports.read') && <Link to={`/analytics?projectId=${p.id}`}>Utilization</Link>}
              </div>
              <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
                {p.description || 'No description provided.'}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <MapPin size={14} />
                  <span>{p.location || 'Location not specified'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <Calendar size={14} />
                  <span>
                    {p.startDate ? `${p.startDate} through ${p.expectedEndDate || 'Ongoing'}` : 'Timeline pending'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
