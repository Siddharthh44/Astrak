import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readExportResponse, shouldPollJob } from '../src/api/jobs.js';
test('polls pending jobs and stops on terminal states', () => {
  for (const status of [undefined, 'QUEUED', 'RUNNING']) assert.equal(shouldPollJob(status), true);
  for (const status of ['COMPLETED', 'FAILED', 'EXPIRED']) assert.equal(shouldPollJob(status), false);
});
test('distinguishes queued JSON from immediate export bytes', async () => {
  const file = new Blob(['csv']);
  assert.equal((await readExportResponse({status:200,data:file})).blob, file);
  assert.deepEqual(await readExportResponse({status:202,data:new Blob([JSON.stringify({data:{id:'job'}})])}), {kind:'job',job:{id:'job'}});
  await assert.rejects(readExportResponse({status:202,data:new Blob(['{}'])}), /job ID/);
});
