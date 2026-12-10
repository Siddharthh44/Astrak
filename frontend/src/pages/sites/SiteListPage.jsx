import { RegistryManagement } from '../../components/ui/RegistryManagement';
import React, { useState, useEffect } from 'react';
import { projectsApi } from '../../api/projects.api';
import { MapPin, RefreshCw, Layers } from 'lucide-react';
import { ApiErrorState } from '../../components/ui/ApiErrorState';
import { readPageResponse } from '../../api/response.js';

export function SiteListPage() {
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchSites = () => {
    setLoading(true);
    setError(null);
    projectsApi
      .getSites()
      .then((res) => {
        setSites(readPageResponse(res).items);
        setLoading(false);
      })
      .catch((err) => {
        setError(err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchSites();
  }, []);

  return (
    <div>
      <RegistryManagement kind="site" onSaved={fetchSites} />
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

      {error ? <ApiErrorState error={error} onRetry={fetchSites} title="Sites unavailable" /> : null}

      {!error && <div className="table-container">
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
                  Loading sites from backend...
                </td>
              </tr>
            ) : sites.length === 0 ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
                  <Layers size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                  <div>No Sites in Scope</div>
                  <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>No site records found for your active permission scope.</div>
                </td>
              </tr>
            ) : (
              sites.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>{s.code}</span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{s.name}</td>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{s.projectId}</span>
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
