import {notificationVisibility} from './visibility.js';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AstrakRepository } from '../auth/repository.js';
import { requireAuth, requireCsrf, requirePermission } from '../auth/middleware.js';
import { validate } from '../http/validation.js';
import { notFound } from '../http/errors.js';
import { processOutboxBatch } from './outbox.js';

const query=z.object({page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(25),status:z.enum(['UNREAD','READ','DISMISSED']).optional(),kind:z.string().max(100).optional(),category:z.enum(['MAINTENANCE','OVERDUE_MAINTENANCE','ALLOCATION','REQUIREMENT']).optional(),severity:z.enum(['LOW','MEDIUM','HIGH','CRITICAL']).optional(),from:z.string().datetime({offset:true}).optional(),to:z.string().datetime({offset:true}).optional(),sort:z.enum(['createdAt','relevantAt']).default('createdAt'),order:z.enum(['asc','desc']).default('desc')}).strict();
export function createNotificationRouter(repository:AstrakRepository,db:PrismaClient){
  const r=Router(),auth=requireAuth(repository),read=requirePermission('notifications.read');
  r.get('/notifications/count', auth, read, async (req, res) => {
    if (process.env.VERCEL) {
      try {
        await processOutboxBatch(db, { maxEvents: 3, maxDurationMs: 4000 });
      } catch (error) {
        // Delivery is retried by the scheduler. An outbox claim failure cannot erase an existing unread count.
        req.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Opportunistic notification delivery deferred');
      }
    }
    const unreadCount = await db.notification.count({
      where: { AND: [await notificationVisibility(db, req.actor!.id)], status: 'UNREAD' },
    });
    res.json({ data: { unreadCount }, meta: { requestId: req.requestId } });
  });
  r.get('/notifications',auth,read,validate('query',query),async(req,res)=>{const q=res.locals.validated.query as z.infer<typeof query>;const kind=q.category==='OVERDUE_MAINTENANCE'?{startsWith:'MAINTENANCE_OVERDUE'}:q.category==='MAINTENANCE'?{startsWith:'MAINTENANCE_'}:q.category==='ALLOCATION'?{startsWith:'ALLOCATION_'}:q.category==='REQUIREMENT'?{startsWith:'REQUIREMENT_'}:undefined;const where={AND:[await notificationVisibility(db,req.actor!.id)],...(q.status?{status:q.status}:{}),...(q.kind?{kind:q.kind}:{}),...(kind?{kind}:{}),...(q.severity?{severity:q.severity}:{}),...((q.from||q.to)?{createdAt:{...(q.from?{gte:new Date(q.from)}:{}),...(q.to?{lte:new Date(q.to)}:{})}}:{})};const [data,total]=await db.$transaction([db.notification.findMany({where,orderBy:[{[q.sort]:q.order},{id:q.order}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),db.notification.count({where})]);res.json({data,meta:{requestId:req.requestId,page:q.page,pageSize:q.pageSize,total,totalPages:Math.ceil(total/q.pageSize)}})});
  r.post('/notifications/read-all',auth,read,requireCsrf,validate('body',z.object({before:z.string().datetime({offset:true}).optional()}).strict()),async(req,res)=>{const before=res.locals.validated.body.before;const result=await db.notification.updateMany({where:{AND:[await notificationVisibility(db,req.actor!.id)],status:'UNREAD',...(before?{createdAt:{lte:new Date(before)}}:{})},data:{status:'READ',readAt:new Date()}});res.json({data:{updatedCount:result.count},meta:{requestId:req.requestId}})});
  r.post('/notifications/:notificationId/read',auth,read,requireCsrf,validate('params',z.object({notificationId:z.string().uuid()})),async(req,res)=>{const id=res.locals.validated.params.notificationId;const visibility=await notificationVisibility(db,req.actor!.id);const where={id,AND:[visibility]};const found=await db.notification.findFirst({where});if(!found)throw notFound();if(found.status==='UNREAD')await db.notification.updateMany({where:{...where,status:'UNREAD'},data:{status:'READ',readAt:new Date()}});const item=await db.notification.findFirst({where});if(!item)throw notFound();res.json({data:item,meta:{requestId:req.requestId}})});
  return r;
}
