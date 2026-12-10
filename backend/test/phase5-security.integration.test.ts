import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { PrismaAstrakRepository } from '../src/db/prisma-repository.js';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const enabled = readDatabaseTestConfig().integrationEnabled;
describe.skipIf(!enabled)('Phase 5 PostgreSQL administration security', () => {
  const db = new PrismaClient();
  const app = createApp({ db, repository: new PrismaAstrakRepository(db), databaseReady: async()=>{}, logger:pino({level:'silent'}) });
  const targetId = randomUUID();
  const scopeProjectId=randomUUID(),scopeSiteId=randomUUID(),scopeEquipmentId=randomUUID();
  let cookie = '', csrf = '';
  beforeAll(async()=>{
    const template=await db.user.findUniqueOrThrow({where:{email:'manager@example.test'}});
    await db.user.create({data:{id:targetId,fullName:'Phase 5 synthetic user',email:`phase5-${targetId}@example.test`,passwordHash:template.passwordHash,role:'PROJECT_MANAGER',status:'ACTIVE'}});
    const login=await request(app).post('/api/v1/auth/login').send({email:'admin@example.test',password:process.env.ASTRAK_SEED_PASSWORD});
    expect(login.status).toBe(200); cookie=login.headers['set-cookie']?.[0]?.split(';')[0] ?? ''; csrf=login.body.data.csrfToken;
  });
  afterAll(async()=>{
    await db.auditEvent.deleteMany({where:{resourceType:'USER',resourceId:targetId}});
    await db.userPermissionGrant.deleteMany({where:{userId:targetId}});
    await db.session.deleteMany({where:{userId:targetId}});
    await db.userSite.deleteMany({where:{userId:targetId}});
    await db.userProject.deleteMany({where:{userId:targetId}});
    await db.user.deleteMany({where:{id:targetId}});
    await db.equipment.deleteMany({where:{id:scopeEquipmentId}});
    await db.site.deleteMany({where:{id:scopeSiteId}});
    await db.project.deleteMany({where:{id:scopeProjectId}});
    await db.$disconnect();
  });
  it('rejects promotion to administrator',async()=>{
    const response=await request(app).post(`/api/v1/users/${targetId}/role`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({role:'ADMINISTRATOR',reason:'test'});
    expect(response.status).toBe(403);
    expect((await db.user.findUniqueOrThrow({where:{id:targetId}})).role).toBe('PROJECT_MANAGER');
  });
  it('applies overrides, revokes sessions and writes a safe audit event',async()=>{
    const login=await request(app).post('/api/v1/auth/login').send({email:`phase5-${targetId}@example.test`,password:process.env.ASTRAK_SEED_PASSWORD});
    expect(login.status).toBe(200); const targetCookie=login.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const response=await request(app).put(`/api/v1/users/${targetId}/permissions`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({grants:[{permission:'equipment.read',granted:false}],reason:'test'});
    expect(response.status).toBe(200); expect(response.body.data.permissions).not.toContain('equipment.read');
    expect((await request(app).get('/api/v1/auth/session').set('Cookie',targetCookie)).status).toBe(401);
    expect(await db.auditEvent.count({where:{resourceId:targetId,action:'USER_PERMISSIONS_UPDATED'}})).toBe(1);
  });
  it('rejects administrative escalation and unknown keys without changing grants',async()=>{
    for(const permission of ['users.manage','not.a.permission']){
      const result=await request(app).put(`/api/v1/users/${targetId}/permissions`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({grants:[{permission,granted:true}],reason:'test'});
      expect([400,403]).toContain(result.status);
    }
    expect(await db.userPermissionGrant.count({where:{userId:targetId}})).toBe(1);
  });
  it('enforces grants and assignment removal on protected equipment requests',async()=>{
    const email=`phase5-${targetId}@example.test`, projectId=scopeProjectId,siteId=scopeSiteId,equipmentId=scopeEquipmentId;
    await db.project.create({data:{id:projectId,code:`S5-${projectId}`,name:'Scope project'}});
    await db.site.create({data:{id:siteId,projectId,code:`S5-${siteId}`,name:'Scope site'}});
    await db.equipment.create({data:{id:equipmentId,equipmentCode:`S5-${equipmentId}`,name:'Scope equipment',currentProjectId:projectId,currentSiteId:siteId}});
    const invalid=await request(app).patch(`/api/v1/users/${targetId}`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({projectIds:[projectId],siteIds:['cccccccc-cccc-4ccc-8ccc-cccccccccccc']});expect(invalid.status).toBe(400);
    const deniedLogin=await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD});const deniedCookie=deniedLogin.headers['set-cookie']?.[0]?.split(';')[0]??'';expect((await request(app).get('/api/v1/equipment').set('Cookie',deniedCookie)).status).toBe(403);
    const grant=await request(app).put(`/api/v1/users/${targetId}/permissions`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({grants:[{permission:'equipment.read',granted:true}],reason:'scope test'});expect(grant.status).toBe(200);
    const login=async()=>{const r=await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD});expect(r.status).toBe(200);return r.headers['set-cookie']?.[0]?.split(';')[0]??''};
    let targetCookie=await login();expect((await request(app).get(`/api/v1/equipment/${equipmentId}`).set('Cookie',targetCookie)).status).toBe(404);
    const assigned=await request(app).patch(`/api/v1/users/${targetId}`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({projectIds:[projectId],siteIds:[siteId]});expect(assigned.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/session').set('Cookie',targetCookie)).status).toBe(401);
    targetCookie=await login();expect((await request(app).get(`/api/v1/equipment/${equipmentId}`).set('Cookie',targetCookie)).status).toBe(200);
    const removed=await request(app).patch(`/api/v1/users/${targetId}`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({projectIds:[],siteIds:[]});expect(removed.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/session').set('Cookie',targetCookie)).status).toBe(401);
    targetCookie=await login();expect((await request(app).get(`/api/v1/equipment/${equipmentId}`).set('Cookie',targetCookie)).status).toBe(404);
  });
  it('revokes only the target user sessions and records the event',async()=>{
    const login=await request(app).post('/api/v1/auth/login').send({email:`phase5-${targetId}@example.test`,password:process.env.ASTRAK_SEED_PASSWORD});const targetCookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'';
    const result=await request(app).post(`/api/v1/users/${targetId}/sessions/revoke`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({reason:'security test'});
    expect(result.status).toBe(200);expect(result.body.data.revokedCount).toBeGreaterThan(0);expect((await request(app).get('/api/v1/auth/session').set('Cookie',targetCookie)).status).toBe(401);
    expect((await request(app).get('/api/v1/me').set('Cookie',cookie)).status).toBe(200);expect(await db.auditEvent.count({where:{resourceId:targetId,action:'USER_SESSIONS_REVOKED'}})).toBe(1);
  });
  it('rejects login and invalidates sessions after deactivation',async()=>{
    const email=`phase5-${targetId}@example.test`;const login=await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD});const targetCookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'';
    const result=await request(app).post(`/api/v1/users/${targetId}/status`).set('Cookie',cookie).set('X-CSRF-Token',csrf).send({status:'DEACTIVATED',reason:'security test'});expect(result.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/session').set('Cookie',targetCookie)).status).toBe(401);expect((await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD})).status).toBe(401);
  });
  it.each([
    ['admin@example.test','ADMINISTRATOR',200],['director@example.test','PROJECT_DIRECTOR',403],
    ['manager@example.test','PROJECT_MANAGER',403],['supervisor@example.test','SITE_SUPERVISOR',403],
    ['engineer@example.test','MAINTENANCE_ENGINEER',403],['management@example.test','MANAGEMENT',403],
  ])('enforces administration and read permissions for %s',async(email,role,adminStatus)=>{
    const login=await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD});expect(login.status).toBe(200);expect(login.body.data.user.role).toBe(role);
    const sessionCookie=login.headers['set-cookie']?.[0]?.split(';')[0]??'';
    expect((await request(app).get('/api/v1/users').set('Cookie',sessionCookie)).status).toBe(adminStatus);
    expect((await request(app).get('/api/v1/equipment').set('Cookie',sessionCookie)).status).toBe(200);
  });
});
