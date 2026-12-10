# Vercel review import

This guide describes the review configuration. Production requests use a PostgreSQL-backed shared rate limiter. Private attachment storage and large asynchronous report storage are unavailable on Vercel, and import commits return an unavailable response there. Notification polling processes a bounded batch from the durable outbox; delivery depends on polling or a separately configured scheduler. No local function storage may be used as a substitute for durable private storage.

## Dashboard settings

- Repository: `Siddharthh44/Astrak` (private); review branch: `review/mvp`.
- Root directory: repository root (`.`). The root `vercel.json` defines two Vercel Services; leave global install, build, and output overrides unset so the service configuration applies. Services support and routing must be verified in the target Vercel workspace; no deployment has been performed.
- Frontend service: root `frontend`, Vite, install `npm ci --include=dev`, build `npm run build`, output `dist`.
- Backend service: root `backend`, Express, entry point `api/index.ts`, install `npm ci --include=dev`, build `npm run build` (generates Prisma client and compiles TypeScript).
- The root configuration routes `/api` and `/api/*` to the backend and other routes to the frontend. The frontend configuration supplies the SPA fallback. Verify both after the hosting prerequisites are complete.
- Configure the intended review branch and deployment protection in the dashboard before deployment. Review the selected production branch and automatic deployment settings; this guide does not authorize a production deployment.

## Environment variables

Set values only through the relevant environment's managed secrets, never in Git or chat. Use an independently verified, dedicated non-production database and verify its credentials cannot access other application data.

| Variable | Scope and value |
| --- | --- |
| `VITE_API_BASE_URL` | Frontend build: `/api/v1` |
| `NODE_ENV` | Backend: `production` |
| `DATABASE_URL` | Backend: private pooled connection to the verified review database, with TLS |
| `APP_ORIGINS` | Backend: exact approved HTTPS origin or origins for that environment |
| `SESSION_COOKIE_SECURE` | Backend: `true` |
| `SESSION_COOKIE_DOMAIN` | Omit or leave empty for a host-only cookie |
| `TRUST_PROXY` | Set only after validating the actual proxy chain; the example defaults to `0` and is not a hosted proxy recommendation |
| `DB_CONNECTION_LIMIT`, `DB_POOL_TIMEOUT_SECONDS`, `DB_CONNECT_TIMEOUT_SECONDS` | Optional pool controls; example values are `2`, `10`, and `10` respectively |
| `OUTBOX_WORKER_ENABLED`, `OUTBOX_SCHEDULER_ENABLED` | `false` in serverless functions; a separately secured durable worker is still needed |
| `AI_ENABLED`, `CORPORATE_AUTH_ENABLED` | `false` unless their integrations are separately implemented and configured |
| `AUTH_MODE` | `LOCAL` for the existing application authentication |
| `DIRECT_URL` | Direct connection, supplied only to the separately controlled migration job, not the application runtime |

The exact approved origin must match the host used for browser requests. Cookie, CSRF, proxy and preview-domain behavior require verification in the real hosted environment. Do not point any variable at production Neon.

## Database and demo preparation

Before synchronization, verify the provider account, project, branch, database, pooled and direct endpoint identities, non-production designation, privileges and recovery plan. Review migration status and the accepted migration set using the verified target before running any migration. The repository's hosted migration command is `npm run db:migrate:hosted` from `backend`; do not run it until those checks succeed.

`backend/scripts/prepare-demo.ts` is an additive, API-driven initializer. It accepts either the guarded local demo database or the explicitly approved isolated review target and checks migration history, scope, and permissions. It does not create verified hours or completed maintenance. The review database has been initialized under the user's later authorization. See `04-DEPLOYMENT_ARCHITECTURE.md` for remaining infrastructure and worker requirements.
