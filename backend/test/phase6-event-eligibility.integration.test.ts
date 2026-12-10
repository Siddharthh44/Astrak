import {PrismaClient} from '@prisma/client';import {randomUUID} from 'node:crypto';import {describe,it,expect} from 'vitest';import {processOneOutbox} from '../src/notifications/outbox.js';import {notificationVisibility} from '../src/notifications/visibility.js';import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Event action eligibility distinct from resource read',()=>{
 for(const [role,permission,kind,type] of [['PROJECT_DIRECTOR','requirements.review','REQUIREMENT_SUBMITTED','REQUIREMENT'],['PROJECT_DIRECTOR','allocations.approve','ALLOCATION_SUBMITTED','ALLOCATION'],['MAINTENANCE_ENGINEER','maintenance.verify','MAINTENANCE_VERIFICATION_REQUIRED','WORK_ORDER']] as const)it(`${kind} hides and suppresses after explicit action denial`,async()=>{
 const db=new PrismaClient(),uid=randomUUID(),rid=randomUUID(),events=[randomUUID(),randomUUID()],projectId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',siteId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 try{await db.user.create({data:{id:uid,email:`eligibility-${uid}@example.test`,fullName:'Synthetic eligibility',role,status:'ACTIVE',projectAccess:{create:{projectId}},siteAccess:{create:{siteId}}}});
 if(type==='REQUIREMENT')await db.requirement.create({data:{id:rid,projectId,siteId,requestedById:uid,equipmentType:'Fixture',specifications:{},quantity:1,requiredFrom:new Date(),priority:'NORMAL',justification:'Fixture'}});
 if(type==='ALLOCATION')await db.allocation.create({data:{id:rid,projectId,siteId,requestedById:uid,equipmentId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',responsibleUserIds:[],plannedDeploymentDate:new Date(),reason:'Fixture'}});
 if(type==='WORK_ORDER')await db.workOrder.create({data:{id:rid,projectId,siteId,createdById:uid,equipmentId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',type:'INSPECTION',reason:'Fixture'}});
 const enqueue=async(id:string)=>db.notificationOutbox.create({data:{id,idempotencyKey:id,recipientId:uid,kind,resourceType:type,resourceId:rid,title:'Synthetic fixture',message:'Synthetic fixture',severity:'LOW',createdAt:new Date('1900-01-01')}});
 await enqueue(events[0]!);await processOneOutbox(db);expect(await db.notification.count({where:{recipientId:uid}})).toBe(1);
 await db.userPermissionGrant.create({data:{userId:uid,permission,granted:false}});
 expect(await db.notification.count({where:await notificationVisibility(db,uid)})).toBe(0);
 await enqueue(events[1]!);await processOneOutbox(db);expect(await db.notification.count({where:{recipientId:uid}})).toBe(1);expect((await db.notificationOutbox.findUniqueOrThrow({where:{id:events[1]}})).processedAt).not.toBeNull();
 }finally{await db.notification.deleteMany({where:{recipientId:uid}});await db.notificationOutbox.deleteMany({where:{recipientId:uid}});await db.userPermissionGrant.deleteMany({where:{userId:uid}});await db.allocation.deleteMany({where:{id:rid}});await db.requirement.deleteMany({where:{id:rid}});await db.workOrder.deleteMany({where:{id:rid}});await db.userSite.deleteMany({where:{userId:uid}});await db.userProject.deleteMany({where:{userId:uid}});await db.user.deleteMany({where:{id:uid}});await db.$disconnect()}
 });
});
