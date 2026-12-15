import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';
import * as outbox from '../src/notifications/outbox.js';

describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Phase 6 notification and audit HTTP contracts',()=>{
 const db=new PrismaClient();const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 const project=randomUUID(),sites=[randomUUID(),randomUUID()],eq=[randomUUID(),randomUUID()],users=[randomUUID(),randomUUID()];
 const notifications=[randomUUID(),randomUUID(),randomUUID(),randomUUID()].sort(),audits=[randomUUID(),randomUUID(),randomUUID()].sort();
 const instant=new Date('2026-10-11T10:00:00.000Z');let owner={cookie:'',csrf:''},director={cookie:'',csrf:''};
 const samples:any[]=[];
 async function login(id:string,password=process.env.ASTRAK_SEED_PASSWORD){const r=await request(app).post('/api/v1/auth/login').send({email:`http6-${id}@example.test`,password});expect(r.status).toBe(200);return {cookie:r.headers['set-cookie']?.[0]?.split(';')[0]??'',csrf:r.body.data.csrfToken as string}}
 async function call(method:'get'|'post'|'patch'|'delete',path:string,url:string,status:number,actor=owner,body?:string|object,csrf=true){const q=request(app)[method]('/api/v1'+url);if(actor.cookie)q.set('Cookie',actor.cookie);if(csrf&&actor.csrf)q.set('X-CSRF-Token',actor.csrf);const r=await q.send(body);expect(r.status,method+' '+path).toBe(status);if(method!=='delete'&&!(method==='patch'&&path.includes('audit-events')))samples.push({method,path,status,body:r.body});return r}
 function validate(){const r=spawnSync('python',['test/helpers/verify-openapi.py'],{input:JSON.stringify(samples),encoding:'utf8',timeout:30000});expect(r.status,r.stdout+' '+r.stderr).toBe(0);samples.length=0}
 beforeAll(async()=>{
  const seed=await db.user.findUniqueOrThrow({where:{email:'manager@example.test'}});
  await db.project.create({data:{id:project,code:`H6-${project}`,name:'Synthetic HTTP6 project'}});
  for(let i=0;i<2;i++){await db.site.create({data:{id:sites[i],projectId:project,code:`H6-${sites[i]}`,name:'Synthetic HTTP6 site'}});await db.equipment.create({data:{id:eq[i],equipmentCode:`H6-${eq[i]}`,name:'Synthetic HTTP6 equipment',currentProjectId:project,currentSiteId:sites[i]}});await db.user.create({data:{id:users[i],email:`http6-${users[i]}@example.test`,fullName:'Synthetic HTTP6 user',role:i===0?'PROJECT_MANAGER':'PROJECT_DIRECTOR',status:'ACTIVE',passwordHash:seed.passwordHash,projectAccess:{create:{projectId:project}},siteAccess:{create:{siteId:sites[0]!}}}})}
  for(let i=0;i<4;i++){
   const data={recipientId:users[i===3?1:0]!,kind:i===1?'HTTP6_OTHER':'HTTP6_FIXTURE',severity:i===1?'HIGH':'LOW',title:'Synthetic HTTP6 notification',message:'Synthetic HTTP6',resourceType:'EQUIPMENT',resourceId:eq[i===2?1:0]!,createdAt:instant};
   await db.notificationOutbox.create({data:{...data,id:notifications[i],idempotencyKey:`http6-${notifications[i]}`,processedAt:instant}});
   await db.notification.create({data:{...data,id:notifications[i],outboxId:notifications[i]!}});
  }
  for(let i=0;i<3;i++)await db.auditEvent.create({data:{id:audits[i],actorId:users[0],actorType:'USER',action:'HTTP6_FIXTURE',resourceType:'EQUIPMENT',resourceId:eq[i===2?1:0],occurredAt:instant,requestId:'http6-fixture',before:{safe:'before'},after:{safe:'after'},metadata:{safe:'metadata'}}});
  owner=await login(users[0]!);director=await login(users[1]!);
 });
 afterAll(async()=>{vi.unstubAllGlobals();await db.auditEvent.deleteMany({where:{OR:[{id:{in:audits}},{actorId:{in:users}}]}});await db.notification.deleteMany({where:{id:{in:notifications}}});await db.notificationOutbox.deleteMany({where:{id:{in:notifications}}});await db.session.deleteMany({where:{userId:{in:users}}});await db.userPermissionGrant.deleteMany({where:{userId:{in:users}}});await db.userSite.deleteMany({where:{userId:{in:users}}});await db.userProject.deleteMany({where:{userId:{in:users}}});await db.user.deleteMany({where:{id:{in:users}}});await db.equipment.deleteMany({where:{id:{in:eq}}});await db.site.deleteMany({where:{id:{in:sites}}});await db.project.deleteMany({where:{id:project}});await db.$disconnect()});
 it('returns the persisted unread count when opportunistic delivery fails', async () => {
  vi.stubEnv('VERCEL', '1');
  const delivery = vi.spyOn(outbox, 'processOutboxBatch').mockRejectedValueOnce(new Error('Temporary delivery failure'));
  try {
   const response = await request(app).get('/api/v1/notifications/count').set('Cookie', owner.cookie);
   expect(delivery).toHaveBeenCalledOnce();
   expect(response.status).toBe(200);
   expect(response.body.data.unreadCount).toBe(2);
  } finally {
   delivery.mockRestore();
   vi.unstubAllEnvs();
  }
 });
 it('checks all notification operations, ownership, visibility, filtering, paging, read persistence and error schemas',async()=>{
  const anonymous={cookie:'',csrf:''};
  for(const path of ['/notifications','/notifications/count'])await call('get',path,path,401,anonymous);
  const first=await call('get','/notifications','/notifications?pageSize=1&sort=createdAt&order=asc',200);expect(first.body.meta.total).toBe(2);expect(first.body.data.map((x:any)=>x.id)).toEqual([notifications[0]]);
  const second=await call('get','/notifications','/notifications?page=2&pageSize=1&sort=createdAt&order=asc',200);expect(second.body.data[0].id).toBe(notifications[1]);
  const filtered=await call('get','/notifications','/notifications?kind=HTTP6_OTHER&severity=HIGH&from=2026-10-11T15%3A30%3A00%2B05%3A30&to=2026-10-11T10%3A00%3A00Z',200);expect(filtered.body.meta.total).toBe(1);expect(filtered.body.data[0].id).toBe(notifications[1]);
  expect((await call('get','/notifications/count','/notifications/count',200)).body.data.unreadCount).toBe(2);
  await call('get','/notifications','/notifications?page=0',400);
  for(const id of [notifications[2],notifications[3],randomUUID()])await call('post','/notifications/{notificationId}/read',`/notifications/${id}/read`,404);
  await call('post','/notifications/{notificationId}/read','/notifications/invalid/read',400);
  await call('post','/notifications/{notificationId}/read',`/notifications/${notifications[0]}/read`,403,owner,undefined,false);
  const read=await call('post','/notifications/{notificationId}/read',`/notifications/${notifications[0]}/read`,200);const repeat=await call('post','/notifications/{notificationId}/read',`/notifications/${notifications[0]}/read`,200);expect(repeat.body.data.readAt).toBe(read.body.data.readAt);
  expect((await db.notification.findUniqueOrThrow({where:{id:notifications[0]}})).status).toBe('READ');
  expect((await call('get','/notifications','/notifications?status=READ',200)).body.meta.total).toBe(1);
  await call('post','/notifications/read-all','/notifications/read-all',403,owner,{},false);
  expect((await call('post','/notifications/read-all','/notifications/read-all',200,owner,{before:'2026-10-11T09:59:59Z'})).body.data.updatedCount).toBe(0);
  expect((await call('post','/notifications/read-all','/notifications/read-all',200,owner,{})).body.data.updatedCount).toBe(1);
  expect((await call('post','/notifications/read-all','/notifications/read-all',200,owner,{})).body.data.updatedCount).toBe(0);
  expect((await call('get','/notifications/count','/notifications/count',200)).body.data.unreadCount).toBe(0);
  expect((await db.notification.findUniqueOrThrow({where:{id:notifications[2]}})).status).toBe('UNREAD');expect((await db.notification.findUniqueOrThrow({where:{id:notifications[3]}})).status).toBe('UNREAD');
  await db.userPermissionGrant.create({data:{userId:users[0]!,permission:'notifications.read',granted:false}});
  await call('get','/notifications','/notifications',403);await call('get','/notifications/count','/notifications/count',403);await call('post','/notifications/read-all','/notifications/read-all',403,owner,{});
  await db.userPermissionGrant.deleteMany({where:{userId:users[0],permission:'notifications.read'}});validate();
 },60000);
 it('checks audit filter instants, stable pagination, scope, moved-resource history, errors and append-only routes',async()=>{
  await call('get','/audit-events','/audit-events',401,{cookie:'',csrf:''});await call('get','/audit-events','/audit-events',403,owner);
  const query=`actorId=${users[0]}&action=HTTP6_FIXTURE&resourceType=equipment&projectId=${project}&siteId=${sites[0]}&from=2026-10-11T15%3A30%3A00%2B05%3A30&to=2026-10-11T10%3A00%3A00Z&sort=occurredAt&order=asc&pageSize=1`;
  const first=await call('get','/audit-events',`/audit-events?${query}`,200,director);expect(first.body.meta.total).toBe(2);expect(first.body.data[0].id).toBe(audits[0]);expect(first.body.data[0].metadata).toBeNull();
  const second=await call('get','/audit-events',`/audit-events?${query}&page=2`,200,director);expect(second.body.data[0].id).toBe(audits[1]);
  const resource=await call('get','/audit-events',`/audit-events?resourceId=${eq[0]}&action=HTTP6_FIXTURE`,200,director);expect(resource.body.meta.total).toBe(2);
  await call('get','/audit-events/{eventId}',`/audit-events/${audits[0]}`,200,director);await call('get','/audit-events/{eventId}',`/audit-events/${audits[2]}`,404,director);await call('get','/audit-events/{eventId}','/audit-events/invalid',400,director);await call('get','/audit-events','/audit-events?pageSize=0',400,director);
  await db.equipment.update({where:{id:eq[0]},data:{currentSiteId:sites[1]}});await call('get','/audit-events/{eventId}',`/audit-events/${audits[0]}`,404,director);expect((await call('get','/audit-events',`/audit-events?action=HTTP6_FIXTURE&resourceId=${eq[0]}`,200,director)).body.meta.total).toBe(0);
  await call('patch','/audit-events/{eventId}',`/audit-events/${audits[0]}`,404,director,{action:'unauthorized'});await call('delete','/audit-events/{eventId}',`/audit-events/${audits[0]}`,404,director);
  validate();
 },60000);
 it('keeps password material out of application-generated audit persistence',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('A'.repeat(35)+':1',{status:200})));
  const next='Synthetic HTTP6 Password Change 2026!';const r=await request(app).post('/api/v1/auth/password/change').set('Cookie',owner.cookie).set('X-CSRF-Token',owner.csrf).send({currentPassword:process.env.ASTRAK_SEED_PASSWORD,newPassword:next});expect(r.status).toBe(204);
  const events=await db.auditEvent.findMany({where:{actorId:users[0],action:'USER_PASSWORD_CHANGED'}});expect(events).toHaveLength(1);const serialized=JSON.stringify(events);expect(serialized).not.toContain(next);expect(serialized).not.toContain(process.env.ASTRAK_SEED_PASSWORD!);expect(serialized).not.toMatch(/passwordHash|password_hash|argon2|csrf|token/i);
 });
});
