import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Prisma } from '@prisma/client';
import { connectReview, migrationEvidence } from './review-target.js';
import { equipment } from './review-fixtures.js';
import { resolveMaintenanceSchedules } from '../src/maintenance/schedule.js';
import { calculateMaintenanceSummary } from '../src/readings/maintenance.js';

const targets: Record<string, string> = {
  _prisma_migrations: '15', ai_interactions: '30 provider-backed requests', ai_settings: '1', allocations: '45',
  api_rate_limits: 'Active request windows', attachments: '25', audit_events: '300', breakdowns: '15', equipment: '60',
  equipment_categories: '10', external_identities: 'Corporate identity only', hour_readings: '600 including 450 verified',
  import_batches: '5', import_rows: 'Source-driven', import_validations: 'Temporary', invitations: 'Outstanding invitations only',
  maintenance_schedules: '60', meter_events: 'Valid meter events', movements: '80', notification_outbox: '80', notifications: '80',
  projects: '6', report_export_jobs: '10', requirements: '30', sessions: 'Real logins only', sites: '12',
  user_permission_grants: 'Only intentional overrides', user_projects: 'Project role scopes', user_sites: 'Site role scopes',
  users: '20', work_order_parts: 'Work performed', work_order_tasks: '120', work_orders: '40',
};

const { db } = await connectReview('runtime');
try {
  const catalog = await db.$queryRaw<Array<{ name: string; required: string[]; primaryKey: string[]; constraints: string[]; indexes: string[] }>>`
    SELECT c.relname AS name,
      ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attnotnull ORDER BY a.attnum) AS required,
      ARRAY(SELECT a.attname::text FROM pg_constraint k JOIN unnest(k.conkey) WITH ORDINALITY key(col, position) ON true JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = key.col WHERE k.conrelid = c.oid AND k.contype = 'p' ORDER BY key.position) AS "primaryKey",
      ARRAY(SELECT pg_get_constraintdef(k.oid) FROM pg_constraint k WHERE k.conrelid = c.oid ORDER BY k.conname) AS constraints,
      ARRAY(SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i WHERE i.indrelid = c.oid ORDER BY i.indexrelid::regclass::text) AS indexes
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`;
  const migrations = await migrationEvidence(db);
  const enums = await db.$queryRaw<Array<{ name: string; values: string[] }>>`
    SELECT t.typname::text AS name, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS values FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname ORDER BY t.typname`;
  const foreignKeys = await db.$queryRaw<Array<{ name: string; source: string; target: string; from: string[]; to: string[] }>>`
    SELECT k.conname::text AS name, src.relname::text AS source, dst.relname::text AS target,
      ARRAY(SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY kk(col,i) JOIN pg_attribute a ON a.attrelid = src.oid AND a.attnum = kk.col ORDER BY i) AS "from",
      ARRAY(SELECT a.attname::text FROM unnest(k.confkey) WITH ORDINALITY kk(col,i) JOIN pg_attribute a ON a.attrelid = dst.oid AND a.attnum = kk.col ORDER BY i) AS "to"
    FROM pg_constraint k JOIN pg_class src ON src.oid = k.conrelid JOIN pg_class dst ON dst.oid = k.confrelid
    WHERE k.contype = 'f' AND src.relnamespace = 'public'::regnamespace AND dst.relnamespace = 'public'::regnamespace`;
  const quoted = (name: string) => {
    if (!/^[a-z_][a-z_0-9]*$/.test(name)) throw new Error('Unexpected review catalog identifier.');
    return Prisma.raw(`"${name}"`);
  };
  const counts = await db.$queryRaw<Array<{ name: string; total: number }>>(Prisma.join(catalog.map(table =>
    Prisma.sql`SELECT ${table.name} AS name, count(*)::int AS total FROM public.${quoted(table.name)}`), ' UNION ALL '));
  const orphanChecks = await db.$queryRaw<Array<{ name: string; total: number }>>(Prisma.join(foreignKeys.map(fk => {
    const nonnull = Prisma.join(fk.from.map(col => Prisma.sql`s.${quoted(col)} IS NOT NULL`), ' AND ');
    const equal = Prisma.join(fk.from.map((col, index) => Prisma.sql`s.${quoted(col)} = d.${quoted(fk.to[index])}`), ' AND ');
    return Prisma.sql`SELECT ${fk.name} AS name, count(*)::int AS total FROM public.${quoted(fk.source)} s WHERE ${nonnull} AND NOT EXISTS (SELECT 1 FROM public.${quoted(fk.target)} d WHERE ${equal})`;
  }), ' UNION ALL '));

  const checks = await db.$queryRaw<Array<{ name: string; violations: number }>>`
    SELECT 'Unvalidated constraints' AS name, count(*)::int AS violations FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND NOT convalidated
    UNION ALL SELECT 'Invalid indexes', count(*)::int FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid WHERE c.relnamespace='public'::regnamespace AND (NOT i.indisvalid OR NOT i.indisready)
    UNION ALL SELECT 'Duplicate case-insensitive emails', count(*)::int FROM (SELECT lower(email) FROM users GROUP BY lower(email) HAVING count(*) > 1) d
    UNION ALL SELECT 'Overlapping current reservations', count(*)::int FROM allocations a JOIN allocations b ON a.equipment_id=b.equipment_id AND a.id < b.id
      WHERE a.status IN ('APPROVED','SCHEDULED','DISPATCHED','DEPLOYED','RELEASE_REQUESTED') AND b.status IN ('APPROVED','SCHEDULED','DISPATCHED','DEPLOYED','RELEASE_REQUESTED')
        AND a.planned_deployment_date <= coalesce(b.expected_release_date,'infinity') AND b.planned_deployment_date <= coalesce(a.expected_release_date,'infinity')
    UNION ALL SELECT 'Reversed allocation, movement, or work-order dates', (SELECT count(*)::int FROM allocations WHERE expected_release_date < planned_deployment_date OR actual_release_date < planned_deployment_date)
      + (SELECT count(*)::int FROM movements WHERE received_at < dispatched_at OR dispatched_at < requested_at)
      + (SELECT count(*)::int FROM work_orders WHERE completed_at < started_at OR verified_at < completed_at)
    UNION ALL SELECT 'Future meter observations', count(*)::int FROM hour_readings WHERE read_at > CURRENT_TIMESTAMP
    UNION ALL SELECT 'Verified observations lacking an independent engineer', count(*)::int FROM hour_readings h JOIN users u ON u.id=h.verified_by_id
      WHERE h.status='VERIFIED' AND (h.submitted_by_id=h.verified_by_id OR u.role <> 'MAINTENANCE_ENGINEER')
    UNION ALL SELECT 'Invalid current equipment location', count(*)::int FROM equipment e LEFT JOIN projects p ON p.id=e.current_project_id LEFT JOIN sites s ON s.id=e.current_site_id
      WHERE (e.current_project_id IS NOT NULL AND p.id IS NULL) OR (e.current_site_id IS NOT NULL AND (s.id IS NULL OR s.project_id IS DISTINCT FROM p.id))
    UNION ALL SELECT 'Orphaned responsible-user array entry', count(*)::int FROM allocations a, unnest(a.responsible_user_ids) member(id) WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id=member.id)
    UNION ALL SELECT 'Site scope without a project scope', count(*)::int FROM user_sites us JOIN sites s ON s.id=us.site_id WHERE NOT EXISTS (SELECT 1 FROM user_projects up WHERE up.user_id=us.user_id AND up.project_id=s.project_id)
    UNION ALL SELECT 'Inconsistent qualifying maintenance baselines', count(*)::int FROM equipment WHERE last_maintenance_hours < 0 OR latest_verified_hours < last_maintenance_hours OR maintenance_interval_hours <= 0
    UNION ALL SELECT 'Completed import without completed source rows', count(*)::int FROM import_batches b WHERE b.status='COMPLETED' AND (b.completed_at IS NULL OR b.imported_rows <> (SELECT count(*) FROM import_rows r WHERE r.batch_id=b.id AND r.outcome='IMPORTED' AND r.target_id IS NOT NULL))
    UNION ALL SELECT 'Completed export without file metadata', count(*)::int FROM report_export_jobs WHERE status='COMPLETED' AND (storage_key IS NULL OR completed_at IS NULL OR size_bytes IS NULL OR size_bytes <= 0)
    UNION ALL SELECT 'Attachment with unresolved owner', count(*)::int FROM attachments a WHERE deleted_at IS NULL AND NOT (
      a.owner_type='EQUIPMENT' AND EXISTS(SELECT 1 FROM equipment e WHERE e.id=a.owner_id) OR
      a.owner_type='WORK_ORDER' AND EXISTS(SELECT 1 FROM work_orders w WHERE w.id=a.owner_id) OR
      a.owner_type='BREAKDOWN' AND EXISTS(SELECT 1 FROM breakdowns b WHERE b.id=a.owner_id) OR
      a.owner_type='REQUIREMENT' AND EXISTS(SELECT 1 FROM requirements r WHERE r.id=a.owner_id) OR
      a.owner_type='MOVEMENT' AND EXISTS(SELECT 1 FROM movements m WHERE m.id=a.owner_id))`;

  const assets = await db.equipment.findMany({ where: { id: { in: equipment.map(row => row.data.id) } } });
  const schedules = await resolveMaintenanceSchedules(db, assets);
  const maintenanceBands: Record<string, number> = {};
  for (const asset of assets) {
    const schedule = schedules.get(asset.id)!;
    const summary = calculateMaintenanceSummary({ lastMaintenanceHours: asset.lastMaintenanceHours === null ? null : Number(asset.lastMaintenanceHours),
      latestVerifiedHours: asset.latestVerifiedHours === null ? null : Number(asset.latestVerifiedHours),
      maintenanceIntervalHours: schedule.intervalHours, upcomingAtOrBelowHours: schedule.upcomingAtOrBelowHours });
    const band = summary.alertLevel ?? 'NO_BASELINE';
    maintenanceBands[band] = (maintenanceBands[band] ?? 0) + 1;
  }
  const verifiedReadings = await db.hourReading.count({ where: { status: 'VERIFIED' } });
  const baseline = await readFile('tmp/review-baseline-counts.json', 'utf8').then(value => JSON.parse(value) as Record<string, number>).catch(() => ({} as Record<string, number>));
  const tables = counts.map(row => ({ ...row, before: baseline[row.name] ?? null, netChange: row.name in baseline ? row.total - baseline[row.name] : null, target: targets[row.name] ?? 'Schema-driven' }));
  const evidence = { generatedAt: new Date().toISOString(), tables, catalog, migrations, enums, foreignKeys, orphanChecks, checks, maintenanceBands, verifiedReadings };
  await mkdir('tmp', { recursive: true });
  await writeFile('tmp/astrak-review-database-report.json', JSON.stringify(evidence, null, 2));
  console.table(tables);
  console.table(checks);
  console.log({ publicTables: tables.length, enums: enums.length, foreignKeys: foreignKeys.length, orphanCheckFailures: orphanChecks.filter(check => check.total).length, maintenanceBands, verifiedReadings });
  if (process.argv.includes('--strict') && (checks.some(check => check.violations) || orphanChecks.some(check => check.total) || migrations.some(row => !row.result.startsWith('verified')))) process.exitCode = 1;
} finally { await db.$disconnect(); }
