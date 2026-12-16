import { setTimeout } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import { clamAvScanner, scanNextAttachment } from '../src/attachments/scan-worker.js';
import { privateAttachmentStorage } from '../src/attachments/private-blob.js';
import { localQuarantineStorage } from '../src/attachments/storage.js';
import { review } from './review-target.js';

const { ASTRAK_SCAN_DATABASE_URL, ASTRAK_SCAN_BLOB_TOKEN, ASTRAK_CLAMSCAN, ASTRAK_CLAM_DATABASE_DIR, ASTRAK_ATTACHMENT_QUARANTINE_DIR } = process.env;
if (!ASTRAK_SCAN_DATABASE_URL || !ASTRAK_CLAMSCAN || !ASTRAK_CLAM_DATABASE_DIR) throw new Error('Scanner database and ClamAV paths are required.');
const target = new URL(ASTRAK_SCAN_DATABASE_URL);
const local = target.hostname === '127.0.0.1' && target.port === '5433' && target.pathname === '/astrak_phase7b_regression_test';
const reviewScannerRole = 'astrak_review_scanner';
if (!local && (target.hostname !== review.endpoint || target.pathname !== '/' + review.database ||
    target.username !== reviewScannerRole || !['require', 'verify-full'].includes(target.searchParams.get('sslmode') ?? ''))) {
  throw new Error('The attachment worker requires the dedicated review scanner connection.');
}
if (local ? !ASTRAK_ATTACHMENT_QUARANTINE_DIR : !ASTRAK_SCAN_BLOB_TOKEN) throw new Error('Scanner storage credentials are required.');

const shutdown = new AbortController();
for (const event of ['SIGINT', 'SIGTERM'] as const) process.once(event, () => shutdown.abort());
const db = new PrismaClient({ datasourceUrl: ASTRAK_SCAN_DATABASE_URL });
const storage = local ? localQuarantineStorage(ASTRAK_ATTACHMENT_QUARANTINE_DIR) : privateAttachmentStorage(ASTRAK_SCAN_BLOB_TOKEN!);
try {
  if (!local) {
    const [identity] = await db.$queryRaw<Array<{ branch: string; project: string; role: string }>>`
      SELECT current_setting('neon.branch_id') AS branch, current_setting('neon.project_id') AS project, current_user AS role
    `;
    if (identity?.branch !== review.branch || identity.project !== review.project || identity.role !== reviewScannerRole) {
      throw new Error('Review scanner SQL identity mismatch.');
    }
  }
  const scan = clamAvScanner(ASTRAK_CLAMSCAN, ASTRAK_CLAM_DATABASE_DIR);
  while (!shutdown.signal.aborted) {
    try {
      const outcome = await scanNextAttachment({ db, scan, read: (key, signal) => storage.get(key, signal) }, shutdown.signal);
      if (outcome) console.info(JSON.stringify({ event: 'attachment_scan', outcome, at: new Date().toISOString() }));
      await setTimeout(outcome ? 1_000 : 10_000, undefined, { signal: shutdown.signal });
    } catch {
      if (!shutdown.signal.aborted) {
        console.error(JSON.stringify({ event: 'attachment_scan_error', category: 'TRANSACTION_RETRY', retry: true, at: new Date().toISOString() }));
        await setTimeout(10_000, undefined, { signal: shutdown.signal }).catch(() => {});
      }
    }
  }
} finally {
  await db.$disconnect();
}
