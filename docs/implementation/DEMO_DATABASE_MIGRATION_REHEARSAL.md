# Demo Database Migration Rehearsal

**Updated:** 2026-12-09  
**Status:** Historical scratch rehearsal completed before the separately authorized demo synchronization. See [the synchronization report](DEMO_DATABASE_SYNCHRONIZATION_REPORT.md) for current database status.

This document preserves evidence from the scratch-only rehearsal. Statements below that `astrak_demo` had not yet been migrated describe the state at that time; the subsequent authorized deployment is recorded separately.

## Scope and target

This rehearsal used only the restored scratch database `127.0.0.1:5433/astrak_demo_rehearsal_20261209_02`. PostgreSQL reported version 19.0 (`server_version_num=190000`). `DATABASE_URL` and `DIRECT_URL` were constructed in the same PowerShell process from the local `.env` connection settings, preserving their credentials and query parameters while changing only the database path. Both process values and the connected PostgreSQL identity were checked before migration execution. Prisma CLI output independently identified the scratch database. The persistent `backend/.env` was not changed.

No connection was made to `astrak_demo`, the regression database, Neon, or another remote environment. No frontend files were changed. The backup and scratch database remain available for inspection.

## Backup and restore

- Archive: `%LOCALAPPDATA%\Astrak\backups\astrak_demo_20261209_220438.dump`
- Verified SHA-256: `7FC07F4E74908CE045C60AD490F98CD4A346A6EAA4D3BAA01BC7E988E60DEA61` (matches the approved value).
- Size: 91,891 bytes.
- Scratch restore completed successfully with the archive filename passed explicitly to `pg_restore`; restoration used a single transaction and did not overwrite an existing database.

The pre-migration manifest at `%LOCALAPPDATA%\Astrak\backups\astrak_demo_pre_migration_manifest.json` was used for comparison. It contains sensitive data fingerprints and remains outside the repository.

## Restored data comparison

The restored database had the expected 27 public tables before migration and the expected 11 applied migration records. After migration it has 32 public tables: the original 27 plus `import_batches`, `import_rows`, `report_export_jobs`, `import_validations`, and `maintenance_schedules`.

All original business table counts and row fingerprints match the pre-migration manifest. `_prisma_migrations` is the expected exception: it grew from 11 to 14 records. The six active role accounts and their role/project/site assignment counts were preserved. All 318 original constraints, 78 original indexes, and 65 original database defaults remain present by table/object identity. The five new job, validation, and schedule tables contain zero rows. All constraints are validated. No sensitive account attributes or credential values are included here.

## Migration execution and verification

Before deployment, the three expected migrations were pending:

1. `20261209010000_phase9b_jobs`
2. `20261209020000_phase9c_import_validation`
3. `20261209030000_maintenance_schedules`

`npx prisma migrate deploy` completed on the guarded scratch target. Prisma subsequently reported the schema up to date. Verification found 14 local migrations and 14 successfully applied database records; all 14 database checksums match the corresponding local `migration.sql` files. There are zero pending migrations, zero unsuccessful/rolled-back migration records, and zero unvalidated constraints.

The additions and their expected constraints, indexes, and foreign keys are present. Existing table row fingerprints are unchanged. The legacy equipment maintenance interval default remains 250 hours, and no maintenance schedule rows were backfilled. This preserves the existing summary fallback behavior while allowing explicit schedules to be added later.

Prisma schema validation, Prisma client generation, and `npm run build` all succeeded against the process configured for the scratch target. A read-only Prisma schema diff was generated and inspected; **none of its SQL was executed**.

## Schema drift classification

The earlier preflight identified 22 unrelated differences between the live schema and the Prisma datamodel: nine foreign-key differences, one index difference, three `updated_at` defaults, and nine index naming differences. The post-migration diff was also reviewed. It contains further changes associated with the newly added job tables, so the raw post-migration diff is not a 22-operation list.

- **SQL-managed constraints:** The nine pre-existing foreign-key differences on allocations and notification tables remain present. The three new job-table foreign keys also exist. The diff proposes dropping/replacing some constraints because the database migration SQL and Prisma relation actions/representation differ. Catalog checks confirmed all original constraints remain present and validated. Do not apply the generated drops.
- **Harmless naming/representation differences:** Prisma proposes 12 index renames. The 78 pre-existing indexes remain present by table and index name. The movement partial unique index is present; the text-only comparison differed because PostgreSQL rendered its predicate differently. Index names do not affect application lookup semantics.
- **SQL-managed extra index:** The existing `hour_readings_supersedes_reading_id_idx` remains present although the Prisma datamodel diff proposes dropping it. It supports correction-chain lookups and should be retained; do not execute the generated drop.
- **Retained database defaults:** The three pre-existing `updated_at` defaults on `ai_settings`, `equipment_categories`, and `movements` remain present. Prisma's diff proposes removing them because `@updatedAt` is represented in the datamodel. Preserve these SQL/database defaults; do not apply that generated change.
- **Job index representation:** The diff proposes replacing the migration-created import/report owner indexes with datamodel-named indexes. The existing indexes remain in place; do not execute those drops or creates as generated drift SQL.
- **Compatibility defect:** No migration execution, schema validation, client generation, build, or readiness defect was observed.
- **Unresolved for actual synchronization:** The repository datamodel and migration SQL still produce destructive drift proposals for retained foreign keys/defaults and index substitutions. The actual demo procedure must continue to use only the three reviewed migrations, not `migrate diff` SQL or `db push`. The disposition should be included in the migration operator's change record.

## Authentication investigation

The previous six HTTP 401 results were a verification-helper parsing error, not stale demo credentials. Its parser trimmed the Markdown line before removing the inline-code delimiter, leaving a leading space in the password passed to login. A delimiter-aware parse followed by trimming produced the documented value; no credential value or hash is recorded here.

The demo-only credential source, `docs/demo-credentials.local.md`, lists the six demo roles and emails and their shared synthetic credential. Using the existing `argon2.verify` implementation against the scratch database confirmed that this documented value matches all six stored Argon2id hashes. Each corresponding account exists, is `ACTIVE`, has `authMode=LOCAL`, and has the expected role. No password hash was changed.

`loginSchema` accepts an email and non-empty password; login normalizes email by trimming and lowercasing before lookup, verifies with Argon2, and then requires an active local account. `AUTH_MODE` and `CORPORATE_AUTH_ENABLED` are absent from the local `.env` and process overrides; application defaults are `LOCAL` and `false`. Corporate SSO remains deferred. `ASTRAK_SEED_PASSWORD` is present in the ignored `.env`, but `SECURITY-OPERATIONS.md` identifies it as a development seed input, and there is no evidence that it is the approved demo credential. It was not used. The seed script upserts each local synthetic account's password hash from that variable, so it was not run; reseeding would change credentials and exceed this rehearsal's scope.

All six logins and all six `/api/v1/auth/session` requests returned HTTP 200. Session permissions and project/site scope matched the login response for each role:

| Role | Effective permissions | Projects | Sites |
| --- | ---: | ---: | ---: |
| ADMINISTRATOR | 48 | 1 | 0 |
| PROJECT_DIRECTOR | 32 | 1 | 0 |
| PROJECT_MANAGER | 24 | 1 | 0 |
| SITE_SUPERVISOR | 17 | 1 | 1 |
| MAINTENANCE_ENGINEER | 25 | 1 | 1 |
| MANAGEMENT | 13 | 1 | 0 |

Successful authentication updated `lastLoginAt` and created session records in the scratch database, as the normal login contract specifies. These authentication-side effects are scratch-only; the earlier business-data preservation comparison was completed before API logins. No business records were inserted to populate empty responses.

## Authenticated API compatibility checks

The isolated backend ran on port 4017 with both database URLs and the live PostgreSQL identity verified as the scratch target in the same process. Notification workers, notification scheduling, and AI were disabled. `/api/v1/health/live` returned `ok`; `/api/v1/health/ready` returned `ready`. Read-only HTTP checks used role-authorized sessions and checked the response envelope (`data`/`meta`) where applicable.

The 23 distinct endpoint checks matched their documented behavior:

- HTTP 200: dashboard; projects; sites; equipment inventory; equipment categories; equipment timeline; maintenance schedule summary; equipment maintenance list; requirements; allocations; movements; work orders; notifications; equipment inventory report preview; utilization; idle; demand; AI provider status; audit history.
- HTTP 422 `HISTORICAL_AVAILABILITY_UNAVAILABLE`: historical availability, as documented because the current projection cannot reconstruct historical equipment status.
- HTTP 404 `NOT_FOUND`: validly formatted but nonexistent import-job and report-export-job IDs. The scratch database contains no such jobs; no jobs were created merely to populate these responses.
- HTTP 503 `AI_PROVIDERS_UNAVAILABLE`: AI maintenance-risk assessment while no AI providers are configured. The endpoint's OpenAPI contract declares 503 when providers are unavailable.

Role-scoped reads also passed for Director allocations/requirements, Manager requirements/movements, Supervisor equipment/sites, Maintenance Engineer maintenance overview/work orders, and Management notifications/reports/analytics. Empty lists were returned for categories, requirements, allocations, movements, work orders, notifications, timeline, and audit history where the scratch copy contains no corresponding records. The utilization response reports a null denominator and `SERVICEABLE_SCHEDULE_NOT_RECORDED`; the AI provider-status response is HTTP 200 with an empty provider list while AI is disabled. These are the documented unavailable states, not remote dependency failures.

Prisma validation, client generation, backend build, migration checksums, and data-preservation evidence remain as recorded above. Historical job status interfaces were verified for unknown IDs only; actual worker completion remains covered by the previously accepted worker regression evidence. Corporate SSO and external AI providers remain unavailable/deferred.

The frontend remains configured for the real backend (`VITE_USE_MOCK=false`, API base `/api/v1`, local Vite proxy to port 4000); no frontend source or configuration was changed.

## Recovery procedure

1. Keep the verified dump and checksum together; re-check SHA-256 before any restore.
2. Stop writers before a recovery operation. Create a new uniquely named recovery database; never restore over a populated database.
3. Restore the dump with an explicit archive path, `--no-owner`, `--no-acl`, `--exit-on-error`, and `--single-transaction`. Verify the connected database identity and compare table counts/fingerprints with the private pre-migration manifest.
4. For an actual-demo recovery, first restore and validate into a separate recovery database. Any application connection switch or replacement of the demo database requires its own authorization and a separately reviewed cutover procedure.

## Readiness verdict

At the time this scratch rehearsal concluded, the scratch migration and authenticated API rehearsal had passed and the actual demo migration awaited separate approval. That approval was later granted, and the three reviewed migrations were applied successfully to `astrak_demo`. See [the synchronization report](DEMO_DATABASE_SYNCHRONIZATION_REPORT.md) for the current checksum, preservation, backend, and frontend acceptance results. The retained SQL-managed constraints, indexes, and defaults must remain unchanged; generated Prisma drift SQL and `db push` were not used.
