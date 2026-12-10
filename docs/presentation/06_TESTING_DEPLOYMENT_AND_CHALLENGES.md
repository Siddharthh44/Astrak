# 06 — Testing, deployment and technical challenges

## Testing evidence (historical, scoped)

| Evidence | Result reported | What it supports | What it does not prove |
|---|---|---|---|
| `BACKEND_FINAL_ACCEPTANCE.md`, 9 Dec 2026 | 531 passed, 0 failed, 0 skipped, 53 files; Prisma validation/client generation and backend build pass; 14 migration checksums match | Local MVP backend under named guarded PostgreSQL 19 test DB | Hosted production, all current 15 migration directories, frontend E2E, performance or security certification |
| Focused API/import worker | 18 passed across 2 files | Those specific authenticated workflows | Independent coverage of every API route |
| Equipment lifecycle | 1 scenario passed | Scenario-level cross-module path | All lifecycle permutations |
| Frontend Phase 10.1 report | 2 focused tests; build passed (2,343 modules); one 821.39 kB JS bundle over Vite's 500 kB advisory | Error handling/session integration snapshot | Current uncommitted UI changes or full browser E2E |
| `backend/test/` | Unit and PostgreSQL integration cases for auth, scope, allocations, readings, maintenance, outbox, imports, reports, AI, deployment policy | Defined behavior and regression evidence | Current remote data or external service state |

The acceptance runner's checks are dated. Before reporting fresh verification, inspect current migration count and run only with the explicitly guarded local test database. This writing task does not re-run tests or touch deployment.

## Test strategy represented in repo

- Unit tests for deterministic policy, maintenance math, retries, config and validation.
- HTTP integration through Supertest for status codes, authorization and response contracts.
- PostgreSQL integration for FK/transaction/concurrency behavior with isolated synthetic fixtures.
- API/OpenAPI reconciliation helpers.
- Build/Prisma generation checks.
- Frontend Node tests for foundation/API errors/jobs and Vite production build.

Tests aim to show expected behavior and failure boundaries. Passing is necessary evidence, not proof of production readiness.

## Deployment architecture and chronology

Local `backend/src/server.ts` opens a listener and optionally starts an outbox worker. Vercel uses `backend/api/index.ts` as an exported function: hosted readiness fails closed; function does not call `listen`; worker must remain disabled. A long-lived import/report/notification worker needs a separate process/scheduler, shared database connection/rate-limit policy, bounded retries and monitoring.

Recent history and reports show deployment troubleshooting around the CommonJS/ESM boundary and Vercel bundling (`df0259f` series references in `git log`), a committed `.cjs` bundle entry point, TypeScript build config, environment sanitization for `VITE_API_BASE_URL`, rate-limit split/key handling and isolated review data. `docs/deployment/FUNCTIONAL_COMPLETION_REPORT.md` reports a review deployment URL and an isolated Neon development branch at that time; no credentials or production DB are included here. A historical checkpoint is not a live health check.

## Challenges and resolutions (evidence-backed)

1. **Vercel ESM/CommonJS and entry point:** Express's local server model did not directly match a serverless function. The deployment path was changed to export a bundled CommonJS handler and keep long-running worker off the function.
2. **Hosted rate limiting:** in-memory state is per process and inadequate for multi-instance limits. Endpoint limiters and a session/IP-aware key were improved; shared store remains a production dependency.
3. **Review-data isolation:** demo/review activity had to avoid production branch. Reports document an isolated development branch and data preparation. Never present review branch as production.
4. **Empty workflows despite APIs:** requirements/movements had no rows, so seed data was added; analytics date filters now default to recent window. Data presence is separate from feature existence.
5. **Attachment storage:** local quarantine cannot provide persistent Vercel files; list API was added, but object storage token and approved scanner remain required.
6. **AI:** architecture/tests exist but provider/settings/credentials are off. The application reports unconfigured status instead of generating fake answers.
7. **Build size:** frontend report records bundle above advisory threshold; code splitting/tree-shaking review is an improvement area.
8. **Evidence drift:** older audits call pages mocked/incomplete; later integration and completion reports supersede some statements. Always date claims and prioritize current source plus latest evidence.

## Current deployment limitations

- No claim of current remote uptime.
- Hosted attachment object storage/scanning not configured in repository completion evidence.
- Live AI provider unavailable.
- Hosted worker topology and distributed rate-limit store need explicit configuration.
- Password recovery unavailable until policy and delivery mechanism approved.
- Backup/PITR/recovery, corporate SSO, MFA, production monitoring and external integrations require verification.
- Local 531-test acceptance report covered 14 migrations at the time while the current tree shows 15 migration directories.

## What to say when a test/deployment issue occurs

“Today the live environment is returning [observed status]. The code path and local evidence show [specific scope]. This means we can explain the intended and tested behavior, but we cannot claim the external dependency is healthy right now. Here is the saved source/test/report evidence and the request ID.” Do not blame Vercel/Neon without evidence. Distinguish build-time module/compile errors from runtime environment/connection errors.
