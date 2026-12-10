import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { readDatabaseTestConfig } from './helpers/database-safety.js';

const { integrationEnabled, skipReason } = readDatabaseTestConfig();
if (!integrationEnabled) {
  describe.skip('Phase 7B PostgreSQL integrity checks (opt-in)', () => {
    it('requires the approved isolated database', () => expect(skipReason).toMatch(/ASTRAK_DB_INTEGRATION|DATABASE_URL/));
  });
} else {
  const db = new PrismaClient();
  const unique = () => randomUUID();
  const adminId = async () => (await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' }, select: { id: true } })).id;
  afterAll(async () => db.$disconnect());

  async function rejectsAndRollsBack(
    insertValid: (tx: PrismaClient) => Promise<unknown>,
    insertInvalid: (tx: PrismaClient) => Promise<unknown>,
    countInside: (tx: PrismaClient) => Promise<number>,
    countAfter: () => Promise<number>,
  ) {
    const rollback = new Error('expected outer rollback');
    await expect(db.$transaction(async (tx) => {
      await insertValid(tx as unknown as PrismaClient);
      await tx.$executeRawUnsafe('SAVEPOINT phase7b_negative_case');
      let rejected = false;
      try { await insertInvalid(tx as unknown as PrismaClient); } catch { rejected = true; }
      expect(rejected).toBe(true);
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT phase7b_negative_case');
      expect(await countInside(tx as unknown as PrismaClient)).toBe(1);
      throw rollback;
    })).rejects.toBe(rollback);
    expect(await countAfter()).toBe(0);
  }

  it('rejects a duplicate normalized email through the lower(email) unique index', async () => {
    const id = unique();
    const emailIndex = await db.$queryRaw<Array<{ indexdef: string }>>`SELECT indexdef FROM pg_indexes WHERE indexname='users_email_lower_key'`;
    expect(emailIndex[0]?.indexdef).toMatch(/lower\(.*email/);
    await rejectsAndRollsBack(
      (tx) => tx.$executeRaw`INSERT INTO user_permission_grants(user_id,permission) SELECT id,'phase7b.synthetic' FROM users WHERE email='admin@example.test' ON CONFLICT DO NOTHING`,
      (tx) => tx.$executeRaw`INSERT INTO users(id,full_name,email,password_hash,role,status,updated_at) VALUES(${id}::uuid,'Duplicate email probe','admin@example.test','synthetic-hash','ADMINISTRATOR','ACTIVE',now())`,
      async (tx) => Number((await tx.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM user_permission_grants WHERE permission='phase7b.synthetic'`)[0]!.count),
      async () => Number((await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM user_permission_grants WHERE permission='phase7b.synthetic'`)[0]!.count),
    );
  });

  it('rejects duplicate issuer/subject identities and rolls back the failed insert', async () => {
    const identity = unique(); const userId = await adminId();
    const sql = (tx: PrismaClient, userId: string) => tx.$executeRaw`INSERT INTO external_identities(id,user_id,issuer,subject,verified_email) VALUES(${unique()}::uuid,${userId}::uuid,'https://issuer.example.test',${identity},'synthetic@example.test')`;
    await rejectsAndRollsBack(
      (tx) => sql(tx, userId),
      (tx) => sql(tx, userId),
      async (tx) => Number((await tx.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM external_identities WHERE issuer='https://issuer.example.test' AND subject=${identity}`)[0]!.count),
      async () => Number((await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM external_identities WHERE issuer='https://issuer.example.test' AND subject=${identity}`)[0]!.count),
    );
  });

  it('enforces outbox foreign keys and idempotency uniqueness', async () => {
    const id = unique(); const key = `phase7b-${unique()}`; const userId = await adminId();
    const insert = (tx: PrismaClient, recipient: string, idempotencyKey: string) => tx.$executeRaw`INSERT INTO notification_outbox(id,idempotency_key,recipient_id,kind,severity,title,message,resource_type,resource_id) VALUES(${unique()}::uuid,${idempotencyKey},${recipient}::uuid,'TEST','LOW','Synthetic constraint probe','Synthetic','EQUIPMENT',${id}::uuid)`;
    await rejectsAndRollsBack(
      (tx) => insert(tx, userId, key),
      (tx) => insert(tx, userId, key),
      async (tx) => Number((await tx.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM notification_outbox WHERE idempotency_key=${key}`)[0]!.count),
      async () => Number((await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM notification_outbox WHERE idempotency_key=${key}`)[0]!.count),
    );
    await expect(db.$executeRaw`INSERT INTO notification_outbox(id,idempotency_key,recipient_id,kind,severity,title,message,resource_type,resource_id) VALUES(${unique()}::uuid,${`invalid-${unique()}`},${unique()}::uuid,'TEST','LOW','Synthetic FK probe','Synthetic','EQUIPMENT',${id}::uuid)`).rejects.toThrow();
  });

  it('enforces allocation primary-key and notification outbox-id uniqueness', async () => {
    const allocationId = unique(); const userId = await adminId(); const equipmentId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await rejectsAndRollsBack(
      (tx) => tx.$executeRaw`INSERT INTO allocations(id,equipment_id,project_id,requested_by_id,responsible_user_ids,planned_deployment_date,status,reason,updated_at) VALUES(${allocationId}::uuid,${equipmentId}::uuid,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,${userId}::uuid,ARRAY[]::uuid[],current_date,'DRAFT','Synthetic uniqueness fixture',now())`,
      (tx) => tx.$executeRaw`INSERT INTO allocations(id,equipment_id,project_id,requested_by_id,responsible_user_ids,planned_deployment_date,status,reason,updated_at) VALUES(${allocationId}::uuid,${equipmentId}::uuid,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,${userId}::uuid,ARRAY[]::uuid[],current_date,'DRAFT','Duplicate synthetic allocation',now())`,
      async (tx) => Number((await tx.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM allocations WHERE id=${allocationId}::uuid`)[0]!.count),
      async () => Number((await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM allocations WHERE id=${allocationId}::uuid`)[0]!.count),
    );

    const outboxId = unique(); const outboxKey = `phase7b-notification-${unique()}`;
    await rejectsAndRollsBack(
      async (tx) => {
        await tx.$executeRaw`INSERT INTO notification_outbox(id,idempotency_key,recipient_id,kind,severity,title,message,resource_type,resource_id) VALUES(${outboxId}::uuid,${outboxKey},${userId}::uuid,'TEST','LOW','Synthetic','Synthetic','EQUIPMENT',${equipmentId}::uuid)`;
        return tx.$executeRaw`INSERT INTO notifications(id,outbox_id,recipient_id,kind,severity,title,message,resource_type,resource_id) VALUES(${unique()}::uuid,${outboxId}::uuid,${userId}::uuid,'TEST','LOW','Synthetic','Synthetic','EQUIPMENT',${equipmentId}::uuid)`;
      },
      (tx) => tx.$executeRaw`INSERT INTO notifications(id,outbox_id,recipient_id,kind,severity,title,message,resource_type,resource_id) VALUES(${unique()}::uuid,${outboxId}::uuid,${userId}::uuid,'TEST','LOW','Duplicate','Synthetic','EQUIPMENT',${equipmentId}::uuid)`,
      async (tx) => Number((await tx.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM notifications WHERE outbox_id=${outboxId}::uuid`)[0]!.count),
      async () => Number((await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM notifications WHERE outbox_id=${outboxId}::uuid`)[0]!.count),
    );
  });

  it('rejects invitations with missing users while allowing nullable password_hash and accepted_at', async () => {
    const id = unique(); const email = `phase7b-${unique()}@example.test`;
    await db.$executeRaw`INSERT INTO users(id,full_name,email,password_hash,role,status,updated_at) VALUES(${id}::uuid,'Synthetic invited account',${email},NULL,'MANAGEMENT','INVITED',now())`;
    try {
      const row = await db.$queryRaw<Array<{ password_hash: string | null }>>`SELECT password_hash FROM users WHERE id=${id}::uuid`;
      expect(row[0]?.password_hash).toBeNull();
      await expect(db.$executeRaw`INSERT INTO invitations(id,user_id,token_hash,scope,expires_at) VALUES(${unique()}::uuid,${unique()}::uuid,'synthetic-token-hash','{}'::jsonb,now()+interval '1 hour')`).rejects.toThrow();
      const invitations = await db.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) AS count FROM invitations WHERE token_hash='synthetic-token-hash'`;
      expect(Number(invitations[0]!.count)).toBe(0);
      const valid = unique();
      await db.$executeRaw`INSERT INTO invitations(id,user_id,token_hash,scope,expires_at) VALUES(${valid}::uuid,${id}::uuid,${`synthetic-${valid}`},'{}'::jsonb,now()+interval '1 hour')`;
      expect(await db.invitation.findUnique({ where: { id: valid } })).toMatchObject({ acceptedAt: null, revokedAt: null });
    } finally {
      await db.invitation.deleteMany({ where: { userId: id } });
      await db.user.delete({ where: { id } });
    }
  });

  it('enforces required and check-constrained values for requirements and allocations', async () => {
    const project = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const user = await adminId();
    await expect(db.$executeRaw`INSERT INTO requirements(id,project_id,equipment_type,specifications,quantity,required_from,priority,requested_by_id,justification,updated_at) VALUES(${unique()}::uuid,${project}::uuid,'SYNTHETIC','{}'::jsonb,0,current_date,'NORMAL',${user}::uuid,'invalid quantity',now())`).rejects.toThrow();
    await expect(db.$executeRaw`INSERT INTO allocations(id,equipment_id,project_id,requested_by_id,responsible_user_ids,planned_deployment_date,expected_release_date,reason,updated_at) VALUES(${unique()}::uuid,${'dddddddd-dddd-4ddd-8ddd-dddddddddddd'}::uuid,${project}::uuid,${user}::uuid,ARRAY[]::uuid[],current_date,current_date-1,'invalid date range',now())`).rejects.toThrow();
    await expect(db.$executeRaw`INSERT INTO notification_outbox(id,idempotency_key,recipient_id,kind,severity,title,message,resource_type,resource_id) VALUES(${unique()}::uuid,${`phase7b-null-${unique()}`},${user}::uuid,'TEST','INVALID','Synthetic','Synthetic','EQUIPMENT',${unique()}::uuid)`).rejects.toThrow();
  });
}
