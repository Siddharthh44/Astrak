# Backend Phase 7B — Local Deployment Readiness

**Status: internally verified for the agreed local development scope. Remote deployment gate: CLOSED.** Updated 2026-12-08 (Asia/Kolkata).

No remote database was contacted, no hosted infrastructure or scheduler was enabled, and no deployment or migration was performed outside the two approved PostgreSQL 19 loopback databases. The original Phase 7B evidence file remains preserved. Existing migration SQL was not modified.

## Verification results

| Area | Result | Evidence |
|---|---|---|
| Expanded six-to-nine rehearsal | Passed on `127.0.0.1:5433/astrak_phase7b_rehearsal_test`. Original-column fingerprints and password hash preserved; existing users received `LOCAL`; nine migration checksums recorded; zero unvalidated constraints; authenticated login and equipment reads returned 200. | [Expanded rehearsal evidence](PHASE_7B_EXPANDED_REHEARSAL_EVIDENCE.json) |
| Preserved earlier rehearsal record | Retained as originally supplied; it still describes the earlier four-table run. | [Original rehearsal evidence](PHASE_7B_REHEARSAL_EVIDENCE.json) |
| PostgreSQL integrity suite | 101 PostgreSQL-backed cases passed across 21 integration files. Coverage includes normalized-email, issuer/subject, allocation primary-key, outbox/idempotency and notification uniqueness, FK/invitation relationships, check constraints, required/nullable fields, and rollback checks. | [PostgreSQL integration evidence](PHASE_7B_POSTGRES_INTEGRATION_EVIDENCE.json) |
| Migration contention | Passed on the newly provisioned synthetic regression target during its six-to-nine transition. The lock probe timed out at 150 ms and rolled back; migration waited under the configured 1,500 ms lock timeout, then completed after deterministic release. Read and write waits were 612 ms and 828 ms; pending migrations took 4,179 ms. These local timings are not a hosted deployment-window guarantee. | [Contention evidence](PHASE_7B_CONTENTION_EVIDENCE.json) |
| Worker and scheduler | Dedicated worker entrypoint uses the shared Prisma singleton, is configuration controlled, has bounded batches and graceful signal shutdown, and starts no HTTP listener. Scheduler adapter fails closed, uses constant-time bearer comparison, accepts bounded batches/durations and keeps transactional outbox replay safety. Both hosted execution choices remain disabled. | `backend/src/worker.ts`, `backend/src/notifications/dedicated-worker.ts`, `backend/src/notifications/scheduler-adapter.ts`, `backend/src/notifications/scheduler-router.ts` |
| Deployment configuration | Added a Vercel API function entrypoint and routing/build template. Schema-aware readiness and independent liveness remain in place. API instances reject enabled notification workers. | `backend/api/index.ts`, `backend/vercel.json`, `backend/src/db/readiness.ts` |
| Full regression | Prisma validation and backend build passed. Local migration status reports nine of nine applied. Full suite: **456 passed, 0 failed, 0 skipped** across 34 files, including **101 PostgreSQL-backed passing tests**. Focused OpenAPI, readiness, connection, worker/scheduler and authenticated smoke checks also passed. | [Full regression evidence](PHASE_7B_FULL_REGRESSION_EVIDENCE.json) |

The earlier 435-case baseline and 22 focused cases remain separate historical results. They were not added to the 456-case full run. After that run, the dedicated-worker test file was rerun with one added shutdown-failure case: 4/4 passed. That focused follow-up is reported separately and is not added to the full-suite count.

## Acceptance classification

| Classification | Phase 7B findings |
|---|---|
| **Implemented and verified** | Guarded local database runners; expanded fixture preservation across users, access, projects/sites, equipment, sessions, readings, work orders/tasks, requirements, allocations, notifications/outbox and audit events; all nine unchanged migrations; relationship and password-hash preservation; PostgreSQL negative-integrity checks; bounded local lock rehearsal; default-disabled worker and private scheduler adapters; API/liveness/readiness/build routing template; final unit and PostgreSQL regression verification. |
| **Actionable but incomplete** | Select and verify actual hosting topology, concurrency and shutdown budget; set approved production origins, proxy hops, secure-cookie topology and pool budgets; decide whether multi-instance distributed rate protection is needed; choose a private worker or scheduler execution model and configure network restrictions and managed secrets. Current in-memory rate limiting is per process. Vercel remains the preferred candidate, but actual project root, runtime and region are not proven by the local manifest. No host limit, database capacity or region guarantee is claimed. |
| **Externally blocked** | Provider-side development project/branch/endpoint and non-production identity; current backup/PITR window and recoverable checkpoint; restore permissions, procedure and recovery evidence; human approval of a migration window and recovery decision owner. No provider credential or connector was available or used. |
| **Intentionally deferred** | Hosted worker/scheduler enablement and external scheduler provisioning; notification settings to Phase 9; corporate SSO and LOCAL production recovery; Phase 8. No Phase 8 work was started. |

## Final Phase 7B acceptance table

| Requirement | Acceptance |
|---|---|
| Backend-only scope; no frontend/runtime mock changes | **Verified** |
| Authorized local PostgreSQL 19 targets and identity checks | **Verified**; both databases retained |
| Expanded six-to-nine preservation and compatibility | **Verified** |
| Negative PostgreSQL integrity and rollback cases | **Verified**; 101 PostgreSQL-backed tests passed overall |
| Bounded migration lock/timeout rehearsal | **Verified locally**, with documented limits |
| Dedicated worker and authenticated scheduler adapters | **Implemented and verified locally**; both hosted models remain off |
| Deployment preparation | **Locally prepared**; host-specific values and capacity remain outstanding |
| Full final regression | **456 passed, 0 failed, 0 skipped** |
| Provider identity and recovery prerequisites | **Externally blocked** |
| Remote migration/deployment approval | **Not granted; gate remains closed** |

Phase 7B is internally verified for the agreed development scope. This acceptance is not authorization to connect to, branch, migrate or deploy Neon or any other remote environment.

## Remote deployment gate — CLOSED

Before any remote action, an authorized operator must verify the exact non-production provider project/branch/endpoint/database, backup and point-in-time recovery availability, a verified recovery procedure and decision owner, hosting topology and capacity, rate-limit strategy, and the exact approved migration/deployment window. Re-run remote preflight only after separate approval. Do not execute diagnostic drift SQL or generated drift SQL. Keep all three original pending migration files unchanged and apply only those reviewed files after explicit environment-and-migration approval.
