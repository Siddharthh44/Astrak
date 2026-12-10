import { RegistryManagement } from '../../components/ui/RegistryManagement';
import React, { useState, useEffect } from 'react';
import { projectsApi } from '../../api/projects.api';
import { Briefcase, Calendar, MapPin, RefreshCw } from 'lucide-react';
import { ApiErrorState } from '../../components/ui/ApiErrorState';
import { readPageResponse } from '../../api/response.js';

export function ProjectListPage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchProjects = () => {
    setLoading(true);
    setError(null);
    projectsApi
      .getProjects()
      .then((res) => {
        setProjects(readPageResponse(res).items);
        setLoading(false);
      })
      .catch((err) => {
        setError(err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  return (
    <div>
      <RegistryManagement kind="project" onSaved={fetchProjects} />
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

      {error ? <ApiErrorState error={error} onRetry={fetchProjects} title="Projects unavailable" /> : null}

      {!error && loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          Loading projects from backend...
        </div>
      ) : !error && projects.length === 0 ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          <Briefcase size={36} style={{ margin: '0 auto 1rem', opacity: 0.5 }} />
          <h3>No Projects in Scope</h3>
          <p style={{ fontSize: '0.875rem', marginTop: '0.5rem' }}>
            There are no projects assigned to your current user scope.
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
