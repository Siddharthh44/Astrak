import React, { useState, useEffect } from 'react';
import { projectsApi } from '../../api/projects.api';
import { MapPin } from 'lucide-react';

export function SiteListPage() {
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    projectsApi.getSites().then((res) => {
      setSites(res.data?.data || []);
      setLoading(false);
    });
  }, []);

  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Project Sites & Equipment Yards</h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          Geographical locations, central equipment pools, and on-site supervisor registers
        </p>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Site Code</th>
              <th>Site / Yard Name</th>
              <th>Associated Project ID</th>
              <th>Location</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  Loading sites...
                </td>
              </tr>
            ) : (
              sites.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{s.code}</span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{s.name}</td>
                  <td>{s.projectId}</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <MapPin size={14} style={{ color: 'var(--color-text-muted)' }} />
                      <span>{s.location}</span>
                    </div>
                  </td>
                  <td>
                    <span className="status-badge AVAILABLE">{s.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
