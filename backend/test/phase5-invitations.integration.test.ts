import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { sha256 } from '../src/auth/crypto.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const enabled=readDatabaseTestConfig().integrationEnabled;
describe.skipIf(!enabled)('Phase 5 invitations with PostgreSQL',()=>{
 const db=new PrismaClient(); const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 const secondApp=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 let cookie='',csrf=''; const ids:string[]=[]; const emails:string[]=[];
 const body=()=>({email:`invite-${randomUUID()}@example.test`,fullName:'Synthetic invitee',role:'PROJECT_MANAGER',projectIds:[],siteIds:[]});
 async function create(){const x=body();emails.push(x.email);const r=await request(app).post('/api/v1/auth/invitations').set('Cookie',cookie).set('X-CSRF-Token',csrf).send(x);expect(r.status).toBe(201);ids.push(r.body.data.id);return r;}
 const accept=(token:string, alternate=false)=>request(alternate?secondApp:app).post('/api/v1/auth/invitations/accept').send({token,password:'Synthetic Strong Password 2026!'});
 beforeAll(async()=>{const r=await request(app).post('/api/v1/auth/login').send({email:'admin@example.test',password:process.env.ASTRAK_SEED_PASSWORD});expect(r.status).toBe(200);cookie=r.headers['set-cookie']?.[0]?.split(';')[0]??'';csrf=r.body.data.csrfToken;vi.stubGlobal('fetch',vi.fn(async()=>new Response('A'.repeat(35)+':1\r\n',{status:200})));});
 afterAll(async()=>{vi.unstubAllGlobals();const inv=await db.invitation.findMany({where:{userId:{in:ids}},select:{id:true}});await db.auditEvent.deleteMany({where:{OR:[{resourceId:{in:ids}},{resourceId:{in:inv.map(i=>i.id)}}]}});await db.invitation.deleteMany({where:{userId:{in:ids}}});await db.session.deleteMany({where:{userId:{in:ids}}});await db.userPermissionGrant.deleteMany({where:{userId:{in:ids}}});await db.userSite.deleteMany({where:{userId:{in:ids}}});await db.userProject.deleteMany({where:{userId:{in:ids}}});await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect()});
 it('creates a normalized invited user without secrets and rejects duplicate email',async()=>{const r=await create();expect(r.body.data.status).toBe('INVITED');expect(r.headers['cache-control']).toBe('no-store');expect(r.body.data.passwordHash).toBeUndefined();const row=await db.invitation.findFirstOrThrow({where:{userId:r.body.data.id}});expect(row.tokenHash).toBe(sha256(r.body.meta.invitationToken));expect(row.tokenHash).not.toBe(r.body.meta.invitationToken);const dup=await request(app).post('/api/v1/users').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({email:r.body.data.email.toUpperCase(),fullName:'Duplicate',role:'MANAGEMENT',projectIds:[],siteIds:[]});expect(dup.status).toBe(409);});
 it('rejects unauthorized creation, administrator assignment, invalid roles and invalid scope',async()=>{const x=body();expect((await request(app).post('/api/v1/users').send(x)).status).toBe(401);for(const [patch,status] of [[{role:'ADMINISTRATOR'},403],[{role:'INVALID'},400],[{projectIds:[randomUUID()]},400]] as const){const r=await request(app).post('/api/v1/users').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({...x,...patch});expect(r.status).toBe(status)}expect(await db.user.count({where:{email:x.email}})).toBe(0)});
 it('accepts one time and keeps token out of listing and audit',async()=>{const r=await create(),token=r.body.meta.invitationToken;const list=await request(app).get('/api/v1/auth/invitations').set('Cookie',cookie);expect(JSON.stringify(list.body)).not.toContain(token);expect((await accept(token)).status).toBe(204);expect((await accept(token)).status).toBe(409);expect((await db.user.findUniqueOrThrow({where:{id:r.body.data.id}})).status).toBe('ACTIVE');expect((await request(app).post('/api/v1/auth/login').send({email:r.body.data.email,password:'Synthetic Strong Password 2026!'})).status).toBe(200);expect(JSON.stringify(await db.auditEvent.findMany({where:{resourceType:'INVITATION'}}))).not.toContain(token)});
 it('rejects invalid, expired and revoked tokens',async()=>{expect((await accept('x'.repeat(43))).status).toBe(409);const expired=await create();await db.invitation.updateMany({where:{userId:expired.body.data.id},data:{expiresAt:new Date(Date.now()-1000)}});expect((await accept(expired.body.meta.invitationToken)).status).toBe(409);const revoked=await create();const inv=await db.invitation.findFirstOrThrow({where:{userId:revoked.body.data.id}});expect((await request(app).post(`/api/v1/auth/invitations/${inv.id}/revoke`).set('Cookie',cookie).set('X-CSRF-Token',csrf)).status).toBe(204);expect((await accept(revoked.body.meta.invitationToken)).status).toBe(409)});
 it('regenerates token and invalidates its predecessor',async()=>{const r=await create(),old=r.body.meta.invitationToken;const inv=await db.invitation.findFirstOrThrow({where:{userId:r.body.data.id}});const regenerated=await request(app).post(`/api/v1/auth/invitations/${inv.id}/resend`).set('Cookie',cookie).set('X-CSRF-Token',csrf);expect(regenerated.status).toBe(201);expect((await accept(old)).status).toBe(409);expect((await accept(regenerated.body.data.invitationToken)).status).toBe(204)});
 it('allows exactly one concurrent redemption',async()=>{const r=await create();const results=await Promise.all([accept(r.body.meta.invitationToken),accept(r.body.meta.invitationToken)]);expect(results.map(x=>x.status).sort()).toEqual([204,409]);expect(await db.auditEvent.count({where:{action:'INVITATION_ACCEPTED',actorId:r.body.data.id}})).toBe(1)});
 it('rejects a token if the provisioned privileges have changed',async()=>{const r=await create();await db.user.update({where:{id:r.body.data.id},data:{role:'MANAGEMENT'}});expect((await accept(r.body.meta.invitationToken,true)).status).toBe(409);expect((await db.user.findUniqueOrThrow({where:{id:r.body.data.id}})).status).toBe('INVITED')});
 it('fails closed when the breached-password service is unavailable',async()=>{const r=await create();vi.mocked(fetch).mockRejectedValueOnce(new Error('unavailable'));expect((await accept(r.body.meta.invitationToken,true)).status).toBe(503);const inv=await db.invitation.findFirstOrThrow({where:{userId:r.body.data.id}});expect(inv.acceptedAt).toBeNull();expect((await db.user.findUniqueOrThrow({where:{id:r.body.data.id}})).status).toBe('INVITED')});
 it('rolls back user and invitation if the audit insert fails',async()=>{
  const x=body(),suffix=randomUUID().replaceAll('-',''),fn=`phase5_reject_${suffix}`,trigger=`phase5_trigger_${suffix}`;
  await db.$executeRawUnsafe(`CREATE FUNCTION "${fn}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'USER_CREATED' AND NEW."after"->>'email' = '${x.email}' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER "${trigger}" BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION "${fn}"()`);
  try{const r=await request(app).post('/api/v1/users').set('Cookie',cookie).set('X-CSRF-Token',csrf).send(x);expect(r.status).toBe(500);expect(await db.user.count({where:{email:x.email}})).toBe(0)}finally{await db.$executeRawUnsafe(`DROP TRIGGER "${trigger}" ON audit_events`);await db.$executeRawUnsafe(`DROP FUNCTION "${fn}"()`)}
 });
 for(const action of ['revoke','resend','role'] as const)it(`rejects redemption when ${action} commits during password validation`,async()=>{
  const r=await create(),inv=await db.invitation.findFirstOrThrow({where:{userId:r.body.data.id}});let reached!:()=>void,release!:()=>void;
  const entered=new Promise<void>(resolve=>{reached=resolve}),gate=new Promise<void>(resolve=>{release=resolve});
  vi.mocked(fetch).mockImplementationOnce(async()=>{reached();await gate;return new Response('A'.repeat(35)+':1',{status:200})});
  const isolated=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
  const pending=request(isolated).post('/api/v1/auth/invitations/accept').send({token:r.body.meta.invitationToken,password:'Synthetic Strong Password 2026!'}).then(x=>x);
  await entered;
  try{const url=action==='role'?`/api/v1/users/${r.body.data.id}/role`:`/api/v1/auth/invitations/${inv.id}/${action}`;const mutation=request(app).post(url).set('Cookie',cookie).set('X-CSRF-Token',csrf);const changed=await(action==='role'?mutation.send({role:'MANAGEMENT',reason:'race fixture'}):mutation);expect(changed.status).toBe(action==='resend'?201:action==='role'?200:204)}finally{release()}
  expect((await pending).status).toBe(409);expect((await db.user.findUniqueOrThrow({where:{id:r.body.data.id}})).status).toBe('INVITED');expect(await db.auditEvent.count({where:{actorId:r.body.data.id,action:'INVITATION_ACCEPTED'}})).toBe(0);
 });
 it('serializes concurrent regenerations and leaves one usable token',async()=>{
  const r=await create(),inv=await db.invitation.findFirstOrThrow({where:{userId:r.body.data.id}});
  const results=await Promise.all([1,2].map(()=>request(app).post(`/api/v1/auth/invitations/${inv.id}/resend`).set('Cookie',cookie).set('X-CSRF-Token',csrf)));
  expect(results.map(x=>x.status)).toEqual([201,201]);const active=await db.invitation.findMany({where:{userId:r.body.data.id,revokedAt:null,acceptedAt:null}});expect(active).toHaveLength(1);expect(results.filter(x=>sha256(x.body.data.invitationToken)===active[0]!.tokenHash)).toHaveLength(1);
 });

});
