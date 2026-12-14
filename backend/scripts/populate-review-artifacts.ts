import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { connectReview } from './review-target.js';
import { admins, dateFrom, demoCredentials, directors, engineers, equipment, managers, projects } from './review-fixtures.js';
import { expectStatus, hostedSession, runHostedJob } from './hosted-review-client.js';

const { db } = await connectReview('runtime');
const { passwords, anchor } = await demoCredentials();
const modes = process.argv.slice(2);
try {
  const admin = await hostedSession(admins[0], passwords);
  if (!modes.length || modes.includes('--files')) {
    const secondAdmin = await hostedSession(admins[1], passwords);
    let uploaded = 0;
    for (const asset of equipment.filter(row => row.index % 2 === 0).slice(0, 25)) {
      const fileName = `Astrak-Review-${asset.data.equipmentCode}-Inspection.csv`;
      const prior = await db.attachment.findFirst({ where: { ownerType: 'EQUIPMENT', ownerId: asset.data.id, fileName, deletedAt: null } });
      if (!prior) {
        const body = new FormData();
        body.set('ownerType', 'EQUIPMENT'); body.set('ownerId', asset.data.id);
        const content = ['Record class,Asset,Inspection item,Recorded observation',
          `Synthetic demonstration,${asset.data.equipmentCode},Asset plate,${asset.data.manufacturer} ${asset.data.model}`,
          `Synthetic demonstration,${asset.data.equipmentCode},Service register,Illustrative accumulated hours ${asset.baseline + asset.workingHours}`,
          `Synthetic demonstration,${asset.data.equipmentCode},Handover checklist,Compare the signed plant register with the meter display before dispatch`,
          `Synthetic demonstration,${asset.data.equipmentCode},Document scope,Fictional inspection checklist for ${asset.site.name}`].join('\r\n');
        body.set('file', new Blob([content], { type: 'text/csv' }), fileName);
        const uploader = uploaded < 15 ? admin : secondAdmin;
        const { data } = await uploader.json<{ id: string; scanStatus: string }>('/attachments', { method: 'POST', body, status: 201 });
        assert.equal(data.scanStatus, 'QUARANTINED');
        await expectStatus(await admin.call(`/attachments/${data.id}/download`), 409, 'Quarantined document download');
        uploaded++;
      }
    }
    console.log(`Uploaded ${uploaded} inspection documents to private quarantine storage through the hosted API.`);
  }

  if (!modes.length || modes.includes('--jobs')) {
    const imports: string[] = [];
    for (const asset of equipment.filter(row => row.slot === 2).slice(0, 5)) {
      const idempotencyKey = `review-shift-amendment-${asset.data.equipmentCode}`;
      const prior = await db.importBatch.findUnique({ where: { idempotencyKey } });
      if (prior) { imports.push(prior.id); continue; }
      const form = new FormData();
      form.set('entityType', 'OPERATING_HOUR_READING');
      const csv = ['equipmentCode,readAt,submittedHours,projectCode,siteCode,remarks',
        `${asset.data.equipmentCode},${dateFrom(anchor, -2, 10).toISOString()},${asset.baseline + asset.workingHours},${asset.project.code},${asset.site.code},Synthetic tally from supervisor shift ledger`].join('\r\n');
      form.set('file', new Blob([csv], { type: 'text/csv' }), `${asset.data.equipmentCode}-shift-register.csv`);
      const { data } = await admin.json<{ validationId: string; status: string; sourceDigest: string }>('/imports/validate', { method: 'POST', body: form });
      assert.equal(data.status, 'VALID');
      const job = await admin.json<{ id: string }>(`/imports/${data.validationId}/commit`, { method: 'POST', status: 202, body: { idempotencyKey, sourceDigest: data.sourceDigest } });
      imports.push(job.data.id);
    }

    const exports: { id: string; format: string }[] = [];
    const specs = ['EQUIPMENT_INVENTORY', 'ALLOCATIONS', 'MOVEMENTS', 'OPERATING_HOURS', 'UTILIZATION', 'MAINTENANCE_DUE', 'REPAIRS', 'REQUIREMENTS', 'IDLE_EQUIPMENT', 'AUDIT_ACTIVITY'];
    for (const [index, type] of specs.entries()) {
      const format = ['CSV', 'XLSX', 'PDF'][index % 3];
      const maxRows = 75 + index;
      const prior = await db.reportExportJob.findFirst({ where: { ownerId: admins[0].id, type, format, maxRows }, orderBy: { createdAt: 'desc' } });
      if (prior) { exports.push({ id: prior.id, format }); continue; }
      const filters = type === 'UTILIZATION' ? { from: dateFrom(anchor, -40).toISOString().slice(0, 10), through: anchor } : {};
      const queued = await admin.json<{ id: string }>('/report-exports', { method: 'POST', status: 202, body: { type, format, maxRows, filters, delivery: 'JOB' } });
      exports.push({ id: queued.data.id, format });
    }
    for (let index = 0; index <= exports.length + imports.length; index++) {
      const batch = await runHostedJob();
      if (batch.imports === 0 && batch.exports === 0) break;
    }
    for (const id of imports) {
      const { data } = await admin.json<{ status: string; importedRows: number }>(`/imports/jobs/${id}`);
      assert.equal(data.status, 'COMPLETED'); assert.equal(data.importedRows, 1);
    }
    for (const { id, format } of exports) {
      const { data } = await admin.json<{ status: string; sizeBytes: number }>(`/report-exports/${id}`);
      assert.equal(data.status, 'COMPLETED');
      const response = await admin.call(`/report-exports/${id}/download`);
      await expectStatus(response, 200, `Stored ${format} download`);
      assert.equal((await response.arrayBuffer()).byteLength, data.sizeBytes);
    }
    console.log(`Verified ${imports.length} completed imports and ${exports.length} stored, downloadable exports.`);
  }

  if (!modes.length || modes.includes('--ai')) {
    const settings = await admin.json<{ enabled: boolean; primaryProvider: string }>('/settings/ai');
    if (!settings.data.enabled || settings.data.primaryProvider !== 'groq') {
      await admin.json('/settings/ai', { method: 'PATCH', body: { enabled: true, primaryProvider: 'groq', fallbackOrder: [], timeoutMs: 18_000,
        maxRetries: 0, circuitBreaker: { failureThreshold: 3, openSeconds: 30 }, features: {} } });
    }
    await mkdir('tmp', { recursive: true });
    const path = 'tmp/astrak-review-ai-evidence.json';
    const succeeded = await readFile(path, 'utf8').then(value => JSON.parse(value) as Record<string, string>).catch(() => ({} as Record<string, string>));
    const people = [...managers, ...directors, ...engineers.slice(0, 2)];
    const questions = [
      'Use maintenance.search to identify overdue preventive service within this project. Cite recorded assets and hours if available.',
      'Use equipment.search to find available plant for this project. Briefly describe the current equipment records.',
      'Use maintenance.search to report assets approaching their next 250-hour threshold in this project. Base the answer on verified readings.',
    ];
    for (const person of people) {
      const actor = await hostedSession(person, passwords);
      const projectId = projects[person.projectIndexes[0]].project.id;
      for (const question of questions) {
        const marker = createHash('sha256').update(`${person.id}/${question}`).digest('hex');
        if (succeeded[marker]) continue;
        try {
          const { data } = await actor.json<{ status: string; interactionId: string; provider: { alias: string }; records?: unknown[] }>('/ai/operations-assistant', { method: 'POST', body: { question, projectId } });
          assert.equal(data.provider.alias, 'groq');
          const row = await db.aiInteraction.findUniqueOrThrow({ where: { id: data.interactionId } });
          assert.equal(row.requestedById, person.id);
          if (data.status !== 'COMPLETED' || !Array.isArray(row.inputRecordRefs) || !row.inputRecordRefs.length) continue;
          succeeded[marker] = data.interactionId;
          await writeFile(path, JSON.stringify(succeeded, null, 2));
        } catch (error) {
          console.error(error instanceof Error ? error.message : 'Hosted Groq operation failed.');
        }
      }
      console.log(`Groq queries persisted with scoped record references: ${Object.keys(succeeded).length}.`);
    }
    if (Object.keys(succeeded).length < 30) process.exitCode = 1;
  }
} finally { await db.$disconnect(); }
