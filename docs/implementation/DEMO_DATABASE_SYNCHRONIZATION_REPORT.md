# Demo Database Synchronization Report

**Date:** 9 December 2026  
**Verdict:** **Synchronized and accepted** for the authorized local demo environment.

## Target and authorization

The explicit authorization covered only `127.0.0.1:5433/astrak_demo` and these migrations:

- `20261209010000_phase9b_jobs`
- `20261209020000_phase9c_import_validation`
- `20261209030000_maintenance_schedules`

The connected PostgreSQL identity was `astrak_demo` on `127.0.0.1:5433`, PostgreSQL 19.0. Both `DATABASE_URL` and `DIRECT_URL` were validated against that target in the PowerShell process used for each database operation. The persistent backend `.env` was not modified. No demo backend or worker process was running before deployment. No regression database, Neon, or remote environment was accessed.

## Backup and pre-deployment preservation

The preserved original backup `%LOCALAPPDATA%\Astrak\backups\astrak_demo_20261209_220438.dump` measured 91,891 bytes and matched SHA-256 `7FC07F4E74908CE045C60AD490F98CD4A346A6EAA4D3BAA01BC7E988E60DEA61`. The pre-migration manifest comparison found no changed original table counts or row fingerprints, so a replacement backup was not necessary. The original backup and manifest remain intact.

Before deployment, the database had 27 public tables, 11 successful migrations, no failed migration records, and exactly the three authorized migrations pending. All 11 applied migration checksums matched local files. The three pending SQL files matched the checksums successfully applied in the prior scratch rehearsal.

## Migration results and integrity

`npx prisma migrate deploy` applied exactly the three authorized migrations and reported success. After deployment:

- 14 migrations are successfully applied; all 14 stored checksums match local migration files.
- There are zero pending or unsuccessful migrations.
- Public table count is 32: the original 27 plus `import_batches`, `import_rows`, `report_export_jobs`, `import_validations`, and `maintenance_schedules`.
- All original business table counts and fingerprints match the pre-migration manifest. `_prisma_migrations` grew from 11 to 14 rows as expected.
- All six active role accounts and the existing project/site assignments are preserved.
- All 318 original constraints, 78 original indexes, and 65 original defaults remain present. No constraint is unvalidated.
- The five new tables are empty; their constraints, foreign keys, and indexes are present.
- The equipment maintenance interval default remains 250 hours.

Catalog text for 31 check constraints renders with additional parentheses compared with the manifest. Every constraint remains present by identity, and its expression token sequence matches after parenthesis normalization. This is a catalog representation difference; no constraint was dropped or rewritten.

Retain the SQL-managed constraints, indexes, and defaults. Do not apply generated Prisma drift SQL or `prisma db push`.

## Backend build and authenticated acceptance

Prisma schema validation, client generation, and backend build passed. The backend is running on port 4000 with notification workers, notification scheduler, and AI workers disabled. Health and readiness returned HTTP 200 (`ok` and `ready`).

Using the documented demo credential with the corrected Markdown parser, all six accounts logged in successfully and all six `/auth/session` requests returned HTTP 200. Each session's effective permission set and project/site scope matched the login response:

| Role | Effective permissions | Projects | Sites |
| --- | ---: | ---: | ---: |
| ADMINISTRATOR | 48 | 1 | 0 |
| PROJECT_DIRECTOR | 32 | 1 | 0 |
| PROJECT_MANAGER | 24 | 1 | 0 |
| SITE_SUPERVISOR | 17 | 1 | 1 |
| MAINTENANCE_ENGINEER | 25 | 1 | 1 |
| MANAGEMENT | 13 | 1 | 0 |

The earlier HTTP 401s were caused by the prior helper trimming before removing Markdown delimiters, leaving a leading space in the password value. No password or hash was changed. Successful logins update `lastLoginAt` and create sessions; the preservation comparison was completed before those normal authentication side effects.

## API smoke results

The authenticated API checks used read-only requests and validated success/error envelopes. Of 23 distinct endpoint checks, 19 returned HTTP 200: dashboard, projects, sites, equipment, categories, timeline, maintenance schedule/summary, equipment maintenance list, requirements, allocations, movements, work orders, notifications, report preview, utilization, idle, demand, AI provider status, and audit history. Role-scoped reads for Director, Manager, Site Supervisor, Maintenance Engineer, and Management also returned HTTP 200.

The remaining four responses matched documented unavailable/not-found behavior:

- Historical availability: HTTP 422 `HISTORICAL_AVAILABILITY_UNAVAILABLE` because the current projection cannot reconstruct historical status.
- Unknown import job and report export job IDs: HTTP 404 `NOT_FOUND`. No job records existed, and no jobs were created for this check.
- AI maintenance-risk assessment: HTTP 503 `AI_PROVIDERS_UNAVAILABLE`; no provider was configured. Provider status itself returned HTTP 200 with an empty provider list.

Utilization returned HTTP 200 with a null denominator and `SERVICEABLE_SCHEDULE_NOT_RECORDED`. Empty response lists reflect the existing database state; no mock data or fabricated metrics were introduced. Corporate SSO remains deferred. Worker completion remains supported by the previously accepted regression evidence; live demo workers were intentionally disabled during this verification.

## Frontend connectivity

The existing frontend remains configured with `VITE_USE_MOCK=false`, `VITE_API_BASE_URL=/api/v1`, and a local Vite proxy to the backend on port 4000. It is running on port 5173. Through the frontend origin, the SPA returned HTTP 200; proxied live/readiness, login, session bootstrap, dashboard, equipment, and projects returned HTTP 200. The database-backed equipment and project responses each contained one record. No frontend source or configuration files were changed.

Both backend and frontend are left running as requested.

## Limitations and recovery

AI providers, corporate SSO, and historical availability remain unavailable as documented. Import/export job status was checked with validly formatted unknown IDs because no job records exist. The notification worker and scheduler remain disabled.

The verified original dump is retained. In a recovery event, stop writers, restore to a separate uniquely named database, verify its identity and compare it with the preserved manifest. Do not restore over the demo database automatically; any cutover/replacement requires separate authorization.

## Final verdict

The authorized local demo synchronization is complete and accepted. Only the three approved migrations were applied. Existing business records and SQL-managed schema objects were preserved, backend readiness and six-role authentication passed, and the real frontend reached the backend with mock mode disabled. No remote deployment, database reset/reseed, password modification, frontend source edit, commit, or push occurred. Phase 10 implementation has not started.
