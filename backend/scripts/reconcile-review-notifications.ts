import { Prisma, type PrismaClient } from '@prisma/client';
import { connectReview } from './review-target.js';
import { processOneOutbox, reconcileNotificationAlerts } from '../src/notifications/outbox.js';

export async function drainReviewOutbox(db: PrismaClient) {
  await reconcileNotificationAlerts(db);
  let processed = 0;
  let retries = 0;
  for (let batch = 0; batch < 500; batch++) {
    const outcomes = await Promise.allSettled(Array.from({ length: 4 }, () => processOneOutbox(db, 20_000)));
    let advanced = false;
    for (const outcome of outcomes) {
      if (outcome.status === 'fulfilled' && outcome.value) { processed++; advanced = true; }
      if (outcome.status === 'rejected') {
        if (!(outcome.reason instanceof Prisma.PrismaClientKnownRequestError) || !['P2028', 'P2034'].includes(outcome.reason.code) || ++retries > 12) throw outcome.reason;
        advanced = true;
      }
    }
    if (!advanced) break;
  }
  return processed;
}

if (process.argv[1]?.endsWith('reconcile-review-notifications.ts')) {
  const { db } = await connectReview('runtime');
  try { console.log(`Processed ${await drainReviewOutbox(db)} outbox events through Astrak.`); }
  finally { await db.$disconnect(); }
}
