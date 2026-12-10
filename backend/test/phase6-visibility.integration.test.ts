import {PrismaClient} from '@prisma/client';import {randomUUID} from 'node:crypto';import {describe,it,expect,afterAll} from 'vitest';import request from 'supertest';import pino from 'pino';
import {createApp} from '../src/app.js';import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';import {processOneOutbox} from '../src/notifications/outbox.js';import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Notification current eligibility on PostgreSQL',()=>{
 const db=new PrismaClient(),uid=randomUUID(),events=[randomUUID(),randomUUID()];const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 afterAll(async()=>{await db.notification.deleteMany({where:{recipientId:uid}});await db.notificationOutbox.deleteMany({where:{recipientId:uid}});await db.session.deleteMany({where:{userId:uid}});await db.userProject.deleteMany({where:{userId:uid}});await db.user.deleteMany({where:{id:uid}});await db.$disconnect()});
 it('suppresses delivery to a disabled recipient and hides delivered records after scope removal',async()=>{
  const seed=await db.user.findUniqueOrThrow({where:{email:'manager@example.test'}});await db.user.create({data:{id:uid,email:`notification-${uid}@example.test`,fullName:'Synthetic recipient',role:'PROJECT_MANAGER',status:'ACTIVE',passwordHash:seed.passwordHash,projectAccess:{create:{projectId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}}}});
  const enqueue=async(id:string)=>db.notificationOutbox.create({data:{id,idempotencyKey:id,recipientId:uid,kind:'TEST_ELIGIBILITY',severity:'LOW',title:'Synthetic fixture',message:'Synthetic fixture',resourceType:'EQUIPMENT',resourceId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',createdAt:new Date(0)}});
  await enqueue(events[0]!);await processOneOutbox(db);const item=await db.notification.findUniqueOrThrow({where:{outboxId:events[0]}});
  const login=await request(app).post('/api/v1/auth/login').send({email:`notification-${uid}@example.test`,password:process.env.ASTRAK_SEED_PASSWORD});expect(login.status).toBe(200);const cookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'',csrf=login.body.data.csrfToken;
  expect((await request(app).get('/api/v1/notifications/count').set('Cookie',cookie)).body.data.unreadCount).toBe(1);
  await db.userProject.deleteMany({where:{userId:uid}});
  const list=await request(app).get('/api/v1/notifications').set('Cookie',cookie);expect(list.status).toBe(200);expect(list.body.meta.total).toBe(0);expect(list.body.data).toEqual([]);
  expect((await request(app).get('/api/v1/notifications/count').set('Cookie',cookie)).body.data.unreadCount).toBe(0);
  expect((await request(app).post(`/api/v1/notifications/${item.id}/read`).set('Cookie',cookie).set('X-CSRF-Token',csrf)).status).toBe(404);
  expect((await request(app).post('/api/v1/notifications/read-all').set('Cookie',cookie).set('X-CSRF-Token',csrf).send({})).body.data.updatedCount).toBe(0);
  await enqueue(events[1]!);await db.user.update({where:{id:uid},data:{status:'DEACTIVATED'}});await processOneOutbox(db);
  expect(await db.notification.count({where:{outboxId:events[1]}})).toBe(0);expect((await db.notificationOutbox.findUniqueOrThrow({where:{id:events[1]}})).processedAt).not.toBeNull();
 });
});
