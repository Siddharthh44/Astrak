import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
const enabled=readDatabaseTestConfig().integrationEnabled;
describe.skipIf(!enabled)('Last administrators in isolated PostgreSQL schema',()=>{
 const schema=`phase5_test_${randomUUID().replaceAll('-','')}`;
 const url=new URL(process.env.DATABASE_URL!);url.searchParams.set('schema',schema);
 const db=new PrismaClient({datasources:{db:{url:url.toString()}}});
 const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 const password=process.env.ASTRAK_SEED_PASSWORD!,emails=[`first-${randomUUID()}@example.test`,`second-${randomUUID()}@example.test`];
 let ids:string[]=[];
 beforeAll(async()=>{
  const migration=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:process.cwd(),env:{...process.env,DATABASE_URL:url.toString(),DIRECT_URL:url.toString()},encoding:'utf8',timeout:60000});
  if(migration.status!==0)throw new Error(`Isolated schema migration failed: ${migration.stderr}`);
  const hash=await argon2.hash(password);for(const email of emails){const user=await db.user.create({data:{email,fullName:'Synthetic admin',passwordHash:hash,role:'ADMINISTRATOR',status:'ACTIVE'}});ids.push(user.id)}
 },90000);
 afterAll(async()=>{await db.$disconnect();if(!/^phase5_test_[a-f0-9]{32}$/.test(schema))throw new Error('Invalid disposable schema');const cleanup=new PrismaClient();try{await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)}finally{await cleanup.$disconnect()}},30000);
 async function login(email:string){const r=await request(app).post('/api/v1/auth/login').send({email,password});expect(r.status).toBe(200);return {cookie:r.headers['set-cookie']?.[0]?.split(';')[0]??'',csrf:r.body.data.csrfToken as string}}
 for(const kind of ['role','status'] as const)it(`retains an active administrator under simultaneous ${kind} changes`,async()=>{
  await db.user.updateMany({where:{id:{in:ids}},data:{role:'ADMINISTRATOR',status:'ACTIVE'}});
  const [a,b]=await Promise.all(emails.map(login));const body=kind==='role'?{role:'MANAGEMENT',reason:'race'}:{status:'DEACTIVATED',reason:'race'};
  const responses=await Promise.all([request(app).post(`/api/v1/users/${ids[1]}/${kind}`).set('Cookie',a!.cookie).set('X-CSRF-Token',a!.csrf).send(body),request(app).post(`/api/v1/users/${ids[0]}/${kind}`).set('Cookie',b!.cookie).set('X-CSRF-Token',b!.csrf).send(body)]);
  expect(responses.filter(r=>r.status===200)).toHaveLength(1);expect(responses.filter(r=>[401,403,409].includes(r.status))).toHaveLength(1);expect(await db.user.count({where:{role:'ADMINISTRATOR',status:'ACTIVE'}})).toBe(1);
 });
 for(const scenario of ['override','user','invitation'] as const)it(`revalidates queued ${scenario} after administrator authority loss`,async()=>{
  await db.user.updateMany({where:{id:{in:ids}},data:{role:'ADMINISTRATOR',status:'ACTIVE'}});
  const actor=await login(emails[0]!);let pending:Promise<any>;
  await db.$transaction(async tx=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(17482931)`;
   const path=scenario==='override'?`/api/v1/users/${ids[1]}/permissions`:scenario==='user'?'/api/v1/users':'/api/v1/auth/invitations';
   const payload=scenario==='override'?{grants:[],reason:'queued race'}:{email:`queued-${randomUUID()}@example.test`,fullName:'Queued user',role:'MANAGEMENT',projectIds:[],siteIds:[]};
   const req=scenario==='override'?request(app).put(path):request(app).post(path);
   pending=req.set('Cookie',actor.cookie).set('X-CSRF-Token',actor.csrf).send(payload).then(r=>r);
   let waiting=false;
   for(let n=0;n<150;n++){const rows=await tx.$queryRaw<Array<{count:bigint}>>`SELECT count(*) AS count FROM pg_locks WHERE locktype='advisory' AND NOT granted`;if(Number(rows[0]!.count)>0){waiting=true;break}await new Promise(resolve=>setTimeout(resolve,10))}
   expect(waiting).toBe(true);
   await tx.user.update({where:{id:ids[0]!},data:scenario==='user'?{status:'DEACTIVATED'}:{role:'MANAGEMENT'}});
  },{timeout:10000});
  expect((await pending!).status).toBe(403);
  expect(await db.user.count({where:{role:'ADMINISTRATOR',status:'ACTIVE'}})).toBe(1);
 },20000);

 it('rejects concurrent administrator overrides without revoking sessions or changing eligibility',async()=>{
  await db.user.updateMany({where:{id:{in:ids}},data:{role:'ADMINISTRATOR',status:'ACTIVE'}});
  const actors=await Promise.all(emails.map(login));const before=await db.auditEvent.count({where:{action:'USER_PERMISSIONS_UPDATED'}});
  const results=await Promise.all(actors.map((a,i)=>request(app).put(`/api/v1/users/${ids[1-i]}/permissions`).set('Cookie',a.cookie).set('X-CSRF-Token',a.csrf).send({grants:[{permission:'users.manage',granted:false}],reason:'Prohibited administrator override'})));
  expect(results.map(r=>r.status)).toEqual([403,403]);expect(await db.user.count({where:{role:'ADMINISTRATOR',status:'ACTIVE'}})).toBe(2);expect(await db.auditEvent.count({where:{action:'USER_PERMISSIONS_UPDATED'}})).toBe(before);expect(await db.userPermissionGrant.count()).toBe(0);
  for(const a of actors)expect((await request(app).get('/api/v1/me').set('Cookie',a.cookie)).status).toBe(200);
 },20000);

});
