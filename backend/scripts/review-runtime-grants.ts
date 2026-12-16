import { connectReview } from './review-target.js';

const { db } = await connectReview('migrator');
try {
  if (process.argv.includes('--execute')) {
    if (!/^br-[a-z0-9-]+$/.test(process.env.ASTRAK_REVIEW_RECOVERY_BRANCH ?? '')) throw new Error('A recorded review recovery branch is required.');
    await db.$transaction(async tx => {
      await tx.$executeRaw`REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM astrak_review_runtime`;
      await tx.$executeRaw`GRANT DELETE ON public.ai_interactions, public.api_rate_limits, public.import_validations,
        public.user_projects, public.user_sites, public.user_permission_grants, public.work_order_parts TO astrak_review_runtime`;
      await tx.$executeRaw`REVOKE UPDATE ON public.audit_events FROM astrak_review_runtime`;
      await tx.$executeRaw`REVOKE INSERT, UPDATE ON public._prisma_migrations FROM astrak_review_runtime`;
    });
  }
  const [result] = await db.$queryRaw<Array<{ canCreate: boolean; canModifyMigrations: boolean; canModifyAudit: boolean; canDeleteEquipment: boolean }>>`
    SELECT has_schema_privilege('astrak_review_runtime','public','CREATE') AS "canCreate",
      has_table_privilege('astrak_review_runtime','public._prisma_migrations','INSERT,UPDATE,DELETE') AS "canModifyMigrations",
      has_table_privilege('astrak_review_runtime','public.audit_events','UPDATE,DELETE') AS "canModifyAudit",
      has_table_privilege('astrak_review_runtime','public.equipment','DELETE') AS "canDeleteEquipment"`;
  console.log(result);
  if (Object.values(result).some(Boolean)) process.exitCode = 1;
} finally { await db.$disconnect(); }
