# Astrak — Project Handover

**Audit date:** 2026-10-12

**Purpose:** Verified continuation guide for the next developer and coding agent.

**Audit boundary:** Read-only inspection and safe read-only verification. This document is new and intentionally uncommitted for owner review.

## 1. Project overview and purpose

Astrak is an equipment deployment, utilization, and maintenance management system for project and site operations. Its approved direction is a React + Vite frontend and a TypeScript + Express API backed by PostgreSQL and Prisma. The frontend is owned by Antigravity; this handover records the current source rather than proposing a redesign.

The codebase is a prototype/foundation, not a complete application. The backend implements authentication/session groundwork, scoped project/site reads, verified operating-hour workflows, maintenance summaries, and a work-order/task slice. Most of the 126 OpenAPI operations remain contract-only. The frontend renders many planned screens but is hard-wired to mock mode.

Labels used below:

- **VERIFIED** — observed directly in source or checked read-only during this audit.
- **DOCUMENTED** — stated in project documentation but not independently established as runtime behavior.
- **INFERENCE** — a conclusion drawn from the source, stated with its evidence.
- **UNVERIFIED** — not established by this audit.
- **RECOMMENDATION** — proposed next action, not an implemented decision.

## 2. Current verified repository state

| Item | Current state |
|---|---|
| Local root | `C:\Users\siddharth\Desktop\Astrak` (**VERIFIED**) |
| Current branch | `main` (**VERIFIED**) |
| Latest local commit | `40e499e2c7474031ef7ebaf8b2525bdf51adf583`, `chore: prepare Astrak for team collaboration` (**VERIFIED**) |
| Remote/upstream | `origin` points to the requested Astrak GitHub repository; `main` tracks `origin/main` (**VERIFIED**) |
| Local vs remote | `git ls-remote` showed `origin/main` and remote `HEAD` at the same commit as local `HEAD`; current local tree was clean before this new handover file was written (**VERIFIED**) |
| Branches | Only `main` was present locally/remotely at audit time (**VERIFIED**) |
| GitHub current state | The Git transport refs are accessible and match. Repository settings, visibility, branch rules, collaborator list, and required checks are **UNVERIFIED**; `git ls-remote` cannot establish those settings. |
| Recent frontend changes | No changes relative to the published commit: local files match the single published commit and there are no prior local commits to compare (**VERIFIED**). A longer historical comparison is unavailable. |
| Ignored local material | Local agent skills, lock metadata, build output, dependencies, the backend environment file, and excluded project correspondence are ignored by Git (**VERIFIED by ignore rules/status**). Their contents are not reproduced here. |
| Vercel deployment | No Vercel config or GitHub workflow was found in the repository. Whether a Vercel project/deployment exists in an external account is **UNVERIFIED**. |

The root `.gitignore` excludes actual `.env` files, dependency/build output, common local databases and temporary artifacts, `.agents/`, `skills-lock.json`, and the official project letter. Nested backend/frontend ignore files also exclude local secrets and generated files. `backend/.env.example` is a non-secret local template and is tracked. No actual `.env` file is tracked.

## 3. Project structure

```text
Astrak/
├── frontend/                 React 18 + Vite application and mock prototype
├── backend/                  TypeScript + Express API, Prisma, migrations, tests
├── docs/
│   ├── api-contract.md       API and architecture contract
│   ├── openapi.yaml          OpenAPI 3.1 integration document
│   ├── implementation_plan.md
│   ├── Project_Specification.docx
│   └── spec_content.txt
├── README.md
├── TEAM_SETUP.md
├── ASTRAK_HANDOVER.md        this audit; uncommitted for review
└── .gitignore
```

Notable backend modules: `src/auth/`, `src/projects/`, `src/readings/`, `src/maintenance/`, `src/db/`, `src/http/`, and `src/ai/`. Frontend pages live in `src/pages/`; screen-level API wrappers are under `src/api/`; demo datasets are under `src/mocks/`.

The official project letter is intentionally excluded from the shared Git tree. The project specification, API contract, OpenAPI document, implementation plan, and specification text are present in the repository.

## 4. Architecture and technology stack

### Verified stack

- **Frontend:** React `18.3.1`, Vite `^6.0.3`, React Router `^6.28.0`, Axios, TanStack Query, and existing Vanilla CSS (`frontend/src/App.css`, `frontend/src/index.css`). The current pages mostly use `useState`/`useEffect`; React Query is installed and provided but is not the main page data path.
- **Backend:** Node.js + TypeScript `^5.9.3`, Express `^5.3.0`, Zod `^4.6.5`, Pino, and PostgreSQL through Prisma.
- **Prisma:** CLI and client are pinned to `6.12.0`. `npx prisma -v` reported Node.js `24.21.0` and Prisma/client `6.12.0` in this environment.
- **API base:** `/api/v1`, mounted by `backend/src/app.ts` and specified in `docs/openapi.yaml`.
- **Database connections:** Prisma `url` uses `DATABASE_URL`; Prisma `directUrl` uses `DIRECT_URL` (`backend/prisma/schema.prisma`). The ignored local backend environment currently has a pooled Neon URL for application queries and a direct non-pooled Neon URL for Prisma CLI operations; both were parsed without exposing credentials and reported `sslmode=require`.
- **Hosting direction:** Vercel is selected in the policy document, with Mumbai `bom1` preferred for compatible compute. This is a plan, not evidence of deployment or India-only residency.

### Current runtime shape

`backend/src/server.ts` creates a modular Express app with Prisma repositories. `createApp` accepts repositories as dependencies, making the route layer testable. Zod validates request bodies, path params, and queries; a common error middleware produces the API error envelope. Pino HTTP logging, Helmet, request IDs, CORS, and rate limiters are established in `backend/src/app.ts`.

The intended longer-term architecture described by the contract includes background jobs, private object storage, provider adapters, reporting, notifications, and more. Those modules are not present in the current source tree and must not be represented as implemented.

## 5. Immutable requirements and decisions

The approved product decisions below are requirements; if source or document metadata conflicts, record the conflict and obtain owner direction rather than changing the requirement silently.

- Exact canonical roles: `ADMINISTRATOR`, `PROJECT_DIRECTOR`, `PROJECT_MANAGER`, `SITE_SUPERVISOR`, `MAINTENANCE_ENGINEER`, `MANAGEMENT`. There is no `AUDITOR` role. The frontend role/permission check script passed these checks.
- Backend is the authority for permissions, project/site scope, validation, and business rules. Frontend gates are only presentation controls.
- Authentication is server-side sessions with cookies and CSRF, never JWT. Keep the session identifier inaccessible to browser JavaScript.
- Only verified hour readings update official operating hours. Maintenance interval is 250 verified operating hours by default; due/overdue does not itself create a hold. Maintenance calculations remain backend-authoritative.
- Work-order `maintenanceHours` must equal an existing latest verified reading at completion validation. Work-order verification can move maintenance-cycle baseline fields, but must not alter official operating hours. A rejected completion requires a trimmed non-empty reason, returns the order to `IN_PROGRESS`, writes the reason to `remarks`, and records an audit event atomically.
- Work-order states are the eight values `DRAFT`, `OPEN`, `SCHEDULED`, `IN_PROGRESS`, `AWAITING_PARTS`, `AWAITING_VERIFICATION`, `COMPLETED`, `CANCELLED`. `VERIFY` and `REJECT` are decisions, not states. Draft creation, awaiting-parts transitions, and cancellation are documented as unsupported in the implemented API.
- Allocation approval/reservation must be transactional and conflict-safe when that module is implemented. Project Managers request; Project Directors approve/reject.
- Reporting policy in the contract: `Asia/Kolkata`, INR, inclusive business dates, synchronous export limit 25,000 rows; larger exports should be asynchronous. Attachments are contractually limited to approved PDF/JPEG/PNG/CSV formats and 25 MiB, scanned, private, and owner-scoped.
- AI must remain provider-independent, centrally governed, scope-limited, output-validated, allowlisted, and fallback-configured. In-app polling is the initial notification delivery mechanism; external channels are not approved.
- Use synthetic development data. Neon is a shared development resource, not approved for company/production data pending residency and security review.
- Do not redesign the frontend or replace its stack. Do not use `prisma db push`, reset, delete/rewrite/reorder applied migrations, run tests against shared Neon, or change shared Neon/GitHub settings without an approved procedure.
- Use a feature branch, reviewable commit, pushed branch, pull request, owner review, and merge for future changes. Never push directly to `main` or rewrite shared history.

### Protected files/decisions

Do not independently change `docs/api-contract.md`, `docs/openapi.yaml`, canonical role/permission identifiers, Prisma 6.12.0, existing migrations, session/CSRF behavior, 250-hour policy, work-order verification semantics, or the current frontend design. Any necessary deviation needs a written rationale, impact, migration/rollback plan, and owner approval before implementation.

## 6. Frontend: completed, partial, missing, and unwired features

### Verified current behavior

`frontend/src/api/client.js` has `USE_MOCK = true`. API wrappers use mock datasets in normal development. Axios is configured with `withCredentials: true` and attaches `X-CSRF-Token` to mutations when a token is held in memory. There is no JWT/bearer token flow. `frontend/scripts/verify-contract.cjs` passed checks for all six canonical roles, no Auditor, and the expected 48 permission keys. `frontend/scripts/verify-openapi-shapes.cjs` passed limited sample checks for equipment, projects, users, notifications, and the mock response envelope; this is not exhaustive validation of every mock or API schema.

| Screen | Current status from source |
|---|---|
| Login | **PARTIAL / mock only.** Form submits to `authApi`, but with mock mode any password is ignored; unknown email falls back to the Project Director demo user. Demo persona selection is not real authentication. |
| Dashboard | **PARTIAL / mock only.** Role-specific cards and links render from `mocks/dashboard.mock.js`; it requests `/dashboard` only when mock mode is disabled. No backend dashboard route exists. |
| Equipment | **PARTIAL / mock only.** Search and status filtering work against local mock data. Register/detail actions are not connected; the backend has no equipment list/detail endpoint. |
| Projects and Sites | **PARTIAL / mock only.** Pages display data through mock API wrappers; corresponding backend GET list/detail routes exist for projects/sites, but frontend mock mode prevents using them. No master-data write screens/actions are implemented. |
| Notifications | **PARTIAL / mock only.** Page reads mock records. “Mark All as Read” has no handler. Backend notification routes/table do not exist. |
| Profile | **PARTIAL / read-only.** Displays current mock/session user, role, and permissions; no profile/password mutation form. |
| User Management | **PLACEHOLDER / mock.** Uses `mockUsers`; invite/add action is not wired to backend. |
| Audit Log | **PLACEHOLDER / hardcoded.** Renders sample inline events; no audit API call or backend read endpoint. |
| Operating Hours | **PLACEHOLDER.** Permission-gated action affordance; no reading form/list wired to the backend endpoints. |
| Maintenance | **PLACEHOLDER / incomplete integration.** Descriptive 250-hour UI; no API wrapper for work orders or maintenance summary. |
| Allocations, Requirements, Movements, Repairs | **PLACEHOLDER.** Screens describe workflows and show action buttons, but the backend operations are absent and buttons are not connected to request flows. |
| Reports, Analytics, AI Assistant | **PLACEHOLDER.** Descriptive cards and an export affordance; no endpoint integration or real export/AI request. |

The sidebar/router has 18 named screens/routes and the existing design is present. A rendered screen does not mean its workflow is implemented. Role navigation/route checks and `ROLE_DEFAULT_PERMISSIONS` are client-side display gating only. In non-mock mode, the topbar still exposes a demo persona switcher; `switchDemoRole` then merely reloads the current server session. Hide or replace that demo-only affordance as part of an approved frontend integration task.

### Confirmed frontend/backend integration blocker

- `frontend/src/utils/constants.js` fixes `API_BASE_URL` to `/api/v1`; it does not read `VITE_API_BASE_URL`.
- `frontend/vite.config.js` serves Vite on port **3000** and proxies `/api` to **localhost:5000**.
- Backend `.env.example` and `backend/src/config/env.ts` default the API to port **4000**. The CORS example allows **5173**.
- Therefore, with `USE_MOCK=false`, Vite’s configured proxy does not target the backend’s default port. The `TEAM_SETUP.md` statements that the frontend is at `5173` and that it reads `VITE_API_BASE_URL` do not match the current source. `TEAM_SETUP.md` must be corrected in a later docs change, and the intended dev ports/origin should be agreed before enabling live frontend integration.

### Commands

From `frontend/`: `npm ci`, `npm run dev` (Vite source config selects port 3000), `npm run build`, `npm run preview`. Build/dev commands were **not run during this audit**. The only frontend environment file tracked is not a frontend `.env`; no `VITE_*` setting is currently consumed by source.

## 7. Backend: implemented endpoints and missing functionality

### Implemented in source (22 HTTP operations)

These routes are actually mounted under `/api/v1` in `backend/src/app.ts`:

| Method | Path |
|---|---|
| `GET` | `/api/v1/health/live` |
| `GET` | `/api/v1/health/ready` |
| `POST` | `/api/v1/auth/login` |
| `GET` | `/api/v1/auth/session` |
| `POST` | `/api/v1/auth/logout` |
| `GET` | `/api/v1/projects` |
| `GET` | `/api/v1/projects/{projectId}` |
| `GET` | `/api/v1/projects/{projectId}/sites` |
| `GET` | `/api/v1/sites` |
| `GET` | `/api/v1/equipment/{equipmentId}/hour-readings` |
| `POST` | `/api/v1/equipment/{equipmentId}/hour-readings` |
| `POST` | `/api/v1/hour-readings/{readingId}/verify` |
| `GET` | `/api/v1/equipment/{equipmentId}/maintenance` |
| `GET` | `/api/v1/work-orders` |
| `POST` | `/api/v1/work-orders` |
| `GET` | `/api/v1/work-orders/{workOrderId}` |
| `PATCH` | `/api/v1/work-orders/{workOrderId}` |
| `POST` | `/api/v1/work-orders/{workOrderId}/tasks` |
| `PATCH` | `/api/v1/work-orders/{workOrderId}/tasks/{taskId}` |
| `POST` | `/api/v1/work-orders/{workOrderId}/start` |
| `POST` | `/api/v1/work-orders/{workOrderId}/complete` |
| `POST` | `/api/v1/work-orders/{workOrderId}/verify` |

### Verified backend behavior

The maintenance lifecycle and transactional repository behavior described below are implemented in `backend/src/maintenance/prisma-work-order-repository.ts` and exposed by `backend/src/maintenance/routes.ts`.

- Project/site reads enforce permission and actor scope in `src/projects/routes.ts` and `src/db/prisma-repository.ts`. Administrator and Project Director have broad scope; other users are constrained by assigned projects and applicable sites. Scope failures generally return not-found to avoid revealing inaccessible resources.
- Hour readings require `readings.submit`, CSRF on submission, an idempotency key, non-negative value, and a timestamp with an explicit offset. Submission creates a `SUBMITTED` reading and audit event transactionally; it does not change equipment official hours. Only a Maintenance Engineer with `readings.verify` can verify, and both route/repository reject self-verification. Verified readings update `equipment.latestVerifiedHours`; verification and audit are in a serializable transaction.
- Duplicate reading keys are unique by equipment/source/key. Current behavior returns the original reading on a uniqueness conflict. A retry with identical body is tested; behavior for the same key with a different body is not explicitly decided/tested.
- Maintenance summary uses the latest verified hours and last verified maintenance baseline; default interval is 250, upcoming alert is at or below 50 remaining hours, due at zero, overdue below zero. No alert worker or allocation hold enforcement exists.
- Work-order list supports equipment/project/site/status/type/from/to plus pagination/sorting. `from` and `to` are RFC 3339 timestamps with offsets and are inclusive bounds on `createdAt`; caller business dates must use `Asia/Kolkata` boundaries. Code uses `gte`/`lte` on the supplied instants. No timezone-boundary integration test was found.
- Work-order creation is `OPEN` (unscheduled) or `SCHEDULED` (scheduled). Editing is limited to OPEN/SCHEDULED; start is OPEN/SCHEDULED → IN_PROGRESS; completion is IN_PROGRESS → AWAITING_VERIFICATION. Completion requires a start, all tasks completed, and an existing latest verified reading; submitted maintenance hours must equal that latest verified value. Next threshold is calculated from the verified value and configured equipment interval.
- Verification with `VERIFY` requires completion backed by verified hours; it sets `lastMaintenanceHours`, clears the safety hold, and moves to COMPLETED. It does not change `latestVerifiedHours`. `REJECT` requires a trimmed, non-empty reason, returns to IN_PROGRESS, stores it in remarks, and audits it. Work-order state update and audit event share a transaction. Repository locks work orders/equipment and uses serializable transactions/concurrency error mapping.
- Work-order task create/update are implemented. Work-order parts are recorded when completion is submitted. `technician` is a text field, not a user assignment. Detail responses currently return `attachments: []` because attachments are not persisted in this slice.
- All mutating routes other than public login require CSRF. Validation is strict Zod on implemented request schemas. Common errors are `{ error: { code, message, requestId, details? } }`; success responses use `{ data, meta }` except health responses.
- Backend enums and permissions use exactly six roles/no Auditor. The permission catalog is code-defined; per-user grants can allow/deny a key. The frontend must never be treated as an authorization boundary.

### Contract-only / absent backend functionality

The OpenAPI file has 105 paths and **126 operations**; 22 operations above are mounted in source, leaving **104 contract-only operations**. Major absent groups include:

- User invitations, password forgot/reset/change, profile updates, user/role/status management, role/permission reads, permission-scope administration, and account administration.
- Equipment/category CRUD, timeline, availability, status transitions, decommissioning, equipment maintenance schedule, reference data, and historical import/validation/commit.
- Project/site writes; requirements and review/availability; allocations/drafts/submit/review/reserve/deploy/release/schedule/dispatch/cancel; movements and approvals/receipts.
- Hour-reading corrections and meter events; maintenance overview/configuration; breakdown and repair lifecycle.
- Notification list/count/read/read-all; analytics/search/dashboard/report data; report export and async jobs.
- AI operations, contextual insights, visualizations, provider health/interactions/settings, and provider adapters. The provider-independent orchestrator class is foundation code only.
- Audit-event read/list APIs; attachment upload/scan/private storage/download/delete APIs.

Do not infer implementation from OpenAPI entries or frontend pages. The only actual route list is the table above.

## 8. API contract and integration status

`docs/openapi.yaml` declares OpenAPI `3.1.0`, server base `/api/v1`, 105 path entries and 126 operations. Read-only validation during this audit with **PyYAML 6.0.3** parsed the YAML and resolved all **902 local `$ref` references**; no missing local references were found. This is syntax/reference validation, not a complete OpenAPI 3.1 semantic validator. The custom frontend mock-shape script also passed its limited sample checks.

### Document disagreements to resolve

1. `docs/api-contract.md` identifies itself as **“Planning proposal for review”** and version **`0.1.0-draft`**. `docs/openapi.yaml` reports **`1.0.0-draft`**. `docs/implementation_plan.md` says contract review is awaiting owner approval. Those headers are stale relative to the owner’s later approval and use of these files as the baseline. Do not edit the approved content as part of feature implementation; request a small owner-approved documentation metadata update/versioning decision.
2. `backend/README.md` says work orders are not implemented and that maintenance history `items` are empty. The routes/repository now implement work-order and task operations and the maintenance response contains work-order items. This README status is stale.
3. `TEAM_SETUP.md` documents a `VITE_API_BASE_URL` variable and Vite port 5173. No source reads that variable; Vite config selects port 3000 and proxy port 5000, while backend defaults to 4000. Correct the setup guide and actual dev connection configuration together after confirming the desired ports/origins.
4. The API contract §9 labels its database table inventory “Recommended PostgreSQL schema.” It describes tables/fields not yet present in Prisma (e.g. normalized roles/permissions, equipment categories, allocations, notifications, attachments, password reset tokens, imports, maintenance schedules, breakdowns). Treat them as future scope, not existing tables. Before implementing each corresponding module, reconcile its exact schema to the approved API/OpenAPI schemas and migrations.
5. OpenAPI and API contract include much broader operations than source. This is expected planning coverage, but `README.md`/release notes must continue to label operations as contract-only until mounted and tested.

### Work-order contract status

The contract and OpenAPI agree on the eight-state enum, unsupported draft/awaiting-parts/cancel workflows, inclusive `createdAt` filters with explicit-offset timestamps/business-zone interpretation, descriptive technician text, verified-hour validation, and rejection behavior. Source matches these semantics at a high level. The missing assurance is a database integration test for timezone boundaries; no confirmed date-semantics defect was established in this audit.

## 9. Database schema, migrations, and Neon status

### Actual Prisma schema

`backend/prisma/schema.prisma` contains 13 application models: `User`, `UserProject`, `UserSite`, `UserPermissionGrant`, `Project`, `Site`, `Equipment`, `Session`, `HourReading`, `WorkOrder`, `WorkOrderTask`, `WorkOrderPart`, and `AuditEvent`. It has enums for the six canonical human roles, account/project/site states, reading status/source, maintenance/work-order/task states, and audit actor type.

Important relationships and constraints include:

- Users ↔ projects/sites via assignment joins; user grants keyed by user/permission.
- Sites belong to projects; readings/work orders can reference project/site; site/project composite foreign keys prevent cross-project site references for those records.
- Equipment has current project/site UUID fields but the current migration does not add foreign keys from those fields to project/site. Review this before building master-data writes or relying on DB-level location integrity.
- Readings reference equipment, submitter, optional verifier, project/site; unique `(equipment_id, source, idempotency_key)`.
- Work orders reference equipment, optional project/site, creator/verifier, and have task/part child tables.
- Audit events reference actor optionally and resource by type/id; no DB trigger or permission mechanism enforcing append-only immutability was found. Application code inserts events transactionally and exposes no read/edit/delete audit route.
- Initial migration contains checks for no self-verification, nonnegative reading values, positive maintenance interval, and normalized lowercase email.

### Migrations and Neon

The only committed migrations are:

1. `20261011000000_init`
2. `20261012000000_maintenance_work_orders`

Both were reviewed in earlier work and create the foundation/work-order schema; no replacement initial migration is present. **Current read-only status check:** `npx prisma migrate status` reported 2 migrations found and “Database schema is up to date.” A read-only identity query reported database `astrak`, schema `public`. Read-only catalog inspection found 13 expected Astrak application tables plus `_prisma_migrations` (14 total). Prisma schema validation passed. No SQL/data write was executed for this audit.

The ignored local config currently has `DATABASE_URL` pooled and `DIRECT_URL` direct/non-pooled, both with SSL required; host region parsed as AWS `ap-southeast-1` (Singapore). The parsed identity is consistent with the documented shared Neon development database. Credentials and URLs are deliberately omitted.

- **Verified:** Neon connection works; database identity and schema; both existing migration IDs are applied; expected table set exists; Prisma schema validates.
- **UNVERIFIED:** Row contents/provenance; whether all existing rows are synthetic; local PostgreSQL availability/schema/version today; exact Neon project/branch identity; backups/PITR/restore readiness; user/role access policy; data residency compliance; whether local schema is aligned (only Neon status was checked).
- Do not claim the Neon database is empty. This audit did not read application rows.
- Neon is shared development only. Use synthetic data until residency/security approvals. The database and its account access are separate from GitHub access.

### Safe local environment and migrations

Create `backend/.env` from `backend/.env.example` locally and never commit it. For Neon application access use the pooled endpoint as `DATABASE_URL`; for Prisma migrations use the direct endpoint as `DIRECT_URL`; both require SSL. Prefer a separate local PostgreSQL database for development and a dedicated loopback database named with `test` or `smoke` for integration tests. Do not copy the current private `.env` to another laptop or send either URL through GitHub or chat.

Before any shared-Neon schema change, follow §14 below. A branch in Neon and a branch in Git are separate resources. Reverting a Git commit does not roll back an applied database migration.

## 10. Authentication, authorization, and security

### Implemented protections

- Password verification uses Argon2; login uses a dummy hash for unknown users and a generic unauthenticated response. Login rejects inactive accounts.
- Session IDs and CSRF tokens are random opaque values; only SHA-256 hashes are stored. Session cookie is HttpOnly, SameSite=Lax, scoped to `/api/v1`; `Secure` follows configuration. Default session expiry is 30 minutes idle and 12 hours absolute.
- Each authenticated request rechecks session state, account status, expiry, and updates idle activity. `/auth/session` rotates the CSRF token; the browser sends it as `X-CSRF-Token` on mutations. Logout requires CSRF and revokes the session.
- Role permissions are computed server-side from static role defaults plus user grants. Scope is taken from stored user/project/site assignments, never from frontend-selected scope. Reading verification requires the Maintenance Engineer role and permission; users cannot verify their own readings.
- Helmet is enabled, `X-Powered-By` is disabled, JSON body size is capped at 1 MiB, and Pino redacts cookie/authorization/set-cookie fields. Request IDs are returned and included in errors/log properties.
- Credentialed CORS uses exact `APP_ORIGINS`; origins not in the list are rejected. Requests with no Origin are allowed for non-browser clients. CORS is not the CSRF defense; CSRF remains required.
- General API and login rate limits exist (defaults 100 and 10 per 15-minute window). They use Express’s in-memory store, so counts are per process and reset on restart.
- Mutating reading/work-order operations that create audit events share database transactions with those events. The integration suite source includes rollback and state/audit consistency assertions.
- **P0 test-safety defect:** `backend/test/database.integration.test.ts` registers top-level `beforeAll` and `afterAll` hooks outside its `databaseDescribe` conditional. The tests themselves become `describe.skip` when `ASTRAK_DB_INTEGRATION` is not `true`, but the top-level hooks are still registered and can connect, delete synthetic-prefix rows, and update equipment using whatever `DATABASE_URL` is effective. Its loopback/production/password guard only runs when the integration flag is true. Do not run `npm test` or `npm run test:db` until the hooks and all setup/cleanup are gated before DB access and the effective URL is validated unconditionally for the DB suite.

### Gaps / deployment gates

- Password reset/change, invitation, user administration, MFA, role-change workflows, and reliable session-revocation administration are not implemented. `PASSWORD_MIN_LENGTH` is parsed in configuration but no password-setting route currently consumes it. No breached-password check is implemented in the login-only source.
- Login/logout/session lifecycle audit records are not written by current auth routes. Audit read APIs are also absent.
- No DB-level append-only protection for audit rows was found.
- In-memory rate limiting is not adequate for multi-instance production. Add a shared store and verify keying/limits after the actual ingress/proxy topology is selected.
- `TRUST_PROXY` defaults to 0 and accepts only a configured hop count; production must verify the trusted chain. `SESSION_COOKIE_SECURE` defaults false locally and is rejected at startup in production unless true. Production also needs TLS, exact origin configuration, secrets management, log access/retention policy, backup/restore plans, service-region review, and an approved MFA policy.
- File uploads are not implemented; do not treat the contract’s 25 MiB cap, scanning, private storage, or retention as enforced.
- AI is disabled by default and no provider adapters/credentials are present. Do not enable real provider calls until data-sharing/location policy and allowlist configuration are approved.
- No Vercel deployment, production database, or company data was inspected or verified.

## 11. Local development setup

Commands from `TEAM_SETUP.md` and package scripts are listed below, but **its port and frontend environment-variable statements need correction** per §6. With source as inspected, Vite selects port 3000, its API proxy targets 5000, and the backend defaults to 4000. Mock mode works without that API path; live frontend integration does not have a matching default configuration.

1. Install Node.js 20+ (the audited machine uses Node.js 24.21.0) and PostgreSQL 15+ (minimum documented; current local service unverified).
2. Create `backend/.env` from `backend/.env.example`, then configure private local database URLs. Do not use shared Neon for tests.
3. Backend, from `backend/`: `npm ci`; `npm run db:generate`; `npm run dev`. Build with `npm run build`; production process command is `npm start`.
4. Frontend, from `frontend/`: `npm ci`; `npm run dev`. Build with `npm run build`; local preview with `npm run preview`.
5. Apply the committed migrations only to a deliberately selected local development database with `npm run db:migrate` (`prisma migrate deploy`). Inspect environment target before execution. `npm run db:migrate:dev` is for intentional local schema development and may create a migration; do not use it as a shortcut on shared Neon.
6. Synthetic seed is `npm run db:seed`, only on a disposable non-production development database with a throwaway `ASTRAK_SEED_PASSWORD` of at least 12 characters.

The current mock mode is always enabled by the constant `USE_MOCK = true`; there is no supported environment toggle yet. Do not change it as part of an unrelated backend change.

## 12. Testing and verification status

### Executed read-only checks for this handover

- `npx prisma -v`: CLI/client `6.12.0` (**PASS**).
- `npx prisma validate`: **PASS**.
- `npx prisma migrate status` against current direct Neon configuration: **PASS**, database schema up to date, both migrations applied.
- Read-only `current_database()`/`current_schema()` query: **PASS**, `astrak` / `public`.
- Read-only information-schema table query: **PASS**, 14 total including migration ledger, 13 expected application tables present.
- `node frontend/scripts/verify-contract.cjs`: **PASS** for six role constants, no Auditor, and 48 permission key names.
- `node frontend/scripts/verify-openapi-shapes.cjs`: **PASS** for its limited mock sample fields/statuses/envelope checks.
- PyYAML `6.0.3` parse and local-reference walk: **PASS**, OpenAPI 3.1 YAML parse, 902 local references all resolve, 126 operations. This does not replace a full OpenAPI semantic validator.
- Unit tests, database integration tests, backend build, and frontend build were **not run during this audit**. No database integration test was run against Neon.

`backend/test/database.integration.test.ts` contains a loopback/test-name/production-mode/password guard only when `ASTRAK_DB_INTEGRATION=true`; `backend/test/setup.ts` defaults to a local loopback `astrak_test` URL only when no URL is already set. **However, the test file’s top-level `beforeAll`/`afterAll` setup and destructive cleanup are outside the `describe.skip` gate.** With the flag unset, test cases are skipped but these hooks can still execute against the process `DATABASE_URL`. If a caller has supplied Neon as `DATABASE_URL`, the guard is not evaluated unless the flag is true. This is a P0 safety defect, not merely an unverified concern. Do not run either `npm test` or `npm run test:db` until the fixture hooks are gated and the target host/database are rejected before any Prisma connection in all entry paths. Never use Neon to test the fix; prove the suite refuses a remote URL without connecting and run it only on a disposable local loopback test database.

Commands available from `backend/`: `npm test`, `npm run test:db`, `npm run build`, `npx prisma validate`. The first two are **currently unsafe to run until P0.4 in the backlog is fixed**, because integration lifecycle hooks may run even when its tests are skipped. Do not execute them against any shared or production database. Current test source includes auth/session, scope, CSRF/CORS, reading verify/idempotency, maintenance summaries, work-order workflows/rejection/audit/concurrency. A green test result is not asserted for this audit.

## 13. GitHub collaboration and protected-branch workflow

### Current GitHub state

`main` is the sole observed branch and matches `origin/main` at the initial commit listed in §2. The requested repository is accessible over Git transport. GitHub settings, member invitations, default protections, required status checks, and repository plan are **UNVERIFIED**. No settings were changed.

### Recommended workflow for every future code change

1. Inspect `git status --short --branch`, current branch, and latest history before touching files. Preserve any developer work; never reset/clean/rebase/amend/force-push to erase it.
2. Update `main` only if clean and safe: `git switch main`, then `git pull --ff-only origin main`.
3. Create a descriptive dedicated branch, e.g. `feature/equipment-register`, `feature/maintenance-workflow`, `fix/hour-reading-validation`, or `docs/team-setup`.
4. Implement only the approved scope; update tests, API/OpenAPI, schema, and forward migration together when required.
5. Run relevant tests, review `git diff`, stage only intended files, and verify no secrets/generated data are included.
6. Commit and push that feature branch, then open a pull request targeting `main`. Obtain owner approval and required checks before merge. Never push a feature directly to `main`.

**Branch-rule recommendation (not applied):** configure a GitHub ruleset/branch protection for `main` that blocks direct pushes, deletion, and force pushes; requires pull requests and at least one approving review; dismisses stale approvals after new commits; and requires applicable CI checks. Which controls are available depends on repository plan and permissions. Verify settings in GitHub rather than assuming this recommendation is active.

## 14. Neon database change-management workflow

For every future schema/data change on shared Neon:

1. State the approved change, affected tables/indexes/constraints, API impact, and data/backfill impact. Inspect Git branch/status and preserve local work.
2. Create a dedicated Git feature branch. Use a separate Neon development branch for isolated experiments only if account/plan supports it; never confuse a Neon branch with a Git branch.
3. Create a forward-only Prisma migration against a disposable local PostgreSQL database. Review SQL for unintended destructive statements and verify a recovery/forward-fix plan. Do not rewrite applied migrations.
4. Test the migration and affected business flows on the local database; run unit and local loopback integration tests. Do not point tests at Neon.
5. Commit schema, migration, API/OpenAPI changes, and tests together; open a pull request and obtain approval.
6. Only after an explicit approved change window, apply the migration to shared development Neon using the agreed direct `DIRECT_URL` migration workflow. Verify migration status and application behavior with read-only checks.
7. Record the migration, result, recovery plan, and any follow-up. A Git revert does not reverse DDL/data changes.

Never use `prisma db push`, `migrate reset`, destructive seed, `DROP`, or equivalent against shared Neon. Do not run tests/seeds there. Before any destructive shared change, require explicit owner authorization, a verified restore point/backup and recovery procedure. Current backup/PITR/restore status is **UNVERIFIED**.

### Hosting and data residency

The contract selects Vercel and prefers `bom1` for eligible runtime compute, subject to compatibility and verification. It expressly does not guarantee India-only residency. Contract status: frontend delivery is global; API region is planned; database provider/region, private storage, backups/replicas, log sink/retention, and AI providers/processing locations are unselected or unverified. The Neon dev database endpoint currently indicates Singapore (`ap-southeast-1`). Confirm all services, cross-border processing, support access, and residency against Cemindia Projects Limited’s requirements before production data.

GitHub and Neon are separate access systems. A GitHub collaborator invitation does not grant Neon organization/project access; Neon membership does not grant GitHub repository access. Friend invitation/access status is **UNVERIFIED**.

## 15. Prioritized implementation backlog

Status definitions: `IMPLEMENTED` means demonstrated in code and appropriately tested; `PARTIAL` means some code exists but the feature is incomplete; `PLACEHOLDER` is UI/documentation/mock only; `MISSING` means no implementation found; `UNVERIFIED` means runtime or policy evidence is unavailable. Suggested branches are examples only.

### P0 — Security, data integrity, or blockers

#### P0.1 Resolve local frontend-to-backend connection defaults

- **Status:** `MISSING` (working live integration configuration).
- **Evidence:** `frontend/src/api/client.js` fixes mock mode on; `frontend/vite.config.js` uses port 3000 → proxy 5000; backend defaults to 4000; TEAM_SETUP claims 5173 and a nonexistent `VITE_API_BASE_URL` reader.
- **Remaining / dependencies:** Agree on local ports/origins; then align proxy, CORS, docs, and a safe mock toggle. Depends on preserving cookie/CSRF behavior.
- **Branch:** `fix/local-api-integration`.
- **Tests:** Browser/API smoke test against local backend; cookie/CSRF and CORS tests; frontend build.
- **Contract/schema/frontend:** Frontend config + setup docs; no API or Prisma change expected.
- **Risk / acceptance:** Avoid making mock role switching an authorization mechanism. Accept when the frontend reaches only `/api/v1` on the intended local API and a session login works with CSRF.

#### P0.2 Production safety and shared-service approval gate

- **Status:** `PARTIAL` (development safeguards documented; production operations absent/unverified).
- **Evidence:** `backend/SECURITY-OPERATIONS.md`, `.env.example`, `backend/src/app.ts`; Vercel/residency matrix in API contract §14.
- **Remaining / dependencies:** Before real company data: verify Vercel function region, CDN processing, database/storage/backup/log/AI regions, TLS/proxy/CORS, MFA policy, shared rate-limit store, log policy, backup/restore, least-privilege DB account, and legal/data-residency sign-off.
- **Branch:** `chore/production-readiness` (after deployment architecture is authorized).
- **Tests:** Deployment security review, proxy/CORS/session tests, restore exercise, multi-instance rate-limit test; no production data during testing.
- **Contract/schema/frontend:** Mostly operations/config; contract policy may need an approved location decision; no frontend redesign.
- **Risk / acceptance:** Do not deploy or enable real AI/data before every service location and recovery control is verified and approved.

#### P0.3 Add coverage for business-date boundaries and idempotency key reuse

- **Status:** `PARTIAL` (logic exists; edge behavior lacks test coverage).
- **Evidence:** work-order filter schema requires offset timestamps; repository uses inclusive `createdAt` gte/lte. Reading duplicate-key catch returns an existing reading; current integration test covers same-body retry, not changed-body reuse.
- **Remaining / dependencies:** Add boundary tests for start/end instants expressed in `Asia/Kolkata`, and decide/test whether reusing a key with a different payload returns conflict or the original response. Do not claim a date bug without failing evidence.
- **Branch:** `test/data-integrity-boundaries`.
- **Tests:** PostgreSQL local integration tests at exact bounds, just-outside bounds, duplicate identical payload, duplicate changed payload, and concurrent retry.
- **Contract/schema/frontend:** No change if existing contract covers behavior; otherwise propose the smallest contract rule before implementation. No frontend redesign.
- **Risk / acceptance:** Queries must include the entire inclusive business-date range; idempotency behavior must be deterministic and explicitly documented.

#### P0.4 Gate database integration fixtures before any DB connection

- **Status:** `MISSING` (current suite-level safety gate is incomplete).
- **Evidence:** `backend/test/database.integration.test.ts` registers `beforeAll` at lines 56 onward and `afterAll` at line 92 at file scope; both are outside `databaseDescribe`, which is `describe.skip` when `ASTRAK_DB_INTEGRATION` is false. Those hooks connect and perform deletes/updates. The loopback, test-name, production, and synthetic-password checks are conditional on the flag being true. `backend/test/setup.ts` uses `DATABASE_URL ??= localTestUrl`, so a caller-supplied URL is preserved.
- **Remaining / dependencies:** Gate import/setup/hooks/cleanup entirely behind opt-in or separate DB test config; enforce a loopback hostname and test/smoke database name before constructing/connecting Prisma for the DB suite, regardless of flag path. Ensure ordinary unit tests do not import or execute DB fixtures.
- **Branch:** `fix/gate-database-test-fixtures`.
- **Tests:** With integration disabled, assert no DB connection or lifecycle hook runs. With a remote URL, assert immediate refusal before a network attempt even if a developer forgets an opt-in flag. Run the intended DB suite only against disposable loopback PostgreSQL and verify cleanup is limited to namespaced synthetic records.
- **Contract/schema/frontend:** Backend test infrastructure only; no API, database migration, or frontend change.
- **Risk / acceptance:** This can mutate any database URL that reaches the unguarded hooks. Acceptance requires proving default `npm test` cannot connect/write and opt-in test mode rejects all non-loopback targets before Prisma access.

### P1 — Core functionality needed for a coherent application

#### P1.1 Integrate existing auth, projects/sites, readings, and work orders into frontend

- **Status:** `PARTIAL` (backend slices exist, UI uses mocks).
- **Evidence:** API wrappers in `frontend/src/api/`; server routes in backend §7; `USE_MOCK=true`.
- **Remaining / dependencies:** Agree port config, disable mocks only through an approved control, map real envelopes/errors, add loading/error states and forms for implemented reading/work-order flows.
- **Branch:** `feature/frontend-core-api-integration`.
- **Tests:** Contract-aligned mock tests, local end-to-end cookie/CSRF/scope test, frontend build.
- **Contract/schema/frontend:** Frontend integration; no backend contract change expected if requests match OpenAPI.
- **Risk / acceptance:** Server authorization remains authoritative; UI changes preserve existing design.

#### P1.2 Equipment and reference-data management

- **Status:** `PLACEHOLDER` in UI; `MISSING` in backend writes.
- **Evidence:** `EquipmentListPage.jsx` uses mock filtering; no equipment router; current Prisma `Equipment` lacks category/type/specification/history relations described by contract.
- **Remaining / dependencies:** Add managed categories/reference data, list/detail/create/update/status/decommission, current-location integrity, lifecycle/timeline, and validated provenance-preserving historical imports.
- **Branch:** `feature/equipment-register`.
- **Tests:** RBAC/scope, uniqueness, project/site foreign-key invariants, audit, import validation/idempotency, migration integration tests.
- **Contract/schema/frontend:** Schema/migrations + backend routes; contract change only if a concrete defect is identified; frontend integration by Antigravity.
- **Risk / acceptance:** No import writes without preview/validation and provenance; location/status history must be recoverable and scoped.

#### P1.3 User, assignment, profile, and password administration

- **Status:** `PARTIAL` (login/session only; UI uses mocks/read-only data).
- **Evidence:** `backend/src/auth/routes.ts` has login/session/logout only; `ProfilePage.jsx` is read-only; `UserManagementPage.jsx` reads `mockUsers`; schema has user/project/site/grant rows but no invitation/reset-token models.
- **Remaining / dependencies:** Invitations, password reset/change, profile updates, role/status/scope/grant administration, session invalidation, and audited privilege changes. Reconcile recommended normalized permission tables vs current enum/static policy before design.
- **Branch:** `feature/user-access-management`.
- **Tests:** Password policy, reset token single-use/expiry/enumeration resistance, privilege checks, session revocation, CSRF, project/site scope, atomic audits.
- **Contract/schema/frontend:** Requires contract-backed endpoints and Prisma migration; integrate existing UI only after APIs are ready.
- **Risk / acceptance:** No frontend-supplied role/scope authority; every grant/change is audited and testable.

#### P1.4 Requirements and allocation reservation lifecycle

- **Status:** `PLACEHOLDER` frontend; `MISSING` backend/schema.
- **Evidence:** `AllocationListPage.jsx` and `RequirementListPage.jsx` are static affordances; no related Prisma models/routes. Contract requires Project Manager request, Project Director approve/reject, inclusive date reservations, conflict prevention transactionally.
- **Remaining / dependencies:** Requirements/availability, draft submission, approvals, reservations, schedule/dispatch/deploy/release/cancel, conflict visibility, equipment hold checks. Depends on equipment/location integrity.
- **Branch:** `feature/allocation-workflow`.
- **Tests:** PostgreSQL concurrent overlapping requests, rejection/retry, idempotency, authorization/self-approval, date-boundary and scope tests.
- **Contract/schema/frontend:** New contract schemas only if needed; Prisma migration and backend routes; frontend form integration.
- **Risk / acceptance:** Competing reservations cannot both commit; approval rechecks eligibility inside the same transaction.

#### P1.5 Maintenance alert thresholds, holds, and remaining work-order transitions

- **Status:** `PARTIAL`.
- **Evidence:** Work-order/task slice exists; enum includes unsupported `DRAFT`, `AWAITING_PARTS`, `CANCELLED`; maintenance summary has fixed 50-hour upcoming default and no scheduler/configuration route.
- **Remaining / dependencies:** Add only contract-authorized schedule/alert configuration, durable idempotent alert jobs, hold/clearance enforcement across allocation/return-to-service, and any owner-approved draft/parts/cancel workflows.
- **Branch:** `feature/maintenance-alerts-and-holds`.
- **Tests:** Verified-hours-only thresholds, exactly-at/above/below thresholds, concurrency, atomic audit/outbox, hold blocking and verified clearance.
- **Contract/schema/frontend:** Confirm transitions/threshold behavior before expanding; likely Prisma migration and backend operations; frontend workflow integration.
- **Risk / acceptance:** Unverified readings never trigger official cycles; work-order verification never changes official hours; no enum value is exposed as an operational workflow before supported.

#### P1.6 Hour-reading corrections, meter events, and historical import

- **Status:** `PARTIAL` (submit/verify only).
- **Evidence:** `ReadingStatus` contains correction-related statuses, but current `HourReading` has no supersession/reason fields; `readingDto` returns those as `null`; correction and meter-event routes/models are absent.
- **Remaining / dependencies:** Implement immutable correction/supersession chain, meter reset/replacement events, import validation/commit with source provenance and audit.
- **Branch:** `feature/reading-corrections-and-imports`.
- **Tests:** No alteration of original readings, explicit reasons, verified-hour calculation around meter resets, provenance, duplicate import, scope and concurrency.
- **Contract/schema/frontend:** Contract-defined routes/schema, Prisma migration, tests; frontend forms/integration.
- **Risk / acceptance:** Official totals remain explainable from verified records and preserve all originals.

### P2 — Remaining product features

#### P2.1 Movement, breakdown, and repair lifecycle

- **Status:** `PLACEHOLDER` frontend; `MISSING` backend.
- **Evidence:** Static pages; no movement/breakdown/repair models or routes in current schema/source.
- **Remaining / dependencies:** Implement scope-aware request/approval/dispatch/receipt, breakdown and repair states, return-to-service/safety verification, asset history. Depends on equipment and audit foundation.
- **Branch:** `feature/movement-repair-workflows`.
- **Tests:** State transition matrix, unsafe-hold prevention, transactional scope/audit, concurrent status changes.
- **Contract/schema/frontend:** Contract routes exist; add Prisma migration and backend APIs; integrate pages.
- **Risk / acceptance:** Equipment cannot be allocated/returned operationally while repair/safety holds remain uncleared.

#### P2.2 Notifications and polling

- **Status:** `PLACEHOLDER` frontend; `MISSING` backend.
- **Evidence:** `NotificationsPage.jsx` uses mock data and inert mark-all button; no notification table/routes. Contract approves in-app polling, not external channels.
- **Remaining / dependencies:** Persist scoped notifications, count/list/read/read-all endpoints, idempotent generation from approved events, polling interval/error policy.
- **Branch:** `feature/in-app-notifications`.
- **Tests:** Recipient scope, read state, idempotency, repeated polling, no external delivery.
- **Contract/schema/frontend:** Contract exists; Prisma migration/backend routes and UI integration required.
- **Risk / acceptance:** No external email/SMS/push without explicit approval; no cross-scope notification leakage.

#### P2.3 Reports, analytics, exports, and dashboard APIs

- **Status:** `PLACEHOLDER` frontend; `MISSING` backend.
- **Evidence:** Dashboard/report/analytics mock data and pages; no dashboard/report/analytics route; policy is in contract.
- **Remaining / dependencies:** Deterministic scoped calculations, `Asia/Kolkata` date handling, INR, 25,000-row synchronous limit, private stream and async jobs above limit.
- **Branch:** `feature/reporting-and-analytics`.
- **Tests:** Formula tests, data scope, inclusive dates, 25,000/25,001 row boundary, private download authorization, async job lifecycle.
- **Contract/schema/frontend:** Contract/OpenAPI schemas; new job/storage implementation and likely schema; frontend filters/export integration.
- **Risk / acceptance:** Only verified operating-hour deltas; never leak private exports or report unauthorized rows.

#### P2.4 Attachments and private file storage

- **Status:** `MISSING`.
- **Evidence:** No attachment model, upload parser, storage adapter, malware scan, or route; work-order detail currently emits empty attachments.
- **Remaining / dependencies:** Implement approved formats, 25 MiB limit, quarantine/scan, private owner-scoped downloads, retention/delete behavior, storage/region selection.
- **Branch:** `feature/private-attachments`.
- **Tests:** MIME/signature mismatch, oversize, malware rejection/quarantine, scope, private download, retention/deletion, storage failure atomicity.
- **Contract/schema/frontend:** Contract/OpenAPI already describe requirements; Prisma migration and storage adapter/APIs; upload UI.
- **Risk / acceptance:** No public object URLs; storage and scan locations must be approved before production files.

#### P2.5 AI contextual insights and provider operations

- **Status:** `PARTIAL` (orchestrator only); UI is placeholder.
- **Evidence:** `backend/src/ai/orchestrator.ts` allowlists aliases, checks authorized input/output refs, validates strict result/table/chart schemas and falls back in configured order; no route/adapters; `AI_ENABLED=false` by default.
- **Remaining / dependencies:** Domain-scoped AI routes, real approved provider adapters, provider status/interactions/settings, deterministic business-rule context, privacy/data-sharing controls and validated regions.
- **Branch:** `feature/ai-operations-assistant`.
- **Tests:** Provider allowlist/fallback/timeouts, invalid schemas, out-of-scope record references, provider outage, no unauthorized data passed, no mutation/approval by AI.
- **Contract/schema/frontend:** Existing API schemas; persistence/migrations likely for settings/interactions; UI integration.
- **Risk / acceptance:** Keep provider independent, central policy authoritative, AI advisory only; never enable real calls until owner approves providers and data-sharing locations.

#### P2.6 Audit query and governance

- **Status:** `PARTIAL` (transactional write events only; no API/UI data integration).
- **Evidence:** `AuditEvent` model and reading/work-order transactional inserts; audit screen is hardcoded; no audit event read route or append-only DB enforcement.
- **Remaining / dependencies:** Scoped audit search/export/read, auth/security events, retention/integrity controls, least-privilege DB role or DB-enforced immutability strategy.
- **Branch:** `feature/audit-log-api`.
- **Tests:** Every mutation/event atomic, authorization/scope, immutable behavior, redaction and pagination.
- **Contract/schema/frontend:** Contract APIs exist; add backend endpoints and possibly DB guard/migration; connect audit UI.
- **Risk / acceptance:** Privileged audit access is logged; audit data cannot be changed through app routes and its tamper controls are explicit.

### P3 — Polish, optimization, and deployment readiness

#### P3.1 CI, OpenAPI semantic validation, release operations

- **Status:** `MISSING` in repository automation; local contract scripts exist.
- **Evidence:** No `.github/workflows/` or Vercel config found; no full OpenAPI semantic validator dependency found in frontend/backend package manifests.
- **Remaining / dependencies:** Add CI after owner approval: lint/build/unit tests, safe OpenAPI 3.1 validator, Prisma validation/migration checks, secret scanning. Document branch rules and release workflow.
- **Branch:** `chore/ci-and-contract-validation`.
- **Tests:** CI dry run on feature branch; validate no CI path connects to shared Neon.
- **Contract/schema/frontend:** Build/test automation only unless validator discovers a concrete spec issue.
- **Risk / acceptance:** CI must use synthetic/local or disposable DB credentials and never log secrets.

#### P3.2 Production performance and observability

- **Status:** `PARTIAL`/`UNVERIFIED`.
- **Evidence:** Pino and health routes exist; in-memory limits; no durable queue, metrics, storage/log-region config, or restore evidence.
- **Remaining / dependencies:** Select shared rate-limit store, queue, metrics/log sink, retention, backups and verified Vercel/Neon topology after residency approval.
- **Branch:** `chore/production-operations`.
- **Tests:** Load, failure-mode, restore, multi-instance session/limit, regional behavior.
- **Contract/schema/frontend:** Deployment/config and possibly ops docs; no UI redesign.
- **Risk / acceptance:** Demonstrate recovery and regional compliance before company data.

## 16. Known bugs, inconsistencies, and unresolved questions

### Confirmed documentation/config inconsistencies

- Contract/OpenAPI/implementation-plan approval metadata still says draft or awaiting approval even though the owner approved the shared baseline. Resolve version/status metadata explicitly.
- `TEAM_SETUP.md` Vite port and `VITE_API_BASE_URL` statements disagree with `frontend/vite.config.js` and `frontend/src/utils/constants.js`.
- `backend/README.md` says work orders are unimplemented and maintenance items are empty, contrary to the present maintenance route/repository.
- Frontend live API mode is not viable with default ports; mock mode is pinned true.
- Contract §9’s recommended schema contains many tables/attributes absent from current migrations; treat them as planned, not existing.

### Unresolved decisions / verification

- Confirm all rows in shared Neon are synthetic and establish backup/restore/PITR evidence before any shared data-affecting operation. This audit intentionally did not read row contents.
- Confirm whether same idempotency key with a changed request body must conflict or return the original result.
- Add tests for business-zone boundaries; current contract uses explicit-offset RFC 3339 timestamps and code compares inclusive instants.
- Choose whether equipment current project/site fields need database-level foreign keys or another invariant.
- Choose audit tamper/immutability controls and ensure auth events are captured.
- Verify production provider/service locations, data residency, Vercel region compatibility, backup/log/AI locations, MFA and multi-instance proxy/rate-limit behavior.
- Verify GitHub main protection, collaborator invitations, repository plan, and separate Neon access; none are proven by Git refs.
- Local PostgreSQL service/version and local migration alignment are unverified. Backend security documentation reports a prior local native PostgreSQL 18.4 smoke run, but it was not independently repeated in this audit.
- Full OpenAPI semantic validation was not performed; YAML parsing and local refs passed.

## 17. Exact next steps for the friend

1. Accept the GitHub collaborator invitation (if/when sent). Ask separately for Neon access only if the owner approves it. **Invitation status is unverified.** Never ask for credentials in a GitHub issue or shared chat.
2. Clone: `git clone https://github.com/Siddharthh44/Astrak.git`, then `cd Astrak`.
3. Confirm `git status --short --branch` and `git log -1 --oneline`; current published baseline is `40e499e` on `main`.
4. Install Node.js 20+ and local PostgreSQL 15+ (or newer supported version). Create `backend/.env` from `backend/.env.example`, and set independent local development credentials in a local editor. Do not share or commit `.env`.
5. Run `npm ci` and `npm run db:generate` from `backend/`; apply existing migrations only to the intended local database. Run backend `npm run dev`.
6. Run `npm ci` and `npm run dev` from `frontend/`. Current Vite configuration starts on port 3000 and current code stays in mock mode. Do not expect live API integration until the port/proxy mismatch is resolved.
7. **Do not run either backend test command yet.** First fix backlog P0.4 and review the change. Then run ordinary unit tests with DB hooks proven inactive. For DB integration, use only a dedicated disposable loopback database whose name contains `test` or `smoke`; verify the host guard rejects remote URLs before any connection. Use synthetic records only.
8. Before coding, review this backlog, contract/OpenAPI, and current Git tree; choose one coherent item, create a feature branch, and ask the owner if it requires any contract/policy change.
9. Coordinate Prisma migration generation with the other developer: one migration author at a time; review SQL, test locally, commit forward migration with code/contract/tests, then use a pull request. Do not experiment on shared Neon.
10. Open a pull request against `main`, report exact changes/tests/security/schema impact, and wait for owner approval. Do not push directly to `main`.

Never send `.env` values, database URLs, passwords, API keys, tokens, cookies, private keys, seed passwords, real project/personnel data, or session identifiers through GitHub, this document, prompts, or shared chats. Use a secure secret manager/channel if the owner authorizes credential exchange.

## 18. Instructions for the next AI coding agent

Copy-ready prompt:

```text
You are continuing Astrak in an existing shared repository. Before any edits, read ASTRAK_HANDOVER.md, README.md, TEAM_SETUP.md, docs/api-contract.md, and docs/openapi.yaml. Treat the handover as an audited snapshot, then verify current code and Git state rather than assuming it is unchanged.

First inspect `git status --short --branch`, `git branch -vv`, and the recent commit. Confirm the branch. Never discard, reset, clean, overwrite, or silently reformat the developer's uncommitted work. Never push directly to `main`. Start from an up-to-date main only after verifying the worktree is clean or safely preserving changes, then create a dedicated feature branch before implementation.

Preserve React 18 + Vite, existing Vanilla CSS design, TypeScript + Express, Prisma 6.12.0, PostgreSQL, `/api/v1`, server-side session cookies, CSRF, all six canonical roles, and backend-enforced permissions/scope. There is no Auditor role. Do not replace sessions with JWT. Do not redesign or regenerate the frontend. Verify every behavior in source; a page or OpenAPI entry is not proof of implementation.

Use docs/api-contract.md and docs/openapi.yaml as the approved API source of truth. If a concrete contract defect is found, stop and document the evidence and smallest proposed correction before changing the shared contract. Keep tests, API schemas, migrations, and implementation aligned. Official operating hours change only on verified readings; work-order maintenanceHours must match the latest verified reading at completion; work-order verification must never change official hours.

Use synthetic data only. Never run tests, seeds, resets, db push, destructive SQL, or unreviewed migration operations against shared Neon. Integration tests must target the guarded local loopback test database. Before any shared Neon change, establish approval, migration SQL, a restore/recovery plan, and an approved change procedure. A Git revert does not roll back database changes. Do not expose credentials or real data in output, files, logs, commits, or prompts.

Do not alter GitHub or Neon settings, deploy, or change production data without explicit authorization. Follow feature branch -> tests/diff review -> commit/push branch -> pull request -> owner approval. If current source, contract, migration history, or safe recovery path is inconsistent, stop and report the conflict rather than guessing.

At completion, report exact files changed, endpoints affected, migration/schema effects, tests actually run and pass/fail outcomes, security/scope impact, limitations, and the feature branch/PR status. Do not claim unrun tests or undocumented behavior as verified.
```

## 19. Change log for this handover document

- **2026-10-12:** Created from read-only inspection of local source, current `main`/`origin/main`, the approved contract package, Prisma schema/migrations, and safe read-only Neon identity/migration/table checks. Ran only documentation-shape/role scripts and Prisma/OpenAPI parse/ref validation. No application code, migrations, configuration, database rows/schema, Git history, GitHub settings, Neon settings, frontend code, or deployment state was changed. The new file itself is intentionally uncommitted for owner review.
