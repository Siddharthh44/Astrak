import {PrismaClient} from '@prisma/client';
import {describe,it,expect,afterAll} from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {createApp} from '../src/app.js';
import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';
import {PrismaWorkOrderRepository} from '../src/maintenance/prisma-work-order-repository.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Six-role PostgreSQL HTTP authorization',()=>{
 const db=new PrismaClient();afterAll(()=>db.$disconnect());
 const cases=[['admin',true,true,true],['director',true,false,true],['manager',false,false,true],['supervisor',false,false,false],['engineer',false,true,false],['management',false,false,false]] as const;
 for(const [name,admin,maintenance,requirements] of cases)it(`${name}: read modules and independent mutation permissions`,async()=>{
  const app=createApp({db,repository:new PrismaAstrakRepository(db),workOrders:new PrismaWorkOrderRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
  const login=await request(app).post('/api/v1/auth/login').send({email:`${name}@example.test`,password:process.env.ASTRAK_SEED_PASSWORD});expect(login.status).toBe(200);const cookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'',csrf=login.body.data.csrfToken;
  for(const path of ['/equipment','/projects','/sites','/requirements','/allocations','/work-orders','/breakdowns','/notifications','/reports/EQUIPMENT_INVENTORY']){expect((await request(app).get('/api/v1'+path)).status,`anonymous ${path}`).toBe(401);expect((await request(app).get('/api/v1'+path).set('Cookie',cookie)).status,path).toBe(200)}
  expect((await request(app).get('/api/v1/users').set('Cookie',cookie)).status).toBe(name==='admin'?200:403);
  expect((await request(app).get('/api/v1/audit-events').set('Cookie',cookie)).status).toBe(name==='admin'||name==='director'?200:403);
  for(const [path,allowed] of [['/requirements',requirements],['/work-orders',(['admin','engineer'] as readonly string[]).includes(name)]] as const){const deniedCsrf=await request(app).post('/api/v1'+path).set('Cookie',cookie).send({});expect(deniedCsrf.status).toBe(403);const result=await request(app).post('/api/v1'+path).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({});expect(result.status,path).toBe(allowed?400:403)}
 });
});
