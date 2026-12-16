import { MaintenanceOperations } from './MaintenanceOperations';
import React, { useState } from 'react';
import { useScopedOptions } from '../../api/scoped-options';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { maintenanceApi } from '../../api/maintenance.api';
import { MaintenanceAlert } from '../../components/ui/MaintenanceAlert';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getMaintenanceDisplay } from '../../utils/maintenanceCalc';
import { useAuth } from '../../auth/useAuth';
import { PERMISSIONS } from '../../auth/permissions';
import {
  Wrench,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Play,
  CheckSquare,
  ShieldCheck,
  RefreshCw,
  X,
  AlertCircle,
  FileText,
  Check,
} from 'lucide-react';

export function MaintenanceListPage() {
  const { user, hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const fleet = useScopedOptions('scoped-equipment');
  const orders = useScopedOptions('scoped-work-orders');
  const equipmentList = fleet.data || [];
  const workOrders = orders.data || [];
  const requestedEquipmentId = params.get('equipmentId');
  const selectedEquipmentId = equipmentList.some(eq => eq.id === requestedEquipmentId)
    ? requestedEquipmentId
    : requestedEquipmentId ? '' : equipmentList[0]?.id || '';
  const setSelectedEquipmentId = (id) => setParams(id ? { equipmentId: id } : {});
  const loadFleetData = fleet.refetch;
  const loadWorkOrders = orders.refetch;
  const loading = orders.isPending;
  const equipmentError = fleet.error?.response?.data?.error?.message || fleet.error?.message;
  const summary = useQuery({
    queryKey: ['maintenance-summary', selectedEquipmentId],
    queryFn: () => maintenanceApi.getEquipmentMaintenance(selectedEquipmentId),
    enabled: !!selectedEquipmentId,
  });
  const liveMaintenanceSummary = summary.data?.data?.data?.maintenanceSummary || null;
  const queryError = orders.error || summary.error;

  // Active view tab
  const [activeTab, setActiveTab] = useState(() => params.get('tab') === 'cycles' ? 'cycles' : 'orders');
  const [alertFilter, setAlertFilter] = useState(() => params.get('alerts'));
  const onlyAlerts = ['all', 'critical'].includes(alertFilter);
  const cycleEquipment = equipmentList.filter(eq => {
    if (requestedEquipmentId && eq.id !== requestedEquipmentId) return false;
    const value = eq.id === selectedEquipmentId && liveMaintenanceSummary ? liveMaintenanceSummary : eq.maintenanceSummary;
    const levels = alertFilter === 'critical' ? ['DUE', 'OVERDUE'] : ['UPCOMING', 'DUE', 'OVERDUE'];
    return !onlyAlerts || levels.includes(getMaintenanceDisplay(value).alertLevel);
  });

  // Modals & form state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [newOrder, setNewOrder] = useState({
    equipmentId: '',
    type: 'PREVENTIVE',
    safetyHold: false,
    reason: '',
    scheduledAt: '',
    taskTitles: [''],
    remarks: '',
  });

  // Complete modal
  const [completingOrderId, setCompletingOrderId] = useState(null);
  const [completeHours, setCompleteHours] = useState('');
  const [technician, setTechnician] = useState('');
  const [actionsTaken, setActionsTaken] = useState('');
  const [completionParts, setCompletionParts] = useState([]);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState(null);

  // Reject modal
  const [rejectingOrderId, setRejectingOrderId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState(null);

  // Action toast/banner
  const [actionSuccess, setActionSuccess] = useState(null);
  const [actionError, setGlobalError] = useState(null);
  const globalError = actionError || queryError?.response?.data?.error?.message || queryError?.message;

  const canCreate = hasPermission(PERMISSIONS.MAINTENANCE_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.MAINTENANCE_UPDATE);
  const canComplete = hasPermission(PERMISSIONS.MAINTENANCE_COMPLETE);
  const canVerify = hasPermission(PERMISSIONS.MAINTENANCE_VERIFY);

  // Handle Work Order Creation
  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setCreateError(null);

    const reason = (newOrder.reason || '').trim();
    if (reason.length < 3) {
      setCreateError('Maintenance reason must be at least 3 characters.');
      return;
    }

    setCreating(true);
    try {
      const tasks = newOrder.taskTitles
        .filter((t) => t.trim().length > 0)
        .map((title) => ({ description: title.trim() }));

      const payload = {
        equipmentId: newOrder.equipmentId,
        type: newOrder.type,
        reason,
        scheduledAt: newOrder.scheduledAt ? new Date(newOrder.scheduledAt).toISOString() : null,
        remarks: newOrder.remarks?.trim() || null,
        tasks: tasks.length > 0 ? tasks : undefined,
      };

      await maintenanceApi.createWorkOrder({...payload, safetyHold: newOrder.safetyHold});
      setActionSuccess('Work order created successfully.');
      setShowCreateModal(false);
    } catch (err) {
      setCreateError(err.response?.data?.error?.message || err.message || 'Failed to create work order');
    } finally {
      setCreating(false);
    }
  };

  // Start work order
  const handleStartOrder = async (orderId) => {
    setGlobalError(null);
    try {
      await maintenanceApi.startWorkOrder(orderId);
      setActionSuccess('Work order marked IN_PROGRESS.');
    } catch (err) {
      setGlobalError(err.response?.data?.error?.message || err.message || 'Failed to start work order');
    }
  };

  // Complete a task on a work order
  const handleCompleteTask = async (orderId, taskId) => {
    try {
      await maintenanceApi.updateTask(orderId, taskId, { status: 'COMPLETED' });
      setActionSuccess('Task updated to COMPLETED.');
    } catch (err) {
      setGlobalError(err.response?.data?.error?.message || err.message || 'Failed to update task');
    }
  };

  // Open Complete Modal (auto-fills maintenance hours from latest verified hours)
  const openCompleteModal = (order) => {
    const targetEq = equipmentList.find((e) => e.id === order.equipmentId);
    const verifiedHours = targetEq?.latestVerifiedHours ?? '';
    setSelectedEquipmentId(order.equipmentId);
    setCompletingOrderId(order.id);
    setCompleteHours(verifiedHours !== '' ? String(verifiedHours) : '');
    setTechnician(user?.fullName || '');
    setActionsTaken('');
    setCompletionParts((order.parts || []).map(part => ({
      ...part, quantity: String(part.quantity), unit: part.unit || '', key: crypto.randomUUID(),
    })));
    setCompleteError(null);
  };

  // Submit Completion
  const handleSubmitComplete = async (e) => {
    e.preventDefault();
    setCompleteError(null);
    const hoursNum = parseFloat(completeHours);

    if (!actionsTaken.trim()) { setCompleteError('Describe the work performed.'); return; }
    if (isNaN(hoursNum) || hoursNum < 0) {
      setCompleteError('Maintenance hours must be a valid non-negative number.');
      return;
    }
    if (completionParts.some(part => !part.name.trim() || part.quantity === '' ||
      !Number.isFinite(Number(part.quantity)) || Number(part.quantity) < 0)) {
      setCompleteError('Enter a part name and a valid quantity for each part.');
      return;
    }

    setCompleting(true);
    try {
      await maintenanceApi.completeWorkOrder(completingOrderId, {
        maintenanceHours: hoursNum,
        technician: technician.trim() || null,
        actionsTaken: actionsTaken.trim() || null,
        parts: completionParts.map(({ name, quantity, unit }) => ({
          name: name.trim(), quantity: Number(quantity), unit: unit.trim() || null,
        })),
      });

      setActionSuccess('Work order submitted for verification (AWAITING_VERIFICATION).');
      setCompletingOrderId(null);
    } catch (err) {
      setCompleteError(err.response?.data?.error?.message || err.message || 'Failed to submit completion');
    } finally {
      setCompleting(false);
    }
  };

  // Verify Work Order
  const handleVerifyOrder = async (orderId) => {
    setGlobalError(null);
    try {
      await maintenanceApi.verifyWorkOrder(orderId, 'VERIFY');
      setActionSuccess('Work order verified and completed. The backend updates the baseline only for eligible preventive work.');
    } catch (err) {
      setGlobalError(err.response?.data?.error?.message || err.message || 'Verification failed');
    }
  };

  // Reject Work Order Completion
  const handleRejectOrder = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      setRejectError('Please provide a specific reason for rejection.');
      return;
    }

    setRejectError(null);
    try {
      await maintenanceApi.verifyWorkOrder(rejectingOrderId, 'REJECT', rejectReason.trim());
      setActionSuccess('Work order returned to IN_PROGRESS for rectification.');
      setRejectingOrderId(null);
      setRejectReason('');
    } catch (err) {
      setRejectError(err.response?.data?.error?.message || err.message || 'Rejection failed');
    }
  };

  // Calculate high-level KPIs
  const selectedEquipment = equipmentList.find((e) => e.id === selectedEquipmentId);
  const selectedMaintenance = liveMaintenanceSummary || selectedEquipment?.maintenanceSummary;

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>
            Preventive Maintenance & Threshold Monitoring
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Backend maintenance schedules and active work orders
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => { loadFleetData(); loadWorkOrders(); if (selectedEquipmentId) summary.refetch(); }}
            disabled={loading}
            title="Refresh maintenance data"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          {canCreate && equipmentList.length > 0 && (
            <button className="btn btn-primary" onClick={() => { setCreateError(null); setNewOrder((order) => ({ ...order, equipmentId: selectedEquipmentId || equipmentList[0]?.id || '' })); setShowCreateModal(true); }}>
              <Plus size={16} />
              <span>Create Work Order</span>
            </button>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.25rem', backgroundColor: 'var(--color-status-available-bg)', border: '1px solid var(--color-status-available-border)', color: 'var(--color-status-available-text)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={16} />
            <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {equipmentError && (
        <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.25rem', backgroundColor: 'var(--color-status-repair-bg)', color: 'var(--color-status-repair-text)' }}>
          {equipmentError} <button className="btn btn-secondary btn-sm" onClick={loadFleetData}>Retry</button>
        </div>
      )}

      {globalError && (
        <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '1.25rem', backgroundColor: 'var(--color-status-repair-bg)', border: '1px solid var(--color-status-repair-border)', color: 'var(--color-status-repair-text)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={16} />
            <span style={{ fontSize: '0.875rem' }}>{globalError}</span>
          </div>
          <button onClick={() => setGlobalError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {!fleet.isPending && requestedEquipmentId && !selectedEquipmentId && <p role="alert">The requested equipment is unavailable in your scope.</p>}
      <MaintenanceOperations equipment={equipmentList} initialOrderId={params.get('workOrderId') || ''} />
      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', borderBottom: '1px solid var(--color-border)' }}>
        <button
          onClick={() => setActiveTab('orders')}
          style={{
            padding: '0.625rem 1rem',
            border: 'none',
            borderBottom: activeTab === 'orders' ? '2px solid var(--color-primary)' : '2px solid transparent',
            backgroundColor: 'transparent',
            fontWeight: 600,
            fontSize: '0.875rem',
            color: activeTab === 'orders' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
            cursor: 'pointer',
          }}
        >
          Active Maintenance Work Orders ({workOrders.length})
        </button>
        <button
          onClick={() => setActiveTab('cycles')}
          style={{
            padding: '0.625rem 1rem',
            border: 'none',
            borderBottom: activeTab === 'cycles' ? '2px solid var(--color-primary)' : '2px solid transparent',
            backgroundColor: 'transparent',
            fontWeight: 600,
            fontSize: '0.875rem',
            color: activeTab === 'cycles' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
            cursor: 'pointer',
          }}
        >
          Fleet Maintenance Threshold Registry
        </button>
      </div>

      {/* Tab 1: Work Orders Management */}
      {activeTab === 'orders' && (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Title / Scope</th>
                <th>Equipment Unit</th>
                <th>Type</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Tasks</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--color-text-muted)' }}>
                    Loading maintenance work orders from backend...
                  </td>
                </tr>
              ) : workOrders.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
                    <Wrench size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.4 }} />
                    <div style={{ fontWeight: 600 }}>No Work Orders Active</div>
                    <div style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>
                      There are currently no maintenance work orders scheduled or in progress.
                    </div>
                    {canCreate && (
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: '1rem' }}
                        onClick={() => { setCreateError(null); setNewOrder((order) => ({ ...order, equipmentId: selectedEquipmentId || equipmentList[0]?.id || '' })); setShowCreateModal(true); }}
                      >
                        <Plus size={14} />
                        <span>Create Preventive Work Order</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                workOrders.map((wo) => {
                  const allTasksDone = Array.isArray(wo.tasks) && wo.tasks.every((t) => t.status === 'COMPLETED');
                  return (
                    <tr key={wo.id}>
                      <td style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.8125rem' }}>
                        {wo.workOrderNumber || `WO-${wo.id.slice(0, 6)}`}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{wo.reason || wo.title}</div>
                        {(wo.remarks || wo.description) && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', maxWidth: '300px' }}>
                            {wo.remarks || wo.description}
                          </div>
                        )}
                      </td>
                      <td>
                        <span style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                          {wo.equipment?.equipmentCode || wo.equipmentId?.slice(0, 8) || 'Equipment unavailable'}
                        </span>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{wo.type}</span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color:
                              wo.priority === 'URGENT'
                                ? 'var(--color-priority-urgent)'
                                : wo.priority === 'HIGH'
                                ? 'var(--color-priority-high)'
                                : 'var(--color-text-secondary)',
                          }}
                        >
                          {wo.priority}
                        </span>
                      </td>
                      <td>
                        <span className={`status-badge ${wo.status === 'COMPLETED' ? 'AVAILABLE' : wo.status === 'IN_PROGRESS' ? 'IN_USE' : wo.status === 'AWAITING_VERIFICATION' ? 'UNDER_INSPECTION' : 'ALLOCATED'}`}>
                          {wo.status}
                        </span>
                      </td>
                      <td>
                        {wo.tasks && wo.tasks.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {wo.tasks.map((task) => (
                              <div
                                key={task.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.375rem',
                                  fontSize: '0.75rem',
                                  color: task.status === 'COMPLETED' ? 'var(--color-status-available-text)' : 'var(--color-text-primary)',
                                }}
                              >
                                {wo.status === 'IN_PROGRESS' && task.status !== 'COMPLETED' && canUpdate ? (
                                  <button
                                    onClick={() => handleCompleteTask(wo.id, task.id)}
                                    title="Mark task completed"
                                    style={{
                                      padding: '2px 4px',
                                      fontSize: '0.65rem',
                                      background: 'var(--color-surface-hover)',
                                      border: '1px solid var(--color-border)',
                                      borderRadius: '3px',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Done?
                                  </button>
                                ) : (
                                  <span>{task.status === 'COMPLETED' ? '✓' : '○'}</span>
                                )}
                                <span>{task.description || task.title}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Open work-order details to view tasks</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap' }}>
                          {/* Start action */}
                          {['OPEN', 'SCHEDULED'].includes(wo.status) && canUpdate && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => handleStartOrder(wo.id)}
                              title="Start execution of this work order"
                            >
                              <Play size={12} />
                              <span>Start</span>
                            </button>
                          )}

                          {/* Complete action */}
                          {wo.status === 'IN_PROGRESS' && canComplete && (
                            <button
                              className="btn btn-sm"
                              style={{
                                backgroundColor: allTasksDone ? 'var(--color-primary)' : 'var(--color-surface-hover)',
                                color: allTasksDone ? '#fff' : 'var(--color-text-secondary)',
                                border: '1px solid var(--color-border)',
                              }}
                              onClick={() => openCompleteModal(wo)}
                              title={allTasksDone ? 'Submit for verification' : 'Warning: Complete all tasks first'}
                            >
                              <CheckSquare size={12} />
                              <span>Submit Done</span>
                            </button>
                          )}

                          {/* Verify action */}
                          {wo.status === 'AWAITING_VERIFICATION' && canVerify && (
                            <>
                              <button
                                className="btn btn-sm"
                                style={{ backgroundColor: 'var(--color-status-available-bg)', color: 'var(--color-status-available-text)', borderColor: 'var(--color-status-available-border)' }}
                                onClick={() => handleVerifyOrder(wo.id)}
                                title="Verify completion; eligible preventive work advances the baseline"
                              >
                                <Check size={12} />
                                <span>Verify</span>
                              </button>
                              <button
                                className="btn btn-sm"
                                style={{ backgroundColor: 'var(--color-status-repair-bg)', color: 'var(--color-status-repair-text)', borderColor: 'var(--color-status-repair-border)' }}
                                onClick={() => { setRejectingOrderId(wo.id); setRejectReason(''); setRejectError(null); }}
                                title="Reject completion back to IN_PROGRESS"
                              >
                                <X size={12} />
                                <span>Reject</span>
                              </button>
                            </>
                          )}

                          {wo.status === 'COMPLETED' && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-status-available-text)', fontWeight: 600 }}>
                              ✓ Closed & Verified
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Fleet 250h Threshold Status Table */}
      {activeTab === 'cycles' && (
        <div className="table-container">
          <label><input type="checkbox" checked={onlyAlerts} onChange={event => setAlertFilter(event.target.checked ? 'all' : null)} />
            {alertFilter === 'critical' ? ' Show due or overdue maintenance' : ' Show upcoming, due, or overdue maintenance'}
          </label>
          <table className="data-table">
            <thead>
              <tr>
                <th>Equipment</th>
                <th>Current Status</th>
                <th>Latest Verified Meter</th>
                <th>Last PM Reading</th>
                <th>Hours Since PM</th>
                <th>Cycle Progress</th>
                <th>Hours Remaining</th>
                <th>Alert Level</th>
              </tr>
            </thead>
            <tbody>
              {cycleEquipment.length === 0 && <tr><td colSpan={8}>No matching equipment.</td></tr>}
              {cycleEquipment.map((eq) => {
                const summary = eq.id === selectedEquipmentId && liveMaintenanceSummary ? liveMaintenanceSummary : eq.maintenanceSummary;
                const maint = getMaintenanceDisplay(summary);
                const pct = maint.progressPercent;
                return (
                  <tr key={eq.id}>
                    <td>
                      <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>
                        {eq.equipmentCode}
                      </div>
                      <div style={{ fontSize: '0.8125rem' }}>{eq.name}</div>
                    </td>
                    <td>
                      <StatusBadge status={eq.currentStatus} />
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      {summary?.currentVerifiedHours ?? eq.latestVerifiedHours ?? '—'} hrs
                    </td>
                    <td>
                      {summary?.lastMaintenanceHours ?? eq.lastMaintenanceHours ?? '—'} hrs
                    </td>
                    <td>{maint.hoursSince ?? '—'} hrs</td>
                    <td style={{ minWidth: '160px' }}>
                      {pct == null ? 'Unavailable' : <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <div
                          style={{
                            flex: 1,
                            height: '8px',
                            backgroundColor: 'var(--color-surface-hover)',
                            borderRadius: '4px',
                            overflow: 'hidden',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <div
                            style={{
                              width: `${Math.min(100, pct)}%`,
                              height: '100%',
                              backgroundColor:
                                maint.alertLevel === 'OVERDUE' || maint.alertLevel === 'DUE'
                                  ? 'var(--color-alert-overdue-text)'
                                  : maint.alertLevel === 'UPCOMING'
                                  ? 'var(--color-alert-upcoming-text)'
                                  : 'var(--color-alert-normal-text)',
                            }}
                          />
                        </div>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, minWidth: '35px' }}>{pct}%</span>
                      </div>}
                    </td>
                    <td>
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            maint.alertLevel === 'OVERDUE'
                              ? 'var(--color-alert-overdue-text)'
                              : maint.alertLevel === 'UPCOMING' || maint.alertLevel === 'DUE'
                              ? 'var(--color-alert-upcoming-text)'
                              : 'var(--color-text-primary)',
                        }}
                      >
                        {maint.hoursRemaining != null ? `${maint.hoursRemaining} hrs` : '—'}
                      </span>
                    </td>
                    <td>
                      <MaintenanceAlert level={maint.alertLevel} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Work Order Modal */}
      {showCreateModal && (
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
          <div className="card" style={{ maxWidth: '560px', width: '100%', padding: '1.75rem', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Create Maintenance Work Order</h2>
              <button
                onClick={() => setShowCreateModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            {createError && (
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
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateOrder}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Target Equipment Unit *
                </label>
                <select
                  value={newOrder.equipmentId}
                  onChange={(e) => setNewOrder({ ...newOrder, equipmentId: e.target.value })}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', fontWeight: 600 }}
                >
                  {equipmentList.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.equipmentCode} — {eq.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                    Type *
                  </label>
                  <select
                    value={newOrder.type}
                    onChange={(e) => setNewOrder({ ...newOrder, type: e.target.value })}
                    style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
                  >
                    <option value="PREVENTIVE">PREVENTIVE</option>
                    <option value="INSPECTION">INSPECTION (Condition Audit)</option>
                    <option value="CORRECTIVE">CORRECTIVE (Repair / Rectification)</option>
                    <option value="REPAIR">REPAIR (Emergency Overhaul)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                    Schedule Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={newOrder.scheduledAt}
                    onChange={(e) => setNewOrder({ ...newOrder, scheduledAt: e.target.value })}
                    style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', fontSize: '0.8125rem' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label><input type="checkbox" checked={newOrder.safetyHold} onChange={e => setNewOrder({...newOrder, safetyHold:e.target.checked})} /> Safety hold</label>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Maintenance Reason / Scope *
                </label>
                <textarea
                  rows="2"
                  required
                  placeholder="Describe the work needed"
                  value={newOrder.reason}
                  onChange={(e) => setNewOrder({ ...newOrder, reason: e.target.value })}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', outline: 'none' }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Remarks (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Optional operational remarks or technician instructions..."
                  value={newOrder.remarks}
                  onChange={(e) => setNewOrder({ ...newOrder, remarks: e.target.value })}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', outline: 'none' }}
                />
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Maintenance Checklist Tasks
                </label>
                {newOrder.taskTitles.map((taskTitle, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <input
                      type="text"
                      value={taskTitle}
                      onChange={(e) => {
                        const updated = [...newOrder.taskTitles];
                        updated[idx] = e.target.value;
                        setNewOrder({ ...newOrder, taskTitles: updated });
                      }}
                      style={{ flex: 1, padding: '0.4rem 0.6rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', fontSize: '0.8125rem' }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const updated = newOrder.taskTitles.filter((_, i) => i !== idx);
                        setNewOrder({ ...newOrder, taskTitles: updated });
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer' }}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setNewOrder({ ...newOrder, taskTitles: [...newOrder.taskTitles, ''] })}
                >
                  + Add Checklist Task
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={creating}
                >
                  {creating ? 'Creating Work Order...' : 'Create Work Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Work Order Modal */}
      {completingOrderId && (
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
          <div className="card" style={{ maxWidth: '500px', width: '100%', padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Submit Work Order Completion</h2>
              <button
                onClick={() => setCompletingOrderId(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            {completeError && (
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
                {completeError}
              </div>
            )}

            <form onSubmit={handleSubmitComplete}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Maintenance Hours at Completion *
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={completeHours}
                  onChange={(e) => setCompleteHours(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', fontWeight: 700 }}
                />
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                  Backend Domain Rule: Must equal the latest verified operating-hour reading ({selectedMaintenance?.currentVerifiedHours ?? selectedEquipment?.latestVerifiedHours ?? 'unavailable'} hrs).
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Technician / Engineer Name
                </label>
                <input
                  type="text"
                  value={technician}
                  onChange={(e) => setTechnician(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
                />
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Actions Taken & Findings
                </label>
                <textarea
                  rows="3"
                  value={actionsTaken}
                  onChange={(e) => setActionsTaken(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
                />
              </div>

              <fieldset>
                <legend>Parts used</legend>
                {completionParts.map(part => {
                  const update = (field, value) => setCompletionParts(current => current.map(item =>
                    item.key === part.key ? { ...item, [field]: value } : item));
                  return (
                    <div key={part.key} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <label>Part name <input required maxLength={200} value={part.name} onChange={e => update('name', e.target.value)} /></label>
                      <label>Quantity <input required type="number" min="0" step="any" value={part.quantity} onChange={e => update('quantity', e.target.value)} /></label>
                      <label>Unit <input maxLength={80} value={part.unit} onChange={e => update('unit', e.target.value)} /></label>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCompletionParts(current =>
                        current.filter(item => item.key !== part.key))}>Remove part</button>
                    </div>
                  );
                })}
                <button type="button" className="btn btn-secondary btn-sm" disabled={completionParts.length >= 500}
                  onClick={() => setCompletionParts(current => [
                    ...current, { key: crypto.randomUUID(), name: '', quantity: '1', unit: '' },
                  ])}>Add part</button>
              </fieldset>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCompletingOrderId(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={completing}
                >
                  {completing ? 'Submitting to Backend...' : 'Submit for Verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Verification Modal */}
      {rejectingOrderId && (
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
              Reject Work Order Completion
            </h2>
            <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
              A rejected completion requires a specific reason and returns the work order to IN_PROGRESS.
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

            <form onSubmit={handleRejectOrder}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.375rem' }}>
                  Rejection Reason *
                </label>
                <textarea
                  rows="3"
                  required
                  placeholder="e.g., Oil filter torque not verified, tasks incomplete..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRejectingOrderId(null)}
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
