import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { useAuth } from '../../auth/useAuth';

export function AttachmentPanel() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [type, setType] = useState('EQUIPMENT');
  const [ownerId, setOwner] = useState('');
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState('');

  const list = useQuery({
    queryKey: ['attachments', 'list'],
    queryFn: () => apiClient.get('/attachments'),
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
      qc.invalidateQueries({ queryKey: ['attachments', 'list'] });
      setFile(null);
      setMessage('Uploaded to quarantine.');
    },
    onError: (e) => setMessage(e.response?.data?.error?.message || 'Upload unavailable.'),
  });

  const items = list.data?.data?.data || [];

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

  return (
    <section className="card" style={{ padding: '1.5rem' }}>
      <h2>Attachments</h2>
      <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
        Uploads are quarantined. Downloads require a CLEAN scan and current access to the parent record.
      </p>

      {hasPermission('attachments.upload') && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            upload.mutate();
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1.5rem' }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            Owner type
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {['EQUIPMENT', 'WORK_ORDER', 'BREAKDOWN', 'MOVEMENT', 'REQUIREMENT'].map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            Owner ID
            <input required value={ownerId} onChange={(e) => setOwner(e.target.value)} placeholder="UUID" />
          </label>
          <input required type="file" accept=".pdf,.png,.jpg,.jpeg,.csv" onChange={(e) => setFile(e.target.files[0])} />
          <button className="btn btn-primary" disabled={!file || upload.isPending}>
            {upload.isPending ? 'Uploading…' : 'Upload'}
          </button>
        </form>
      )}

      {message && <p role="status" style={{ marginBottom: '1rem' }}>{message}</p>}

      {hasPermission('attachments.read') && (
        list.isLoading ? (
          <p>Loading attachments…</p>
        ) : list.error ? (
          <p role="alert">Unable to load attachments.</p>
        ) : !items.length ? (
          <p>No attachments found.</p>
        ) : (
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>File Name</th>
                <th>Owner Type</th>
                <th>Media Type</th>
                <th>Size</th>
                <th>Scan Status</th>
                <th>Uploaded</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{item.fileName}</td>
                  <td>{item.ownerType}</td>
                  <td>{item.mediaType}</td>
                  <td>{(item.sizeBytes / 1024).toFixed(1)} KB</td>
                  <td>{item.scanStatus}</td>
                  <td>{new Date(item.createdAt).toLocaleDateString()}</td>
                  <td>
                    {item.scanStatus === 'CLEAN' ? (
                      <button className="btn btn-secondary" onClick={() => downloadFile(item)}>Download</button>
                    ) : (
                      <span>{item.scanStatus}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
    </section>
  );
}
