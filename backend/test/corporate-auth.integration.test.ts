import { PrismaClient } from '@prisma/client';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import {randomUUID} from 'node:crypto';
import {createApp} from '../src/app.js';
import {PrismaAstrakRepository} from '../src/db/prisma-repository.js';
import {assertCorporateEmail,normalizeEmail} from '../src/auth/corporate-policy.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe('Corporate domain policy',()=>{
 it('normalizes and matches exact configured domains',()=>{expect(normalizeEmail(' Person@EXAMPLE.TEST ')).toBe('person@example.test');expect(()=>assertCorporateEmail('person@example.test','example.test,second.test')).not.toThrow();for(const email of ['person@evil-example.test','person@example.test.evil.test','person@sub.example.test'])expect(()=>assertCorporateEmail(email,'example.test')).toThrow();expect(()=>assertCorporateEmail('person@example.test','')).toThrow()});
});
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('Corporate account persistence and authentication',()=>{
 const db=new PrismaClient(),id=randomUUID(),email=`corp-${id}@example.test`;const app=createApp({db,repository:new PrismaAstrakRepository(db),databaseReady:async()=>{},logger:pino({level:'silent'})});
 beforeAll(async()=>{const local=await db.user.findUniqueOrThrow({where:{email:'manager@example.test'}});await db.user.create({data:{id,email,fullName:'Synthetic corporate account',authMode:'CORPORATE_SSO',passwordHash:local.passwordHash,role:'MANAGEMENT',status:'ACTIVE'}})});
 afterAll(async()=>{await db.externalIdentity.deleteMany({where:{userId:id}});await db.session.deleteMany({where:{userId:id}});await db.user.deleteMany({where:{id}});await db.$disconnect()});
 it('rejects corporate local login even with a matching local hash',async()=>{expect((await request(app).post('/api/v1/auth/login').send({email,password:process.env.ASTRAK_SEED_PASSWORD})).status).toBe(401);expect(await db.session.count({where:{userId:id}})).toBe(0)});
 it('enforces external issuer and subject uniqueness',async()=>{const data={userId:id,issuer:'https://synthetic-issuer.example.test',subject:randomUUID(),verifiedEmail:email};await db.externalIdentity.create({data});await expect(db.externalIdentity.create({data})).rejects.toMatchObject({code:'P2002'})});
 it('has no public identity linking endpoint',async()=>{expect((await request(app).post('/api/v1/auth/corporate/link').send({email,issuer:'untrusted',subject:'untrusted'})).status).toBe(404)});
});
