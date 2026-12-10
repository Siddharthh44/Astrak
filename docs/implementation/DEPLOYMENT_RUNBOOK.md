# Backend deployment runbook — remote gate closed

This runbook prepares local artifacts only. **No remote deployment, connection, branch creation, migration, scheduler or hosted worker is authorized.** Use [BACKEND_PHASE_7B_REPORT.md](BACKEND_PHASE_7B_REPORT.md) for acceptance and external prerequisites. Keep notification settings deferred to Phase 9.

## Local verification targets

Only these new PostgreSQL 19 loopback databases were authorized and retained:

- `127.0.0.1:5433/astrak_phase7b_rehearsal_test`
- `127.0.0.1:5433/astrak_phase7b_regression_test`

The rehearsal runner refuses a populated target. Both runners require a connection URL supplied from a local secret source, then validate host, port, exact database name and server version before every write-capable child process. There is no default or fallback to `astrak_test`. The regression runner refuses a populated target unless invoked in a narrowly guarded resume/status/test-only mode. Never use either runner against another database.

Expanded fixture, preservation, counts and nine migration checksums are in [PHASE_7B_EXPANDED_REHEARSAL_EVIDENCE.json](PHASE_7B_EXPANDED_REHEARSAL_EVIDENCE.json). The original [PHASE_7B_REHEARSAL_EVIDENCE.json](PHASE_7B_REHEARSAL_EVIDENCE.json) is retained unchanged. Contention and final suite evidence are separate files in this directory.

## API hosting preparation

The backend contains a serverless function entrypoint at `api/index.ts` and a Vercel routing/build template at `vercel.json`. With the backend directory selected as the project root, the prepared build command is `npm run build`; the Vercel function exports the Express app without opening a listener. Long-running Node hosts use `npm run start` (`dist/src/server.js`). These files are templates, not a deployment. Verify the actual project root, routes, runtime and region with the chosen provider before use; no Mumbai-region or runtime-capacity guarantee is implied.

Set configuration through the host’s managed secret/environment settings, not committed files:

- `DATABASE_URL`: approved pooled runtime URL. `DIRECT_URL`: direct migration URL.
- `DB_CONNECTION_LIMIT`, `DB_POOL_TIMEOUT_SECONDS`, `DB_CONNECT_TIMEOUT_SECONDS`: optional positive integer pool budgets; select from verified host concurrency and database capacity. No universal values are prescribed.
- `APP_ORIGINS`: exact comma-separated browser origins only. Production origins must be approved HTTPS origins; wildcards, paths and credentials are rejected.
- `SESSION_COOKIE_SECURE=true` in production; HttpOnly, SameSite=Lax, host-only-by-default cookies and CSRF checks remain required.
- `TRUST_PROXY`: configure only after verifying the exact ingress hop count. Do not guess it.
- Keep `OUTBOX_WORKER_ENABLED=false` in serverless API instances. The Vercel entrypoint rejects a non-false value.

Readiness checks all nine successful migration markers and required columns; it returns generic 503 on incompatibility. Liveness is independent. API responses retain private/no-store policies, and request/error logging omits query strings, credentials, tokens, event payloads and ORM error text.

Rate limiting is in-memory and per process. Multi-instance deployments need an approved distributed or edge protection strategy. Actual hosting concurrency, database capacity and shutdown limits remain to be verified.

## Notification execution options — implemented, not selected or enabled

**Dedicated process:** `npm run start:worker` loads the shared Prisma singleton and requires `OUTBOX_WORKER_ENABLED=true`. The worker drains on SIGINT/SIGTERM, bounds each processing batch by event count and duration, and starts no HTTP server. Keep it off until host topology, connection budget, monitoring and shutdown allowance are approved.

**Private scheduler invocation:** set `OUTBOX_SCHEDULER_ENABLED=true` only when a private authenticated invocation path is approved, and provide a managed `OUTBOX_SCHEDULER_TOKEN` of at least 32 characters. The bounded endpoint is `POST /api/v1/internal/notifications/process`; it rejects requests without an exact bearer token and never returns event payloads. Batch size is limited to 1–100; duration is limited to 100–30,000 ms. Restrict network reachability at the hosting layer. No external scheduler is configured, and the adapter remains disabled by default.

Both options preserve the existing transactional outbox locking/idempotency protections. Do not run both hosted models without an explicit topology and capacity decision.

## Before any remote migration or rollout

1. Obtain provider-side proof of project, branch, endpoint, database and non-production designation.
2. Verify the actual PITR/history window, recoverable checkpoint, restore privileges and recovery procedure with an accountable operator.
3. Sign off on hosting topology, exact origins/proxy/cookie behavior, managed secrets, runtime pool budget, shutdown budget and rate protection.
4. Select a worker model or explicitly keep workers disabled; approve private reachability and monitoring.
5. Immediately before the window, recheck migration checksums, case-insensitive email duplicates, counts and constraints. Agree on write freeze, migration order and recovery decision owner.
6. Obtain separate explicit approval naming the remote environment and the three original migration files. Then follow a reviewed rollout and smoke-test plan.

Do not run diagnostic drift SQL or generated drift SQL. A successful local rehearsal is not provider recovery evidence and does not open this gate.
