import {env} from '../src/config/env.js';
import {PrismaClient} from '@prisma/client';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {describe,it,expect,afterAll,vi} from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Phase 5 operation-level HTTP schema contract',()=>{
 const db=new PrismaClient(),app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});const ids:string[]=[];
 afterAll(async()=>{vi.unstubAllGlobals();const inv=await db.invitation.findMany({where:{userId:{in:ids}},select:{id:true}});await db.auditEvent.deleteMany({where:{OR:[{resourceId:{in:ids}},{actorId:{in:ids}},{resourceId:{in:inv.map(x=>x.id)}}]}});await db.invitation.deleteMany({where:{userId:{in:ids}}});await db.session.deleteMany({where:{userId:{in:ids}}});await db.userPermissionGrant.deleteMany({where:{userId:{in:ids}}});await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect()});
 it('verifies implemented administration and invitation operations and error envelopes against OpenAPI',async()=>{
  const login=await request(app).post('/api/v1/auth/login').send({email:'admin@example.test',password:process.env.ASTRAK_SEED_PASSWORD});expect(login.status).toBe(200);let cookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'';let csrf=login.body.data.csrfToken;const samples:any[]=[];
  async function call(method:'get'|'post'|'patch'|'put',path:string,url:string,status:number,body?:any,authenticated=true,csrfEnabled=true){const q=request(app)[method]('/api/v1'+url);if(authenticated)q.set('Cookie',cookie);if(csrfEnabled)q.set('X-CSRF-Token',csrf);const r=await q.send(body);expect(r.status,method+' '+path).toBe(status);samples.push({method,path,status,body:r.body});return r}
  for(const path of ['/roles','/permissions','/me','/users']){await call('get',path,path,200);await call('get',path,path,401,undefined,false)}
  await call('get','/users','/users?pageSize=1&page=1',200);
  const make=()=>({email:`contract-${randomUUID()}@example.test`,fullName:'Contract fixture',role:'PROJECT_MANAGER',projectIds:[],siteIds:[]});
  const first=await call('post','/users','/users',201,make());const id=first.body.data.id;ids.push(id);expect(first.headers['cache-control']).toBe('no-store');
  expect(first.body.data.passwordHash).toBeUndefined();
  await call('get','/users/{userId}',`/users/${id}`,200);await call('patch','/users/{userId}',`/users/${id}`,200,{fullName:'Updated contract user',projectIds:[],siteIds:[]});
  await call('patch','/users/{userId}',`/users/${id}`,403,{fullName:'Unauthorized change'},true,false);
  await call('put','/users/{userId}/permissions',`/users/${id}/permissions`,200,{grants:[],reason:'contract'});
  await call('post','/users/{userId}/role',`/users/${id}/role`,200,{role:'MANAGEMENT',reason:'contract'});
  await call('post','/users/{userId}/status',`/users/${id}/status`,200,{status:'DEACTIVATED',reason:'contract'});
  await call('post','/users/{userId}/sessions/revoke',`/users/${id}/sessions/revoke`,200,{reason:'contract'});
  await call('post','/users','/users',400,{...make(),role:'UNKNOWN'});

  const mutations:[ 'post'|'patch'|'put',string,string,any][]=[
   ['patch','/me','/me',{fullName:'Unauthorized'}],['post','/users','/users',make()],['patch','/users/{userId}',`/users/${id}`,{fullName:'Unauthorized'}],
   ['post','/users/{userId}/role',`/users/${id}/role`,{role:'MANAGEMENT',reason:'contract'}],['post','/users/{userId}/status',`/users/${id}/status`,{status:'ACTIVE',reason:'contract'}],
   ['put','/users/{userId}/permissions',`/users/${id}/permissions`,{grants:[],reason:'contract'}],['post','/users/{userId}/sessions/revoke',`/users/${id}/sessions/revoke`,{reason:'contract'}],
   ['post','/auth/invitations','/auth/invitations',make()],['post','/auth/password/change','/auth/password/change',{currentPassword:'invalid',newPassword:'Synthetic Contract Password 2026!'}],
  ];
  for(const [method,path,url,body] of mutations){await call(method,path,url,401,body,false);await call(method,path,url,403,body,true,false)}
  const second=await call('post','/auth/invitations','/auth/invitations',201,make());ids.push(second.body.data.id);const invitation=await db.invitation.findFirstOrThrow({where:{userId:second.body.data.id}});
  await call('get','/auth/invitations','/auth/invitations',200);
  const detail=await call('get','/auth/invitations/{invitationId}',`/auth/invitations/${invitation.id}`,200);expect(JSON.stringify(detail.body)).not.toContain(second.body.meta.invitationToken);
  const regenerated=await call('post','/auth/invitations/{invitationId}/resend',`/auth/invitations/${invitation.id}/resend`,201);expect(regenerated.headers['cache-control']).toBe('no-store');

  for(const action of ['revoke','resend']){const path=`/auth/invitations/{invitationId}/${action}`,url=`/auth/invitations/${invitation.id}/${action}`;await call('post',path,url,401,undefined,false);await call('post',path,url,403,undefined,true,false)}
  await call('get','/auth/invitations/{invitationId}',`/auth/invitations/${invitation.id}`,401,undefined,false);
  const current=await db.invitation.findFirstOrThrow({where:{userId:second.body.data.id,revokedAt:null}});await call('post','/auth/invitations/{invitationId}/revoke',`/auth/invitations/${current.id}/revoke`,204);
  const third=await call('post','/auth/invitations','/auth/invitations',201,make());ids.push(third.body.data.id);
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('A'.repeat(35)+':1',{status:200})));
  await call('post','/auth/invitations/accept','/auth/invitations/accept',204,{token:third.body.meta.invitationToken,password:'Synthetic Contract Password 2026!'},false);
  await call('post','/auth/invitations/accept','/auth/invitations/accept',409,{token:third.body.meta.invitationToken,password:'Synthetic Contract Password 2026!'},false);


  const oldDomains=env.CORPORATE_EMAIL_DOMAINS;env.CORPORATE_EMAIL_DOMAINS='example.test';
  try{const corp=await call('post','/users','/users',201,{...make(),authMode:'CORPORATE_SSO'});ids.push(corp.body.data.id);expect(corp.body.meta.delivery).toBe('CORPORATE_SSO_PENDING');expect(corp.body.meta.invitationToken).toBeUndefined();expect(await db.invitation.count({where:{userId:corp.body.data.id}})).toBe(0);await call('post','/users','/users',403,{...make(),email:`unauthorized-${randomUUID()}@not-approved.test`,authMode:'CORPORATE_SSO'})}finally{env.CORPORATE_EMAIL_DOMAINS=oldDomains}
  const own=await request(app).post('/api/v1/auth/login').send({email:third.body.data.email,password:'Synthetic Contract Password 2026!'});expect(own.status).toBe(200);cookie=own.headers['set-cookie']?.[0]?.split(';')[0]??'';csrf=own.body.data.csrfToken;
  await call('patch','/me','/me',200,{fullName:'Changed own profile'});
  await call('post','/auth/password/change','/auth/password/change',204,{currentPassword:'Synthetic Contract Password 2026!',newPassword:'Synthetic New Contract Password 2026!'});

  for(const path of ['/permissions','/users','/auth/invitations'])await call('get',path,path,403);
  for(const [method,path,url,body] of mutations.filter(x=>!['/me','/auth/password/change'].includes(x[1])))await call(method,path,url,403,body);
  const result=spawnSync('python',['test/helpers/verify-openapi.py'],{input:JSON.stringify(samples),encoding:'utf8',timeout:30000});expect(result.status,result.stdout+' '+result.stderr.replace(/\n/g,' ')).toBe(0);
 },60000);
});
