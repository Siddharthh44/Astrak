import {startWorkerLoop} from './worker-lifecycle.js';
import {notificationVisibility} from './visibility.js';
import { Prisma, PrismaClient, type HumanRole } from '@prisma/client';
import { effectivePermissions } from '../auth/policy.js';
import { calculateMaintenanceSummary } from '../readings/maintenance.js';
import { resolveMaintenanceSchedule } from '../maintenance/schedule.js';

export const OUTBOX_MAX_ATTEMPTS=8;
export const MAINTENANCE_UPCOMING_WINDOW_HOURS=25;
export const retryDelayMs=(attempt:number)=>Math.min(60_000*2**Math.max(0,Math.min(attempt-1,6)),3_600_000);

type Event = { key: string; recipients: string[]; kind: string; title: string; message: string; resourceType: string; resourceId: string; severity?: 'LOW'|'MEDIUM'|'HIGH'|'CRITICAL'; relevantAt?: Date | null; suggestedAction?: string | null };

export async function scopedRecipients(tx: Prisma.TransactionClient, projectId: string | null, siteId: string | null, options: { roles?: HumanRole[]; ids?: string[]; permission?: string; excludeId?: string }) {
  const eligibleScope=projectId?[{role:'ADMINISTRATOR' as const},{projectAccess:{some:{projectId}}}]:[{role:'ADMINISTRATOR' as const}];
  const users=await tx.user.findMany({where:{status:'ACTIVE',...(options.roles?{role:{in:options.roles}}:{}),...(options.ids?{id:{in:options.ids}}:{}),OR:eligibleScope},include:{siteAccess:true,grants:true}});
  return users.filter(u=>u.id!==options.excludeId && effectivePermissions(u.role,u.grants).includes('notifications.read') && (!options.permission || effectivePermissions(u.role,u.grants).includes(options.permission as any)) && (u.role==='ADMINISTRATOR'||(u.role==='SITE_SUPERVISOR' ? !!siteId&&u.siteAccess.some(s=>s.siteId===siteId) : !u.siteAccess.length||!!siteId&&u.siteAccess.some(s=>s.siteId===siteId)))).map(u=>u.id);
}

export async function enqueueNotifications(tx: Prisma.TransactionClient, event: Event) {
  const recipients=[...new Set(event.recipients)];
  if (!recipients.length) return;
  await tx.notificationOutbox.createMany({data:recipients.map(recipientId=>({idempotencyKey:`${event.key}:${recipientId}`,recipientId,kind:event.kind,severity:event.severity??'MEDIUM',title:event.title,message:event.message,resourceType:event.resourceType,resourceId:event.resourceId,relevantAt:event.relevantAt??null,suggestedAction:event.suggestedAction??null})),skipDuplicates:true});
}

export async function enqueueMaintenanceAlert(tx: Prisma.TransactionClient, equipment: {id:string;equipmentCode:string;name:string;currentProjectId:string|null;currentSiteId:string|null;latestVerifiedHours:Prisma.Decimal|null;lastMaintenanceHours:Prisma.Decimal|null;maintenanceIntervalHours:Prisma.Decimal}) {
  const schedule=await resolveMaintenanceSchedule(tx,equipment.id,Number(equipment.maintenanceIntervalHours));
  const summary=calculateMaintenanceSummary({id:equipment.id,currentProjectId:equipment.currentProjectId,currentSiteId:equipment.currentSiteId,latestVerifiedHours:equipment.latestVerifiedHours===null?null:Number(equipment.latestVerifiedHours),lastMaintenanceHours:equipment.lastMaintenanceHours===null?null:Number(equipment.lastMaintenanceHours),maintenanceIntervalHours:schedule.intervalHours,upcomingAtOrBelowHours:MAINTENANCE_UPCOMING_WINDOW_HOURS});
  if(!['UPCOMING','DUE','OVERDUE'].includes(summary.alertLevel??''))return;
  const recipients=await scopedRecipients(tx,equipment.currentProjectId,equipment.currentSiteId,{roles:['ADMINISTRATOR','MAINTENANCE_ENGINEER','PROJECT_DIRECTOR'],permission:'maintenance.read'});
  const [project,site]=await Promise.all([
    equipment.currentProjectId?tx.project.findUnique({where:{id:equipment.currentProjectId},select:{name:true}}):null,
    equipment.currentSiteId?tx.site.findUnique({where:{id:equipment.currentSiteId},select:{name:true}}):null,
  ]);
  const state=summary.alertLevel;
  const message=state==='OVERDUE'
    ? `${equipment.name} (${equipment.equipmentCode}) is overdue for preventive maintenance by ${Math.abs(summary.hoursUntilNextMaintenance!)} verified operating hours. Current verified hours: ${summary.currentVerifiedHours}; service threshold: ${summary.nextThreshold}. Project: ${project?.name??'Unassigned'}; site: ${site?.name??'Unassigned'}.`
    : state==='DUE'
      ? `${equipment.name} (${equipment.equipmentCode}) has reached its preventive maintenance threshold at ${summary.nextThreshold} verified operating hours. Current verified hours: ${summary.currentVerifiedHours}. Project: ${project?.name??'Unassigned'}; site: ${site?.name??'Unassigned'}.`
      : `${equipment.name} (${equipment.equipmentCode}) has ${summary.hoursUntilNextMaintenance} verified operating hours remaining until preventive maintenance at ${summary.nextThreshold}. Project: ${project?.name??'Unassigned'}; site: ${site?.name??'Unassigned'}.`;
  await enqueueNotifications(tx,{key:`maintenance:${equipment.id}:${summary.nextThreshold}:${state}`,recipients,kind:`MAINTENANCE_${state}`,severity:state==='OVERDUE'?'CRITICAL':state==='DUE'?'HIGH':'MEDIUM',title:state==='OVERDUE'?'Preventive Maintenance Overdue':`Preventive Maintenance ${state!.toLowerCase()}`,message,resourceType:'EQUIPMENT',resourceId:equipment.id,suggestedAction:'Review maintenance'});
}

export async function reconcileMaintenanceAlerts(db:PrismaClient) {
  let cursor:string|undefined;
  while(true){const page=await db.equipment.findMany({where:{latestVerifiedHours:{not:null},lastMaintenanceHours:{not:null}},select:{id:true},orderBy:{id:'asc'},take:100,...(cursor?{cursor:{id:cursor},skip:1}:{})});if(!page.length)break;
    for (let index = 0; index < page.length; index += 4) {
      await Promise.all(page.slice(index, index + 4).map(item => db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM equipment WHERE id=${item.id}::uuid FOR UPDATE`;
        const row = await tx.equipment.findUnique({ where: { id: item.id } });
        if (row) await enqueueMaintenanceAlert(tx, row);
      })));
    }
    cursor=page[page.length-1]!.id;
  }
}

// Each event is locked, materialized and marked processed in one transaction.
// A unique outbox_id makes replay safe even after a process interruption.
export async function processOneOutbox(db: PrismaClient, transactionTimeoutMs = 5_000): Promise<boolean> {
  let failure:unknown;
  const processed=await db.$transaction(async tx=>{
    const rows=await tx.$queryRaw<{id:string}[]>`SELECT id FROM notification_outbox WHERE processed_at IS NULL AND attempts < 8 AND next_attempt_at <= now() ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1`;
    if(!rows[0])return false;
    const e=await tx.notificationOutbox.findUniqueOrThrow({where:{id:rows[0].id}});
    await tx.$executeRaw`SAVEPOINT notification_delivery`;
    try{
      const eligible=await tx.notificationOutbox.findFirst({where:{id:e.id,AND:[await notificationVisibility(tx,e.recipientId)]}});
      if(!eligible){await tx.notificationOutbox.update({where:{id:e.id},data:{processedAt:new Date(),lastError:'Suppressed: recipient no longer eligible.'}});return true;}
      await tx.notification.upsert({where:{outboxId:e.id},update:{},create:{outboxId:e.id,recipientId:e.recipientId,kind:e.kind,severity:e.severity,title:e.title,message:e.message,resourceType:e.resourceType,resourceId:e.resourceId,relevantAt:e.relevantAt,suggestedAction:e.suggestedAction}});
      await tx.notificationOutbox.update({where:{id:e.id},data:{processedAt:new Date(),lastError:null}});
    }catch(error){
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT notification_delivery`;
      const attempts=Math.min(e.attempts+1,OUTBOX_MAX_ATTEMPTS);
      await tx.notificationOutbox.update({where:{id:e.id},data:{attempts,nextAttemptAt:new Date(Date.now()+retryDelayMs(attempts)),lastError:attempts>=OUTBOX_MAX_ATTEMPTS?'Notification processing stopped after maximum attempts; operator review required.':'Notification processing failed; retry scheduled.'}});
      failure=error;
    }
    return true;
  },{maxWait:Math.min(transactionTimeoutMs,1_000),timeout:transactionTimeoutMs});
  if(failure)throw failure;
  return processed;
}

export async function processOutboxBatch(db: PrismaClient, options: { maxEvents?: number; maxDurationMs?: number; now?: () => number; processOne?: (timeoutMs: number) => Promise<boolean> } = {}) {
  const maxEvents=options.maxEvents??50,maxDurationMs=options.maxDurationMs??20_000,now=options.now??Date.now,processOne=options.processOne??((timeoutMs:number)=>processOneOutbox(db,timeoutMs));
  if(!Number.isInteger(maxEvents)||maxEvents<1||maxEvents>100||!Number.isInteger(maxDurationMs)||maxDurationMs<100||maxDurationMs>30_000)throw new Error('Invalid outbox worker batch bounds.');
  const started=now();let processed=0;
  while(processed<maxEvents&&now()-started<maxDurationMs){const remaining=maxDurationMs-(now()-started);if(remaining<100)break;if(!await processOne(remaining))break;processed++}
  return processed;
}

export async function reconcileNotificationAlerts(db:PrismaClient){
 await reconcileMaintenanceAlerts(db);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const rows=await db.allocation.findMany({where:{status:{in:['DEPLOYED','RELEASE_REQUESTED']},expectedReleaseDate:{lte:new Date(day)}},select:{id:true}});
 for(const row of rows)await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM allocations WHERE id=${row.id}::uuid FOR UPDATE`;
  const a=await tx.allocation.findUnique({where:{id:row.id}});if(!a?.expectedReleaseDate||!['DEPLOYED','RELEASE_REQUESTED'].includes(a.status))return;
  const due=a.expectedReleaseDate.toISOString().slice(0,10);if(due>day)return;const kind=due===day?'ALLOCATION_RELEASE_DUE':'ALLOCATION_RELEASE_OVERDUE';
  const recipients=await scopedRecipients(tx,a.projectId,a.siteId,{ids:[a.requestedById,...a.responsibleUserIds],permission:'allocations.release'});
  await enqueueNotifications(tx,{key:`allocation:${a.id}:${due}:${kind}`,recipients,kind,title:'Allocation release reminder',message:'An allocation release requires attention.',resourceType:'ALLOCATION',resourceId:a.id,relevantAt:a.expectedReleaseDate,suggestedAction:'Review release'});
 });
}

export function startOutboxWorker(db: PrismaClient) {
  return startWorkerLoop({
    processBatch:()=>processOutboxBatch(db),
    scan:()=>reconcileNotificationAlerts(db),
  },{enabled:true,log:phase=>console.error(`Notification ${phase} failed; retry scheduled.`)});
}

export function startConfiguredOutboxWorker(db:PrismaClient,enabled=false){
  return enabled?startOutboxWorker(db):startWorkerLoop({processBatch:async()=>0,scan:async()=>{}},{enabled:false});
}
