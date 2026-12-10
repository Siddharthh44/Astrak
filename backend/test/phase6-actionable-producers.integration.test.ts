import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {PrismaWorkOrderRepository} from '../src/maintenance/prisma-work-order-repository.js';
import type {Actor} from '../src/http/types.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';

describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Phase 6 repair and work-order actionable event producers',()=>{
 const db=new PrismaClient(),repository=new PrismaWorkOrderRepository(db),project=randomUUID(),sites=[randomUUID(),randomUUID()],equipment=[randomUUID(),randomUUID()],users=[randomUUID(),randomUUID(),randomUUID()];
 const actor:Actor={id:users[0]!,role:'PROJECT_MANAGER',status:'ACTIVE',permissions:[],projectIds:[project],siteIds:[sites[0]!]};
 beforeAll(async()=>{
  await db.project.create({data:{id:project,code:`EV-${project}`,name:'Synthetic event project'}});
  for(let i=0;i<2;i++){await db.site.create({data:{id:sites[i],projectId:project,code:`EV-${sites[i]}`,name:'Synthetic event site'}});await db.equipment.create({data:{id:equipment[i],equipmentCode:`EV-${equipment[i]}`,name:'Synthetic event equipment',currentProjectId:project,currentSiteId:sites[0],currentStatus:'AVAILABLE'}})}
  for(let i=0;i<3;i++)await db.user.create({data:{id:users[i],email:`event-${users[i]}@example.test`,fullName:'Synthetic event user',role:i===0?'PROJECT_MANAGER':'MAINTENANCE_ENGINEER',status:'ACTIVE',passwordHash:null,projectAccess:{create:{projectId:project}},siteAccess:{create:{siteId:sites[i===2?1:0]!}}}});
  await db.userPermissionGrant.create({data:{userId:users[0]!,permission:'maintenance.create',granted:true}});
 });
 afterAll(async()=>{
  const orders=await db.workOrder.findMany({where:{equipmentId:{in:equipment}},select:{id:true}}),breakdowns=await db.breakdown.findMany({where:{equipmentId:{in:equipment}},select:{id:true}});const resources=[...equipment,...orders.map(x=>x.id),...breakdowns.map(x=>x.id)];
  await db.notification.deleteMany({where:{resourceId:{in:resources}}});await db.notificationOutbox.deleteMany({where:{resourceId:{in:resources}}});await db.auditEvent.deleteMany({where:{actorId:{in:users}}});await db.breakdown.deleteMany({where:{equipmentId:{in:equipment}}});await db.workOrder.deleteMany({where:{id:{in:orders.map(x=>x.id)}}});await db.equipment.deleteMany({where:{id:{in:equipment}}});await db.userPermissionGrant.deleteMany({where:{userId:{in:users}}});await db.userSite.deleteMany({where:{userId:{in:users}}});await db.userProject.deleteMany({where:{userId:{in:users}}});await db.user.deleteMany({where:{id:{in:users}}});await db.site.deleteMany({where:{id:{in:sites}}});await db.project.deleteMany({where:{id:project}});await db.$disconnect();
 });
 it('persists work-order action and audit atomically for the distinct assigned engineer',async()=>{
  const order=await repository.create({...actor}, {equipmentId:equipment[0],type:'INSPECTION',reason:'Synthetic actionable order',safetyHold:false},randomUUID());
  const events=await db.notificationOutbox.findMany({where:{resourceId:order.id,kind:'WORK_ORDER_ACTION_REQUIRED'}});expect(events).toHaveLength(1);expect(events[0]!.recipientId).toBe(users[1]);expect(events[0]!.idempotencyKey).toBe(`work-order:${order.id}:created:${users[1]}`);expect(await db.auditEvent.count({where:{resourceId:order.id,action:'WORK_ORDER_CREATED'}})).toBe(1);
 });
 it('reports breakdown and linked repair with only the scope-eligible engineer notification',async()=>{
  const breakdown=await repository.reportBreakdown({...actor},{equipmentId:equipment[1],description:'Synthetic reported breakdown',severity:'LOW',reportedHours:null,safetyImplications:null,immediateAction:null},randomUUID());
  const persisted=await db.breakdown.findUniqueOrThrow({where:{id:breakdown.id}});expect(persisted.workOrderId).not.toBeNull();expect((await db.workOrder.findUniqueOrThrow({where:{id:persisted.workOrderId!}})).type).toBe('REPAIR');
  const events=await db.notificationOutbox.findMany({where:{resourceId:breakdown.id,kind:'BREAKDOWN_REPORTED'}});expect(events).toHaveLength(1);expect(events[0]!.recipientId).toBe(users[1]);expect(events[0]!.idempotencyKey).toBe(`breakdown:${breakdown.id}:reported:${users[1]}`);expect(await db.auditEvent.count({where:{resourceId:breakdown.id,action:'BREAKDOWN_REPORTED'}})).toBe(1);expect(await db.auditEvent.count({where:{resourceId:persisted.workOrderId,action:'WORK_ORDER_CREATED'}})).toBe(1);
 });
});
