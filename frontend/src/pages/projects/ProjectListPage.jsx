import React, { useState, useEffect } from 'react';
import { projectsApi } from '../../api/projects.api';
import { Briefcase, Calendar, MapPin } from 'lucide-react';

export function ProjectListPage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    projectsApi.getProjects().then((res) => {
      setProjects(res.data?.data || []);
      setLoading(false);
    });
  }, []);

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Projects & Infrastructure Packages</h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          Active and planned engineering projects managing deployed equipment fleets
        </p>
      </div>

      <div className="grid-cols-2">
        {loading ? (
          <div>Loading projects...</div>
        ) : (
          projects.map((p) => (
            <div key={p.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-primary)' }}>{p.code}</span>
                  <h2 style={{ fontSize: '1.125rem', fontWeight: 600, marginTop: '0.125rem' }}>{p.name}</h2>
                </div>
                <span className="status-badge AVAILABLE">{p.status}</span>
              </div>
              <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
                {p.description}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <MapPin size={14} />
                  <span>{p.location}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <Calendar size={14} />
                  <span>{p.startDate} through {p.expectedEndDate}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
