import type {PrismaClient} from '@prisma/client';
export async function assertSchemaCompatible(db:PrismaClient){
 const migrations=await db.$queryRaw<Array<{migration_name:string}>>`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
 const required=['20261011000000_init','20261012000000_maintenance_work_orders','20261121000000_allocations','20261121010000_notifications_outbox','20261121020000_requirements','20261206000000_equipment_extended_fields','20261207000000_phase4_operating_hours_breakdowns','20261207010000_phase5_invitations','20261207020000_corporate_identity','20261208000000_ai_orchestration','20261209000000_phase9_mvp_completion','20261209010000_phase9b_jobs'];
 if(required.some(name=>!migrations.some(row=>row.migration_name===name)))throw new Error('Database schema is incompatible.');
 if(process.env.NODE_ENV==='production'){
  if(!migrations.some(row=>row.migration_name==='20261210000000_hosted_rate_limits'))throw new Error('Shared rate limiter schema is unavailable.');
  await db.$queryRaw`SELECT bucket,key_hash,hits,expires_at FROM api_rate_limits WHERE false`;
 }
 if(!migrations.some(row=>row.migration_name==='20261209020000_phase9c_import_validation'))throw new Error('Database schema is incompatible.');
 if(!migrations.some(row=>row.migration_name==='20261209030000_maintenance_schedules'))throw new Error('Database schema is incompatible.');
 // A read-only prepared query also detects falsely marked migrations/missing columns.
 await db.$queryRaw`SELECT u.auth_mode,u.password_hash,i.token_hash,x.issuer,h.supersedes_reading_id,m.kind,b.status,a.status AS ai_status,s.enabled AS ai_enabled FROM users u LEFT JOIN invitations i ON false LEFT JOIN external_identities x ON false LEFT JOIN hour_readings h ON false LEFT JOIN meter_events m ON false LEFT JOIN breakdowns b ON false LEFT JOIN ai_interactions a ON false LEFT JOIN ai_settings s ON false WHERE false`;
 await db.$queryRaw`SELECT e.category_id,c.code,m.status AS movement_status,t.scan_status FROM equipment e LEFT JOIN equipment_categories c ON false LEFT JOIN movements m ON false LEFT JOIN attachments t ON false WHERE false`;
 await db.$queryRaw`SELECT b.status,r.outcome,j.status AS export_status FROM import_batches b LEFT JOIN import_rows r ON false LEFT JOIN report_export_jobs j ON false WHERE false`;
 await db.$queryRaw`SELECT id,owner_id,payload,expires_at FROM import_validations WHERE false`;
 await db.$queryRaw`SELECT id,equipment_id,interval_hours,upcoming_hours,effective_from,configured_by_id FROM maintenance_schedules WHERE false`;
}
