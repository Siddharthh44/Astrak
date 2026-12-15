import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState } from '../../components/ui/StateBoxes';
import { Bot, Send, AlertTriangle, Sparkles, RefreshCw } from 'lucide-react';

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
  const [turns, setTurns] = useState([]);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState('');

  const status = useQuery({
    queryKey: ['ai-provider-status'],
    queryFn: () => apiClient.get('/ai/provider-status'),
    enabled: hasPermission('ai.use'),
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
    mutationFn: async (prompt) => {
      const result = await apiClient.post('/ai/operations-assistant', { question: prompt });
      return { prompt, answer: result.data?.data };
    },
    onSuccess: ({ prompt, answer }) => {
      setTurns((current) => [...current, { prompt, answer }]);
      qc.invalidateQueries({ queryKey: ['ai-history'] });
    },
  });

  const rows = history.data?.data?.data || [];
  const meta = history.data?.data?.meta;
  const providers = status.data?.data?.data?.providers || [];
  const providerEnabled = status.data?.data?.data?.enabled;
  const providerDiagnosis = status.data?.data?.data;
  const providerState = providerDiagnosis?.configurationStatus;
  const providerStateLabel = {
    AI_DISABLED: 'AI is disabled', API_KEY_MISSING: 'Groq API key missing', PROVIDER_NOT_CONFIGURED: 'Groq is not configured',
    INVALID_CREDENTIALS: 'Groq credentials rejected', UNSUPPORTED_MODEL: 'Groq model unsupported',
    PROVIDER_UNAVAILABLE: 'Groq unavailable', RATE_LIMITED: 'Groq rate limited', QUOTA_EXHAUSTED: 'Groq quota exhausted',
    OPERATIONAL: 'Operational',
  };

  const columns = [
    { key: 'id', label: 'Operation ID', render: (r) => <code>{r.id.slice(0, 8)}</code> },
    { key: 'task', label: 'Task' },
    { key: 'provider', label: 'Source', render: (r) => r.providerAlias === 'astrak-database' ? 'Astrak operational data' : r.providerAlias || '—' },
    { key: 'model', label: 'Model', render: (r) => r.output?.provider?.model || '—' },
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

      {(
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
            ) : (
              <StatusBadge status={providerState === 'OPERATIONAL' ? 'ACTIVE' : 'PENDING'} />
            )}
          </div>
          {!status.isLoading && !status.error && providerState !== 'OPERATIONAL' && (
            <div style={{ marginTop: '0.75rem', padding: '0.75rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.85rem', color: '#92400e', display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>{providerStateLabel[providerState] || 'Provider status not verified'}:</strong>{' '}
                {providerDiagnosis?.issues?.length ? providerDiagnosis.issues.map((issue, index) => <span key={issue}>{index ? ' ' : ''}{issue}{index < providerDiagnosis.issues.length - 1 ? ' ' : ''}</span>) : 'Refresh the provider status to retry the check.'}
                <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: '0.5rem' }} onClick={() => status.refetch()}>Recheck</button>
              </div>
            </div>
          )}
          {providers.map((p) => (
            <p key={p.alias} style={{ marginTop: '0.65rem', fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
              {p.isPrimary ? 'Primary' : 'Fallback'}: <strong>{p.alias}</strong>{p.model ? ` · ${p.model}` : ''} · {providerStateLabel[p.status] || p.status.toLowerCase().replaceAll('_', ' ')}
            </p>
          ))}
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
            const prompt = question.trim();
            if (prompt && !ask.isPending) ask.mutate(prompt);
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

        {turns.map((turn, index) => (
          <div key={`${turn.answer.interactionId}-${index}`} style={{ display: 'grid', gap: '0.65rem', marginTop: '1rem' }}>
            <div style={{ justifySelf: 'end', maxWidth: '90%', padding: '0.75rem 1rem', borderRadius: '12px', background: 'var(--color-primary-light)' }}><strong>You</strong><p style={{ margin: '0.3rem 0 0' }}>{turn.prompt}</p></div>
            <div style={{ padding: '1rem', borderRadius: '8px', background: 'var(--color-surface-raised)' }}>
              <strong>Astrak AI</strong>
              <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{turn.answer?.answer || 'The authorized records did not provide enough information to answer.'}</p>
              {turn.answer?.missingInformation?.length > 0 && <p style={{ fontSize: '0.85rem' }}>Missing information: {turn.answer.missingInformation.join(', ')}</p>}
              {turn.answer?.provider?.alias && <small style={{ color: 'var(--color-text-muted)' }}>Source: {turn.answer.provider.alias === 'astrak-database' ? 'Astrak operational data' : turn.answer.provider.alias}{turn.answer.provider.model ? ` · ${turn.answer.provider.model}` : ''} · verified operational records</small>}
              {turn.answer?.visualizations?.filter((v) => v.kind === 'TABLE').map((table, tableIndex) => (
                <div key={`${table.title}-${tableIndex}`} style={{ overflowX: 'auto', marginTop: '0.75rem' }}>
                  <strong>{table.title}</strong>
                  <table style={{ width: '100%', marginTop: '0.4rem', borderCollapse: 'collapse' }}>
                    <thead><tr>{table.columns.map((column) => <th key={column.key} style={{ textAlign: 'left', padding: '0.45rem', borderBottom: '1px solid var(--color-border)' }}>{column.label}{column.unit ? ` (${column.unit})` : ''}</th>)}</tr></thead>
                    <tbody>{table.rows.map((row, rowIndex) => <tr key={rowIndex}>{table.columns.map((column) => <td key={column.key} style={{ padding: '0.45rem', borderBottom: '1px solid var(--color-border)' }}>{String(row[column.key] ?? '—')}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              ))}
            </div>
          </div>
        ))}
        {ask.error && <button type="button" className="btn btn-secondary btn-sm" onClick={() => ask.mutate(ask.variables)}><RefreshCw size={14} /> Retry</button>}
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
          emptyDescription="Authorized AI provider runs and internal operational data queries appear here."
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
