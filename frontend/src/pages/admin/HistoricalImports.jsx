import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { shouldPollJob } from '../../api/jobs.js';
import { useAuth } from '../../auth/useAuth';

const entities = {
  EQUIPMENT: 'Equipment',
  PROJECT: 'Projects',
  SITE: 'Sites',
  OPERATING_HOUR_READING: 'Operating hour readings',
};

export function HistoricalImports() {
  const { role, hasPermission } = useAuth();
  const [type, setType] = useState('EQUIPMENT');
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);
  const [jobId, setJobId] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const job = useQuery({
    queryKey: ['import-job', jobId],
    queryFn: () => apiClient.get(`/imports/jobs/${jobId}`),
    enabled: !!jobId,
    refetchInterval: ({ state }) => shouldPollJob(state.data?.data?.data?.status) ? 3000 : false,
  });
  const jobData = job.data?.data?.data;
  const jobActive = !!jobId && (!jobData || shouldPollJob(jobData.status));
  const resetValidation = () => {
    setReport(null);
    setError('');
  };

  const validate = async (event) => {
    event.preventDefault();
    if (busy || !file || jobActive) return;
    resetValidation();
    setJobId('');
    setBusy(true);
    try {
      const data = new FormData();
      data.append('entityType', type);
      data.append('file', new File([file], file.name, { type: 'text/csv' }));
      const result = await apiClient.post('/imports/validate', data, { headers: { 'Content-Type': undefined } });
      setReport(result.data.data);
      setKey(crypto.randomUUID());
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Validation unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (busy || jobId || report?.status !== 'VALID') return;
    setBusy(true);
    setError('');
    try {
      const result = await apiClient.post(`/imports/${report.validationId}/commit`, {
        sourceDigest: report.sourceDigest,
        idempotencyKey: key,
      });
      setJobId(result.data.data.id);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Import could not be queued.');
    } finally {
      setBusy(false);
    }
  };

  if (role !== 'ADMINISTRATOR' || !hasPermission('settings.manage')) {
    return <p role="alert">Administrator access is required for historical imports.</p>;
  }

  return (
    <section className="card">
      <h1>Historical import</h1>
      <p>Validate a CSV before committing it. Validation expires and committing creates records.</p>
      <form onSubmit={validate}>
        <label>Record type <select value={type} disabled={busy || jobActive} onChange={e => { setType(e.target.value); resetValidation(); }}>
          {Object.entries(entities).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>
        <label>CSV file <input required type="file" accept=".csv,text/csv" disabled={busy || jobActive}
          onChange={e => { setFile(e.target.files[0] || null); resetValidation(); }} /></label>
        <button disabled={busy || jobActive || !file}>Validate</button>
      </form>
      {report && <section>
        <h2>Validation result</h2>
        <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(report, null, 2)}</pre>
        {report.status === 'VALID' && <button disabled={busy || !!jobId} onClick={commit}>Commit validated import</button>}
      </section>}
      {error && <p role="alert">{error}</p>}
      {jobId && <section>
        <h2>Import job</h2>
        {job.isError
          ? <p role="alert">Import status is unavailable. <button onClick={() => job.refetch()}>Retry status</button></p>
          : <p role="status">{jobData?.status || 'Queued'}{jobData?.status === 'COMPLETED' && ` · ${jobData.importedRows} records imported`}</p>}
        {jobData?.status === 'FAILED' && <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(jobData, null, 2)}</pre>}
      </section>}
    </section>
  );
}
