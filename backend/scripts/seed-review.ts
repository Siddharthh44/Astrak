import { mkdir, writeFile } from 'node:fs/promises';
import { connectReview, migrationEvidence } from './review-target.js';
import { accounts, compactDemo, demoCredentials, equipment, historicalReadingsPerAsset, projects, provisionFoundation } from './review-fixtures.js';

const statesOnly = process.argv.includes('--compact-states-only');
if (statesOnly && !compactDemo) throw new Error('--compact-states-only requires --compact.');

if (!process.argv.includes('--execute')) {
  console.log(JSON.stringify({ target: 'Astrak development / astrak_review', projects: projects.length, sites: projects.length * 2,
    users: accounts.length, equipment: equipment.length, historicalVerifiedReadings: equipment.length * historicalReadingsPerAsset,
    workflows: ['requirements', 'allocations', 'movements', 'maintenance', 'breakdowns', 'notifications'],
    mutation: 'Pass --execute with the approved review connections and a recorded recovery branch.' }, null, 2));
} else {
  if (process.env.NODE_ENV === 'production' || !/^br-[a-z0-9-]+$/.test(process.env.ASTRAK_REVIEW_RECOVERY_BRANCH ?? '')) {
    throw new Error('Review population requires a recorded recovery branch and a non-production process.');
  }
  const { db: migration } = await connectReview('migrator');
  try {
    const history = await migrationEvidence(migration);
    if (history.some(row => !['verified', 'verified by schema replay'].includes(row.result))) throw new Error('Review migration checks must pass before population.');
    const { anchor, passwords } = await demoCredentials(true);
    await provisionFoundation(migration, anchor, passwords);
    console.log('Review foundation is present.');
    if (!process.argv.includes('--foundation-only')) {
      const { db } = await connectReview('runtime');
      try {
        const { populateWorkflows } = await import('./review-workflows.js');
        const scenarios = await migration.$transaction(async lock => {
          const [result] = await lock.$queryRaw<Array<{ acquired: boolean }>>`SELECT pg_try_advisory_xact_lock(1889074311, 15503) AS acquired`;
          if (!result.acquired) throw new Error('Another review seed is running.');
          // The workflow API commits independently on the runtime connection. Keep the
          // direct advisory-lock holder active while those requests are in progress.
          let lockError: unknown;
          let heartbeatActive = false;
          const verifyLock = () => { if (lockError) throw lockError; };
          const heartbeat = setInterval(() => {
            if (heartbeatActive || lockError) return;
            heartbeatActive = true;
            void lock.$queryRaw`SELECT 1`.catch((error: unknown) => { lockError = error; })
              .finally(() => { heartbeatActive = false; });
          }, 20_000);
          try {
            const result = await populateWorkflows(db, anchor, passwords, statesOnly, verifyLock);
            verifyLock();
            return result;
          } finally { clearInterval(heartbeat); }
        }, { timeout: 45 * 60_000 });
        await mkdir('tmp', { recursive: true });
        const manifest = compactDemo ? 'tmp/astrak-demo-scenario-manifest.json' : 'tmp/astrak-review-scenario-manifest.json';
        if (!statesOnly) {
          await writeFile(manifest, JSON.stringify({ anchor, scenarios }, null, 2));
          console.log(`Review workflow manifest saved to ${manifest}.`);
        }
        const { drainReviewOutbox } = await import('./reconcile-review-notifications.js');
        console.log(`Processed ${await drainReviewOutbox(db)} outbox events through Astrak.`);
      } finally { await db.$disconnect(); }
    }
  } finally { await migration.$disconnect(); }
}
