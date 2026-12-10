# Requirements Workflow Implementation Plan

## Primary goal

Replace the static Requirements screen with a real, scoped workflow where authorized users can create and edit draft equipment requirements, submit them for review, and where authorized directors can approve, partially fulfill, or reject them using the existing session, CSRF, RBAC, allocation, and audit foundations.

## Scope and completion boundary

This plan covers the smallest complete Requirements workflow:

- Requirement persistence and migration.
- Scoped list, detail, create, draft update, submit, review, and availability APIs.
- Linking allocations to requirements without trusting client-supplied scope or availability.
- Live frontend list, filters, create form, and status actions.
- Integration coverage for permissions, scope, CSRF, optimistic versioning, review, availability, and allocation linkage.

Explicitly deferred:

- AI allocation recommendations (`POST /requirements/{requirementId}/allocation-recommendations`).
- Equipment-category management and a `Category` relation; `categoryId` remains a nullable UUID until that domain exists.
- A separate review-start endpoint unless product direction requires an explicit `UNDER_REVIEW` transition.
- Requirements detail route, rich allocation editor, attachments, and full fulfillment automation beyond the minimum server-derived availability behavior.

## Phase 0 — Documentation discovery and decisions

**How this serves the primary goal:** It prevents the implementation from silently choosing behavior that changes authorization, contract semantics, or allocation meaning.

### What to implement

No production code. Record decisions before implementation for the contract ambiguities identified in discovery:

1. Whether `POST /requirements/{requirementId}/review` may transition directly from `SUBMITTED` to a final decision, or whether an explicit `UNDER_REVIEW` step is required despite there being no review-start endpoint.
2. Whether `ESCALATE` is rejected as unsupported or mapped to an existing persisted state. Do not add an `ESCALATED` enum value without approval.
3. Which allocation statuses count toward `availableQuantity`, `shortfallQuantity`, `confirmedAvailability`, and `FULFILLED`.
4. Whether `from` and `to` are implemented on `GET /requirements`, since `docs/api-contract.md` describes them but the current OpenAPI operation does not.
5. Whether a requester may review their own requirement. Recommended default: reject self-review.

### Allowed APIs and existing patterns

- Requirement endpoints and request/response shapes: `docs/api-contract.md:290-315`, `docs/openapi.yaml:558-647` and `docs/openapi.yaml:1713-1750`.
- Canonical statuses and fields: `docs/api-contract.md:99-125`, `docs/api-contract.md:186-225`.
- Permission names: `backend/src/auth/policy.ts:11-49` and `frontend/src/auth/permissions.js:21-31`.
- Authentication, CSRF, and validation middleware: `backend/src/auth/middleware.ts:8-59`, `backend/src/http/validation.ts:5-15`.
- Scoped paginated route/repository behavior: `backend/src/projects/routes.ts:25-50`, `backend/src/db/prisma-repository.ts:109-161`.
- Transaction, version, lock, audit, and notification style: `backend/src/allocations/routes.ts:54-118`.
- Frontend API client and mutation/query style: `frontend/src/api/projects.api.js:1-15`, `frontend/src/api/client.js:17-32`, `frontend/src/pages/allocations/LiveAllocationPage.jsx:7-25`.

### Verification checklist

- Confirm all chosen behaviors have a corresponding contract reference or an explicit documented decision.
- Confirm no new permission key, role, state, or endpoint parameter is invented.
- Confirm the plan preserves server-side sessions, HttpOnly cookies, CSRF headers, backend scope enforcement, and additive Prisma migrations.

### Anti-pattern guards

- Do not treat the frontend page or OpenAPI declaration as proof that a backend operation exists.
- Do not use frontend role checks as authorization.
- Do not add `ESCALATED` merely because `ESCALATE` appears in the review request.
- Do not edit an applied migration or use `prisma db push`, reset, or destructive shared-database commands.

## Phase 1 — Prisma model and forward migration

**How this serves the primary goal:** It gives requirements a durable, auditable representation that can be safely referenced by allocations and queried by the live page.

### What to implement

Copy the existing additive migration style from `backend/prisma/migrations/20261121000000_allocations/migration.sql:1-31` into a new timestamped migration and update `backend/prisma/schema.prisma`:

1. Add `RequirementStatus` with the contract values:
   `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `PARTIALLY_FULFILLED`, `REJECTED`, `FULFILLED`, `CANCELLED`.
2. Add the contract `Priority` enum, using the exact values from the OpenAPI/schema package.
3. Add `Requirement` with:
   - UUID primary key.
   - `projectId`, nullable `siteId`, nullable `categoryId`.
   - `equipmentType`, JSON `specifications`, positive `quantity`.
   - `requiredFrom`, nullable `requiredThrough`, nullable positive `expectedDurationDays`.
   - `priority`, `requestedById`, `justification`, `status` defaulting to `DRAFT`.
   - Nullable server-derived `availableQuantity` and `shortfallQuantity`.
   - Optimistic concurrency `version` defaulting to `1`.
   - `createdAt` and `updatedAt`.
4. Add relations from `Project`, `Site`, `User`, and `Allocation` to `Requirement`.
5. Convert `Allocation.requirementId` into an optional Prisma relation/FK to `Requirement`; do not rewrite the existing allocations migration.
6. Add database checks for positive quantity, positive duration when present, and `requiredThrough >= requiredFrom` where supported by the current Prisma migration style.
7. Add query indexes for project/status/date and site/status/date. Add equipment type/status/date only if the schema and query plan need it.

### Documentation references

- Resource fields: `docs/api-contract.md:196`.
- Status values: `docs/api-contract.md:107`, `docs/openapi.yaml:1510`.
- Schema/index guidance: `docs/api-contract.md:548-556`.
- Existing schema relations and audit fields: `backend/prisma/schema.prisma:138-175`, `backend/prisma/schema.prisma:303-350`.
- Existing migration style: `backend/prisma/migrations/20261121000000_allocations/migration.sql:1-31`.

### Verification checklist

- Run `npx prisma validate`.
- Run `npx prisma generate`.
- Review generated SQL for unintended drops, rewrites, or data loss.
- Confirm the new migration is additive and does not modify existing migration files.
- Confirm existing allocation and maintenance schema relations remain valid.

### Anti-pattern guards

- Do not add a category table just to make `categoryId` relational; that is separate scope.
- Do not change existing enum values or reorder applied migrations.
- Do not make availability a client-owned field.
- Do not apply this migration to shared Neon during implementation or testing.

## Phase 2 — Backend requirements API and domain rules

**How this serves the primary goal:** It makes every Requirements action real, scoped, validated, auditable, and safe for concurrent users.

### What to implement

Add a requirements router and the smallest supporting repository/query helpers, following the existing route and allocation patterns:

1. Add strict Zod schemas for list filters, create, draft patch, submit, review, params, and availability.
2. Implement:
   - `GET /requirements`
   - `POST /requirements`
   - `GET /requirements/:requirementId`
   - `PATCH /requirements/:requirementId`
   - `POST /requirements/:requirementId/submit`
   - `POST /requirements/:requirementId/review`
   - `GET /requirements/:requirementId/availability`
3. Mount the router in `backend/src/app.ts` beside the DB-backed routers at `app.ts:86-89`, preserving the existing `if (db)` dependency boundary.
4. Use `requireAuth(repository)`, the exact `requirements.*` permissions, `requireCsrf` on all state-changing requests, and strict `validate(...)` middleware.
5. Enforce scope at the database query/repository boundary:
   - Project and site must exist.
   - Site must belong to the selected project.
   - Site-scoped actors must have the site assignment.
   - Direct out-of-scope resource lookups should behave as not-found where the contract requires resource non-disclosure.
6. Create requirements as `DRAFT`, with audit events for create and edit.
7. Permit draft edits only for the requester or explicitly authorized scoped manager, with version checking and atomic version increments.
8. Permit submit only for a draft with a matching `expectedVersion`, then audit the transition.
9. Restrict review to the documented reviewer role/permission, reject self-review if that decision is retained, re-read and version-check inside a transaction, validate any linked allocation IDs, calculate server-side availability, update the decision state, and audit the before/after/reason.
10. Return `{ data, meta }` envelopes and paginated metadata matching existing APIs.
11. Return null plus explanatory blocking/missing information when availability cannot be calculated; never turn missing data into a fabricated zero.

### Documentation references

- Endpoint definitions: `docs/openapi.yaml:558-647`.
- Resource and response schemas: `docs/openapi.yaml:1713-1750`.
- Contract validation and scope rules: `docs/api-contract.md:138-182`, `docs/api-contract.md:439-460`.
- Existing route schemas and transactions: `backend/src/allocations/routes.ts:11-18`, `backend/src/allocations/routes.ts:54-97`.
- Existing app mount pattern: `backend/src/app.ts:81-90`.
- Existing auth policy and middleware: `backend/src/auth/policy.ts:11-49`, `backend/src/auth/middleware.ts:8-59`.

### Verification checklist

- Test each endpoint with valid and invalid bodies, unknown fields, invalid UUIDs, invalid date ranges, and invalid quantities.
- Verify `401`, `403`, `404`, `409`, and validation errors use the existing error envelope.
- Verify audit records are written atomically with state changes.
- Verify stale versions cannot overwrite newer drafts or review decisions.
- Verify no requirement data is returned outside project/site scope.
- Verify availability is computed from current server data and allocation statuses, not request payloads.

### Anti-pattern guards

- Do not copy the allocation router's broad `403` scope behavior blindly where requirement detail must return `404` for inaccessible resources.
- Do not accept `availableQuantity`, `shortfallQuantity`, `status`, `requestedById`, or `version` from create/update clients.
- Do not introduce a requirements service layer unless existing repository boundaries cannot support the route.
- Do not add a separate review-start route without a contract decision.

## Phase 3 — Allocation integration

**How this serves the primary goal:** It connects approved requirements to actual equipment reservations instead of leaving the Requirements page as an isolated tracker.

### What to implement

Update the existing allocation code only where required to support requirement linkage:

1. Remove the current `requirementId` unsupported guard in `backend/src/allocations/routes.ts:70-89`.
2. On allocation create and draft update:
   - Verify the requirement exists and is visible to the actor.
   - Verify the requirement belongs to the same project and compatible site.
   - Reject mismatched or out-of-scope requirement IDs.
   - Preserve requirement status and allocation authorization rules.
3. On allocation review or status transitions, update requirement fulfillment fields/status only through a transaction using the agreed availability semantics.
4. Include requirement linkage in allocation DTOs and requirement detail responses where the contract defines it.
5. Preserve the existing equipment lock, overlap detection, optimistic version, audit, and notification behavior from `backend/src/allocations/routes.ts:91-115`.

### Documentation references

- Allocation requirement field and lifecycle: `docs/api-contract.md:197`, `docs/api-contract.md:450-460`.
- Allocation API map: `docs/implementation_plan.md:456-459`.
- Existing allocation validation and transaction flow: `backend/src/allocations/routes.ts:14-17`, `backend/src/allocations/routes.ts:70-115`.
- Availability policy: `docs/allocation-availability.md`.

### Verification checklist

- A valid in-scope `requirementId` is accepted by allocation creation and draft update.
- A mismatched project/site requirement is rejected.
- An out-of-scope requirement cannot be probed through allocation errors.
- Existing allocation creation, review, conflict, dispatch, deploy, release, and cancellation tests remain green.
- Requirement availability and fulfillment values change only through transactional server logic.

### Anti-pattern guards

- Do not trust a requirement ID as proof of project or site authorization.
- Do not allow a requirement to reserve equipment merely because it is `DRAFT` or `SUBMITTED`.
- Do not bypass the existing equipment lock or overlap check.
- Do not let frontend status or availability values drive allocation decisions.

## Phase 4 — Live frontend Requirements page

**How this serves the primary goal:** It replaces the placeholder card with the actual workflow users need to create, submit, review, and monitor requirements.

### What to implement

1. Add `frontend/src/api/requirements.api.js` following `frontend/src/api/projects.api.js:1-15` and the existing Axios client:
   - list requirements.
   - get requirement detail.
   - create requirement.
   - patch a draft.
   - submit with `expectedVersion`.
   - review with the documented review body.
   - fetch availability.
2. Replace the static body of `frontend/src/pages/requirements/RequirementListPage.jsx:6-37` with a live paginated view.
3. Add only the minimum UI controls:
   - Project, site, status, and priority filters.
   - Table/list rows showing requirement type, quantity, date range, priority, status, availability, and shortfall from server values.
   - Authorized create form with project, optional site, equipment type, quantity, dates, priority, justification, and optional specifications if the contract requires them for creation.
   - Draft edit and submit actions for authorized users.
   - Review controls for authorized directors/admins.
   - Loading, empty, validation, conflict, permission, and server-error states.
4. Use `useAuth().hasPermission(...)` only for presentation gating. The backend remains authoritative.
5. Use existing session/CSRF behavior through `apiClient`; do not add tokens, local persistence, or a second state/auth mechanism.
6. Keep the existing route in `frontend/src/App.jsx:74` and sidebar permission behavior in `frontend/src/components/layout/Sidebar.jsx:50`.

### Documentation references

- Frontend API style: `frontend/src/api/projects.api.js:1-15`, `frontend/src/api/client.js:17-32`.
- Query/mutation and error handling pattern: `frontend/src/pages/allocations/LiveAllocationPage.jsx:7-25`.
- Current placeholder: `frontend/src/pages/requirements/RequirementListPage.jsx:6-37`.
- Existing permissions and auth: `frontend/src/auth/AuthContext.jsx`, `frontend/src/auth/permissions.js`.
- Contract fields and transitions: `docs/openapi.yaml:558-647`, `docs/api-contract.md:196-205`.

### Verification checklist

- Build the frontend successfully.
- Confirm the page makes only the documented `/requirements` requests.
- Confirm the page does not render fabricated fallback records when the API is unavailable.
- Confirm unauthorized actions are hidden but backend `403` responses are still handled.
- Confirm a create → submit → review flow updates the list using server response values.
- Confirm stale-version conflicts tell the user to refresh rather than silently retrying a mutation.

### Anti-pattern guards

- Do not calculate availability, fulfillment, or permission in React.
- Do not add mock fallback data to live mode.
- Do not add a new visual system or redesign unrelated pages.
- Do not add AI recommendations, allocation creation, or a full detail route in this minimum slice.

## Phase 5 — Tests and migration-backed verification

**How this serves the primary goal:** It proves the workflow is safe under the authorization, concurrency, and data-integrity conditions that matter in real use.

### What to implement

Add gated local integration coverage to `backend/test/database.integration.test.ts`, reusing its existing synthetic IDs, login helpers, cleanup, and safety guard:

1. Manager creates a draft in an assigned project; response is `201`, status is `DRAFT`, version is present, and create audit exists.
2. Missing CSRF and missing `requirements.create` are rejected.
3. Out-of-scope project/site creation and direct lookup are rejected without data leakage.
4. Draft patch updates allowed fields; non-draft patch is rejected.
5. Submit requires matching version and transitions to `SUBMITTED`; stale/repeated versions conflict.
6. Director review succeeds with a valid decision; requester self-review is rejected if that policy is selected; invalid state/version/decision fails; review audit contains reason and before/after.
7. Detail and availability responses contain only scoped allocations and deterministic server-derived values.
8. Allocation create/draft update accepts a valid requirement link and rejects mismatched/out-of-scope links.
9. Existing allocation, notification, auth, scope, CSRF, and maintenance tests remain green.

Add focused unit tests only for pure helpers if they are introduced; do not expand `MemoryRepository` solely to avoid the existing gated Prisma integration pattern.

### Documentation references

- Integration suite gate and lifecycle: `backend/test/database.integration.test.ts:13-31`, `backend/test/database.integration.test.ts:64-128`.
- Existing auth/scope/workflow assertions: `backend/test/database.integration.test.ts:130-218` and following tests.
- Database safety tests: `backend/test/database-safety.test.ts` and `backend/test/helpers/database-safety.ts`.

### Verification checklist

- Run `npx prisma validate` and `npx prisma generate`.
- Run backend build.
- Run ordinary unit tests with integration disabled and verify no database connection occurs.
- Run integration tests only against a disposable loopback database named with `test` or `smoke`.
- Run frontend build and contract-shape checks.
- Review `git diff`, migration SQL, route mounting, and all changed callers.
- Confirm no test or script points to shared Neon.

### Anti-pattern guards

- Never run the database integration suite against shared Neon or production.
- Do not weaken the database safety gate to make tests pass.
- Do not claim migration-backed behavior is verified if the local database tests were not run.
- Do not add automatic mutation retries for version conflicts.

## Final acceptance criteria

The implementation is complete when:

- The Requirements page no longer displays the foundation placeholder.
- Authorized users can create, edit, and submit scoped requirements.
- Authorized reviewers can make the approved review decisions.
- Availability and fulfillment-related values come from backend data and transactions.
- Allocations can reference valid requirements safely.
- All state-changing routes require CSRF and enforce backend permissions/scope.
- Audit events exist for create, edit, submit, and review transitions.
- Prisma migration, backend build/tests, frontend build, and relevant contract checks pass.
- No applied migration, shared database, session model, role identifier, or unrelated frontend design was changed.

## Known risks requiring explicit product confirmation

- `ESCALATE` has no matching persisted status.
- The contract contains `UNDER_REVIEW` but no review-start endpoint.
- The contract prose and OpenAPI disagree on requirement date filters.
- The contract does not fully define which allocation statuses count as supply or when a requirement becomes `FULFILLED`.
- `categoryId` has no current category model or relation.
