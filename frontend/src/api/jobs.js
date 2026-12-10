export function shouldPollJob(status) { return !status || status === 'QUEUED' || status === 'RUNNING'; }
export async function readExportResponse(response) {
  if (response.status !== 202) return { kind: 'file', blob: response.data };
  const body = JSON.parse(await response.data.text());
  if (!body?.data?.id) throw new Error('Queued export response did not include a job ID.');
  return { kind: 'job', job: body.data };
}
