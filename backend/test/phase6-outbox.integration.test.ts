import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {describe,it,expect} from 'vitest';
import {processOneOutbox} from '../src/notifications/outbox.js';
import {readDatabaseTestConfig} from './helpers/database-safety.js';
describe.skipIf(!readDatabaseTestConfig().integrationEnabled)('PostgreSQL terminal outbox handling',()=>{
 it('does not retry a terminally failed event',async()=>{const db=new PrismaClient(),id=randomUUID();try{const user=await db.user.findUniqueOrThrow({where:{email:'admin@example.test'}});await db.notificationOutbox.create({data:{id,idempotencyKey:`terminal-${id}`,recipientId:user.id,kind:'TEST_TERMINAL',severity:'LOW',title:'Synthetic terminal fixture',message:'Synthetic test',resourceType:'EQUIPMENT',resourceId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',attempts:8,nextAttemptAt:new Date(0),createdAt:new Date(0)}});await processOneOutbox(db);expect((await db.notificationOutbox.findUniqueOrThrow({where:{id}})).processedAt).toBeNull();expect(await db.notification.count({where:{outboxId:id}})).toBe(0)}finally{await db.notification.deleteMany({where:{outboxId:id}});await db.notificationOutbox.deleteMany({where:{id}});await db.$disconnect()}});
 it('persists failure backoff under the claim lock then safely processes concurrently',async()=>{
  const db=new PrismaClient(),id=randomUUID(),suffix=id.replaceAll('-',''),fn=`fail_${suffix}`,trigger=`fail_tr_${suffix}`;
  try{
   const user=await db.user.findUniqueOrThrow({where:{email:'admin@example.test'}});
   await db.notificationOutbox.create({data:{id,idempotencyKey:id,recipientId:user.id,kind:'TEST_RETRY',severity:'LOW',title:'Synthetic retry',message:'Synthetic',resourceType:'EQUIPMENT',resourceId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',createdAt:new Date(0)}});
   await db.$executeRawUnsafe(`CREATE FUNCTION "${fn}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.outbox_id = '${id}'::uuid THEN RAISE EXCEPTION 'synthetic materialization failure'; END IF; RETURN NEW; END $$`);
   await db.$executeRawUnsafe(`CREATE TRIGGER "${trigger}" BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION "${fn}"()`);
   const failures=await Promise.allSettled([processOneOutbox(db),processOneOutbox(db)]);expect(failures.filter(x=>x.status==='rejected')).toHaveLength(1);const failed=await db.notificationOutbox.findUniqueOrThrow({where:{id}});expect(failed.attempts).toBe(1);expect(failed.processedAt).toBeNull();expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(Date.now()+50000);expect(await db.notification.count({where:{outboxId:id}})).toBe(0);
   await processOneOutbox(db);expect((await db.notificationOutbox.findUniqueOrThrow({where:{id}})).attempts).toBe(1);
   await db.$executeRawUnsafe(`DROP TRIGGER "${trigger}" ON notifications`);await db.$executeRawUnsafe(`DROP FUNCTION "${fn}"()`);
   await db.notificationOutbox.update({where:{id},data:{nextAttemptAt:new Date(0)}});await Promise.all([processOneOutbox(db),processOneOutbox(db)]);expect(await db.notification.count({where:{outboxId:id}})).toBe(1);expect((await db.notificationOutbox.findUniqueOrThrow({where:{id}})).processedAt).not.toBeNull();
   await processOneOutbox(db);expect(await db.notification.count({where:{outboxId:id}})).toBe(1);
  }finally{await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${trigger}" ON notifications`);await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${fn}"()`);await db.notification.deleteMany({where:{outboxId:id}});await db.notificationOutbox.deleteMany({where:{id}});await db.$disconnect()}
 },30000);

 it('recovers after the delivery connection is interrupted with no partial notification',async()=>{
  const db=new PrismaClient(),worker=new PrismaClient(),id=randomUUID(),suffix=id.replaceAll('-',''),fn=`interrupt_${suffix}`,tr=`interrupt_tr_${suffix}`;
  try{const user=await db.user.findUniqueOrThrow({where:{email:'admin@example.test'}});await db.notificationOutbox.create({data:{id,idempotencyKey:id,recipientId:user.id,kind:'TEST_INTERRUPTION',severity:'LOW',title:'Synthetic interruption',message:'Synthetic',resourceType:'EQUIPMENT',resourceId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',createdAt:new Date('1800-01-01')}});
   await db.$executeRawUnsafe(`CREATE FUNCTION "${fn}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.outbox_id='${id}'::uuid THEN PERFORM pg_terminate_backend(pg_backend_pid()); END IF; RETURN NEW; END $$`);await db.$executeRawUnsafe(`CREATE TRIGGER "${tr}" BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION "${fn}"()`);
   await expect(processOneOutbox(worker)).rejects.toThrow();expect(await db.notification.count({where:{outboxId:id}})).toBe(0);expect((await db.notificationOutbox.findUniqueOrThrow({where:{id}})).processedAt).toBeNull();
   await db.$executeRawUnsafe(`DROP TRIGGER "${tr}" ON notifications`);await db.$executeRawUnsafe(`DROP FUNCTION "${fn}"()`);await processOneOutbox(db);expect(await db.notification.count({where:{outboxId:id}})).toBe(1);
  }finally{await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${tr}" ON notifications`);await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${fn}"()`);await db.notification.deleteMany({where:{outboxId:id}});await db.notificationOutbox.deleteMany({where:{id}});await worker.$disconnect();await db.$disconnect()}
 },30000);

});
