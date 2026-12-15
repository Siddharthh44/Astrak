import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import { ATTACHMENT_MAX_BYTES } from './storage.js';

const scannerError = 'ATTACHMENT_SCAN_FAILED';
const scanTimeoutMs = 30_000;
const execute = promisify(execFile);
type Verdict = 'CLEAN' | 'REJECTED';
type AttachmentToScan = { id: string; storageKey: string; sha256: string; sizeBytes: number };
type Dependencies = {
  db: PrismaClient;
  read: (key: string, signal: AbortSignal) => Promise<Buffer>;
  scan: (bytes: Buffer, signal: AbortSignal) => Promise<Verdict>;
};

export function clamAvScanner(executable: string, signatures: string) {
  if (!isAbsolute(executable) || !isAbsolute(signatures)) throw new Error('Absolute ClamAV and signature paths are required.');
  return async (bytes: Buffer, signal: AbortSignal): Promise<Verdict> => {
    const dir = await mkdtemp(join(tmpdir(), 'astrak-scan-'));
    const file = join(dir, 'attachment');
    try {
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
      const options = { timeout: scanTimeoutMs, signal, maxBuffer: 64 * 1024, windowsHide: true };
      const { stdout: version } = await execute(executable, ['--database', signatures, '--version'], options);
      if (!/^ClamAV\s+[\d.]+\/\d+\//.test(version)) throw new Error('ClamAV signatures are unavailable.');
      const args = ['--database', signatures, '--fail-if-cvd-older-than=2', '--no-summary',
        '--alert-exceeds-max=yes', '--max-filesize=25M', '--max-scansize=100M', file];
      try {
        const { stdout } = await execute(executable, args, options);
        if (!stdout.trimEnd().endsWith(': OK')) throw new Error('ClamAV did not report a verdict.');
        return 'CLEAN';
      } catch (error) {
        const result = error as { code?: unknown; stdout?: string };
        if (result.code === 1 && /: .+ FOUND\s*$/.test(result.stdout ?? '')) return 'REJECTED';
        throw error;
      }
    } finally {
      await unlink(file).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
      await rmdir(dir);
    }
  };
}

export function scanNextAttachment({ db, read, scan }: Dependencies, shutdown: AbortSignal) {
  return db.$transaction(async (tx) => {
    shutdown.throwIfAborted();
    const retryBefore = new Date(Date.now() - 60_000);
    // Hold a bounded row claim until the verdict and its audit event commit. An interrupted
    // transaction releases the claim and leaves the attachment quarantined.
    const [row] = await tx.$queryRaw<AttachmentToScan[]>`
      SELECT a.id, a.storage_key AS "storageKey", a.sha256, a.size_bytes AS "sizeBytes"
      FROM attachments a
      WHERE a.scan_status = 'QUARANTINED' AND a.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM audit_events e WHERE e.resource_type = 'ATTACHMENT'
            AND e.resource_id = a.id AND e.action = ${scannerError} AND e.occurred_at >= ${retryBefore}
        )
      ORDER BY a.created_at, a.id
      LIMIT 1 FOR UPDATE OF a SKIP LOCKED
    `;
    if (!row) return null;

    const signal = AbortSignal.any([shutdown, AbortSignal.timeout(scanTimeoutMs)]);
    let verdict: Verdict | undefined;
    let reason = 'BLOB_UNAVAILABLE';
    try {
      const bytes = await read(row.storageKey, signal);
      reason = 'DIGEST_MISMATCH';
      if (bytes.length === row.sizeBytes && bytes.length > 0 && bytes.length <= ATTACHMENT_MAX_BYTES &&
          createHash('sha256').update(bytes).digest('hex') === row.sha256) {
        reason = 'SCANNER_UNAVAILABLE';
        verdict = await scan(bytes, signal);
      }
    } catch { /* Preserve quarantine and persist a bounded classification. */ }
    shutdown.throwIfAborted();
    if (signal.aborted) {
      reason = 'SCAN_TIMEOUT';
      verdict = undefined;
    }
    if (verdict) await tx.attachment.update({ where: { id: row.id }, data: { scanStatus: verdict } });
    await tx.auditEvent.create({ data: {
      actorType: 'SYSTEM', action: verdict ? 'ATTACHMENT_SCAN_COMPLETED' : scannerError,
      resourceType: 'ATTACHMENT', resourceId: row.id, requestId: randomUUID(),
      outcome: verdict ?? 'QUARANTINED', ...(verdict ? { after: { scanStatus: verdict } } : { reason }),
    } });
    return verdict ?? 'QUARANTINED';
  }, { timeout: scanTimeoutMs + 5_000 });
}
