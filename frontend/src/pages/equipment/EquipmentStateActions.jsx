import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { formatEnumLabel } from '../../components/ui/StatusBadge';

const statusChoices = {
  AVAILABLE: ['IDLE', 'UNDER_INSPECTION'],
  IDLE: ['AVAILABLE', 'UNDER_INSPECTION'],
  UNDER_INSPECTION: ['AVAILABLE', 'IDLE'],
};

export function EquipmentStateActions({ equipment, reload }) {
  const { hasPermission } = useAuth();
  const [status, setStatus] = useState('');
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const choices = statusChoices[equipment.currentStatus] || [];
  const mutation = useMutation({
    mutationFn: ({ action, body }) => apiClient.post(`/equipment/${equipment.id}/${action}`, body),
    onSuccess: () => {
      setMessage('Equipment status saved.');
      setStatus('');
      setReason('');
      setConfirmation('');
    },
    onError: (error) => {
      setMessage(error.response?.data?.error?.message || 'The status could not be saved.');
      if (error.response?.status === 409) reload();
    },
  });
  const dateVersion = Date.parse(equipment.updatedAt);
  const canUpdate = hasPermission('equipment.update') && choices.length > 0 && Number.isFinite(dateVersion);
  const canDecommission = hasPermission('equipment.decommission') && equipment.currentStatus !== 'DECOMMISSIONED';
  if (!canUpdate && !canDecommission) return null;

  return <section>
    <h3>Equipment status</h3>
    <label>Reason <input maxLength={4000} value={reason} onChange={event => setReason(event.target.value)} /></label>
    {canUpdate && <form onSubmit={event => {
      event.preventDefault();
      if (!choices.includes(status) || !reason.trim() || mutation.isPending) return;
      mutation.mutate({ action: 'status-transitions', body: { toStatus: status, reason, expectedVersion: dateVersion } });
    }}>
      <label>New status <select value={choices.includes(status) ? status : ''} onChange={event => setStatus(event.target.value)}>
        <option value="">Select status</option>
        {choices.map(choice => <option key={choice} value={choice}>{formatEnumLabel(choice)}</option>)}
      </select></label>
      <button className="btn btn-secondary btn-sm" disabled={!choices.includes(status) || !reason.trim() || mutation.isPending}>Save status</button>
    </form>}
    {canDecommission && <details>
      <summary>Decommission equipment</summary>
      <form onSubmit={event => {
        event.preventDefault();
        if (confirmation !== equipment.equipmentCode || !reason.trim() || mutation.isPending) return;
        mutation.mutate({ action: 'decommission', body: { reason, confirmationCode: confirmation, effectiveAt: new Date().toISOString() } });
      }}>
        <p>Decommissioning retires the equipment and clears its current assignment.</p>
        <label>Type {equipment.equipmentCode} to confirm <input value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <button className="btn btn-secondary btn-sm" disabled={confirmation !== equipment.equipmentCode || !reason.trim() || mutation.isPending}>Confirm decommission</button>
      </form>
    </details>}
    {message && <p role={mutation.isError ? 'alert' : 'status'}>{message}</p>}
  </section>;
}
