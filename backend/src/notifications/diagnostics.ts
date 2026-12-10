import type {PrismaClient} from '@prisma/client';
import {workerActivity} from './worker-lifecycle.js';
/** Internal operator helper only: never mounted on public health routes. */
export async function outboxDiagnostics(db:PrismaClient){
 const [pending,retrying,terminal,oldest]=await db.$transaction([
  db.notificationOutbox.count({where:{processedAt:null,attempts:0}}),
  db.notificationOutbox.count({where:{processedAt:null,attempts:{gt:0,lt:8}}}),
  db.notificationOutbox.count({where:{processedAt:null,attempts:{gte:8}}}),
  db.notificationOutbox.aggregate({where:{processedAt:null,attempts:{lt:8}},_min:{createdAt:true}}),
 ]);
 return {pending,retrying,terminal,oldestPendingAgeMs:oldest._min.createdAt?Math.max(0,Date.now()-oldest._min.createdAt.getTime()):null,workers:workerActivity()};
}
