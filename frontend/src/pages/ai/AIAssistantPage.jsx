import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState } from '../../components/ui/StateBoxes';
import { Bot, Send, AlertTriangle, Sparkles } from 'lucide-react';

const SUGGESTED_QUESTIONS = [
  'Which equipment is currently available?',
  'Which assets require preventive maintenance soon?',
  'Summarize equipment utilization by project.',
  'Identify pending equipment requirements.',
];

export function AIAssistantPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [question, setQuestion] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState('');

  const status = useQuery({
    queryKey: ['ai-provider-status'],
    queryFn: () => apiClient.get('/ai/provider-status'),
    enabled: hasPermission('ai.configure'),
  });

  const history = useQuery({
    queryKey: ['ai-history', page],
    queryFn: () => apiClient.get('/ai/interactions', { params: { page, pageSize: 20 } }),
  });

  const detail = useQuery({
    queryKey: ['ai-interaction', selectedId],
    queryFn: () => apiClient.get(`/ai/interactions/${selectedId}`),
    enabled: !!selectedId,
  });

  const ask = useMutation({
    mutationFn: () => apiClient.post('/ai/operations-assistant', { question }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-history'] }),
  });

  const rows = history.data?.data?.data || [];
  const meta = history.data?.data?.meta;
  const providers = status.data?.data?.data?.providers || [];
  const providerEnabled = status.data?.data?.data?.enabled;

  const columns = [
    { key: 'id', label: 'Operation ID', render: (r) => <code>{r.id.slice(0, 8)}</code> },
    { key: 'task', label: 'Task' },
    { key: 'provider', label: 'Provider', render: (r) => r.provider || '—' },
    { key: 'model', label: 'Model', render: (r) => r.model || '—' },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'createdAt',
      label: 'Timestamp',
      render: (r) => new Date(r.createdAt).toLocaleString(),
    },
  ];

  return (
    <div>
      <PageHeader
        title="AI Operations Assistant"
        description="Read-only operational intelligence grounded in authorized PostgreSQL fleet records."
      />

      {hasPermission('ai.configure') && (
        <section className="card" style={{ padding: '1rem 1.25rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Bot size={18} />
              <strong>AI Provider Configuration</strong>
            </div>
            {status.isLoading ? (
              <span>Checking provider…</span>
            ) : status.error ? (
              <span style={{ color: 'var(--color-danger)' }}>Provider status unavailable</span>
            ) : !providerEnabled || !providers.length ? (
              <StatusBadge status="INACTIVE" />
            ) : (
              <StatusBadge status="ACTIVE" />
            )}
          </div>
          {!status.isLoading && !status.error && (!providerEnabled || !providers.length) && (
            <div style={{ marginTop: '0.75rem', padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.85rem', color: '#92400e', display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Provider Configuration Required:</strong> No live AI provider is currently enabled in{' '}
                <code>ai_settings</code>. Configure <code>AI_ENABLED=true</code>, a primary provider, and server-side API credentials to enable live queries.
              </div>
            </div>
          )}
        </section>
      )}

      <section className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Sparkles size={16} style={{ color: 'var(--color-primary)' }} />
          <strong style={{ fontSize: '0.95rem' }}>Ask Operational Question</strong>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setQuestion(q)}
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
        >
          <textarea
            required
            rows={3}
            maxLength={4000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about equipment availability, upcoming preventive maintenance, project utilization, or pending requirements…"
            style={{ width: '100%', padding: '0.65rem', borderRadius: '8px', border: '1px solid var(--color-border)', fontFamily: 'inherit', fontSize: '0.875rem' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={ask.isPending || !question.trim()}>
              <Send size={15} /> {ask.isPending ? 'Processing…' : 'Run Query'}
            </button>
          </div>
        </form>

        {ask.error && (
          <div role="alert" style={{ marginTop: '1rem', padding: '0.75rem', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.85rem' }}>
            {ask.error.response?.data?.error?.message || 'AI provider unavailable.'}
          </div>
        )}

        {ask.data && (
          <pre style={{ marginTop: '1rem', padding: '1rem', borderRadius: '8px', background: 'var(--color-surface-raised)', whiteSpace: 'pre-wrap', fontSize: '0.85rem' }}>
            {JSON.stringify(ask.data.data?.data, null, 2)}
          </pre>
        )}
      </section>

      <section>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>AI Operations History</h2>
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
          History is scoped to your role and expires per retention policy; full prompts are not stored.
        </p>

        <DataTable
          columns={columns}
          rows={rows}
          loading={history.isLoading}
          error={history.error ? 'Interaction history unavailable.' : null}
          onRetry={() => history.refetch()}
          emptyTitle="No AI operations recorded"
          emptyDescription="AI interaction records will appear here once an authorized provider is configured and queried."
          onRowClick={(r) => setSelectedId(r.id)}
          page={page}
          totalPages={meta?.totalPages || 1}
          total={meta?.total}
          onPageChange={setPage}
        />

        {selectedId && (
          <div className="card" style={{ marginTop: '1rem', padding: '1rem' }}>
            <strong>Operation Detail ({selectedId.slice(0, 8)})</strong>
            {detail.isLoading ? (
              <p>Loading detail…</p>
            ) : detail.error ? (
              <ErrorState message="Interaction unavailable." />
            ) : (
              <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.8rem', marginTop: '0.5rem' }}>
                {JSON.stringify(detail.data?.data?.data, null, 2)}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
