import { spawnSync, spawn } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = dirname(fileURLToPath(import.meta.url));
const backendDir = resolve(__dirname, '..');

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run PostgreSQL integration tests with NODE_ENV=production.');
  process.exit(1);
}

const approvedDatabase = 'astrak_phase7b_regression_test';
const resumeRegression = process.argv.includes('--resume-six-migration-transition');
const fullSuiteOnly = process.argv.includes('--full-suite-only');
const analyticsOnly = process.argv.includes('--analytics-only');
const phase9ImportsOnly = process.argv.includes('--phase9-imports-only');
const phase9LifecycleOnly = process.argv.includes('--phase9-lifecycle-only');
const phase9WorkerProcessOnly = process.argv.includes('--phase9-worker-process-only');
const phase9ApiBGapsOnly = process.argv.includes('--phase9-api-b-gaps-only');
const scheduleOnly = process.argv.includes('--schedule-only');
const applyScheduleMigrationOnly = process.argv.includes('--apply-schedule-migration-only');
const verifyHistoryOnly = process.argv.includes('--verify-history-only');
const applyPhase9bMigrationOnly = process.argv.includes('--apply-phase9b-migration-only');
const applyPhase9cMigrationOnly = process.argv.includes('--apply-phase9c-migration-only');
const postgresCountOnly = process.argv.includes('--postgres-count-only');
const applyPhase8MigrationOnly = process.argv.includes('--apply-phase8-migration-only');
const applyPhase9MigrationOnly = process.argv.includes('--apply-phase9-migration-only');
const databaseUrl = process.env.ASTRAK_TEST_DATABASE_URL || process.env.PHASE7B_LOCAL_DATABASE_URL;
if (!databaseUrl) {
  console.error(`Set ASTRAK_TEST_DATABASE_URL from a local secret source for the single approved database ${approvedDatabase}.`);
  process.exit(1);
}
const parsed = new URL(databaseUrl);
const loopbackHosts = new Set(['127.0.0.1']);
const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));

if (!loopbackHosts.has(parsed.hostname.toLowerCase())) {
  console.error(`Refusing non-loopback integration database host: ${parsed.hostname}`);
  process.exit(1);
}
if (parsed.port !== '5433' || dbName !== approvedDatabase) {
  console.error(`Refusing integration database; only 127.0.0.1:5433/${approvedDatabase} is approved.`);
  process.exit(1);
}

const populatedTargetMode = process.argv.includes('--status-only') || fullSuiteOnly || analyticsOnly || phase9ImportsOnly || phase9LifecycleOnly || phase9WorkerProcessOnly || phase9ApiBGapsOnly || scheduleOnly || verifyHistoryOnly || postgresCountOnly || applyScheduleMigrationOnly || applyPhase8MigrationOnly || applyPhase9MigrationOnly || applyPhase9bMigrationOnly || applyPhase9cMigrationOnly;
if (!populatedTargetMode) {
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.search = '';
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  try {
    const adminIdentity = await admin.$queryRaw`SELECT current_database() AS db, current_setting('server_version_num')::int AS version, host(inet_server_addr()) AS address, inet_server_port() AS port`;
    const adminRow = adminIdentity[0];
    if (!adminRow || adminRow.db !== 'postgres' || Math.floor(adminRow.version / 10000) !== 19 || adminRow.address !== '127.0.0.1' || adminRow.port !== 5433) {
      throw new Error('Refusing database provisioning: PostgreSQL 19 loopback administrative identity did not match.');
    }
    const found = await admin.$queryRaw`SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=${approvedDatabase}) AS present`;
    if (!found[0]?.present && resumeRegression) throw new Error('The guarded follow-up mode requires the existing approved database.');
    if (!found[0]?.present) await admin.$executeRawUnsafe(`CREATE DATABASE ${approvedDatabase}`);
  } catch (error) {
    console.error(error instanceof Error && error.message.includes('PostgreSQL 19 loopback') ? error.message : 'Local database provisioning or identity verification failed.');
    process.exitCode = 1;
  } finally {
    await admin.$disconnect();
  }
  if (process.exitCode) process.exit(1);
}

const guard = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
try {
  const identity = await guard.$queryRaw`SELECT current_database() AS db, current_setting('server_version_num')::int AS version, host(inet_server_addr()) AS address, inet_server_port() AS port`;
  const row = identity[0];
  if (!row || row.db !== approvedDatabase || Math.floor(row.version / 10000) !== 19 || row.address !== '127.0.0.1' || row.port !== 5433) throw new Error('Refusing database write: target identity did not match the approved PostgreSQL 19 database.');
  const tables = await guard.$queryRaw`SELECT count(*)::int AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','p','v','m','f')`;
  if (!populatedTargetMode && !resumeRegression && tables[0]?.count !== 0) throw new Error('Regression target is already populated; refusing to migrate or reset it.');
  if (resumeRegression) {
    const history = await guard.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
    const expected = ['20261011000000_init','20261012000000_maintenance_work_orders','20261121000000_allocations','20261121010000_notifications_outbox','20261121020000_requirements','20261206000000_equipment_extended_fields'];
    if (JSON.stringify(history.map((x) => x.migration_name)) !== JSON.stringify(expected)) throw new Error('Resume guard expected exactly the original six successfully applied migrations.');
    const fixture = await guard.$queryRaw`SELECT count(*)::int AS count FROM users WHERE email LIKE 'lock-%@example.test'`;
    if (fixture[0]?.count !== 1) throw new Error('Resume guard requires exactly one retained synthetic lock fixture.');
  }
  if (fullSuiteOnly || postgresCountOnly || phase9ImportsOnly || phase9LifecycleOnly || phase9WorkerProcessOnly || phase9ApiBGapsOnly) {
    const history = await guard.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
    const expected = ['20261011000000_init','20261012000000_maintenance_work_orders','20261121000000_allocations','20261121010000_notifications_outbox','20261121020000_requirements','20261206000000_equipment_extended_fields','20261207000000_phase4_operating_hours_breakdowns','20261207010000_phase5_invitations','20261207020000_corporate_identity','20261208000000_ai_orchestration','20261209000000_phase9_mvp_completion','20261209010000_phase9b_jobs','20261209020000_phase9c_import_validation','20261209030000_maintenance_schedules'];
    if (fullSuiteOnly) expected.push('20261210000000_hosted_rate_limits');
    if (JSON.stringify(history.map((x) => x.migration_name)) !== JSON.stringify(expected)) throw new Error(`Regression guard requires exactly ${expected.length} successfully applied migrations.`);
    const seeded = await guard.$queryRaw`SELECT count(*)::int AS count FROM users WHERE email='admin@example.test'`;
    if (seeded[0]?.count !== 1) throw new Error('Full-suite guard requires the synthetic integration seed.');
  }
} finally {
  await guard.$disconnect();
}

const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: databaseUrl,
  DIRECT_URL: databaseUrl,
  ASTRAK_DB_INTEGRATION: 'true',
  ...(process.env.ASTRAK_SEED_PASSWORD ? { ASTRAK_SEED_PASSWORD: process.env.ASTRAK_SEED_PASSWORD } : {}),
};

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: backendDir, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runAsync(cmd, args, childEnv) {
  return new Promise((resolvePromise) => {
    const child = spawn(cmd, args, { cwd: backendDir, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk.toString()).slice(-4000); });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-4000); });
    const timer = setTimeout(() => child.kill(), 30_000);
    child.once('error', () => { clearTimeout(timer); resolvePromise({ code: 1, stdout, stderr: 'Migration process could not start.' }); });
    child.once('close', (code) => { clearTimeout(timer); resolvePromise({ code: code ?? 1, stdout, stderr }); });
  });
}

const assertTargetIdentity = async (client) => {
  const rows = await client.$queryRaw`SELECT current_database() AS db, current_setting('server_version_num')::int AS version, host(inet_server_addr()) AS address, inet_server_port() AS port`;
  const row = rows[0];
  if (!row || row.db !== approvedDatabase || Math.floor(row.version / 10000) !== 19 || row.address !== '127.0.0.1' || row.port !== 5433) throw new Error('Refusing regression write: exact PostgreSQL 19 target check failed.');
};

const phase8Migration = '20261208000000_ai_orchestration';
const priorMigrations = [
  '20261011000000_init','20261012000000_maintenance_work_orders','20261121000000_allocations',
  '20261121010000_notifications_outbox','20261121020000_requirements','20261206000000_equipment_extended_fields',
  '20261207000000_phase4_operating_hours_breakdowns','20261207010000_phase5_invitations','20261207020000_corporate_identity',
];
const expectedTenMigrations = [...priorMigrations, phase8Migration];
const phase9Migration = '20261209000000_phase9_mvp_completion';
const expectedElevenMigrations = [...expectedTenMigrations, phase9Migration];
const phase9bMigration = '20261209010000_phase9b_jobs';
const expectedTwelveMigrations = [...expectedElevenMigrations, phase9bMigration];
const expectedThirteenMigrations = [...expectedTwelveMigrations, '20261209020000_phase9c_import_validation'];
const expectedFourteenMigrations = [...expectedThirteenMigrations, '20261209030000_maintenance_schedules'];
const expectedFifteenMigrations = [...expectedFourteenMigrations, '20261210000000_hosted_rate_limits'];
const preservationTables = ['users','external_identities','invitations','user_projects','user_sites','user_permission_grants','projects','sites','equipment','sessions','hour_readings','work_orders','work_order_tasks','work_order_parts','requirements','allocations','notification_outbox','notifications','meter_events','breakdowns','audit_events'];

function assertMigrationFiles(names) {
  const localNames = readdirSync(join(backendDir, 'prisma', 'migrations'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  if (JSON.stringify(localNames) !== JSON.stringify([...names].sort())) throw new Error('Migration guard requires exactly the approved local migration inventory.');
}

async function assertMigrationHistory(client, expectedNames) {
  const rows = await client.$queryRaw`SELECT migration_name, checksum FROM _prisma_migrations WHERE rolled_back_at IS NULL ORDER BY migration_name`;
  if (JSON.stringify(rows.map((row) => row.migration_name)) !== JSON.stringify([...expectedNames].sort())) throw new Error('Migration guard found an unexpected migration history.');
  for (const row of rows) {
    const sqlPath = join(backendDir, 'prisma', 'migrations', row.migration_name, 'migration.sql');
    const checksum = createHash('sha256').update(readFileSync(sqlPath)).digest('hex');
    if (checksum !== row.checksum) throw new Error(`Migration checksum mismatch for ${row.migration_name}.`);
  }
  return rows;
}

async function snapshotPreservedCounts(client) {
  const counts = {};
  for (const table of preservationTables) {
    const rows = await client.$queryRawUnsafe(`SELECT count(*)::bigint AS count FROM "${table}"`);
    counts[table] = String(rows[0].count);
  }
  return counts;
}

async function applyOnlyPhase8Migration() {
  assertMigrationFiles(expectedTenMigrations);
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let beforeCounts;
  try {
    await assertTargetIdentity(db);
    await assertMigrationHistory(db, priorMigrations);
    const tables = await db.$queryRaw`SELECT to_regclass('public.ai_interactions')::text AS interactions, to_regclass('public.ai_settings')::text AS settings`;
    if (tables[0]?.interactions !== null || tables[0]?.settings !== null) throw new Error('AI tables already exist before the only pending Phase 8 migration.');
    beforeCounts = await snapshotPreservedCounts(db);
  } finally { await db.$disconnect(); }

  const immediatelyBefore = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await assertTargetIdentity(immediatelyBefore);
    await assertMigrationHistory(immediatelyBefore, priorMigrations);
  } finally { await immediatelyBefore.$disconnect(); }
  run('npx', ['prisma', 'migrate', 'deploy']);

  const verify = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await assertTargetIdentity(verify);
    await assertMigrationHistory(verify, expectedTenMigrations);
    const afterCounts = await snapshotPreservedCounts(verify);
    if (JSON.stringify(beforeCounts) !== JSON.stringify(afterCounts)) throw new Error('Existing synthetic record counts changed during the additive migration.');
    const settings = await verify.$queryRaw`SELECT count(*)::int AS count FROM ai_settings WHERE id='default' AND enabled=false`;
    const interactionCount = await verify.$queryRaw`SELECT count(*)::int AS count FROM ai_interactions`;
    if (settings[0]?.count !== 1 || interactionCount[0]?.count !== 0) throw new Error('Phase 8 migration defaults or empty interaction history did not verify.');
    console.log(`Applied and verified ${phase8Migration} on the exact synthetic regression database. Existing table row counts are unchanged.`);
  } finally { await verify.$disconnect(); }
}

async function applyOnlyPhase9Migration() {
  assertMigrationFiles(expectedElevenMigrations);
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let beforeCounts;
  try {
    await assertTargetIdentity(db);
    await assertMigrationHistory(db, expectedTenMigrations);
    const orphanCategories = await db.$queryRaw`SELECT count(*)::int AS count FROM requirements WHERE category_id IS NOT NULL`;
    if (orphanCategories[0]?.count !== 0) throw new Error('Category migration requires an explicit review of retained category references.');
    const existing = await db.$queryRaw`SELECT to_regclass('public.equipment_categories')::text AS categories, to_regclass('public.movements')::text AS movements, to_regclass('public.attachments')::text AS attachments`;
    if (Object.values(existing[0]).some((value) => value !== null)) throw new Error('Phase 9 tables already exist before the pending migration.');
    beforeCounts = await snapshotPreservedCounts(db);
  } finally { await db.$disconnect(); }

  const immediate = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(immediate); await assertMigrationHistory(immediate, expectedTenMigrations); }
  finally { await immediate.$disconnect(); }
  run('npx', ['prisma', 'migrate', 'deploy']);

  const verify = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await assertTargetIdentity(verify);
    await assertMigrationHistory(verify, expectedElevenMigrations);
    const afterCounts = await snapshotPreservedCounts(verify);
    if (JSON.stringify(beforeCounts) !== JSON.stringify(afterCounts)) throw new Error('Existing synthetic row counts changed during the additive migration.');
    const newTables = await verify.$queryRaw`SELECT to_regclass('public.equipment_categories')::text AS categories, to_regclass('public.movements')::text AS movements, to_regclass('public.attachments')::text AS attachments`;
    if (Object.values(newTables[0]).some((value) => value === null)) throw new Error('A required Phase 9 table is missing.');
    console.log(`Applied and verified ${phase9Migration} on the exact synthetic regression database; eleven checksums and prior table row counts match.`);
  } finally { await verify.$disconnect(); }
}

async function applyOnlyPhase9bMigration() {
  assertMigrationFiles(expectedTwelveMigrations);
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let before;
  try {
    await assertTargetIdentity(db);
    await assertMigrationHistory(db, expectedElevenMigrations);
    const tables = await db.$queryRaw`SELECT to_regclass('public.import_batches')::text AS batches, to_regclass('public.import_rows')::text AS rows, to_regclass('public.report_export_jobs')::text AS jobs`;
    if (Object.values(tables[0]).some(value => value !== null)) throw new Error('Phase 9B job tables already exist.');
    before = await snapshotPreservedCounts(db);
  } finally { await db.$disconnect(); }
  run('npx', ['prisma', 'migrate', 'deploy']);
  const verify = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await assertTargetIdentity(verify);
    await assertMigrationHistory(verify, expectedTwelveMigrations);
    if (JSON.stringify(before) !== JSON.stringify(await snapshotPreservedCounts(verify))) throw new Error('Prior row counts changed during Phase 9B migration.');
    const tables = await verify.$queryRaw`SELECT to_regclass('public.import_batches')::text AS batches, to_regclass('public.import_rows')::text AS rows, to_regclass('public.report_export_jobs')::text AS jobs`;
    if (Object.values(tables[0]).some(value => value === null)) throw new Error('Phase 9B job table is missing.');
    console.log('Applied Phase 9B additive jobs migration; twelve checksums and prior row counts verified.');
  } finally { await verify.$disconnect(); }
}

async function rehearseContention() {
  const workspace = mkdtempSync(join(tmpdir(), 'astrak-phase7b-regression-'));
  const migrations = join(workspace, 'migrations');
  mkdirSync(migrations);
  writeFileSync(join(workspace, 'schema.prisma'), readFileSync(join(backendDir, 'prisma', 'schema.prisma')));
  cpSync(join(backendDir, 'prisma', 'migrations', 'migration_lock.toml'), join(migrations, 'migration_lock.toml'));
  const names = readdirSync(join(backendDir, 'prisma', 'migrations'), { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort();
  const schema = join(workspace, 'schema.prisma');
  for (const name of names.slice(0, 6)) cpSync(join(backendDir, 'prisma', 'migrations', name), join(migrations, name), { recursive: true });
  const checked = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(checked); } finally { await checked.$disconnect(); }
  let fixtureId;
  const fixture = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    if (resumeRegression) {
      fixtureId = (await fixture.$queryRaw`SELECT id FROM users WHERE email LIKE 'lock-%@example.test'`)[0]?.id;
    } else {
      run('npx', ['prisma', 'migrate', 'deploy', '--schema', schema]);
      fixtureId = randomUUID();
      await assertTargetIdentity(fixture);
      await fixture.$executeRaw`INSERT INTO users(id,full_name,email,password_hash,role,status,updated_at) VALUES(${fixtureId}::uuid,'Synthetic migration lock fixture',${`lock-${fixtureId}@example.test`},'synthetic-only','ADMINISTRATOR','ACTIVE',now())`;
    }
  } finally { await fixture.$disconnect(); }

  for (const name of names.slice(6)) cpSync(join(backendDir, 'prisma', 'migrations', name), join(migrations, name), { recursive: true });

  const blocker = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const monitor = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let releaseLock;
  const release = new Promise((resolveRelease) => { releaseLock = resolveRelease; });
  let acquiredLock;
  const acquired = new Promise((resolveAcquired) => { acquiredLock = resolveAcquired; });
  const holding = blocker.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE users IN ACCESS EXCLUSIVE MODE`;
    acquiredLock();
    await release;
  }, { maxWait: 2_000, timeout: 30_000 });
  await acquired;
  const timeoutClient = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let timeoutHandled = false;
  try {
    await timeoutClient.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '150ms'`;
      await tx.$executeRaw`LOCK TABLE users IN ACCESS EXCLUSIVE MODE`;
    }, { maxWait: 1_000, timeout: 1_000 });
  } catch { timeoutHandled = true; }
  finally { await timeoutClient.$disconnect(); }
  const startedAt = Date.now();
  const migrationEnv = { ...env, PGAPPNAME: 'phase7b_migration_contention', PGOPTIONS: '-c lock_timeout=1500 -c statement_timeout=20000' };
  let migrationDone = false;
  let migrationResult = { code: 1, stdout: '', stderr: '' };
  const migrationPromise = runAsync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', schema], migrationEnv).then((result) => { migrationDone = true; migrationResult = result; return result; });
  let migrationWaitObserved = false;
  const waitDeadline = Date.now() + 15_000;
  while (Date.now() < waitDeadline && !migrationDone) {
    const waiting = await monitor.$queryRaw`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`;
    if (waiting[0]?.count > 0) { migrationWaitObserved = true; break; }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }
  const readClient = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const writeClient = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const readStart = Date.now();
  const concurrentRead = readClient.$queryRaw`SELECT count(*) FROM users`;
  const writeStart = Date.now();
  const concurrentWrite = writeClient.$executeRaw`UPDATE users SET full_name=full_name WHERE id=${fixtureId}::uuid`;
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 300));
  releaseLock();
  const migrationResultFinal = await migrationPromise;
  const migrationExit = migrationResultFinal.code;
  const migrationElapsedMs = Date.now() - startedAt;
  await holding;
  let concurrentReadWaitMs = null; let concurrentWriteWaitMs = null;
  try { await concurrentRead; concurrentReadWaitMs = Date.now() - readStart; } finally { await readClient.$disconnect(); }
  try { await concurrentWrite; concurrentWriteWaitMs = Date.now() - writeStart; } finally { await writeClient.$disconnect(); }

  if (!timeoutHandled || !migrationWaitObserved || migrationExit !== 0) {
    // Retain the synthetic target and let the full migration runner report its precise state.
    const detail = migrationResultFinal.stderr.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, '[redacted connection]').slice(-600);
    throw new Error(`Controlled migration contention failed (timeoutProbe=${timeoutHandled}, waitObserved=${migrationWaitObserved}, migrationExit=${migrationExit}): ${detail}`);
  }
  const statusClient = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(statusClient); } finally { await statusClient.$disconnect(); }
  const pendingMigrationMs = migrationElapsedMs;
  writeFileSync(join(backendDir, '..', 'docs', 'implementation', 'PHASE_7B_CONTENTION_EVIDENCE.json'), JSON.stringify({
    target: `127.0.0.1:5433/${approvedDatabase}`, syntheticOnly: true, lockAcquisition: 'ACCESS EXCLUSIVE lock on the synthetic users table; original pending migrations applied unchanged.',
    timeoutBehavior: '150ms ACCESS EXCLUSIVE lock probe failed while a synthetic row lock was held; transaction rolled back and migrations continued unchanged.',
    migrationWaitObserved, migrationExitCode: migrationExit, migrationElapsedMs, pendingMigrationMs,
    concurrentReadWaitMs, concurrentWriteWaitMs, lockTimeoutMs: 1500,
    limitations: ['Single local PostgreSQL 19 instance and one synthetic row.', 'No production data, provider topology, multi-replica load or guaranteed deployment window represented.'],
  }, null, 2));
  await monitor.$disconnect(); await blocker.$disconnect();
}

console.log(`Running PostgreSQL integration suite against ${parsed.hostname}:${parsed.port || '5432'}/${dbName}`);
if (process.argv.includes('--status-only')) {
  run('npx', ['prisma', 'migrate', 'status']);
  process.exit(0);
}
if (verifyHistoryOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); console.log('Verified PostgreSQL identity and all fourteen migration checksums.'); }
  finally { await check.$disconnect(); }
  process.exit(0);
}
if (applyScheduleMigrationOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let before;
  try { await assertTargetIdentity(db); await assertMigrationHistory(db, expectedThirteenMigrations); before = await snapshotPreservedCounts(db); const t = await db.$queryRaw`SELECT to_regclass('public.maintenance_schedules')::text AS name`; if (t[0].name !== null) throw new Error('Schedule table already exists.'); }
  finally { await db.$disconnect(); }
  run('npx', ['prisma', 'migrate', 'deploy']);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); if (JSON.stringify(before) !== JSON.stringify(await snapshotPreservedCounts(check))) throw new Error('Preserved row counts changed.'); console.log('Applied schedule migration; fourteen checksums and preserved row counts verified.'); }
  finally { await check.$disconnect(); }
  process.exit(0);
}
if (analyticsOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism', 'test/phase9-analytics.integration.test.ts']);
  process.exit(0);
}
if (phase9ImportsOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism', 'test/phase9-imports.integration.test.ts']);
  process.exit(0);
}
if (phase9LifecycleOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism', 'test/phase9-complete-equipment-lifecycle.integration.test.ts']);
  process.exit(0);
}
if (phase9WorkerProcessOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism', 'test/phase9-imports.integration.test.ts', 'test/phase9-report-jobs.integration.test.ts']);
  process.exit(0);
}
if (phase9ApiBGapsOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism', 'test/phase9-api-b-gaps.integration.test.ts', 'test/phase9-imports.integration.test.ts']);
  process.exit(0);
}
if (scheduleOnly) {
  assertMigrationFiles(expectedFourteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFourteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism', 'test/phase9-maintenance-schedule.integration.test.ts', 'test/phase6-maintenance.integration.test.ts', 'test/schema-readiness.test.ts', 'test/database.integration.test.ts', 'test/phase6-outbox.integration.test.ts', 'test/phase5-allocation-lifecycle.integration.test.ts', 'test/phase9-reports.integration.test.ts']);
  process.exit(0);
}
if (applyPhase9cMigrationOnly) {
  assertMigrationFiles(expectedThirteenMigrations);
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  let before;
  try { await assertTargetIdentity(db); await assertMigrationHistory(db, expectedTwelveMigrations); before = await snapshotPreservedCounts(db); const t = await db.$queryRaw`SELECT to_regclass('public.import_validations')::text AS name`; if (t[0].name !== null) throw new Error('Validation table already exists.'); }
  finally { await db.$disconnect(); }
  run('npx', ['prisma', 'migrate', 'deploy']);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedThirteenMigrations); if (JSON.stringify(before) !== JSON.stringify(await snapshotPreservedCounts(check))) throw new Error('Preserved row counts changed.'); console.log('Applied Phase 9C migration; thirteen checksums and preserved row counts verified.'); }
  finally { await check.$disconnect(); }
  process.exit(0);
}
if (applyPhase8MigrationOnly) {
  await applyOnlyPhase8Migration();
  process.exit(0);
}
if (applyPhase9MigrationOnly) {
  await applyOnlyPhase9Migration();
  process.exit(0);
}
if (applyPhase9bMigrationOnly) {
  await applyOnlyPhase9bMigration();
  process.exit(0);
}
if (fullSuiteOnly) {
  assertMigrationFiles(expectedFifteenMigrations);
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); await assertMigrationHistory(check, expectedFifteenMigrations); }
  finally { await check.$disconnect(); }
  run('npx', ['vitest', 'run', '--no-file-parallelism']);
  const verificationGroups = [
    ['OpenAPI behavioral contract', ['test/phase5-openapi.integration.test.ts']],
    ['AI API and PostgreSQL tools', ['test/phase8-ai.integration.test.ts']],
    ['Schema readiness', ['test/schema-readiness.test.ts']],
    ['Connection policy', ['test/connection-policy.test.ts']],
    ['Worker and scheduler adapters', ['test/phase6-worker.test.ts', 'test/dedicated-worker.test.ts', 'test/scheduler-adapter.test.ts', 'test/scheduler-router.test.ts']],
    ['Authenticated API smoke', ['test/database.integration.test.ts']],
  ];
  for (const [label, files] of verificationGroups) {
    const identityCheck = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    try { await assertTargetIdentity(identityCheck); } finally { await identityCheck.$disconnect(); }
    console.log(`\n${label}`);
    run('npx', ['vitest', 'run', '--no-file-parallelism', ...files]);
  }
  process.exit(0);
}
if (postgresCountOnly) {
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try { await assertTargetIdentity(check); } finally { await check.$disconnect(); }
  const integrationFiles = readdirSync(join(backendDir, 'test'), { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.integration.test.ts')).map((entry) => join('test', entry.name));
  const summaryFile = join(mkdtempSync(join(tmpdir(), 'astrak-pg-test-summary-')), 'results.json');
  run('npx', ['vitest', 'run', '--no-file-parallelism', '--reporter=json', `--outputFile=${summaryFile}`, ...integrationFiles]);
  const summary = JSON.parse(readFileSync(summaryFile, 'utf8'));
  const results = summary.testResults ?? [];
  const totals = results.reduce((out, suite) => {
    for (const assertion of suite.assertionResults ?? []) {
      if (assertion.status === 'passed') out.passed++;
      else if (assertion.status === 'failed') out.failed++;
      else if (assertion.status === 'pending' || assertion.status === 'skipped' || assertion.status === 'todo') out.skipped++;
    }
    return out;
  }, { passed: 0, failed: 0, skipped: 0 });
  writeFileSync(join(backendDir, '..', 'docs', 'implementation', 'PHASE_7B_POSTGRES_INTEGRATION_EVIDENCE.json'), JSON.stringify({ target: `127.0.0.1:5433/${approvedDatabase}`, syntheticOnly: true, files: results.length, ...totals, total: totals.passed + totals.failed + totals.skipped, migrationsApplied: 10 }, null, 2));
  process.exit(0);
}
await rehearseContention();
run('npx', ['prisma', 'migrate', 'status']);
// Verify the exact database again immediately before every write-capable child process.
for (const phase of ['seed', 'tests']) {
  const check = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const identity = await check.$queryRaw`SELECT current_database() AS db, current_setting('server_version_num')::int AS version, host(inet_server_addr()) AS address, inet_server_port() AS port`;
    const row = identity[0];
    if (!row || row.db !== approvedDatabase || Math.floor(row.version / 10000) !== 19 || row.address !== '127.0.0.1' || row.port !== 5433) throw new Error(`Refusing ${phase} writes: database identity mismatch.`);
  } finally { await check.$disconnect(); }
  if (phase === 'seed') run('npm', ['run', 'db:seed']);
}

const dbOnly = process.argv.includes('--db-only');
run('npx', dbOnly ? ['vitest', 'run', '--no-file-parallelism', 'test/database.integration.test.ts'] : ['vitest', 'run', '--no-file-parallelism']);
