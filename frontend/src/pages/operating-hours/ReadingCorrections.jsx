import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { apiClient, getApiError } from '../../api/client';
import { readingsApi } from '../../api/readings.api';
import { Button } from '@/components/shadcn/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/shadcn/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog';
import { DataTable } from '../../components/ui/DataTable';
import { Drawer } from '../../components/ui/Drawer';
import { SearchCombobox, equipmentOptionLabel } from '../../components/ui/SearchCombobox';
import { StatusBadge, formatEnumLabel } from '../../components/ui/StatusBadge';

const formatDate = (date) => new Date(date).toLocaleString();
const equipmentParams = { pageSize: 20, excludeDecommissioned: 'true' };

function ActiveEquipmentPicker({ equipment, onSelect, disabled }) {
  return <SearchCombobox label="Equipment" endpoint="/equipment" params={equipmentParams}
    selected={equipment} onSelect={onSelect} format={equipmentOptionLabel}
    disabled={disabled} required placeholder="Select active equipment" />;
}

function SubmissionError({ error }) {
  if (!error) return null;
  const { details, message } = getApiError(error);
  return <p className="form-error" role="alert">{details?.length ? details.map(item => item.message).join(' ') : message}</p>;
}

const correctionColumns = [
  { key: 'readAt', label: 'Reading timestamp', render: row => formatDate(row.readAt) },
  { key: 'submittedHours', label: 'Corrected hours' },
  { key: 'correctionReason', label: 'Reason' },
  { key: 'status', label: 'Verification status', render: row => <StatusBadge status={row.status} /> },
];

export function ReadingCorrections() {
  const [equipment, setEquipment] = useState(null);
  const [open, setOpen] = useState(false);
  const [readingId, setReadingId] = useState('');
  const [page, setPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [notice, setNotice] = useState('');
  const originals = useQuery({
    queryKey: ['hour-readings', equipment?.id, 'correction-candidates', page],
    queryFn: () => readingsApi.getReadings(equipment.id, { view: 'correction-candidates', page }),
    enabled: open && !!equipment,
  });
  const history = useQuery({
    queryKey: ['hour-readings', equipment?.id, 'corrections', historyPage],
    queryFn: () => readingsApi.getReadings(equipment.id, { view: 'corrections', page: historyPage }),
    enabled: !!equipment,
  });
  const choices = originals.data?.data?.data || [];
  const original = choices.find(row => row.id === readingId);
  const correction = useMutation({
    mutationFn: (data) => readingsApi.correctReading(readingId, data),
    onSuccess: () => {
      setNotice('Correction submitted for independent verification.');
      setHistoryPage(1);
      setOpen(false);
    },
  });
  const selectEquipment = (row) => {
    setEquipment(row);
    setHistoryPage(1);
    setNotice('');
  };
  const openForm = () => {
    correction.reset();
    setReadingId('');
    setPage(1);
    setOpen(true);
  };
  const submit = (event) => {
    event.preventDefault();
    if (!original || correction.isPending) return;
    const data = new FormData(event.currentTarget);
    correction.mutate({ correctedHours: Number(data.get('hours')), reason: data.get('reason').trim() });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <h2 className="font-semibold">Reading Corrections</h2>
          <CardDescription>Submit a replacement for an eligible operating-hour reading. The original stays in history as superseded, and the replacement requires independent verification.</CardDescription>
        </CardHeader>
        <CardContent className="workspace-form">
          <div className="record-actions items-end">
            <ActiveEquipmentPicker equipment={equipment} onSelect={selectEquipment} />
            <Button type="button" onClick={openForm} disabled={!equipment}>New correction</Button>
          </div>
          {notice && <p role="status">{notice}</p>}
          {equipment && <>
            <h2 className="font-semibold">Correction history</h2>
            <p><Link to={`/operating-hours?equipmentId=${equipment.id}`}>Open operating readings and verification</Link></p>
            <DataTable columns={correctionColumns} rows={history.data?.data?.data || []} loading={history.isLoading}
              error={history.error ? 'Unable to load corrections.' : null} onRetry={history.refetch}
              page={historyPage} totalPages={history.data?.data?.meta?.totalPages} total={history.data?.data?.meta?.total}
              onPageChange={setHistoryPage} paginationLabel="Correction history pages"
              emptyTitle="No corrections recorded for this equipment" />
          </>}
        </CardContent>
      </Card>
      <Drawer open={open} onClose={() => { if (!correction.isPending) setOpen(false); }}
        title="New reading correction" subtitle={equipment ? equipmentOptionLabel(equipment) : undefined}>
        <form className="workspace-form" onSubmit={submit}>
          <SubmissionError error={correction.error} />
          <fieldset disabled={correction.isPending} className="workspace-form">
            <label>Original reading<select aria-label="Original reading" required value={readingId}
              onChange={event => setReadingId(event.target.value)} disabled={originals.isFetching || !choices.length}>
              <option value="">{originals.isFetching ? 'Loading readings…' : 'Select an eligible reading'}</option>
              {choices.map(row => <option value={row.id} key={row.id}>{formatDate(row.readAt)} · {row.submittedHours}h · {formatEnumLabel(row.status)}</option>)}
            </select></label>
            {originals.error ? <SubmissionError error={originals.error} /> :
              !originals.isFetching && !choices.length && <p role="status">No eligible readings on this page.</p>}
            {(page > 1 || originals.data?.data?.meta?.totalPages > 1) && <div className="record-actions">
              <Button type="button" variant="outline" disabled={page <= 1} onClick={() => { setReadingId(''); setPage(page - 1); }}>Previous readings</Button>
              <Button type="button" variant="outline" disabled={page >= (originals.data?.data?.meta?.totalPages || 0)} onClick={() => { setReadingId(''); setPage(page + 1); }}>Next readings</Button>
            </div>}
            {original && <dl className="reading-details">
              <dt>Original value</dt><dd>{original.submittedHours}h</dd>
              <dt>Recorded at</dt><dd>{formatDate(original.readAt)}</dd>
              <dt>Source and status</dt><dd>{formatEnumLabel(original.source)} · {formatEnumLabel(original.status)}</dd>
              <dt>Previous accepted hours</dt><dd>{original.previousAcceptedHours ?? 'Unavailable'}</dd>
              {original.remarks && <><dt>Remarks</dt><dd>{original.remarks}</dd></>}
            </dl>}
            <label>Corrected operating hours<input name="hours" type="number" min="0" step="any" required /></label>
            <label>Reason<textarea name="reason" rows={3} maxLength={4000} required /></label>
          </fieldset>
          <div className="form-actions">
            <Button type="button" variant="outline" disabled={correction.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!original || correction.isPending}>{correction.isPending ? 'Submitting…' : 'Submit correction'}</Button>
          </div>
        </form>
      </Drawer>
    </>
  );
}

export function MeterEvents() {
  const { hasPermission } = useAuth();
  const [equipment, setEquipment] = useState(null);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const canReadEvidence = hasPermission('attachments.read');
  const attachments = useQuery({
    queryKey: ['attachments', 'list', equipment?.id],
    queryFn: () => apiClient.get('/attachments', { params: { ownerType: 'EQUIPMENT', ownerId: equipment.id } }),
    enabled: open && !!equipment && canReadEvidence,
  });
  const evidence = attachments.data?.data?.data?.filter(item => item.scanStatus === 'CLEAN') || [];
  const meterEvent = useMutation({
    mutationFn: (data) => readingsApi.recordMeterEvent(equipment.id, data),
    onSuccess: ({ data }) => {
      const saved = data.data;
      setNotice(`${formatEnumLabel(saved.kind)} recorded for ${equipment.equipmentCode}. Meter readings: ${saved.oldMeterValue}h → ${saved.newMeterValue}h.`);
      setOpen(false);
    },
  });
  const submit = (event) => {
    event.preventDefault();
    if (!equipment || meterEvent.isPending) return;
    const data = new FormData(event.currentTarget);
    meterEvent.mutate({
      kind: data.get('kind'),
      occurredAt: new Date(data.get('occurredAt')).toISOString(),
      oldMeterValue: Number(data.get('oldMeterValue')),
      newMeterValue: Number(data.get('newMeterValue')),
      reason: data.get('reason').trim(),
      evidenceAttachmentIds: data.getAll('evidence'),
    });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <h2 className="font-semibold">Meter Events</h2>
          <CardDescription>Record a physical meter reset or replacement. Cumulative verified operating hours and the maintenance baseline are preserved.</CardDescription>
        </CardHeader>
        <CardContent className="workspace-form">
          <div className="record-actions items-end">
            <ActiveEquipmentPicker equipment={equipment} onSelect={row => { setEquipment(row); setNotice(''); }} />
            <Button type="button" disabled={!equipment} onClick={() => { meterEvent.reset(); setOpen(true); }}>New meter event</Button>
          </div>
          {notice && <p role="status">{notice}</p>}
        </CardContent>
      </Card>
      <Dialog open={open} onOpenChange={next => { if (!meterEvent.isPending) setOpen(next); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogTitle>New meter event</DialogTitle>
          <DialogDescription>{equipment ? equipmentOptionLabel(equipment) : ''}</DialogDescription>
          <form className="workspace-form" onSubmit={submit}>
            <SubmissionError error={meterEvent.error} />
            <fieldset className="workspace-form" disabled={meterEvent.isPending}>
              <label>Event type<select aria-label="Event type" name="kind"><option value="RESET">Reset</option><option value="REPLACEMENT">Replacement</option></select></label>
              <label>Old meter reading (hours)<input name="oldMeterValue" required type="number" min="0" step="any" /></label>
              <label>New meter reading (hours)<input name="newMeterValue" required type="number" min="0" step="any" /></label>
              <label>Event date and time<input name="occurredAt" required type="datetime-local" /></label>
              <label>Reason<textarea name="reason" required rows={3} maxLength={4000} /></label>
              {canReadEvidence && <>
                <label>Supporting attachments (optional)<select name="evidence" multiple disabled={!evidence.length} size={Math.max(2, Math.min(evidence.length, 4))}>
                  {evidence.map(item => <option key={item.id} value={item.id}>{item.fileName}</option>)}
                </select></label>
                {attachments.isLoading ? <p role="status">Loading attachments…</p> :
                  attachments.error ? <p role="alert">Unable to load supporting attachments.</p> :
                  !evidence.length && <p>No clean attachments are available for this equipment.</p>}
                {equipment && <Link target="_blank" rel="noopener" to={`/attachments?equipmentId=${equipment.id}`}>Manage equipment attachments</Link>}
              </>}
            </fieldset>
            <div className="form-actions">
              <Button type="button" variant="outline" disabled={meterEvent.isPending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={meterEvent.isPending}>{meterEvent.isPending ? 'Recording…' : 'Record event'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
