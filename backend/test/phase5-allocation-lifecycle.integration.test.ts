import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {describe,it,expect,afterAll} from 'vitest';
import request from 'supertest';import pino from 'pino';
import {createApp} from '../src/app.js';import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Allocation and requirement HTTP lifecycle persistence',()=>{
 const db=new PrismaClient(),eid=randomUUID(),projectId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',siteId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';let aid='',rid='';const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 afterAll(async()=>{const movements=aid?await db.movement.findMany({where:{allocationId:aid},select:{id:true}}):[];const movementIds=movements.map(x=>x.id);if(aid){await db.notificationOutbox.deleteMany({where:{resourceId:{in:[aid,rid,...movementIds].filter(Boolean)}}});await db.notification.deleteMany({where:{resourceId:{in:[aid,rid,...movementIds].filter(Boolean)}}});}await db.auditEvent.deleteMany({where:{resourceId:{in:[aid,rid,eid,...movementIds].filter(Boolean)}}});if(movementIds.length)await db.movement.deleteMany({where:{id:{in:movementIds}}});if(aid)await db.allocation.deleteMany({where:{id:aid}});if(rid)await db.requirement.deleteMany({where:{id:rid}});await db.equipment.deleteMany({where:{id:eid}});await db.$disconnect()});
 it('creates/submits requirements and runs linked allocation through release with audits and outbox',async()=>{
  await db.equipment.create({data:{id:eid,equipmentCode:`LC-${eid}`,name:'Synthetic lifecycle equipment',type:'Synthetic lifecycle',currentProjectId:projectId,currentSiteId:siteId,currentStatus:'AVAILABLE'}});
  async function login(email:string){const r=await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD});expect(r.status).toBe(200);return {cookie:r.headers['set-cookie']?.[0]?.split(';')[0]??'',csrf:r.body.data.csrfToken as string}}
  const manager=await login('manager@example.test'),director=await login('director@example.test');
  const post=async(path:string,body:any,actor=manager,status=200)=>{const r=await request(app).post('/api/v1'+path).set('Cookie',actor.cookie).set('X-CSRF-Token',actor.csrf).send(body);expect(r.status,path).toBe(status);return r.body.data};
  const req=await post('/requirements',{projectId,siteId,equipmentType:'Synthetic lifecycle',quantity:1,requiredFrom:'2026-01-01',priority:'NORMAL',justification:'Lifecycle fixture'},manager,201);rid=req.id;
  const submitted=await post(`/requirements/${rid}/submit`,{expectedVersion:req.version});await post(`/requirements/${rid}/review`,{decision:'APPROVE',reason:'Requirement approved fixture',expectedVersion:submitted.version,allocationIds:[]},director);
  const created=await post('/allocations',{equipmentId:eid,requirementId:rid,projectId,siteId,plannedDeploymentDate:'2026-01-01',responsibleUserIds:[],reason:'Lifecycle fixture'},manager,201);aid=created.id;
  let allocation=await post(`/allocations/${aid}/submit`,{expectedVersion:created.version});
  expect((await request(app).post(`/api/v1/allocations/${aid}/review`).set('Cookie',manager.cookie).set('X-CSRF-Token',manager.csrf).send({decision:'APPROVE',reason:'unauthorized',expectedVersion:allocation.version})).status).toBe(403);
  allocation=await post(`/allocations/${aid}/review`,{decision:'APPROVE',reason:'Approved fixture',expectedVersion:allocation.version},director);
  await post(`/allocations/${aid}/schedule`,{allocationDate:'2026-01-01',plannedDeploymentDate:'2026-01-01'});
  await post(`/allocations/${aid}/dispatch`,{});
  const inTransit=await db.movement.findFirstOrThrow({where:{allocationId:aid}});expect(inTransit.status).toBe('IN_TRANSIT');expect((await db.equipment.findUniqueOrThrow({where:{id:eid}})).currentStatus).toBe('IN_TRANSPORT');
  await post(`/allocations/${aid}/deploy`,{siteId});
  const received=await db.movement.findUniqueOrThrow({where:{id:inTransit.id}});expect(received.status).toBe('RECEIVED');expect((received.toLocation as {siteId:string}).siteId).toBe(siteId);
  allocation=await post(`/allocations/${aid}/request-release`,{reason:'Fixture complete'});
  const released=await post(`/allocations/${aid}/release`,{releasedAt:new Date().toISOString(),location:{kind:'SITE',projectId,siteId,label:null},reason:'Released fixture',expectedVersion:allocation.version});expect(released.status).toBe('RELEASED');expect(await db.notificationOutbox.count({where:{resourceId:rid,kind:'REQUIREMENT_SHORTFALL'}})).toBe(1);
  const linked=await request(app).get(`/api/v1/requirements/${rid}`).set('Cookie',manager.cookie);expect(linked.status).toBe(200);expect(linked.body.data.allocations.some((a:any)=>a.id===aid)).toBe(true);

  const history=await request(app).get(`/api/v1/allocations?equipmentId=${eid}`).set('Cookie',manager.cookie);expect(history.status).toBe(200);expect(history.body.meta.total).toBe(1);expect(history.body.data[0].history).toHaveLength(8);
  expect(await db.auditEvent.count({where:{resourceId:aid}})).toBe(8);expect(await db.notificationOutbox.count({where:{resourceId:aid}})).toBeGreaterThan(0);expect((await db.equipment.findUniqueOrThrow({where:{id:eid}})).currentStatus).toBe('AVAILABLE');
 },30000);
});
