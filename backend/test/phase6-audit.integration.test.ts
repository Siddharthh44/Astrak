import {PrismaClient} from '@prisma/client';import {randomUUID} from 'node:crypto';import {describe,it,expect,afterAll} from 'vitest';import request from 'supertest';import pino from 'pino';
import {createApp} from '../src/app.js';import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Phase 6 audit HTTP filters and secret exclusion',()=>{
 const db=new PrismaClient(),eid=randomUUID(),aid=randomUUID();const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 afterAll(async()=>{await db.auditEvent.deleteMany({where:{id:aid}});await db.equipment.deleteMany({where:{id:eid}});await db.$disconnect()});
 it('filters by project/site and redacts nested secret keys without enabling audit writes',async()=>{
  const projectId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',siteId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';await db.equipment.create({data:{id:eid,equipmentCode:`AUD-${eid}`,name:'Synthetic audit resource',currentProjectId:projectId,currentSiteId:siteId}});
  await db.auditEvent.create({data:{id:aid,actorType:'SYSTEM',action:'PHASE6_AUDIT_FIXTURE',resourceType:'EQUIPMENT',resourceId:eid,requestId:'phase6-audit-fixture',metadata:{nested:{api_key:'synthetic-hidden',csrf:'synthetic-hidden',databaseUrl:'synthetic-hidden',safe:'visible'}}}});
  const login=await request(app).post('/api/v1/auth/login').send({email:'admin@example.test',password:process.env.ASTRAK_SEED_PASSWORD});const cookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'';
  const list=await request(app).get(`/api/v1/audit-events?projectId=${projectId}&siteId=${siteId}&action=PHASE6_AUDIT_FIXTURE&pageSize=1`).set('Cookie',cookie);expect(list.status).toBe(200);expect(list.body.meta.total).toBe(1);expect(list.body.data[0].id).toBe(aid);expect(JSON.stringify(list.body)).not.toContain('synthetic-hidden');expect(list.body.data[0].metadata.nested.safe).toBe('visible');
  const detail=await request(app).get(`/api/v1/audit-events/${aid}`).set('Cookie',cookie);expect(detail.status).toBe(200);expect(JSON.stringify(detail.body)).not.toContain('synthetic-hidden');
  expect((await request(app).patch(`/api/v1/audit-events/${aid}`).set('Cookie',cookie).send({action:'changed'})).status).toBe(404);expect((await request(app).delete(`/api/v1/audit-events/${aid}`).set('Cookie',cookie)).status).toBe(404);
 });
});
