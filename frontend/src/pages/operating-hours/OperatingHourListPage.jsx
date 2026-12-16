import { MeterEvents, ReadingCorrections } from './ReadingCorrections';
import React, { useState } from 'react';
import { Clock, Plus, CheckCircle, AlertCircle, RefreshCw, Check, X } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import { readingsApi } from '../../api/readings.api';
import { equipmentApi } from '../../api/equipment.api';
import { SearchCombobox, equipmentOptionLabel } from '../../components/ui/SearchCombobox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/shadcn/tabs';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog';
import { PageHeader } from '../../components/ui/PageHeader';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
export function OperatingHourListPage() {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const canCorrect = hasPermission(PERMISSIONS.READINGS_CORRECT);
  const requestedTab = params.get('tab');
  const tab = canCorrect && ['corrections', 'meter-events'].includes(requestedTab) ? requestedTab : 'readings';
  return (
    <>
      <PageHeader title="Operating Hours & Utilization Readings"
        description="Submit cumulative hours for verification, review reading history, and record physical meter changes." />
      <Tabs value={tab} activationMode="manual" onValueChange={value => setParams(current => {
        const next = new URLSearchParams(current);
        if (value === 'readings') next.delete('tab');
        else next.set('tab', value);
        return next;
      })}>
        <TabsList className="workspace-tabs" aria-label="Operating hours workspace">
          <TabsTrigger value="readings">Operating Hour Readings</TabsTrigger>
          {canCorrect && <TabsTrigger value="corrections">Reading Corrections</TabsTrigger>}
          {canCorrect && <TabsTrigger value="meter-events">Meter Events</TabsTrigger>}
        </TabsList>
        <TabsContent value="readings"><OperatingReadings /></TabsContent>
        {canCorrect && <TabsContent value="corrections"><ReadingCorrections /></TabsContent>}
        {canCorrect && <TabsContent value="meter-events"><MeterEvents /></TabsContent>}
      </Tabs>
    </>
  );
}

function OperatingReadings() {
  const { user, hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedEquipmentId = params.get('equipmentId');
  const [page, setPage] = useState(1);
  const detail = useQuery({
    queryKey: ['equipment', 'reading-target', requestedEquipmentId],
    queryFn: async () => {
      try {
        return (await equipmentApi.getEquipmentById(requestedEquipmentId)).data.data;
      } catch (error) {
        if (error.response?.status !== 404) throw error;
        const response = await equipmentApi.getEquipmentList({ equipmentId: requestedEquipmentId, readingHistory: 'true', pageSize: 1 });
        const [archived] = response.data.data;
        if (!archived) throw error;
        return archived;
      }
    },
    enabled: !!requestedEquipmentId,
  });
  const linkedEquipment = detail.data;
  const history = params.get('history') === 'decommissioned' || linkedEquipment?.currentStatus === 'DECOMMISSIONED';
  const lookupParams = history ? { readingHistory: 'true' } : { excludeDecommissioned: 'true' };
  const firstAsset = useQuery({
    queryKey: ['equipment', 'reading-default', lookupParams],
    queryFn: () => equipmentApi.getEquipmentList({ pageSize: 1, ...lookupParams }),
    enabled: !requestedEquipmentId,
  });
  const selectedEquipment = requestedEquipmentId ? linkedEquipment : firstAsset.data?.data?.data?.[0];
  const selectedEquipmentId = selectedEquipment?.id;
  const setSelectedEquipmentId = (id, archived = history) => {
    setPage(1);
    setParams(current => {
      const next = new URLSearchParams(current);
      if (id) next.set('equipmentId', id);
      else next.delete('equipmentId');
      if (archived) next.set('history', 'decommissioned');
      else next.delete('history');
      return next;
    });
  };
  const equipmentError = detail.error?.response?.data?.error?.message || detail.error?.message ||
    firstAsset.error?.response?.data?.error?.message || firstAsset.error?.message;
  const loadEquipment = requestedEquipmentId ? detail.refetch : firstAsset.refetch;
  const query = useQuery({
    queryKey: ['hour-readings', selectedEquipmentId, page],
    queryFn: () => readingsApi.getReadings(selectedEquipmentId, { page }),
    enabled: !!selectedEquipmentId,
  });
  const readings = query.data?.data?.data || [];
  const totalPages = Math.max(query.data?.data?.meta?.totalPages || 0, 1);
  const loading = query.isLoading;
  const fetchReadings = query.refetch;
  const [actionError, setError] = useState(null);
  const error = actionError || query.error?.response?.data?.error?.message || query.error?.message;
  const [actionSuccess, setActionSuccess] = useState(null);

  // Form modal state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [submittedHours, setSubmittedHours] = useState('');
  const [readAt, setReadAt] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [source, setSource] = useState('MANUAL');
  const [remarks, setRemarks] = useState('');

  // Reject modal state
  const [rejectingReadingId, setRejectingReadingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState(null);

  const handleSubmitReading = async (e) => {
    e.preventDefault();
    if (!selectedEquipment || selectedEquipment.currentStatus === 'DECOMMISSIONED' || submitting) return;
    setFormError(null);
    const hoursNum = parseFloat(submittedHours);

    if (isNaN(hoursNum) || hoursNum < 0) {
      setFormError('Submitted hours must be a non-negative number.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        submittedHours: hoursNum,
        readAt: new Date(readAt).toISOString(),
        source,
        remarks: remarks.trim() || null,
        projectId: selectedEquipment?.currentProjectId || null,
        siteId: selectedEquipment?.currentSiteId || null,
      };

      await readingsApi.submitReading(selectedEquipmentId, payload);
      setActionSuccess('Operating hour reading submitted successfully.');
      setShowSubmitModal(false);
      setSubmittedHours('');
      setRemarks('');
    } catch (err) {
      setFormError(err.response?.data?.error?.message || err.message || 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (readingId) => {
    setError(null);
    setActionSuccess(null);
    try {
      await readingsApi.verifyReading(readingId, 'VERIFY');
      setActionSuccess('Reading verified successfully.');
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to verify reading');
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      setRejectError('Please provide a reason for rejection.');
      return;
    }
    setRejectError(null);
    try {
      await readingsApi.verifyReading(rejectingReadingId, 'REJECT', rejectReason.trim());
      setActionSuccess('Reading rejected.');
      setRejectingReadingId(null);
      setRejectReason('');
    } catch (err) {
      setRejectError(err.response?.data?.error?.message || err.message || 'Failed to reject reading');
    }
  };

  const canSubmit = hasPermission(PERMISSIONS.READINGS_SUBMIT) && !!selectedEquipment && !history;
  const canVerify = hasPermission(PERMISSIONS.READINGS_VERIFY) && user?.role === 'MAINTENANCE_ENGINEER';

  return (
    <div>
      <div className="record-actions justify-end mb-4">
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button className="btn btn-secondary btn-sm" onClick={fetchReadings} disabled={!selectedEquipmentId || query.isFetching} title="Refresh readings list">
            <RefreshCw size={14} className={query.isFetching ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          {canSubmit && (
            <button className="btn btn-primary" disabled={!selectedEquipment} onClick={() => { setFormError(null); setShowSubmitModal(true); }}>
              <Plus size={16} />
              <span>Submit Reading</span>
            </button>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.25rem', backgroundColor: 'var(--color-status-available-bg)', border: '1px solid var(--color-status-available-border)', color: 'var(--color-status-available-text)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle size={16} />
            <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.25rem', backgroundColor: 'var(--color-status-repair-bg)', border: '1px solid var(--color-status-repair-border)', color: 'var(--color-status-repair-text)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={16} />
            <span style={{ fontSize: '0.875rem' }}>{error}</span>
          </div>
          <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {equipmentError && (
        <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.25rem', color: 'var(--color-status-repair-text)', backgroundColor: 'var(--color-status-repair-bg)' }}>
          {equipmentError} <button className="btn btn-secondary btn-sm" onClick={loadEquipment}>Retry</button>
        </div>
      )}

      {/* Equipment Selector Banner */}
      <div className="card" style={{ padding: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div className="record-actions items-end">
            <label className="filter-field">Equipment history
              <select aria-label="Equipment history" value={history ? 'decommissioned' : 'active'} onChange={event => setSelectedEquipmentId('', event.target.value === 'decommissioned')}>
                <option value="active">Active equipment</option>
                <option value="decommissioned">Decommissioned equipment</option>
              </select>
            </label>
            <SearchCombobox label="Target Equipment Unit" endpoint="/equipment" params={{ ...lookupParams, pageSize: 20 }}
              selected={selectedEquipment} onSelect={row => setSelectedEquipmentId(row.id)} format={equipmentOptionLabel}
              placeholder={history ? 'Select decommissioned equipment' : 'Select active equipment'} />
          </div>

          {selectedEquipment && (
            <div style={{ display: 'flex', gap: '1.5rem', fontSize: '0.8125rem' }}>
              <div>
                <span style={{ color: 'var(--color-text-secondary)' }}>Cumulative verified hours: </span>
                <strong style={{ color: 'var(--color-primary)' }}>{selectedEquipment.latestVerifiedHours ?? 'None'} hrs</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Last PM Baseline: </span>
                <strong>{selectedEquipment.lastMaintenanceHours ?? 'None'} hrs</strong>
              </div>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Status: </span>
                <StatusBadge status={selectedEquipment.currentStatus} />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Readings Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Reading Timestamp</th>
              <th>Submitted Hours</th>
              <th>Previous Accepted</th>
              <th>Delta (hrs)</th>
              <th>Source</th>
              <th>Status</th>
              <th>Submitted By</th>
              <th>Verified By</th>
              <th>Remarks</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--color-text-muted)' }}>
                  Loading operating hour records from backend...
                </td>
              </tr>
            ) : error || equipmentError ? (
              <tr><td colSpan="10">Readings are unavailable.</td></tr>
            ) : readings.length === 0 ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
                  <Clock size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.4 }} />
                  <div style={{ fontWeight: 600 }}>No Hour Readings Found</div>
                  <div style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>
                    No operating readings have been submitted for this equipment unit yet.
                  </div>
                  {canSubmit && (
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ marginTop: '1rem' }}
                      onClick={() => { setFormError(null); setShowSubmitModal(true); }}
                    >
                      <Plus size={14} />
                      <span>Submit First Reading</span>
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              readings.map((r) => {
                const isSelf = r.submittedById === user?.id;
                return (
                  <tr key={r.id}>
                    <td style={{ fontSize: '0.8125rem', whiteSpace: 'nowrap' }}>
                      {new Date(r.readAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </td>
                    <td>
                      <strong style={{ fontSize: '0.9375rem' }}>{r.submittedHours}</strong>
                    </td>
                    <td style={{ color: 'var(--color-text-muted)' }}>
                      {r.previousAcceptedHours ?? '—'}
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>
                        {r.deltaHours != null ? `+${r.deltaHours}` : '—'}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{r.source}</span>
                    </td>
                    <td>
                      <span className={`status-badge ${r.status === 'VERIFIED' ? 'AVAILABLE' : r.status === 'REJECTED' ? 'UNDER_REPAIR' : 'IN_USE'}`}>
                        {r.status}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-text-muted)' }}>
                      {r.submittedById === user?.id ? `${r.submittedById.slice(0, 8)}... (You)` : `${r.submittedById?.slice(0, 8) ?? '—'}...`}
                    </td>
                    <td style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-text-muted)' }}>
                      {r.verifiedById ? `${r.verifiedById.slice(0, 8)}...` : 'Pending'}
                    </td>
                    <td style={{ fontSize: '0.8125rem', maxWidth: '200px' }}>
                      {r.correctionReason ? `Correction: ${r.correctionReason}` : r.remarks || '—'}
                    </td>
                    <td>
                      {r.status === 'SUBMITTED' && canVerify ? (
                        isSelf ? (
                          <span
                            style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}
                            title="Backend domain rule: A user cannot verify their own operating-hour submission"
                          >
                            Self-verification prohibited
                          </span>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.375rem' }}>
                            <button
                              className="btn btn-sm"
                              style={{ backgroundColor: 'var(--color-status-available-bg)', color: 'var(--color-status-available-text)', borderColor: 'var(--color-status-available-border)' }}
                              onClick={() => handleVerify(r.id)}
                              title="Verify reading and update equipment official hours"
                            >
                              <Check size={14} />
                              <span>Verify</span>
                            </button>
                            <button
                              className="btn btn-sm"
                              style={{ backgroundColor: 'var(--color-status-repair-bg)', color: 'var(--color-status-repair-text)', borderColor: 'var(--color-status-repair-border)' }}
                              onClick={() => { setRejectingReadingId(r.id); setRejectReason(''); setRejectError(null); }}
                              title="Reject reading with reason"
                            >
                              <X size={14} />
                              <span>Reject</span>
                            </button>
                          </div>
                        )
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                          {r.status === 'VERIFIED' ? 'Verified' : r.status === 'REJECTED' ? 'Rejected' : r.status === 'SUPERSEDED' ? 'Superseded' : 'Awaiting Review'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedEquipmentId && totalPages > 1 && <nav className="table-pagination" aria-label="Operating reading pages">
        <span>Page {page} of {totalPages}</span>
        <div className="record-actions">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page >= totalPages || loading} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </nav>}

      <Dialog open={showSubmitModal && canSubmit} onOpenChange={open => { if (!submitting) setShowSubmitModal(open); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogTitle>Submit Operating Reading</DialogTitle>
          <DialogDescription>Enter cumulative operating hours for independent verification.</DialogDescription>
            {formError && (
              <div
                style={{
                  backgroundColor: 'var(--color-status-repair-bg)',
                  color: 'var(--color-status-repair-text)',
                  border: '1px solid var(--color-status-repair-border)',
                  padding: '0.75rem',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.8125rem',
                  marginBottom: '1rem',
                }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitReading}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Equipment
                </label>
                <input
                  type="text"
                  disabled
                  value={`${selectedEquipment?.equipmentCode || ''} — ${selectedEquipment?.name || ''}`}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-hover)' }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label htmlFor="submitted-operating-hours" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Cumulative operating hours *
                </label>
                <input
                  id="submitted-operating-hours"
                  type="number"
                  step="any"
                  min="0"
                  required
                  placeholder={selectedEquipment?.latestVerifiedHours == null ? 'Enter reading' : `Must be >= ${selectedEquipment.latestVerifiedHours}`}
                  value={submittedHours}
                  onChange={(e) => setSubmittedHours(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', outline: 'none' }}
                />
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                  Previous verified cumulative hours: {selectedEquipment?.latestVerifiedHours == null ? 'Unavailable' : `${selectedEquipment.latestVerifiedHours} hrs`}
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label htmlFor="operating-reading-at" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Reading Timestamp *
                </label>
                <input
                  id="operating-reading-at"
                  type="datetime-local"
                  required
                  value={readAt}
                  onChange={(e) => setReadAt(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Source
                </label>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
                >
                  <option value="MANUAL">MANUAL (Shift Logbook / Supervisor Entry)</option>
                  <option value="IMPORTED">IMPORTED (Batch Master Upload)</option>
                  <option value="TELEMETRY">TELEMETRY (IoT Engine Controller)</option>
                </select>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Remarks / Operational Notes
                </label>
                <textarea
                  rows="2"
                  placeholder="Optional shift notes, odometer confirmation, or conditions..."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowSubmitModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || !selectedEquipment}
                >
                  {submitting ? 'Submitting to Backend...' : 'Submit Reading'}
                </button>
              </div>
            </form>
        </DialogContent>
      </Dialog>

      {/* Reject Reading Modal */}
      {rejectingReadingId && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div className="card" style={{ maxWidth: '440px', width: '100%', padding: '1.5rem' }}>
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--color-priority-urgent)' }}>
              Reject Operating Reading
            </h2>
            <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
              Please provide an explanatory reason for rejecting this meter submission. The submission will not update official operating hours.
            </p>

            {rejectError && (
              <div
                style={{
                  backgroundColor: 'var(--color-status-repair-bg)',
                  color: 'var(--color-status-repair-text)',
                  border: '1px solid var(--color-status-repair-border)',
                  padding: '0.5rem 0.75rem',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.8125rem',
                  marginBottom: '1rem',
                }}
              >
                {rejectError}
              </div>
            )}

            <form onSubmit={handleReject}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Rejection Reason *
                </label>
                <textarea
                  rows="3"
                  required
                  placeholder="e.g., Meter reading exceeds physical shift limit, odometer discrepancy..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRejectingReadingId(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn"
                  style={{ backgroundColor: 'var(--color-priority-urgent)', color: '#fff' }}
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
