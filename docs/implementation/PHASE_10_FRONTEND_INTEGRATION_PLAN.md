# Phase 10 frontend integration plan

Prepared 9 December 2026 from the current React routes and the locally verified backend contract. Phase 9 local MVP acceptance is established. Phase 10.1 frontend integration is now authorized and in progress; see `FRONTEND_PHASE_10_1_REPORT.md` for current measured progress and blockers. This work does not authorize Phase 10.2 or later, backend changes, or UI/UX refinement. Use `docs/openapi.yaml` for exact schemas and `BACKEND_FINAL_API_VERIFICATION_MATRIX.md` for operation evidence and limits.

## Current synchronized demo baseline

On 9 December 2026, the separately authorized local demo synchronization applied the three rehearsed migrations to `127.0.0.1:5433/astrak_demo`. The database now has 14 checksum-verified migrations and 32 public tables; original business records and SQL-managed constraints, indexes, and defaults are preserved. The five import, export, validation, and maintenance-schedule tables are present and empty. The demo synchronization report records the full evidence.

The backend is available on port 4000 and the existing frontend on port 5173. The frontend is configured for the real backend (`VITE_USE_MOCK=false`, `/api/v1` proxy). Earlier synchronized-demo smoke results are historical evidence only. In the current Phase 10.1 execution, all six local documented demo login attempts returned HTTP 401, so authenticated connected-page checks are not accepted yet. The current status and measurements are in `FRONTEND_PHASE_10_1_REPORT.md`. UI/UX refinement remains last.

## Integration boundary

- Base path: `/api/v1`; the existing `VITE_API_BASE_URL` defaults to that path. Preserve `withCredentials: true` for the HttpOnly session cookie. Do not put session tokens in local storage or URLs.
- Bootstrap with `GET /auth/session`; login with `POST /auth/login`. Keep the returned CSRF token in memory and send `X-CSRF-Token` on every authenticated POST, PUT, PATCH and DELETE. Refresh the session and token after reload. On `401`, clear cached user data and return to login. On `403`, show a permission result; on scoped `404`, do not reveal whether the resource exists elsewhere.
- Parse `{data,meta}` on success and `{error:{code,message,requestId,details?}}` on failure. Show safe field messages from `details`, retain `requestId` for support, and treat `409` version conflicts as a reload action. `503` means an unavailable dependency or disabled AI provider, not an empty result.
- Use the session's effective permissions and assigned `projectIds`/`siteIds` for controls and selectable resources. The server is still the authorization boundary. Roles are `ADMINISTRATOR`, `PROJECT_DIRECTOR`, `PROJECT_MANAGER`, `SITE_SUPERVISOR`, `MAINTENANCE_ENGINEER`, `MANAGEMENT`.
- Lists use `page` starting at 1, `pageSize` no more than 100, documented sort/order/filter fields, and `meta.totalPages`. Reset page when filters change. Business date filters are inclusive in `Asia/Kolkata`; send date-only `YYYY-MM-DD` values where specified and timestamp offsets where required.

### Permission guide for screen integration

| Role | Principal UI actions |
|---|---|
| Administrator | User/permission/settings administration, equipment and project management, audit, all scoped operations. |
| Project Director | Project/site and fleet management, requirement and allocation approval, movement approval/dispatch/receipt, reports. |
| Project Manager | Requirement and allocation request, movement request, scoped readings and reports. |
| Site Supervisor | Scoped movement request/receipt, operating-hour submission, breakdown report. |
| Maintenance Engineer | Work orders, hour verification/correction, repair progression and return-to-service verification. |
| Management | Scoped read-only dashboards, analytics, reports, AI status. |

Read the effective permission array on every session; explicit grants or denials can change the role defaults. A project manager should see only assigned projects and sites, while administrator/director handling follows backend scope rules. Do not infer scope from rows already visible on another screen.

## Existing screen worklist

| Existing routed screen | Current state | Phase 10 integration work | Main endpoints |
|---|---|---|---|
| Login and profile | Session bootstrap, login and own profile are wired. | Verify session expiry/CSRF refresh, password change and error details across reload; remove demo role-switch wording from user flow. | `/auth/login`, `/auth/session`, `/auth/logout`, `/me`, `/auth/password/change` |
| Dashboard | Live dashboard data is wired. | Keep unavailable utilization/idle values as `null` with reasons; show notification count and maintenance summary using scoped queries. | `/dashboard`, `/notifications/count`, `/maintenance/overview` |
| Projects and sites | Live list and mutation clients exist. | Add detail and nested site paging where needed; preserve project/site assignment constraints. | `/projects`, `/projects/{id}`, `/projects/{id}/sites`, `/sites` |
| Equipment | Live list and detail client exist. | Add category catalogue/filter/assignment, nullable uncategorized state, availability dates, lifecycle history and attachments. Keep lifecycle fields out of generic PATCH. | `/equipment`, `/equipment-categories`, `/equipment/{id}/availability`, `/equipment/{id}/timeline`, `/attachments` |
| Requirements | Live list/create/review exists. | Add canonical `categoryId` and specification fields to create/edit, show active category choices, preserve type and exact specs, show availability/recommendation failure states. | `/requirements`, `/equipment-categories`, `/requirements/{id}/availability`, `/requirements/{id}/allocation-recommendations` |
| Allocations | `LiveAllocationPage` has request/review/action controls. | Add linked `requirementId` selection and exact candidate matching, read version before consequential actions, handle allocation dispatch to movement and deploy/receipt state. | `/allocations`, `/requirements`, `/movements` |
| Movements | Routed page is a placeholder; request button has no handler. | Build list/detail, source/destination location selectors, request/approve/dispatch/receive/cancel forms, version conflicts and history. Do not duplicate allocation-linked movement actions. | `/movements`, `/movements/{id}/...` |
| Operating hours | Live reading client exists. | Show submitted vs verified hours, correction/meter event history and verifier constraints; do not treat an unverified submission as official. | `/equipment/{id}/hour-readings`, `/hour-readings/{id}/verify`, `/hour-readings/{id}/corrections`, `/equipment/{id}/meter-events` |
| Maintenance | Live summary and work-order client exist. | Complete task/start/complete/verify UI and maintenance risk states; show safety holds and baseline values. | `/maintenance/overview`, `/work-orders`, `/work-orders/{id}/...` |
| Repairs | Routed page is a placeholder. | Implement breakdown report, status and return-to-service workflow with safety checks and linked work order. | `/breakdowns`, `/breakdowns/{id}/status`, `/breakdowns/{id}/return-to-service` |
| Notifications | Live paged list and read actions exist. | Poll `/notifications/count` while signed in, invalidate count/list after read, route all documented resource types safely. | `/notifications`, `/notifications/count`, read actions |
| Reports | `LiveReportsPage` is wired to `GET /reports` with a `type` query. | Both preview forms are supported. Add report types and CSV/XLSX/PDF exports; for `202`, poll the job and use its authorized download. Show resource-limit errors. | `/reports`, `/reports/{type}`, `/report-exports`, job/download |
| Analytics | Current live page displays dashboard/equipment snapshots. | Add actual utilization, idle, availability and demand endpoints; render explicit insufficient-data reasons and date/scope filters without calculating metrics in the browser. | `/analytics/*`, `/search` |
| AI assistant | Routed page is informational only. | Show default-disabled provider status and safe unavailable state. Build task input, interaction history and source references only when an approved provider is configured; render validated tables/charts without inventing values. | `/ai/provider-status`, `/ai/interactions`, task endpoints |
| User admin | Live list and edit exist. | Add invitations, scoped assignments and permission overrides; keep last-admin guard and version/conflict feedback. | `/users`, `/auth/invitations`, `/roles`, `/permissions` |
| Audit | Live list exists. | Add filters, detail and resource scope handling; never expose raw secrets in UI logs. | `/audit-events`, `/audit-events/{id}` |

`GET /reports?type=...` and `GET /reports/{type}` both reach the preview handler. Requirement forms currently omit category and specifications. The movement, repair and AI pages currently display placeholders. These are Phase 10 tasks, not backend test failures.

## Request and response examples

Authenticated list: `GET /api/v1/equipment?categoryId=<uuid>&page=1&pageSize=25&sort=equipmentCode&order=asc` returns `{ "data": [ ... ], "meta": { "page": 1, "pageSize": 25, "total": 12, "totalPages": 1, "requestId": "..." } }`. Treat `categoryId: null` as uncategorized; do not create a display category from a free-text type.

Consequential mutation: `POST /api/v1/allocations/{allocationId}/review` with `X-CSRF-Token` and `{ "decision": "APPROVE", "reason": "Approved for site work", "expectedVersion": 2 }`. Handle `409` by reloading the record and requiring the user to review the current state.

Failure: `{ "error": { "code": "VALIDATION_ERROR", "message": "The request is invalid.", "requestId": "...", "details": [{ "field": "categoryId", "code": "INVALID_REFERENCE", "message": "Category must be active and exist." }] } }`. Do not display server stack traces or database URLs.

## Workflow and availability rules

1. Requirement: draft → submit → director review. Select active canonical category and exact type/specification values. Candidate matching also checks scope, inclusive requested dates, overlapping allocations and safety holds.
2. Allocation: draft → submit → director review → schedule → dispatch → deploy → request release → release. Dispatch records a linked movement; deployment receives it and updates equipment location. The UI must reload `version` after each action.
3. Independent movement: request → approval → dispatch → receive, or cancel while permitted. Show origin/destination snapshots and current equipment location from the backend.
4. Operating hours and maintenance: submitted readings are provisional; verified readings advance official hours. Preventive maintenance resets the maintenance baseline only on verified completion; corrective repair does not. Surface explicit blocked states for safety holds.
5. Reporting: use backend values and explanatory unavailable reasons. Do not turn `null` utilization/idle values into zero. Export columns and filters must match the preview; a `202` export needs owner-scoped polling and private download.
6. Attachments: upload PDF/JPEG/PNG/CSV up to 25 MiB with parent owner type/id. Metadata may be shown while quarantined, but download remains unavailable until an approved scanner has produced a CLEAN result. Never construct storage paths in the browser.

## Phase 10 acceptance order

1. Verify currently routed live pages against the OpenAPI shapes, session and CSRF behavior.
2. Wire category/specification requirement forms and linked allocation selection; run a browser workflow through requirement approval and allocation lifecycle on an isolated synthetic database.
3. Implement movement and repair pages, then complete operating-hour and maintenance actions. Verify six roles, denied actions, scope changes and stale versions.
4. Add report catalogue/types, export job polling, analytics unavailability states, notification count polling, attachment quarantine UI and AI disabled status.
5. Run frontend unit/component checks and browser end-to-end checks against an approved isolated fixture database, compare network requests and responses with `docs/openapi.yaml`, and record discrepancies before any remote deployment decision.

## Deferred gates

Notification settings remain unimplemented pending a safe configuration policy. Corporate SSO, live AI providers, attachment scanning/CLEAN release, production storage and remote deployment remain externally gated. Async CSV/XLSX/PDF exports and queued imports are implemented; numeric idle/utilization require sufficient business evidence. Phase 10.1 acceptance is not established while its authenticated smoke checks remain blocked. Do not begin Phase 10.2 or claim production readiness from this plan alone.
