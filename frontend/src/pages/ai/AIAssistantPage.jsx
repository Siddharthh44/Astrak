import React, { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { Link } from 'react-router-dom';
import { AIRecommendations } from '@/components/ui/AIRecommendations';
import { Card } from '@/components/shadcn/card';
import { Alert } from '@/components/shadcn/alert';
import { Textarea } from '@/components/shadcn/textarea';
import { Skeleton } from '@/components/shadcn/skeleton';
import { Drawer } from '@/components/ui/Drawer';
import { useAuth } from '../../auth/useAuth';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState } from '../../components/ui/StateBoxes';
import { Bot, Send, AlertTriangle, Sparkles, RefreshCw } from 'lucide-react';

const SUGGESTED_QUESTIONS = [
  'Which equipment is currently available?',
  'Which assets require preventive maintenance soon?',
  'Summarize equipment utilization by project.',
  'Identify pending equipment requirements.',
  'Which equipment is overdue for maintenance?',
  'Which maintenance work orders require verification?',
  'Which assets are currently idle?',
];

export function AIAssistantPage() {
  const { hasPermission } = useAuth();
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
    mutationFn: async ({ prompt, providerRequired }) => {
      const result = await apiClient.post('/ai/operations-assistant', { question: prompt, ...(providerRequired && { providerRequired }) });
      return { prompt, answer: result.data?.data };
    },
    onSuccess: ({ prompt, answer }) => {
      setTurns((current) => [...current, { prompt, answer }]);
    },
  });

  const rows = history.data?.data?.data || [];
  const meta = history.data?.data?.meta;
  const providers = status.data?.data?.data?.providers || [];
  const providerDiagnosis = status.data?.data?.data;
  const providerState = providerDiagnosis?.configurationStatus;
  const providerStateLabel = {
    AI_DISABLED: 'AI is disabled', API_KEY_MISSING: 'Groq API key missing', PROVIDER_NOT_CONFIGURED: 'Groq is not configured',
    INVALID_CREDENTIALS: 'Groq credentials rejected', UNSUPPORTED_MODEL: 'Groq model unsupported',
    PROVIDER_UNAVAILABLE: 'Groq unavailable', RATE_LIMITED: 'Groq rate limited', QUOTA_EXHAUSTED: 'Groq quota exhausted',
    OPERATIONAL: 'Operational',
  };

  const columns = [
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

      <Card className="card gap-0" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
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
              disabled={ask.isPending}
              onClick={() => { setQuestion(q); ask.mutate({ prompt: q, providerRequired: true }); }}
            >
              {q}
            </button>
          ))}
          {hasPermission('requirements.read') && hasPermission('allocations.read') && hasPermission('maintenance.read') && hasPermission('equipment.read')
            && <Link className="btn btn-secondary btn-sm" to="/requirements">Find candidates for a requirement</Link>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const prompt = question.trim();
            if (prompt && !ask.isPending) ask.mutate({ prompt });
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
        >
          <Textarea
            aria-label="Operational question"
            required
            rows={3}
            maxLength={4000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about equipment availability, upcoming preventive maintenance, project utilization, or pending requirements…"
            className="bg-background text-foreground"
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={ask.isPending || !question.trim()}>
              <Send size={15} /> {ask.isPending ? 'Processing…' : 'Run Query'}
            </button>
          </div>
        </form>

        {ask.error && (
          <Alert variant="destructive" className="mt-4">{ask.error.response?.data?.error?.message || 'AI provider unavailable.'}</Alert>
        )}

        {ask.isPending && <Skeleton className="mt-4 h-16" role="status" aria-label="Looking up scoped fleet records" />}
        {turns.map((turn, index) => (
          <div key={`${turn.answer.interactionId}-${index}`} style={{ display: 'grid', gap: '0.65rem', marginTop: '1rem' }}>
            <div style={{ justifySelf: 'end', maxWidth: '90%', padding: '0.75rem 1rem', borderRadius: '12px', background: 'var(--color-primary-light)' }}><strong>You</strong><p style={{ margin: '0.3rem 0 0' }}>{turn.prompt}</p></div>
            <div style={{ padding: '1rem', borderRadius: '8px', background: 'var(--color-surface-raised)' }}>
              <strong>Astrak AI</strong>
              <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{turn.answer?.answer || 'The authorized records did not provide enough information to answer.'}</p>
              {turn.answer?.missingInformation?.length > 0 && <p style={{ fontSize: '0.85rem' }}>Missing information: {turn.answer.missingInformation.join(', ')}</p>}
              {turn.answer?.provider?.alias && <small style={{ color: 'var(--color-text-muted)' }}>Source: {turn.answer.provider.alias === 'astrak-database' ? 'Astrak operational data' : turn.answer.provider.alias}{turn.answer.provider.model ? ` · ${turn.answer.provider.model}` : ''} · verified operational records</small>}
              <AIRecommendations recommendations={turn.answer?.recommendations} />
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
      </Card>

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

        <Drawer open={Boolean(selectedId)} onClose={() => setSelectedId('')} title="Operation detail">
          {detail.isLoading ? <Skeleton className="h-16" role="status" aria-label="Loading operation" />
            : detail.error ? <ErrorState message="Interaction unavailable." onRetry={detail.refetch} />
              : <div className="grid gap-3">
                <StatusBadge status={detail.data?.data?.data?.status} />
                <p className="whitespace-pre-wrap">{detail.data?.data?.data?.output?.answer || 'No answer recorded.'}</p>
                <AIRecommendations recommendations={detail.data?.data?.data?.output?.recommendations} />
              </div>}
        </Drawer>
      </section>
    </div>
  );
}
