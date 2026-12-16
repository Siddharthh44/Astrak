import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { connectReview } from './review-target.js';
import { admins, compactDemo, dateFrom, demoCredentials, directors, engineers, equipment, inspectionDocument, managers, projects } from './review-fixtures.js';
import { expectStatus, hostedSession, runHostedJob } from './hosted-review-client.js';

const { db } = await connectReview('runtime');
const { passwords, anchor } = await demoCredentials();
const modes = process.argv.slice(2).filter((arg) => arg !== '--compact');
if (compactDemo && (!modes.length || modes.some((mode) => !['--files', '--jobs'].includes(mode)))) {
  throw new Error('Use --compact with --files, --jobs, or both.');
}
try {
  const admin = await hostedSession(admins[0], passwords);
  if (modes.includes('--meters')) {
    const verifier = await hostedSession(engineers[2], passwords);
    for (const asset of equipment.filter(row => row.slot === 0)) {
      const submitter = await hostedSession(managers[asset.projectIndex], passwords);
      const equipmentId = asset.data.id;
      const idempotencyKey = `review-due-meter-${asset.data.equipmentCode}`;
      let row = await db.hourReading.findUnique({ where: { equipmentId_source_idempotencyKey: { equipmentId, source: 'MANUAL', idempotencyKey } } });
      if (!row) {
        const current = await db.equipment.findUniqueOrThrow({ where: { id: equipmentId } });
        if (current.currentStatus !== 'AVAILABLE' || Number(current.latestVerifiedHours) !== asset.baseline + asset.workingHours || Number(current.lastMaintenanceHours) !== asset.baseline) {
          throw new Error(`Release and meter prerequisites have changed for ${asset.data.equipmentCode}.`);
        }
        const { data } = await submitter.json<{ id: string }>(`/equipment/${equipmentId}/hour-readings`, { method: 'POST', status: 201, body: {
          source: 'MANUAL', idempotencyKey, readAt: dateFrom(anchor, -1, 4).toISOString(), submittedHours: asset.baseline + 250,
          remarks: 'Synthetic yard meter check after release and the verified repair.',
        } });
        row = await db.hourReading.findUniqueOrThrow({ where: { id: data.id } });
      }
      if (row.status === 'SUBMITTED') await verifier.json(`/hour-readings/${row.id}/verify`, { method: 'POST', body: { decision: 'VERIFY' } });
      const detail = await admin.json<{ currentStatus: string; version?: number }>(`/equipment/${equipmentId}`);
      if (detail.data.currentStatus === 'AVAILABLE') await admin.json(`/equipment/${equipmentId}/status-transitions`, { method: 'POST', body: {
        toStatus: 'IDLE', reason: 'Synthetic reserve asset standing by at the plant yard.', expectedVersion: detail.data.version ?? 1,
      } });
    }
    console.log('Verified the 250-hour due boundary on six released reserve assets.');
  }
  if (modes.includes('--refinements')) {
    const manager = await hostedSession(managers[0], passwords);
    const engineer = await hostedSession(engineers[0], passwords);
    const sample = equipment[8];
    const original = await db.hourReading.findUniqueOrThrow({ where: { equipmentId_source_idempotencyKey: {
      equipmentId: sample.data.id, source: 'MANUAL', idempotencyKey: `review-v1-current-meter-${sample.index}`,
    } } });
    let correction = await db.hourReading.findFirst({ where: { supersedesReadingId: original.id } });
    if (!correction && original.status === 'SUBMITTED') {
      const corrected = await manager.json<{ id: string }>(`/hour-readings/${original.id}/corrections`, { method: 'POST', status: 201,
        body: { correctedHours: Number(original.submittedHours) + 1, reason: 'Synthetic correction confirmed against the signed shift register.' } });
      correction = await db.hourReading.findUniqueOrThrow({ where: { id: corrected.data.id } });
    }
    if (correction?.status === 'SUBMITTED') await engineer.json(`/hour-readings/${correction.id}/verify`, { method: 'POST', body: { decision: 'VERIFY' } });
    assert.equal((await db.hourReading.findUniqueOrThrow({ where: { id: original.id } })).status, 'SUPERSEDED');

    const breakdown = await db.breakdown.findFirstOrThrow({ where: { equipmentId: sample.data.id, status: { in: ['REPORTED', 'AWAITING_PARTS'] } } });
    if (breakdown.status === 'REPORTED') await engineer.json(`/breakdowns/${breakdown.id}/status`, { method: 'POST', body: {
      status: 'AWAITING_PARTS', expectedVersion: breakdown.version, reason: 'Synthetic diagnosis complete; replacement relay requested.',
    } });

    const from = projects[2];
    const destination = projects[0];
    const asset = equipment.find(row => row.projectIndex === 2 && row.slot === 1)!;
    const director = await hostedSession(directors[0], passwords);
    const reason = 'Astrak review / Transfer released plant from Chennai to Bengaluru standby';
    type MovementState = { id: string; status: string; version: number };
    let movement: MovementState | null = await db.movement.findFirst({ where: { equipmentId: asset.data.id, reason } });
    if (!movement) movement = (await admin.json<MovementState>('/movements', { method: 'POST', status: 201, body: {
      equipmentId: asset.data.id, reason,
      from: { kind: 'POOL', projectId: from.project.id, siteId: null, label: 'Chennai plant yard' },
      to: { kind: 'SITE', projectId: destination.project.id, siteId: destination.sites[1].id, label: destination.sites[1].name },
    } })).data;
    for (const [status, action] of [['REQUESTED', 'approve'], ['APPROVED', 'dispatch'], ['IN_TRANSIT', 'receive']]) {
      if (movement.status === status) movement = (await director.json<MovementState>(`/movements/${movement.id}/${action}`, { method: 'POST', body: { expectedVersion: movement.version } })).data;
    }
    assert.equal(movement.status, 'RECEIVED');
    assert.equal((await db.equipment.findUniqueOrThrow({ where: { id: asset.data.id } })).currentSiteId, destination.sites[1].id);
    console.log('Verified a superseded reading and correction, a repair awaiting parts, and a cross-project transfer.');
  }
  if (!modes.length || modes.includes('--files')) {
    const secondAdmin = compactDemo ? admin : await hostedSession(admins[1], passwords);
    let uploaded = 0;
    for (const asset of equipment.filter(row => compactDemo ? row.slot === 0 || row.slot === 9 : row.index % 2 === 0).slice(0, 25)) {
      const { fileName, content } = inspectionDocument(asset);
      const prior = await db.attachment.findFirst({ where: { ownerType: 'EQUIPMENT', ownerId: asset.data.id, fileName, deletedAt: null } });
      if (!prior) {
        const body = new FormData();
        body.set('ownerType', 'EQUIPMENT'); body.set('ownerId', asset.data.id);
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
    const primaryReports = ['EQUIPMENT_INVENTORY', 'ALLOCATIONS', 'MOVEMENTS', 'OPERATING_HOURS', 'UTILIZATION'];
    const specs = compactDemo ? primaryReports : [...primaryReports, 'MAINTENANCE_DUE', 'REPAIRS', 'REQUIREMENTS', 'IDLE_EQUIPMENT', 'AUDIT_ACTIVITY'];
    for (const [index, type] of specs.entries()) {
      const format = ['CSV', 'XLSX', 'PDF'][index % 3];
      const maxRows = 75 + index;
      const prior = await db.reportExportJob.findFirst({ where: { ownerId: admins[0].id, type, format, maxRows }, orderBy: { createdAt: 'desc' } });
      if (prior) { exports.push({ id: prior.id, format }); continue; }
      const filters = {
        ...(compactDemo && { projectId: projects[index % projects.length].project.id }),
        ...(type === 'UTILIZATION' && { from: dateFrom(anchor, -40).toISOString().slice(0, 10), through: anchor }),
      };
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
    const runActor = async (person: typeof people[number]) => {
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
        } catch (error) {
          console.error(error instanceof Error ? error.message : 'Hosted Groq operation failed.');
        }
      }
    };
    for (let index = 0; index < people.length; index += 3) {
      const outcomes = await Promise.allSettled(people.slice(index, index + 3).map(runActor));
      await writeFile(path, JSON.stringify(succeeded, null, 2));
      for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
      console.log(`Groq queries persisted with scoped record references: ${Object.keys(succeeded).length}.`);
    }
    if (Object.keys(succeeded).length < 30) process.exitCode = 1;
  }
} finally { await db.$disconnect(); }
