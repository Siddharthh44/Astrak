import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
const enabled=readDatabaseTestConfig().integrationEnabled;
describe.skipIf(!enabled)('Phase 5 administrator concurrency on PostgreSQL',()=>{
 const db=new PrismaClient(),app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 const ids:string[]=[]; let passwordHash:string;
 beforeAll(async()=>{passwordHash=(await db.user.findUniqueOrThrow({where:{email:'admin@example.test'}})).passwordHash!});
 afterAll(async()=>{await db.auditEvent.deleteMany({where:{OR:[{actorId:{in:ids}},{resourceId:{in:ids}}]}});await db.session.deleteMany({where:{userId:{in:ids}}});await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect()});
 async function admin(){const id=randomUUID(),email=`concurrency-${id}@example.test`;ids.push(id);await db.user.create({data:{id,email,fullName:'Synthetic administrator',passwordHash,role:'ADMINISTRATOR',status:'ACTIVE'}});const r=await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD});expect(r.status).toBe(200);return {id,cookie:r.headers['set-cookie']?.[0]?.split(';')[0]??'',csrf:r.body.data.csrfToken as string}}
 for(const kind of ['role','status'] as const)it(`serializes simultaneous administrator ${kind} changes`,async()=>{const [a,b]=await Promise.all([admin(),admin()]);const payload=kind==='role'?{role:'MANAGEMENT',reason:'concurrency test'}:{status:'DEACTIVATED',reason:'concurrency test'};const results=await Promise.all([request(app).post(`/api/v1/users/${b.id}/${kind}`).set('Cookie',a.cookie).set('X-CSRF-Token',a.csrf).send(payload),request(app).post(`/api/v1/users/${a.id}/${kind}`).set('Cookie',b.cookie).set('X-CSRF-Token',b.csrf).send(payload)]);expect(results.filter(r=>r.status===200)).toHaveLength(1);expect(results.filter(r=>[401,403].includes(r.status))).toHaveLength(1);expect(await db.user.count({where:{id:{in:[a.id,b.id]},role:'ADMINISTRATOR',status:'ACTIVE'}})).toBe(1);expect(await db.auditEvent.count({where:{resourceId:{in:[a.id,b.id]},action:kind==='role'?'USER_ROLE_CHANGED':'USER_STATUS_CHANGED'}})).toBe(1)});
});
