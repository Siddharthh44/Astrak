# 04 — Feature-by-feature implementation guide

## How to read status

“Backend route exists” means source is mounted in `backend/src/app.ts`; it does not prove every screen is complete or a hosted dependency is configured. UI pages under `frontend/src/pages` and API wrappers should be checked together. The functional completion report is dated 10 December 2026; it is useful evidence but does not replace a fresh live check.

## Feature map

| Module | User value | Core implementation/evidence | Data and controls | Demo suitability |
|---|---|---|---|---|
| Dashboard | Fleet and operations at a glance | `src/dashboard/routes.ts`; `DashboardPage.jsx`, `dashboard.api.js` | Equipment/projects/readings/maintenance; authenticated scoped response | Good if populated and API reachable |
| Equipment master | Canonical asset register | equipment routes; `EquipmentListPage.jsx`, `EquipmentOperations.jsx` | `Equipment`, `EquipmentCategory`, status/location/specs; permission and scope | Good; use read-only walkthrough first |
| Projects/sites | Work context and access scope | `projects/routes.ts`; project/site pages | `Project`, `Site`, user access joins; project/site consistency | Good |
| Requirements | Capture equipment demand | `requirements/routes.ts`; `RequirementListPage.jsx`, `requirements.api.js` | `Requirement`; project/site/category/requester/status checks | Good if demo fixtures seeded |
| Allocation | Match/reserve/operate equipment | `allocations/routes.ts`; allocation pages | `Allocation`, `Requirement`, `Equipment`; availability, lifecycle authorization, conflict protection | Explain and demo only after checking scenario data |
| Movement | Track physical transfer | `movements/routes.ts`; `MovementListPage.jsx` | `Movement`, linked asset/allocation/site; state/version checks | Good for lifecycle narrative |
| Operating hours | Record reliable usage evidence | `readings/routes.ts`; hour pages/corrections | `HourReading`, `MeterEvent`, `Equipment`; idempotency, monotonic/verification policy | Strong walkthrough |
| Maintenance | Preventive and corrective work | `maintenance` routes/services; list/operations pages | schedules, `WorkOrder`, tasks/parts, verified hours; independent completion verification | Strong if seeded |
| Breakdowns/repairs | Manage unplanned downtime | breakdown/repair fields and routes; repairs page | `Breakdown`, work order and repair lifecycle; role/scope | Verify live page/API first |
| Notifications | Deliver scoped in-app reminders | notification routes/outbox worker and page | outbox + notification, recipient rechecked, idempotent and retry limited | Explain; externally delivered email/SMS not configured |
| Reports/analytics | Scoped operational views and export | `reports/`, `analytics/routes.ts`; pages | measured records; report permission/scope, null when evidence missing | Good if data returned |
| Attachments | Associate files to resources | attachment routes/storage and `AttachmentPanel.jsx` | metadata/quarantine/owner/scope/retention; scanner required for CLEAN | Hosted upload depends on persistent storage |
| Imports | Validate CSV then commit asynchronously | `imports` routes/worker; HistoricalImports page | validation digest/expiry, batch/rows, idempotency and worker | Requires worker configuration |
| Admin/users/audit | Govern access and inspect change history | admin routers; LiveUsers, LiveAudit, AccessTools | users, grants, scope, invitations, audit events; prevent last-admin lockout | Use authorized account only |
| AI operations | Optional read-only decision support | `backend/src/ai/`, architecture guide and tests | AiSettings/Interaction; fresh scope, bounded tools/output checks | Not a live demo while provider disabled |
| Profile/auth | Manage personal details and credentials | auth routes; login/profile pages | User/session; server-side session, CSRF, permissions | Live login must be validated ahead |

## End-to-end business workflows

### Equipment requirement to deployment

1. Project manager creates a requirement for a project/site and desired category/type/specification, quantity and dates.
2. API validates project-site relation, user scope, status and field bounds; the requirement begins in an appropriate state (verify exact enum transition at endpoint).
3. Authorized staff review/approve/reject as allowed.
4. Availability logic filters equipment against schedule, type/specification, current assignment and safety/maintenance restrictions.
5. Allocation records the asset and request, state and time window with transaction and concurrency protections in backend implementation.
6. Movement workflow records request, approval, dispatch and receipt; deployment can link movement and allocation state changes atomically.
7. Notifications/audit capture eligible transitions; views refresh persisted state.

Never claim a specific conflict outcome without checking `backend/src/allocations/routes.ts` and `phase7b-contention` evidence. UI does not decide availability by itself.

### Operating hour and preventive maintenance

1. Supervisor/authorized user submits a meter reading with reading time, source and idempotency key.
2. A maintenance engineer or permitted verifier checks it; independent completion policy can prohibit verifying one's own submission.
3. Only VERIFIED values advance `Equipment.latestVerifiedHours`; correction preserves a supersession chain and reason.
4. Maintenance summary uses current verified hours `H`, last service baseline `B`, interval `I` (default 250), and computes next threshold `T=B+I`; remaining `R=T-H`.
5. `R > upcoming window`: NORMAL; `0<R<=window`: UPCOMING; `R=0`: DUE; `R<0`: OVERDUE. Missing `H` or `B` yields unknown/null rather than a fabricated status.
6. Create/schedule a work order; completion may require separate verification. A completed preventive job updates the service baseline according to verified workflow.
7. Reconciliation enqueues a scoped alert through the outbox; worker materializes notification with retries and duplicate protection.

Example: B=1,000 hours, I=250, T=1,250. At H=1,210, 40 hours remain and alert is UPCOMING if window is 50. At 1,250 it is DUE; at 1,265 it is 15 hours OVERDUE.

## Operational demonstration notes by page

Dashboard values come from API aggregates, not arbitrary chart literals; use `displayMetric` for null/unknown. Equipment pages demonstrate identifiers, categories, status and location; do not edit during a high-stakes demo unless prepared to restore state. Requirements/allocation pages tell the core demand-to-resource story. Movement pages tell physical chain-of-custody. Reading correction and maintenance operations provide the best technical depth. Analytics/report pages require populated evidence and date filters; current completion report says analytics auto-loads a recent date range. Attachments and AI are best explained with their dependencies, not falsely demonstrated as available. Imports need an online worker. Admin workflows should be shown only by an authorized administrator.

## Failure behavior

API errors use a structured envelope and request ID; frontend normalizes auth, forbidden, conflict, rate-limit, dependency-unavailable, validation, network and cancellation cases (`frontend/src/api/errors.js`). Common outcomes include 401 (missing/expired session), 403 (permission/CSRF), 404 (unknown or intentionally unavailable), 409 (state/conflict/idempotency), 429 (rate limited), 503 (dependency/provider/storage unavailable), and sanitized 500. Report request ID, page/module and time; do not retry a state-changing action blindly unless its idempotency policy is known.

## Panel prompts by workflow

- Requirement: why store a request before an allocation? It preserves demand and approval separately from supply assignment.
- Allocation: what prevents double booking? Server-side availability, transactional/concurrency controls; cite the exact implementation and contention tests.
- Reading: why verify? It separates data entry from accepted operational evidence.
- Maintenance: why 250 hours? It is the configured/default business interval recorded in the schema, not a universal law; schedules can be effective-dated.
- Notification: why an outbox? Persist the event intention atomically, then retry delivery independently.
- Report: why null utilization? Lack of reliable operation interval/schedule is not equivalent to zero use.
- AI: why read-only? It cannot modify equipment or approve operational decisions; provider is currently off.
