import React, { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useScopedOptions } from '../../api/scoped-options';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/shadcn/table';
import { StatusBadge } from './StatusBadge';
import { useAuth } from '../../auth/useAuth';

const owners = {
  EQUIPMENT: { label: 'Equipment', resource: 'scoped-equipment', permission: 'equipment.read', display: row => `${row.equipmentCode} — ${row.name}` },
  WORK_ORDER: { label: 'Work order', resource: 'scoped-work-orders', permission: 'maintenance.read', display: row => `${row.reason} (${row.status})` },
  BREAKDOWN: { label: 'Breakdown', resource: 'scoped-breakdowns', permission: 'repairs.read', display: row => row.description || row.status },
  MOVEMENT: { label: 'Movement', resource: 'scoped-movements', permission: 'movements.read', display: row => row.reason },
  REQUIREMENT: { label: 'Requirement', resource: 'scoped-requirements', permission: 'requirements.read', display: row => `${row.equipmentType} — ${row.justification}` },
};

export function AttachmentPanel() {
  const [params] = useSearchParams();
  const equipmentId = params.get('equipmentId') || '';
  return <AttachmentRegistry key={equipmentId} equipmentId={equipmentId} />;
}

function AttachmentRegistry({ equipmentId }) {
  const { hasPermission } = useAuth();
  const ownerTypes = Object.keys(owners).filter(key => hasPermission(owners[key].permission));
  const [selection, setType] = useState(equipmentId ? 'EQUIPMENT' : '');
  const type = ownerTypes.includes(selection) ? selection : ownerTypes[0];
  const [ownerId, setOwner] = useState(equipmentId);
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState('');
  const fileInput = useRef(null);
  const canUpload = hasPermission('attachments.upload') && !!type;
  const options = useScopedOptions(owners[type]?.resource, canUpload);

  const list = useQuery({
    queryKey: ['attachments', 'list', equipmentId],
    queryFn: () => apiClient.get('/attachments', { params: equipmentId ? { ownerType: 'EQUIPMENT', ownerId: equipmentId } : undefined }),
    enabled: hasPermission('attachments.read'),
  });

  const upload = useMutation({
    mutationFn: () => {
      const data = new FormData();
      data.append('ownerType', type);
      data.append('ownerId', ownerId);
      data.append('file', file);
      return apiClient.post('/attachments', data, { headers: { 'Content-Type': undefined } });
    },
    onSuccess: () => {
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setMessage('Uploaded to quarantine.');
    },
    onError: (e) => setMessage(e.response?.data?.error?.message || 'Upload unavailable.'),
  });

  const items = list.data?.data?.data || [];
  const hasSelectedOwner = options.data?.some(owner => owner.id === ownerId);

  const downloadFile = async (item) => {
    try {
      const r = await apiClient.get(`/attachments/${item.id}/download`, { responseType: 'blob' });
      const u = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = u;
      a.download = item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    } catch {
      setMessage('Download unavailable or access denied.');
    }
  };

  if (!canUpload && !hasPermission('attachments.read')) return <p role="alert">Attachment access is unavailable for this role.</p>;

  return (
    <section className="card" style={{ padding: '1.5rem' }}>
      <h2>Attachments</h2>
      {equipmentId && <p>Showing attachments for the selected equipment. <Link to="/attachments">Show all attachments</Link></p>}
      <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
        Uploads are quarantined. Downloads require a CLEAN scan and current access to the parent record.
      </p>

      {canUpload && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (hasSelectedOwner && file && !upload.isPending) {
              setMessage('');
              upload.mutate();
            }
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1.5rem' }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            Owner type
            <select value={type} disabled={!!equipmentId || upload.isPending} onChange={(e) => { setType(e.target.value); setOwner(''); }}>
              {ownerTypes.map((x) => (
                <option key={x} value={x}>{owners[x].label}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            Owner record
            <select required value={ownerId} disabled={!!equipmentId || options.isPending || upload.isPending} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Select {owners[type].label.toLowerCase()}</option>
              {options.data?.map(owner => <option key={owner.id} value={owner.id}>{owners[type].display(owner)}</option>)}
            </select>
          </label>
          <label>File <input ref={fileInput} required type="file" accept=".pdf,.png,.jpg,.jpeg,.csv" disabled={upload.isPending} onChange={(e) => setFile(e.target.files[0] || null)} /></label>
          <button className="btn btn-primary" disabled={!hasSelectedOwner || !file || upload.isPending}>
            {upload.isPending ? 'Uploading…' : 'Upload'}
          </button>
        </form>
      )}
      {options.error && <p role="alert">Unable to load attachment owner records.</p>}

      {message && <p role="status" style={{ marginBottom: '1rem' }}>{message}</p>}

      {hasPermission('attachments.read') && (
        list.isLoading ? (
          <p>Loading attachments…</p>
        ) : list.error ? (
          <p role="alert">Unable to load attachments.</p>
        ) : !items.length ? (
          <p>No attachments found.</p>
        ) : (
          <Table className="table" style={{ width: '100%' }}>
            <TableHeader>
              <TableRow>
                <TableHead>File Name</TableHead>
                <TableHead>Owner Type</TableHead>
                <TableHead>Media Type</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Scan Status</TableHead>
                <TableHead>Uploaded</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.fileName}</TableCell>
                  <TableCell>{item.ownerType}</TableCell>
                  <TableCell>{item.mediaType}</TableCell>
                  <TableCell>{(item.sizeBytes / 1024).toFixed(1)} KB</TableCell>
                  <TableCell><StatusBadge status={item.scanStatus} /></TableCell>
                  <TableCell>{new Date(item.createdAt).toLocaleDateString()}</TableCell>
                  <TableCell>
                    {item.scanStatus === 'CLEAN' ? (
                      <button className="btn btn-secondary" onClick={() => downloadFile(item)}>Download</button>
                    ) : (
                      <span>{item.scanStatus}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      )}
    </section>
  );
}
