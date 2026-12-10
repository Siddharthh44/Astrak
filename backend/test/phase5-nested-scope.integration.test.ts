import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';
import {PrismaWorkOrderRepository} from '../src/maintenance/prisma-work-order-repository.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Nested scope isolation with two projects and three sites',()=>{
 const db=new PrismaClient(),uid=randomUUID(),projects=[randomUUID(),randomUUID()],sites=[randomUUID(),randomUUID(),randomUUID()],equipment=[randomUUID(),randomUUID(),randomUUID()],orders=[randomUUID(),randomUUID(),randomUUID()];
 const app=createApp({db,repository:new PrismaAstrakRepository(db),workOrders:new PrismaWorkOrderRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});let cookie='',csrf='';const requirements=[randomUUID(),randomUUID(),randomUUID()],allocations=[randomUUID(),randomUUID(),randomUUID()],breakdowns=[randomUUID(),randomUUID(),randomUUID()],audits=[randomUUID(),randomUUID(),randomUUID()];
 beforeAll(async()=>{const seed=await db.user.findUniqueOrThrow({where:{email:'supervisor@example.test'}});await db.user.create({data:{id:uid,email:`nested-${uid}@example.test`,fullName:'Synthetic scope user',role:'SITE_SUPERVISOR',status:'ACTIVE',passwordHash:seed.passwordHash}});for(let i=0;i<2;i++)await db.project.create({data:{id:projects[i],code:`N-${projects[i]}`,name:'Nested project'}});for(let i=0;i<3;i++){await db.site.create({data:{id:sites[i],projectId:projects[i===2?1:0]!,code:`N-${sites[i]}`,name:'Nested site'}});await db.equipment.create({data:{id:equipment[i],equipmentCode:`N-${equipment[i]}`,name:'Nested equipment',currentProjectId:projects[i===2?1:0],currentSiteId:sites[i]}});await db.workOrder.create({data:{id:orders[i],equipmentId:equipment[i]!,projectId:projects[i===2?1:0],siteId:sites[i],createdById:uid,type:'INSPECTION',reason:'Synthetic scope fixture',tasks:{create:{description:'Scoped task'}}}})}
for(let i=0;i<3;i++){
 const projectId=projects[i===2?1:0]!,siteId=sites[i]!;
 await db.requirement.create({data:{id:requirements[i],projectId,siteId,equipmentType:'Synthetic',specifications:{},quantity:1,requiredFrom:new Date('2026-01-01'),priority:'NORMAL',requestedById:uid,justification:'Scope fixture'}});
 await db.allocation.create({data:{id:allocations[i],equipmentId:equipment[i]!,projectId,siteId,requirementId:requirements[i],requestedById:uid,responsibleUserIds:[],plannedDeploymentDate:new Date('2026-01-01'),expectedReleaseDate:new Date('2026-12-31'),reason:'Scope fixture',status:'APPROVED'}});
 await db.breakdown.create({data:{id:breakdowns[i],equipmentId:equipment[i]!,projectId,siteId,reportedById:uid,description:'Scope fixture',severity:'LOW',workOrderId:orders[i]}});
 await db.auditEvent.create({data:{id:audits[i],actorId:uid,actorType:'USER',action:'scope.fixture',resourceType:'EQUIPMENT',resourceId:equipment[i],requestId:'nested-scope-fixture'}});
}
await db.userPermissionGrant.createMany({data:[{userId:uid,permission:'audit.read',granted:true},{userId:uid,permission:'maintenance.update',granted:true}]});
await db.userProject.create({data:{userId:uid,projectId:projects[0]!}});await db.userSite.create({data:{userId:uid,siteId:sites[0]!}});const login=await request(app).post('/api/v1/auth/login').send({email:`nested-${uid}@example.test`,password:process.env.ASTRAK_SEED_PASSWORD});expect(login.status).toBe(200);cookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'';csrf=login.body.data.csrfToken});
 afterAll(async()=>{await db.auditEvent.deleteMany({where:{actorId:uid}});await db.breakdown.deleteMany({where:{id:{in:breakdowns}}});await db.allocation.deleteMany({where:{id:{in:allocations}}});await db.requirement.deleteMany({where:{id:{in:requirements}}});await db.workOrderTask.deleteMany({where:{workOrderId:{in:orders}}});await db.workOrder.deleteMany({where:{id:{in:orders}}});await db.equipment.deleteMany({where:{id:{in:equipment}}});await db.userSite.deleteMany({where:{userId:uid}});await db.userProject.deleteMany({where:{userId:uid}});await db.site.deleteMany({where:{id:{in:sites}}});await db.project.deleteMany({where:{id:{in:projects}}});await db.session.deleteMany({where:{userId:uid}});await db.userPermissionGrant.deleteMany({where:{userId:uid}});await db.user.deleteMany({where:{id:uid}});await db.$disconnect()});
 it('filters nested sites and pagination totals',async()=>{const r=await request(app).get(`/api/v1/projects/${projects[0]}/sites`).set('Cookie',cookie);expect(r.status).toBe(200);expect(r.body.data.map((s:any)=>s.id)).toEqual([sites[0]]);expect(r.body.meta.total).toBe(1);expect((await request(app).get(`/api/v1/projects/${projects[1]}/sites`).set('Cookie',cookie)).status).toBe(404)});
 for(const index of [0,1,2])it(`equipment ${index}: nested readings, maintenance and commitments honor scope`,async()=>{for(const suffix of ['', '/hour-readings','/maintenance','/availability?from=2026-01-01&through=2026-12-31']){const r=await request(app).get(`/api/v1/equipment/${equipment[index]}${suffix}`).set('Cookie',cookie);expect(r.status,suffix).toBe(index===0?200:404)}const order=await request(app).get(`/api/v1/work-orders/${orders[index]}`).set('Cookie',cookie);expect(order.status).toBe(index===0?200:404)});
 it('query filters cannot widen equipment scope',async()=>{const r=await request(app).get(`/api/v1/equipment?projectId=${projects[1]}`).set('Cookie',cookie);expect(r.status).toBe(200);expect(r.body.data).toEqual([]);expect(r.body.meta.total).toBe(0)});

 for(const i of [0,1,2])it(`related requirement, allocation, repair and audit ${i} honors parent scope`,async()=>{
  for(const path of [`/requirements/${requirements[i]}`,`/requirements/${requirements[i]}/availability`,`/allocations/${allocations[i]}`,`/breakdowns/${breakdowns[i]}`,`/audit-events/${audits[i]}`]){const r=await request(app).get('/api/v1'+path).set('Cookie',cookie);expect(r.status,path).toBe(i===0?200:404);if(i!==0)expect(r.body.data).toBeUndefined()}
 });
 it('filters related collections and their totals',async()=>{
  for(const path of ['/requirements','/allocations','/breakdowns','/audit-events']){const r=await request(app).get('/api/v1'+path).set('Cookie',cookie);expect(r.status,path).toBe(200);expect(r.body.data).toHaveLength(1);expect(r.body.meta.total).toBe(1)}
 });
 it('rejects mismatched nested task ids and permits the assigned task mutation',async()=>{
  const tasks=await Promise.all(orders.map(workOrderId=>db.workOrderTask.findFirstOrThrow({where:{workOrderId}})));
  for(const [parent,child,status] of [[0,1,404],[1,0,404],[0,0,200]] as const){const r=await request(app).patch(`/api/v1/work-orders/${orders[parent]}/tasks/${tasks[child]!.id}`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({status:'COMPLETED'});expect(r.status).toBe(status)}
 });


 it('rejects queued work-order creation after a permission denial commits',async()=>{
  await db.userPermissionGrant.create({data:{userId:uid,permission:'maintenance.create',granted:true}});let pending:Promise<any>;
  await db.$transaction(async tx=>{
   const holder=await tx.$queryRaw<Array<{pid:number}>>`SELECT pg_backend_pid() AS pid`;
   await tx.$queryRaw`SELECT id FROM users WHERE id=${uid}::uuid FOR UPDATE`;
   pending=request(app).post('/api/v1/work-orders').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({equipmentId:equipment[0],type:'INSPECTION',reason:'Denied race fixture'}).then(r=>r);
   let waiting=false;for(let n=0;n<200;n++){const rows=await tx.$queryRaw<Array<{count:bigint}>>`SELECT count(*) AS count FROM pg_stat_activity WHERE ${holder[0]!.pid}=ANY(pg_blocking_pids(pid))`;if(Number(rows[0]!.count)>0){waiting=true;break}await new Promise(resolve=>setTimeout(resolve,10))}expect(waiting).toBe(true);
   await tx.userPermissionGrant.update({where:{userId_permission:{userId:uid,permission:'maintenance.create'}},data:{granted:false}});await tx.user.update({where:{id:uid},data:{updatedAt:new Date()}});
  },{timeout:10000});
  expect([403,409]).toContain((await pending!).status);expect(await db.workOrder.count({where:{reason:'Denied race fixture'}})).toBe(0);expect(await db.auditEvent.count({where:{actorId:uid,action:'WORK_ORDER_CREATED'}})).toBe(0);
 },20000);
 it('rejects an actual HTTP write queued behind scope revocation',async()=>{
  await db.userPermissionGrant.create({data:{userId:uid,permission:'equipment.update',granted:true}});
  let pending:Promise<any>;
  await db.$transaction(async tx=>{
   const holder=await tx.$queryRaw<Array<{pid:number}>>`SELECT pg_backend_pid() AS pid`;
   await tx.$queryRaw`SELECT id FROM users WHERE id=${uid}::uuid FOR UPDATE`;
   pending=request(app).patch(`/api/v1/equipment/${equipment[0]}`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({name:'Unauthorized replacement'}).then(r=>r);
   let waiting=false;for(let n=0;n<200;n++){const rows=await tx.$queryRaw<Array<{count:bigint}>>`SELECT count(*) AS count FROM pg_stat_activity WHERE ${holder[0]!.pid}=ANY(pg_blocking_pids(pid))`;if(Number(rows[0]!.count)>0){waiting=true;break}await new Promise(resolve=>setTimeout(resolve,10))}expect(waiting).toBe(true);
   await tx.userSite.deleteMany({where:{userId:uid}});await tx.userProject.deleteMany({where:{userId:uid}});await tx.user.update({where:{id:uid},data:{updatedAt:new Date()}});
  },{timeout:10000});
  expect([403,404,409]).toContain((await pending!).status);
  expect((await db.equipment.findUniqueOrThrow({where:{id:equipment[0]}})).name).toBe('Nested equipment');
  expect(await db.auditEvent.count({where:{actorId:uid,action:'EQUIPMENT_UPDATED'}})).toBe(0);
 },20000);


});
