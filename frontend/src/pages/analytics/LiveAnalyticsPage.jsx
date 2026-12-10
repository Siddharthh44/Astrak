import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

function defaultDates() {
  const through = new Date();
  const from = new Date(through.getTime() - 30 * 86400000);
  return {
    from: from.toISOString().slice(0, 10),
    through: through.toISOString().slice(0, 10),
    projectId: '',
  };
}

export function LiveAnalyticsPage() {
  const [form, setForm] = useState(defaultDates);
  const [params, setParams] = useState(() => {
    const d = defaultDates();
    return { from: d.from, through: d.through };
  });
  const [type, setType] = useState('utilization');

  const query = useQuery({
    queryKey: ['analytics', type, params],
    queryFn: () =>
      apiClient.get(`/analytics/${type}`, {
        params:
          type === 'idle'
            ? { ...(params.projectId ? { projectId: params.projectId } : {}), asOf: params.through }
            : params,
      }),
    enabled: !!params,
  });

  const data = query.data?.data?.data;

  return (
    <div>
      <h1>Fleet Analytics & Utilization</h1>
      <p>Backend-calculated metrics and unavailable reasons are shown as returned.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setParams(Object.fromEntries(Object.entries(form).filter(([, v]) => v)));
        }}
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1rem' }}
      >
        <label>
          Analysis{' '}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {['utilization', 'idle', 'availability', 'demand'].map((x) => (
              <option key={x} value={x}>
                {x.charAt(0).toUpperCase() + x.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          From{' '}
          <input required type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        </label>
        <label>
          Through{' '}
          <input
            required
            type="date"
            min={form.from}
            value={form.through}
            onChange={(e) => setForm({ ...form, through: e.target.value })}
          />
        </label>
        <label>
          Project ID (optional){' '}
          <input value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} />
        </label>
        <button className="btn btn-primary">Load analytics</button>
      </form>

      {query.isFetching ? (
        <p>Loading…</p>
      ) : query.error ? (
        <p role="alert">{query.error.response?.data?.error?.message || 'Analytics unavailable.'}</p>
      ) : (
        data && (
          <pre className="card" style={{ whiteSpace: 'pre-wrap', padding: '1rem' }}>
            {JSON.stringify(data, null, 2)}
          </pre>
        )
      )}
    </div>
  );
}
