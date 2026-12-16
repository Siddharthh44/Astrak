import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Drawer } from '../../components/ui/Drawer';
import { Plus } from 'lucide-react';

const transitions = {
  REPORTED: ['AWAITING_INSPECTION', 'DIAGNOSIS_IN_PROGRESS', 'AWAITING_PARTS', 'UNDER_REPAIR', 'CANCELLED'],
  AWAITING_INSPECTION: ['DIAGNOSIS_IN_PROGRESS', 'AWAITING_PARTS', 'UNDER_REPAIR', 'CANCELLED'],
  DIAGNOSIS_IN_PROGRESS: ['AWAITING_PARTS', 'UNDER_REPAIR', 'AWAITING_VERIFICATION', 'CANCELLED'],
  AWAITING_PARTS: ['UNDER_REPAIR', 'AWAITING_VERIFICATION', 'CANCELLED'],
  UNDER_REPAIR: ['AWAITING_PARTS', 'AWAITING_VERIFICATION', 'COMPLETED', 'CANCELLED'],
  AWAITING_VERIFICATION: ['COMPLETED', 'UNDER_REPAIR'],
};

export function RepairListPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [showReport, setShowReport] = useState(false);
  const [selected, setSelected] = useState(null);
  const [equipmentId, setEquipment] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('MEDIUM');
  const [safety, setSafety] = useState('');
  const [immediate, setImmediate] = useState('');
  const [nextStatus, setNextStatus] = useState('');
  const [reason, setReason] = useState('');
  const [condition, setCondition] = useState('');
  const [message, setMessage] = useState('');

  const rows = useQuery({
    queryKey: ['breakdowns', page],
    queryFn: () => apiClient.get('/breakdowns', { params: { page, pageSize: 25 } }),
  });

  const equipment = useQuery({
    queryKey: ['repair-equipment'],
    queryFn: () => apiClient.get('/equipment', { params: { pageSize: 100 } }),
    enabled: hasPermission('equipment.read'),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['breakdowns'] });
    qc.invalidateQueries({ queryKey: ['equipment'] });
    qc.invalidateQueries({ queryKey: ['maintenance-orders'] });
  };

  const save = useMutation({
    mutationFn: ({ url, body }) => apiClient.post(url, body),
    onSuccess: () => {
      setMessage('Saved.');
      setShowReport(false);
      setSelected(null);
      setNextStatus('');
      setReason('');
      setCondition('');
    },
    onError: (e) => {
      setMessage(
        e.response?.status === 409
          ? 'This repair changed or the transition is no longer valid. Refresh and review.'
          : e.response?.data?.error?.message || e.message
      );
      if (e.response?.status === 409) refresh();
    },
  });

  const list = rows.data?.data?.data || [];
  const meta = rows.data?.data?.meta;
  const eqList = equipment.data?.data?.data || [];
  const eqMap = Object.fromEntries(eqList.map((e) => [e.id, e]));

  const columns = [
    {
      key: 'equipmentId',
      label: 'Equipment',
      render: (r) => {
        const eq = eqMap[r.equipmentId];
        return eq ? (
          <div>
            <strong>{eq.equipmentCode}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>{eq.name}</div>
          </div>
        ) : (
          r.equipmentId?.slice(0, 8)
        );
      },
    },
    { key: 'description', label: 'Breakdown Description' },
    { key: 'severity', label: 'Severity', render: (r) => <StatusBadge status={r.severity} /> },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'safetyImplications',
      label: 'Safety Hold',
      render: (r) => r.safetyImplications || 'None recorded',
    },
  ];

  return (
    <div>
      <PageHeader
        title="Breakdowns & Corrective Repairs"
        description="Reported breakdowns create a repair work order. Safety holds must be cleared through verified work before return to service."
        actions={
          hasPermission('repairs.report') && (
            <button className="btn btn-primary" onClick={() => setShowReport(true)}>
              <Plus size={16} /> Report Breakdown
            </button>
          )
        }
      />

      {message && <p role="status" style={{ marginBottom: '0.75rem' }}>{message}</p>}

      <DataTable
        columns={columns}
        rows={list}
        loading={rows.isLoading}
        error={rows.error ? 'Breakdowns unavailable.' : null}
        onRetry={() => rows.refetch()}
        emptyTitle="No breakdowns reported"
        emptyDescription="Reported equipment breakdowns and corrective repair work orders will appear here."
        onRowClick={(r) => {
          setSelected(r);
          setNextStatus('');
          setReason('');
          setCondition('');
        }}
        page={page}
        totalPages={meta?.totalPages || 1}
        total={meta?.total}
        onPageChange={setPage}
      />

      <Drawer open={showReport} onClose={() => setShowReport(false)} title="Report Equipment Breakdown">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({
              url: '/breakdowns',
              body: {
                equipmentId,
                description,
                severity,
                safetyImplications: safety || null,
                immediateAction: immediate || null,
              },
            });
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          <label className="filter-field">
            Equipment *
            <select required value={equipmentId} onChange={(e) => setEquipment(e.target.value)}>
              <option value="">Select equipment</option>
              {eqList.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.equipmentCode} — {e.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            Description *
            <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="filter-field">
            Severity *
            <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            Safety Implications
            <textarea rows={2} value={safety} onChange={(e) => setSafety(e.target.value)} />
          </label>
          <label className="filter-field">
            Immediate Action Taken
            <input value={immediate} onChange={(e) => setImmediate(e.target.value)} />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowReport(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>
              {save.isPending ? 'Submitting…' : 'Report Breakdown'}
            </button>
          </div>
        </form>
      </Drawer>

      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Breakdown & Repair Details"
        subtitle={selected ? `Version ${selected.version}` : undefined}
      >
        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <StatusBadge status={selected.severity} />
              <StatusBadge status={selected.status} />
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>{selected.description}</p>
            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
              <div>Safety implications: {selected.safetyImplications || 'None recorded'}</div>
              <div>Work order: {selected.workOrderId || 'Unavailable'}</div>
            </div>

            {hasPermission('repairs.update') && transitions[selected.status]?.length > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save.mutate({
                    url: `/breakdowns/${selected.id}/status`,
                    body: { status: nextStatus, reason, expectedVersion: selected.version },
                  });
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}
              >
                <strong>Update Repair Status</strong>
                <label className="filter-field">
                  Next Status *
                  <select required value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                    <option value="">Select status</option>
                    {transitions[selected.status].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label className="filter-field">
                  Reason *
                  <input required value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <button type="submit" className="btn btn-primary btn-sm" disabled={save.isPending}>
                  Update Status
                </button>
              </form>
            )}

            {hasPermission('repairs.return_to_service') && !['RETURNED_TO_SERVICE', 'CANCELLED'].includes(selected.status) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save.mutate({
                    url: `/breakdowns/${selected.id}/return-to-service`,
                    body: { returnedAt: new Date().toISOString(), condition, reason },
                  });
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}
              >
                <strong>Verify Return to Service</strong>
                <label className="filter-field">
                  Return Condition *
                  <input required value={condition} onChange={(e) => setCondition(e.target.value)} />
                </label>
                <label className="filter-field">
                  Return Reason *
                  <input required value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <button type="submit" className="btn btn-primary btn-sm" disabled={save.isPending}>
                  Verify Return to Service
                </button>
              </form>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
