import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';
const enabled=readDatabaseTestConfig().integrationEnabled;
describe.skipIf(!enabled)('PostgreSQL password change',()=>{
 const db=new PrismaClient(),app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 const id=randomUUID(),email=`password-${id}@example.test`,old=process.env.ASTRAK_SEED_PASSWORD!,next='Synthetic Password Changed 2026!';let cookie='',csrf='',other='';
 beforeAll(async()=>{const seed=await db.user.findUniqueOrThrow({where:{email:'manager@example.test'}});await db.user.create({data:{id,email,fullName:'Synthetic password user',role:'MANAGEMENT',status:'ACTIVE',passwordHash:seed.passwordHash}});for(let i=0;i<2;i++){const r=await request(app).post('/api/v1/auth/login').send({email,password:old});expect(r.status).toBe(200);if(i===0){cookie=r.headers['set-cookie']?.[0]?.split(';')[0]??'';csrf=r.body.data.csrfToken}else other=r.headers['set-cookie']?.[0]?.split(';')[0]??''}vi.stubGlobal('fetch',vi.fn(async()=>new Response('A'.repeat(35)+':1',{status:200})));});
 afterAll(async()=>{vi.unstubAllGlobals();await db.auditEvent.deleteMany({where:{actorId:id}});await db.session.deleteMany({where:{userId:id}});await db.user.deleteMany({where:{id}});await db.$disconnect()});
 it('requires authentication, CSRF and current password',async()=>{expect((await request(app).post('/api/v1/auth/password/change').send({currentPassword:old,newPassword:next})).status).toBe(401);expect((await request(app).post('/api/v1/auth/password/change').set('Cookie',cookie).send({currentPassword:old,newPassword:next})).status).toBe(403);expect((await request(app).post('/api/v1/auth/password/change').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({currentPassword:'wrong',newPassword:next})).status).toBe(403)});
 it('fails closed on malformed service response without changing the password',async()=>{vi.mocked(fetch).mockResolvedValueOnce(new Response('malformed',{status:200}));const r=await request(app).post('/api/v1/auth/password/change').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({currentPassword:old,newPassword:next});expect(r.status).toBe(503);expect((await request(app).post('/api/v1/auth/login').send({email,password:old})).status).toBe(200)});
 it('changes the password and revokes other sessions atomically',async()=>{const r=await request(app).post('/api/v1/auth/password/change').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({currentPassword:old,newPassword:next});expect(r.status).toBe(204);const urls=vi.mocked(fetch).mock.calls.map(call=>String(call[0]));expect(urls.every(url=>/^https:\/\/api\.pwnedpasswords\.com\/range\/[A-F0-9]{5}$/.test(url))).toBe(true);expect(urls.join()).not.toContain(next);expect((await request(app).get('/api/v1/me').set('Cookie',other)).status).toBe(401);expect((await request(app).get('/api/v1/me').set('Cookie',cookie)).status).toBe(200);expect((await request(app).post('/api/v1/auth/login').send({email,password:old})).status).toBe(401);expect((await request(app).post('/api/v1/auth/login').send({email,password:next})).status).toBe(200);expect(await db.auditEvent.count({where:{actorId:id,action:'USER_PASSWORD_CHANGED'}})).toBe(1)});
});
