import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { connectReview } from './review-target.js';
import { admins, demoCredentials, equipment, inspectionDocument } from './review-fixtures.js';
import { expectStatus, hostedSession } from './hosted-review-client.js';

const execute = promisify(execFile);
const { ASTRAK_CLAMSCAN, ASTRAK_CLAM_DATABASE_DIR, ASTRAK_REVIEW_ATTACHMENT_TEST_ID } = process.env;
if (!ASTRAK_CLAMSCAN || !ASTRAK_CLAM_DATABASE_DIR || !isAbsolute(ASTRAK_CLAMSCAN) || !isAbsolute(ASTRAK_CLAM_DATABASE_DIR)) {
  throw new Error('Provide absolute paths for the approved ClamAV executable and signature directory.');
}

const { stdout: scanner } = await execute(ASTRAK_CLAMSCAN, ['--database', ASTRAK_CLAM_DATABASE_DIR, '--version'], { timeout: 15_000 });
assert.match(scanner, /ClamAV\s+[\d.]+\/\d+\//, 'An initialized ClamAV signature database is required.');

const { db } = await connectReview('runtime');
const directory = await mkdtemp(join(tmpdir(), 'astrak-review-scan-'));
const saved: string[] = [];
try {
  const rows = await db.attachment.findMany({ where: { ownerType: 'EQUIPMENT', ownerId: { in: equipment.map(row => row.data.id) },
    ...(ASTRAK_REVIEW_ATTACHMENT_TEST_ID ? { id: ASTRAK_REVIEW_ATTACHMENT_TEST_ID } : {}),
    fileName: { startsWith: 'Astrak-Review-', endsWith: '-Inspection.csv' }, deletedAt: null, scanStatus: { in: ['QUARANTINED', 'CLEAN'] } } });
  if (ASTRAK_REVIEW_ATTACHMENT_TEST_ID) assert.equal(rows.length, 1, 'The attachment must match a generated review inspection fixture.');
  const pending = rows.filter(row => row.scanStatus === 'QUARANTINED');
  const assets = new Map(equipment.map(asset => [asset.data.id, asset]));
  for (const row of pending) {
    const asset = assets.get(row.ownerId);
    assert.ok(asset);
    const { fileName, content } = inspectionDocument(asset);
    assert.equal(fileName, row.fileName);
    // The upload computes its digest from the received bytes. Scan only an exact digest match
    // with the trusted generator and verify the persisted private object by downloading it below.
    const bytes = Buffer.from(content);
    assert.equal(bytes.length, row.sizeBytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
    const output = join(directory, `${row.id}.csv`);
    await writeFile(output, bytes, { flag: 'wx', mode: 0o600 });
    saved.push(output);
  }
  if (pending.length) {
    const scan = await execute(ASTRAK_CLAMSCAN, ['--database', ASTRAK_CLAM_DATABASE_DIR, '--no-summary', ...saved], { timeout: 120_000 })
      .catch(() => { throw new Error('ClamAV did not clear the complete batch. The documents remain quarantined.'); });
    const clean = scan.stdout.split(/\r?\n/).filter(line => line.endsWith(': OK'));
    assert.equal(clean.length, pending.length, 'Each quarantined object must have an explicit successful scan.');
    await db.$transaction(async tx => {
      for (const row of pending) {
        const changed = await tx.attachment.updateMany({ where: { id: row.id, sha256: row.sha256, storageKey: row.storageKey, deletedAt: null, scanStatus: 'QUARANTINED' }, data: { scanStatus: 'CLEAN' } });
        if (!changed.count) continue;
        await tx.auditEvent.create({ data: { actorType: 'SYSTEM', action: 'ATTACHMENT_SCAN_COMPLETED', resourceType: 'ATTACHMENT', resourceId: row.id,
          requestId: randomUUID(), outcome: 'SUCCESS', after: { scanStatus: 'CLEAN', scanner: scanner.trim(), sha256: row.sha256 } } });
      }
    }, { timeout: 45_000 });
  }
  const { passwords } = await demoCredentials();
  const admin = await hostedSession(admins[0], passwords);
  for (const row of rows) {
    const response = await admin.call(`/attachments/${row.id}/download`);
    await expectStatus(response, 200, `Attachment ${row.id}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
  }
  console.log(`Verified ${rows.length} scanned and downloadable attachments with matching SHA-256 digests.`);
} finally {
  await Promise.all(saved.map(path => unlink(path)));
  await rmdir(directory);
  await db.$disconnect();
}
