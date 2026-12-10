import type {Prisma,PrismaClient} from '@prisma/client';
import {effectivePermissions,type PermissionKey} from '../auth/policy.js';
export async function notificationVisibility(db:Prisma.TransactionClient|PrismaClient,userId:string):Promise<{id?:{in:string[]};recipientId?:string;kind?:{notIn:string[]};OR?:{resourceType:{in:string[]};resourceId:{in:string[]}}[]}>{
 const user=await db.user.findUnique({where:{id:userId},include:{grants:true,projectAccess:true,siteAccess:true}});
 if(!user||user.status!=='ACTIVE')return {id:{in:[]}};
 const permissions=effectivePermissions(user.role,user.grants);if(!permissions.includes('notifications.read'))return {id:{in:[]}};
 const global=user.role==='ADMINISTRATOR'||user.role==='PROJECT_DIRECTOR';
 const projects=user.projectAccess.map(x=>x.projectId),sites=user.siteAccess.map(x=>x.siteId),restricted=user.role==='SITE_SUPERVISOR'||sites.length>0;
 const scope=global?{}:{projectId:{in:projects},...(restricted?{siteId:{in:sites}}:{})};
 const result:{resourceType:{in:string[]};resourceId:{in:string[]}}[]=[];
 const add=(types:string[],rows:{id:string}[])=>result.push({resourceType:{in:types},resourceId:{in:rows.map(r=>r.id)}});
 const has=(key:PermissionKey)=>permissions.includes(key);
 if(has('equipment.read'))add(['EQUIPMENT','equipment'],await db.equipment.findMany({where:global?{}:{currentProjectId:{in:projects},...(restricted?{currentSiteId:{in:sites}}:{})},select:{id:true}}));
 if(has('allocations.read'))add(['ALLOCATION','allocation'],await db.allocation.findMany({where:user.role==='ADMINISTRATOR'?{}:{projectId:{in:projects},...(restricted?{siteId:{in:sites}}:{})},select:{id:true}}));
 if(has('movements.read')){const rows=await db.movement.findMany({select:{id:true,fromLocation:true,toLocation:true}});const visible=rows.filter(row=>user.role==='ADMINISTRATOR'||[row.fromLocation,row.toLocation].some(raw=>{const loc=raw as {projectId?:string|null;siteId?:string|null};return !!loc.projectId&&projects.includes(loc.projectId)&&(!restricted||!!loc.siteId&&sites.includes(loc.siteId));}));add(['MOVEMENT','movement'],visible);}
 if(has('requirements.read'))add(['REQUIREMENT','requirement'],await db.requirement.findMany({where:scope,select:{id:true}}));
 if(has('readings.read'))add(['HOUR_READING','hour_reading'],await db.hourReading.findMany({where:scope,select:{id:true}}));
 if(has('maintenance.read'))add(['WORK_ORDER','work_order'],await db.workOrder.findMany({where:scope,select:{id:true}}));
 if(has('repairs.read'))add(['BREAKDOWN','breakdown'],await db.breakdown.findMany({where:scope,select:{id:true}}));
 const excluded:string[]=[];if(!has('maintenance.update'))excluded.push('WORK_ORDER_ACTION_REQUIRED');if(!has('repairs.update'))excluded.push('BREAKDOWN_REPORTED');if(!has('allocations.release'))excluded.push('ALLOCATION_RELEASE_DUE','ALLOCATION_RELEASE_OVERDUE');if(user.role!=='PROJECT_DIRECTOR'||!has('requirements.review'))excluded.push('REQUIREMENT_SUBMITTED');if(user.role!=='PROJECT_DIRECTOR'||!has('allocations.approve'))excluded.push('ALLOCATION_SUBMITTED');if(!has('maintenance.verify'))excluded.push('MAINTENANCE_VERIFICATION_REQUIRED');return {recipientId:userId,kind:{notIn:excluded},OR:result};
}
