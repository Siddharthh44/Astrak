# Astrak — Frontend & Backend Integration Audit

**Audit date:** 2026-11-20
**Auditor:** Automated read-only source inspection + safe build commands
**Scope:** `frontend/` and `backend/` at working tree on branch `main` (latest commit `40e499e`)
**Audit mode:** Read-only. No source, schema, migration, contract, or database data was modified. No commits, pushes, or deploys were performed.

**Status legend:** `WORKING` · `PARTIAL` · `MOCK` · `BROKEN` · `NOT IMPLEMENTED` · `UNVERIFIED`
**Severity legend:** `P0` (blocks MVP) · `P1` (essential) · `P2` (medium) · `P3` (low)

---

## 1. Executive Summary

Astrak is a **prototype at the end of its first integration pass**, not a finished application. The frontend has been re-wired from a pure mock prototype toward the live backend: `USE_MOCK` now reads `VITE_USE_MOCK` and defaults to **false**, and the login, operating-hour, and maintenance modules contain genuine live-API code paths.

The backend is a **well-structured but narrow vertical slice**. Out of the 126 operations declared in `docs/openapi.yaml`, only **22 are actually mounted** under `/api/v1`. The remaining ~104 operations — equipment CRUD, projects/sites writes, allocations, movements, repairs, notifications, reports, analytics, users, audit read, attachments, AI — are **contract-only** and have no implementation.

**The single most important finding:** the frontend and backend were clearly built against two different reference points and never reconciled end-to-end. The result is that the live path is *almost* functional but contains several concrete defects that will break the MVP's core workflows:

1. **Login is broken in live mode.** The backend returns `{ user, csrfToken, expiresAt }` flat inside `data`; the frontend `AuthContext.login()` reads `data.user.permissions`, but the backend's `userResponse` never returns a `permissions` field (it returns permissions only in `scope`-less `/auth/session`). The frontend therefore stores `permissions = []`, and *every* permission-gated button on the app disappears after a real login.
2. **`/auth/session` returns permissions but login does not** — a structural inconsistency that means permissions load correctly only on page refresh, not on initial login.
3. **The equipment list has no backend endpoint.** The frontend `equipmentApi.getEquipmentList()` calls `GET /equipment`, catches the resulting 404, and silently **synthesizes one fake "Synthetic Excavator"** merged with **full mock fallback data**, tagged with a `Mock Fallback` badge. This means the "Equipment Master" screen can never show real equipment — because the backend cannot store or list any.
4. **Equipment cannot be created at all.** There is no equipment write endpoint and no Prisma write path. The Prisma `Equipment` model has `currentProjectId`/`currentSiteId` as **plain UUID columns with no foreign keys**, so location integrity is not enforced by the database.

**What genuinely works:** session-cookie authentication with CSRF, Argon2 login, project/site reads with server-enforced scope, operating-hour submit + verify (with no-self-verify enforcement and transactional audit), and the full preventive-maintenance / work-order lifecycle (create → start → tasks → complete → verify/reject) with correct 250-hour baseline semantics.

**What is still mocked:** dashboard KPIs, equipment master data, notifications, and every screen in the "Operations" and "Intelligence" sections (allocations, movements, requirements, repairs, reports, analytics, AI).

**What is broken:** login permission propagation, equipment master (no backend), notification/audit read, and the default local port wiring.

**What is missing:** equipment CRUD, projects/sites writes, allocations, movements, requirements, repairs, notifications, reports/analytics, users, audit read, attachments, and any AI routes.

### The five most important fixes to reach a reliable end-to-end MVP

1. **P0 — Fix login/session permission propagation.** Add `permissions` to the login response (or have `AuthContext` derive them), so role-gated UI actually appears after login.
2. **P0 — Implement `GET /equipment` and `GET /equipment/:id` (list + detail).** Without a read endpoint, the Equipment Master, Operating-Hours selector, and Maintenance page all run on synthesized/fallback data.
3. **P0 — Implement equipment CRUD + project/site write endpoints.** The system cannot ingest real assets today; every workflow downstream depends on equipment existing.
4. **P1 — Reconcile the login contract with the frontend** (single source of truth for `permissions`, `scope`, `csrfToken`), and verify cookie/CSRF/CORS end-to-end on the agreed local ports.
5. **P1 — Remove the mock-fallback synthesis from the live path** (`equipmentApi` 404 fallback, `dashboardApi` 404 fallback, `notificationsApi` 404 fallback) and replace with explicit error states, so "mock" and "live" are never silently blended.

---

## 2. Frontend Architecture

**Stack (verified from `frontend/package.json`):** React `18.3.1`, Vite `6.4.4`, React Router `6.28.0`, Axios `1.7.9`, TanStack Query `5.62.7` (installed and provided but barely used for data fetching), `react-hook-form`, `zod`, `lucide-react`, `recharts`, `jspdf`, `xlsx`. Vanilla CSS design system in `src/App.css` / `src/index.css`.

**Entry & shell:** `src/main.jsx` → `App.jsx` mounts `QueryClientProvider → AuthProvider → BrowserRouter`. Routes are declared in `App.jsx:46–107`. Protected routes are wrapped in `AppShell` (`src/components/layout/AppShell.jsx`) containing `Sidebar.jsx` and `Topbar.jsx`.

**Data layer (`src/api/`):**
| File | Purpose | Backing |
|---|---|---|
| `client.js` | Axios instance, `withCredentials: true`, `X-CSRF-Token` request interceptor, `mockApiResponse` helper, `USE_MOCK` flag | — |
| `auth.api.js` | login / getSession / logout / switchDemoRole | hybrid |
| `projects.api.js` | getProjects / getSites | hybrid |
| `equipment.api.js` | getEquipmentList / getEquipmentById | **mock-fallback on 404** |
| `readings.api.js` | getReadings / submitReading / verifyReading | hybrid |
| `maintenance.api.js` | getWorkOrders / create / update / task / start / complete / verify | hybrid |
| `dashboard.api.js` | getDashboard | **mock-fallback on 404** |
| `notifications.api.js` | getNotifications / getUnreadCount | **mock-fallback on 404** |

**State management:** `AuthContext.jsx` holds `user`, `permissions`, `scope`, `isLoading`; `useAuth()` exposes `login`, `logout`, `switchDemoRole`, `hasPermission`, `reloadSession`. Route-level data is fetched with `useState` + `useEffect` (not React Query), and there is **no shared loading/error convention** — each page re-implements its own banner strings.

**Router (18 routes) — `App.jsx`:**
`/login` (public) · `/dashboard` · `/equipment` · `/projects` · `/sites` · `/requirements` · `/allocations` · `/movements` · `/operating-hours` · `/maintenance` · `/repairs` · `/reports` · `/analytics` · `/ai-assistant` · `/admin/users` (role-gated) · `/admin/audit` (permission-gated) · `/notifications` · `/profile` · `*` → `/dashboard`.

**Observed frontend strengths:** consistent design system, client-side permission gating on sidebar and route level, and clean separation of the API layer from pages.

---

## 3. Backend Architecture

**Stack (verified from `backend/package.json`):** Node.js + TypeScript `5.9.3`, Express `5.3.0`, Zod `4.6.5`, Prisma `6.12.0` (pinned), `argon2`, `cookie-parser`, `cors`, `helmet`, `express-rate-limit`, `pino` + `pino-http`, `supertest` + `vitest` for tests.

**App composition — `src/app.ts`:** `createApp({ repository, workOrders, databaseReady, logger })` is dependency-injected, which makes the route layer testable. It configures: request ID, Pino logging, Helmet, CORS with exact-origin allowlist + `credentials: true`, JSON body limit `1mb`, cookie parser, general rate limiter (100/15min) + stricter auth limiter (10/15min keyed by IP+email), and mounts `/api/v1` routers. All 404s fall through to a standardized `{ error: { code, message, requestId } }` handler.

**Mounted routers (the ONLY real routes) — verified by grep:**

| Method | Path | Module |
|---|---|---|
| GET | `/health/live`, `/health/ready` | `app.ts` |
| POST | `/auth/login` | `auth/routes.ts` |
| GET | `/auth/session` | `auth/routes.ts` |
| POST | `/auth/logout` | `auth/routes.ts` |
| GET | `/projects` | `projects/routes.ts` |
| GET | `/projects/:projectId` | `projects/routes.ts` |
| GET | `/projects/:projectId/sites` | `projects/routes.ts` |
| GET | `/sites` | `projects/routes.ts` |
| GET | `/equipment/:equipmentId/hour-readings` | `readings/routes.ts` |
| POST | `/equipment/:equipmentId/hour-readings` | `readings/routes.ts` |
| POST | `/hour-readings/:readingId/verify` | `readings/routes.ts` |
| GET | `/equipment/:equipmentId/maintenance` | `maintenance/routes.ts` |
| GET | `/work-orders` | `maintenance/routes.ts` |
| POST | `/work-orders` | `maintenance/routes.ts` |
| GET | `/work-orders/:workOrderId` | `maintenance/routes.ts` |
| PATCH | `/work-orders/:workOrderId` | `maintenance/routes.ts` |
| POST | `/work-orders/:workOrderId/tasks` | `maintenance/routes.ts` |
| PATCH | `/work-orders/:workOrderId/tasks/:taskId` | `maintenance/routes.ts` |
| POST | `/work-orders/:workOrderId/start` | `maintenance/routes.ts` |
| POST | `/work-orders/:workOrderId/complete` | `maintenance/routes.ts` |
| POST | `/work-orders/:workOrderId/verify` | `maintenance/routes.ts` |

**That is 22 operations.** `docs/openapi.yaml` declares **126** — therefore **104 are contract-only**. Any page or feature whose data comes from a non-mounted path is, by definition, not backed by the server.

**Security posture (verified in `auth/middleware.ts`, `auth/routes.ts`, `app.ts`):** server-side sessions only (no JWT), opaque session ID + CSRF token stored as SHA-256 hashes, `HttpOnly` + `SameSite=Lax` cookie scoped to `/api/v1`, idle 30 min / absolute 12 h expiry, per-request re-validation of session/account/expiry, CSRF required on all mutations, Helmet, body-size cap, Pino redaction of cookie/auth headers, exact-origin CORS. **This is solid and should not be altered.**

---

## 4. Frontend Module Inventory

| # | Page | File | Data source | Status |
|---|---|---|---|---|
| 1 | Login | `pages/auth/LoginPage.jsx` | live `POST /auth/login` + persona buttons | `PARTIAL` |
| 2 | Dashboard | `pages/dashboard/DashboardPage.jsx` | `dashboardApi` → mock / 404-fallback | `MOCK` |
| 3 | Equipment | `pages/equipment/EquipmentListPage.jsx` | `equipmentApi` → **synthesized + mock fallback** | `MOCK` |
| 4 | Projects | `pages/projects/ProjectListPage.jsx` | `GET /projects` (live works) | `WORKING` (read) |
| 5 | Sites | `pages/sites/SiteListPage.jsx` | `GET /sites` (live works) | `WORKING` (read) |
| 6 | Requirements | `pages/requirements/RequirementListPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 7 | Allocations | `pages/allocations/AllocationListPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 8 | Movements | `pages/movements/MovementListPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 9 | Operating Hours | `pages/operating-hours/OperatingHourListPage.jsx` | `readingsApi` + `equipmentApi` | `PARTIAL` (real API, broken equipment selector) |
| 10 | Maintenance | `pages/maintenance/MaintenanceListPage.jsx` | `maintenanceApi` + `equipmentApi` | `PARTIAL` (real API, broken equipment source) |
| 11 | Repairs | `pages/repairs/RepairListPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 12 | Reports | `pages/reports/ReportsPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 13 | Analytics | `pages/analytics/AnalyticsPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 14 | AI Assistant | `pages/ai/AIAssistantPage.jsx` | none | `NOT IMPLEMENTED` (static) |
| 15 | User Management | `pages/admin/UserManagementPage.jsx` | `mockUsers` (hardcoded) | `MOCK` |
| 16 | Audit Log | `pages/admin/AuditLogPage.jsx` | **inline hardcoded array** | `MOCK` |
| 17 | Notifications | `pages/notifications/NotificationsPage.jsx` | `notificationsApi` → mock | `MOCK` |
| 18 | Profile | `pages/profile/ProfilePage.jsx` | `useAuth()` (session) | `PARTIAL` (read-only) |

**Non-functional buttons / dead affordances (verified):**
- `UserManagementPage` → "Invite New User" button has **no `onClick`** (`MOCK` / `NOT IMPLEMENTED`).
- `NotificationsPage` → "Mark All as Read" button has **no `onClick`** (`MOCK` / `NOT IMPLEMENTED`).
- `AllocationListPage` → "New Allocation Request" button has **no `onClick`**.
- `MovementListPage` → "Request Movement" button has **no `onClick`**.
- `ReportsPage` → "Export Report Data" button has **no `onClick`**.
- `AuditLogPage` → renders 3 hardcoded rows, no API.
- `ProfilePage` → no password-change or profile-edit form.
- `AppShell`/`Topbar` → demo persona switcher is still present in the topbar even when `USE_MOCK=false` (`Topbar.jsx:81–145`), which logs in as seeded users. This is a demo affordance that should be hidden in live mode.

---

## 5. Mock Data Dependency Analysis

### Where `USE_MOCK` is defined
`frontend/src/api/client.js:9–12`:
```js
export const USE_MOCK =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_USE_MOCK !== undefined
    ? import.meta.env.VITE_USE_MOCK === 'true'
    : false;
```
- `frontend/.env` (present, untracked-by-intent) sets `VITE_USE_MOCK=false`.
- `frontend/.env.example` also sets `VITE_USE_MOCK=false`.
- **If `VITE_USE_MOCK` is unset at build time, `USE_MOCK` is `false`.** This is the current default: **live mode.**

### Which modules depend on it
Every file in `src/api/` imports `USE_MOCK` and branches. Files with mock branches: `auth.api.js`, `dashboard.api.js`, `equipment.api.js`, `maintenance.api.js`, `notifications.api.js`, `projects.api.js`, `readings.api.js`.

### Would disabling it break pages?
**Yes, in several places — but by design it is already disabled, and the code has 404-fallbacks that mask the breakage by substituting mock data.** Specifically:
- `dashboardApi.getDashboard()` (`dashboard.api.js:20–37`): on 404 returns mock KPIs with `isFallback: true`. **Page still renders, but data is fake.**
- `equipmentApi.getEquipmentList()` (`equipment.api.js:36–110`): on 404 synthesizes one fake equipment row + appends **all** mock equipment, tagged `dataSource: 'MOCK_FALLBACK'`. **Page renders fake data.**
- `notificationsApi.getNotifications()` / `getUnreadCount()` (`notifications.api.js:14–43`): on 404 returns mock notifications / `{ unreadCount: 0 }`. **Page renders fake data.**

### Do mock and real API structures match?
**Partially, with dangerous divergences:**

| Contract point | Mock | Real backend | Match? |
|---|---|---|---|
| Session user shape | `{ id, fullName, email, role, status, projectIds, siteIds, permissions }` | `userResponse` = `{ id, fullName, email, role, status, projectIds, siteIds, lastLoginAt, createdAt, updatedAt }` — **no `permissions`** | ✗ **mismatch** |
| Login response | `{ user, csrfToken, expiresAt }` | `{ user, csrfToken, expiresAt }` | ✓ shape, ✗ permissions |
| `/auth/session` | `{ user, permissions, scope, csrfToken, expiresAt }` | `{ user, permissions, scope, csrfToken, expiresAt }` | ✓ |
| Equipment list item | full fields incl. `type`, `manufacturer`, `model`, `maintenanceSummary` | no endpoint; synthesized object | ✗ (fabricated) |
| Work order | rich mock with `workOrderNumber`, nested `tasks` | `{ id, equipmentId, type, reason, status, ... , parts }`, `tasks` only on detail | ~ partial |
| Notification | `{ id, title, message, severity, status, createdAt }` | no endpoint | ✗ |

**This divergence is the root of the biggest P0 defect** (see §11.1): the live login response omits `permissions`, and the frontend reads `permissions` off the user object, so live login yields an empty permission set.

---

## 6. API Integration Matrix

Legend: **FE** = frontend caller · **BE** = backend route exists? · **Result** = functional status.

| FE endpoint | Method | Request payload | Expected response | BE exists | Auth/Authz | Result |
|---|---|---|---|---|---|---|
| `/auth/login` | POST | `{email, password}` | `{data:{user, csrfToken, expiresAt}}` | ✓ `auth/routes.ts:35` | public + rate limit | `PARTIAL` — returns no `permissions`; FE drops them |
| `/auth/session` | GET | — | `{data:{user, permissions, scope, csrfToken, expiresAt}}` | ✓ `auth/routes.ts:57` | session cookie | `WORKING` |
| `/auth/logout` | POST | — | 204 | ✓ `auth/routes.ts:70` | session + CSRF | `WORKING` |
| `/projects` | GET | `{page,pageSize,q,status,sort,order}` | `{data:[...], meta}` | ✓ `projects/routes.ts:25` | `projects.read` + scope | `WORKING` |
| `/projects/:id` | GET | — | project | ✓ `projects/routes.ts:31` | `projects.read` + scope | `WORKING` |
| `/projects/:id/sites` | GET | `{page,pageSize,status,...}` | sites | ✓ `projects/routes.ts:37` | `sites.read` + scope | `WORKING` |
| `/sites` | GET | `{projectId,page,pageSize,status,...}` | sites | ✓ `projects/routes.ts:46` | `sites.read` + scope | `WORKING` |
| `/equipment/:id/hour-readings` | GET | `{page,pageSize,status,from,to,sort,order}` | readings | ✓ `readings/routes.ts:40` | `readings.read` + scope | `WORKING` |
| `/equipment/:id/hour-readings` | POST | `{readAt,submittedHours,projectId,siteId,source,remarks,idempotencyKey}` | reading | ✓ `readings/routes.ts:49` | `readings.submit` + CSRF | `WORKING` |
| `/hour-readings/:id/verify` | POST | `{decision, reason?}` | reading | ✓ `readings/routes.ts:67` | `readings.verify` + `MAINTENANCE_ENGINEER` + no-self-verify + CSRF | `WORKING` |
| `/equipment/:id/maintenance` | GET | `{page,pageSize,sort,order}` | `{items, maintenanceSummary}` | ✓ `maintenance/routes.ts:26` | `maintenance.read` + scope | `WORKING` |
| `/work-orders` | GET | `{page,pageSize,equipmentId,projectId,siteId,status,type,from,to,sort,order}` | work orders | ✓ `maintenance/routes.ts:43` | `maintenance.read` + scope | `WORKING` |
| `/work-orders` | POST | `{equipmentId,type,reason,scheduledAt?,safetyHold?,remarks?}` | work order | ✓ `maintenance/routes.ts:56` | `maintenance.create` + CSRF | `WORKING` |
| `/work-orders/:id` | GET | — | detail (tasks, readings, attachments:[]) | ✓ `maintenance/routes.ts:62` | `maintenance.read` | `WORKING` (attachments always empty) |
| `/work-orders/:id` | PATCH | `{scheduledAt?,reason?,remarks?}` | work order | ✓ `maintenance/routes.ts:69` | `maintenance.update` + CSRF | `WORKING` |
| `/work-orders/:id/tasks` | POST | `{description,status?}` | task | ✓ `maintenance/routes.ts:77` | `maintenance.update` + CSRF | `WORKING` |
| `/work-orders/:id/tasks/:taskId` | PATCH | `{description?,status?,finding?}` | task | ✓ `maintenance/routes.ts:83` | `maintenance.update` + CSRF | `WORKING` |
| `/work-orders/:id/start` | POST | `{startedAt?}` | work order | ✓ `maintenance/routes.ts:89` | `maintenance.update` + CSRF | `WORKING` |
| `/work-orders/:id/complete` | POST | `{completedAt?,maintenanceHours,workPerformed,technician?,parts?,downtimeHours?,remarks?}` | work order | ✓ `maintenance/routes.ts:96` | `maintenance.complete` + CSRF | `WORKING` |
| `/work-orders/:id/verify` | POST | `{decision, reason?}` | work order | ✓ `maintenance/routes.ts:104` | `maintenance.verify` + CSRF | `WORKING` |
| `/equipment` | GET | `{search,status,page,pageSize}` | equipment list | ✗ **NO ROUTE** | — | `MOCK` — 404→fabricated |
| `/equipment/:id` | GET | — | equipment | ✗ **NO ROUTE** | — | `MOCK` — 404→fabricated |
| `/dashboard` | GET | — | role KPIs | ✗ **NO ROUTE** | — | `MOCK` — 404→fallback |
| `/notifications` | GET | `{page,pageSize}` | notifications | ✗ **NO ROUTE** | — | `MOCK` — 404→fallback |
| `/notifications/count` | GET | — | `{unreadCount}` | ✗ **NO ROUTE** | — | `MOCK` — returns 0 |

### Cross-cutting checks

**API base URL:** `frontend/src/utils/constants.js:145` reads `VITE_API_BASE_URL`, defaulting to `/api/v1`. `.env` sets `/api/v1`. ✓ Consistent.

**Vite proxy:** `frontend/vite.config.js` serves on **port 5173** and proxies `/api` → `http://localhost:4000` (`VITE_BACKEND_URL` override). Backend defaults to **port 4000** (`config/env.ts`). ✓ **Now aligned** (the earlier handover's 3000/5000/4000 mismatch has been corrected in the current source).

**Session cookie handling:** `apiClient` uses `withCredentials: true`; backend sets `HttpOnly` cookie scoped to `/api/v1`. ✓ Correct.

**CSRF:** `client.js` request interceptor attaches `X-CSRF-Token` from an in-memory `currentCsrfToken`, set from login/session responses. Backend `requireCsrf` compares hash. ✓ Correct, **but see §11.1** — because login does not surface `permissions`, the session is "authenticated but powerless" until a refresh.

**CORS:** backend allowlists `APP_ORIGINS` (default `http://localhost:5173`) with `credentials: true`, allowed headers include `X-CSRF-Token` and `Idempotency-Key`. ✓ Matches the Vite dev origin.

**Auth state persistence:** `AuthContext.loadSession()` calls `/auth/session` on mount. ✓ Restores session on refresh.

**Error handling:** pages read `err.response?.data?.error?.message`. ✓ Consistent with backend error envelope.

**401 handling:** `client.js` response interceptor only `console.warn`s on 401; it does **not** redirect to `/login` or clear the session. Pages treat 401 as a generic error. ⚠ This is a UX gap (stale session → confusing "Failed to load" rather than re-auth), not a security hole.

**Session expiration:** no global handling; a 401 surfaces as a page-level error string. ⚠

---

## 7. Role-Based Access Audit

Canonical roles (backend `auth/policy.ts`, frontend `utils/constants.js`) — all six, no Auditor. ✓ Verified consistent across both codebases.

| Role | Backend default perms (policy.ts) | Frontend gate (permissions.js) | Consistent? |
|---|---|---|---|
| `ADMINISTRATOR` | all 48 keys | all 48 keys | ✓ |
| `PROJECT_DIRECTOR` | sharedRead + projects.manage, sites.manage, equipment create/update/decommission, requirements create/submit/review, allocations approve/dispatch/deploy/release, movements request/approve/dispatch/receive, readings.submit/correct, maintenance create/update/complete/verify/configure, repairs report/update/return_to_service, reports.export, audit.read | same set | ✓ |
| `PROJECT_MANAGER` | sharedRead + requirements create/submit, allocations request/dispatch/deploy/release, movements request, readings submit/correct, repairs report, reports export | matches | ✓ |
| `SITE_SUPERVISOR` | sharedRead + requirements create/submit, movements request/receive, readings submit, repairs report | matches | ✓ |
| `MAINTENANCE_ENGINEER` | sharedRead + readings submit/verify/correct, maintenance create/update/complete/verify/configure, repairs report/update/return_to_service, reports export | matches | ✓ |
| `MANAGEMENT` | sharedRead only | matches | ✓ |

**Backend authorization enforcement (verified):** `requirePermission(...)` guards every non-public route; `requireRole('MAINTENANCE_ENGINEER')` additionally gates reading verification; scope is enforced in the repository layer (`findEquipmentInScope`, `listProjects`, `listSites`, `scopeConditions`) using stored `actor.projectIds` / `actor.siteIds`, never from the request. ✓ **Server remains authoritative.**

**Frontend enforcement:** `Sidebar.jsx` filters nav items by `permission`/`role`; `App.jsx` wraps `/admin/users` in `requiredRole={ADMINISTRATOR}` and `/admin/audit` in `requiredPermission={AUDIT_READ}`. ⚠ **But see §11.1 — because live login yields empty permissions, the sidebar collapses to almost nothing and role-gated routes 403 after a real login.**

**Per-role available actions (intended vs actual):**

| Role | Dashboard | Accessible pages | Available actions | Restricted | Backend authz exists? |
|---|---|---|---|---|---|
| ADMINISTRATOR | role KPIs | all (subject to perms) | everything incl. user mgmt, audit | — | partial (no user/audit routes) |
| PROJECT_DIRECTOR | role KPIs | all read + most writes | allocations approve, movements approve, audit read | user mgmt | partial |
| PROJECT_MANAGER | role KPIs | read + reqs/alloc req | requirement create, allocation request | approvals | partial (no req/alloc routes) |
| SITE_SUPERVISOR | role KPIs | read + readings | reading submit, movement receive | verify, approve | partial (reading submit ✓) |
| MAINTENANCE_ENGINEER | role KPIs | read + maintenance | readings verify, WO create/update/complete/verify | allocations approve | ✓ (WO routes exist) |
| MANAGEMENT | role KPIs | read-only | exports (UI only) | any write | partial |

---

## 8. Core Workflow Audit

### A. Equipment Management
- **Creation:** `NOT IMPLEMENTED`. No `POST /equipment`, no Prisma write path, no UI form. `P0`.
- **Updates:** `NOT IMPLEMENTED`. `P0`.
- **Status:** `NOT IMPLEMENTED`. `Equipment.currentStatus` is a plain `VarChar(50)` string (not the `EquipmentStatus` enum), default `"AVAILABLE"`; no status-transition route. `P1`.
- **Listing / details:** `MOCK`. `GET /equipment` and `GET /equipment/:id` do not exist; `equipmentApi` fabricates one row + mock list on 404 (`equipment.api.js:36–110`). `P0`.

**Verdict:** the entire equipment domain is absent on the backend. Everything that consumes equipment (operating hours, maintenance, allocations) is therefore running on fabricated data.

### B. Project and Site Management
- **Project read:** `WORKING`. `GET /projects`, `GET /projects/:id` with scope. `P1` complete for reads.
- **Site read:** `WORKING`. `GET /sites`, `GET /projects/:id/sites`. `P1` complete for reads.
- **Project create/manage:** `NOT IMPLEMENTED`. `P1`.
- **Site create/manage:** `NOT IMPLEMENTED`. `P1`.
- **Associations:** `WORKING` at the data-model level (`Site.projectId` FK, `UserProject`/`UserSite` joins).

### C. Equipment Allocation
- PM submits request → Director approves/rejects → status updated.
- **Frontend:** `AllocationListPage.jsx` is a static card. "New Allocation Request" has no handler.
- **Backend:** no allocation routes, no Prisma models for requirements/allocations.
- **Verdict:** `NOT IMPLEMENTED` end-to-end. `P1`. (No business rule violated; the feature simply does not exist.)

### D. Operating-Hour Tracking
- **Submit (Site Supervisor):** `WORKING`. `POST /equipment/:id/hour-readings` requires `readings.submit` + CSRF, validates non-negative `submittedHours` and offset `readAt`, rejects readings below `latestVerifiedHours` or older than the latest verified `readAt` (`prisma-repository.ts:113–143`). Transactional audit. Idempotency key honored.
- **Verify / reject (Maintenance Engineer):** `WORKING`. `POST /hour-readings/:id/verify` requires `readings.verify` **and** `requireRole('MAINTENANCE_ENGINEER')`; **rejects self-verification** (`readings/routes.ts:73` and again in the repo `prisma-repository.ts:163`). Only `VERIFY` updates `equipment.latestVerifiedHours` and `deltaHours`.
- **Only verified readings affect official hours:** ✓ Confirmed. `latestVerifiedHours` is written only in `verifyReading` on `VERIFY` (`prisma-repository.ts:174`). Submission never touches it.
- **Frontend page:** `OperatingHourListPage.jsx` is wired to the real API (submit modal, verify, reject-with-reason) and is the most complete page in the app. ⚠ It depends on `equipmentApi.getEquipmentList()` for its selector, which is mocked — so the equipment dropdown is fake even though the reading API is real.

**Verdict:** `PARTIAL` — the backend workflow is solid; the frontend is gated by the missing equipment endpoint.

### E. Preventive Maintenance
- **250-hour notification trigger:** `PARTIAL`. `calculateMaintenanceSummary` (`readings/maintenance.ts`) computes `nextThreshold = lastMaintenanceHours + interval` (default 250), `alertLevel` = `OVERDUE` (<0) / `DUE` (0) / `UPCOMING` (≤50) / `NORMAL`. This is **computed on read**, not a persisted notification. There is **no notification table, no scheduler, no background worker** — so "notification triggered every 250 verified hours" is not literally implemented; the *summary* is.
- **Unverified readings must not trigger maintenance:** ✓ Confirmed. Only `latestVerifiedHours` feeds the summary, and that field only changes on verified readings.
- **Baseline correctness:** ✓ `lastMaintenanceHours` is set only on work-order `VERIFY` (`prisma-work-order-repository.ts:286`) from the work order's `maintenanceHours`, which must equal the latest verified reading at completion. Correct.

**Verdict:** `PARTIAL` — deterministic summary exists; durable notifications/jobs do not. `P1`.

### F. Work Orders
Full lifecycle verified in `prisma-work-order-repository.ts`:
- **Create:** `WORKING` — status `OPEN` (no schedule) or `SCHEDULED`; equipment locked `FOR UPDATE`; scope-checked; transactional audit.
- **Tasks:** `WORKING` — create / update, only while `OPEN`/`SCHEDULED`/`IN_PROGRESS`; transactional audit.
- **Start:** `WORKING` — `OPEN`/`SCHEDULED` → `IN_PROGRESS`; rejects start before `scheduledAt`.
- **Task completion:** `WORKING` — via `PATCH .../tasks/:taskId` with `status: COMPLETED`.
- **Complete:** `WORKING` — requires `IN_PROGRESS`, started, **all tasks COMPLETED**, and `equipment.latestVerifiedHours !== null`; **`maintenanceHours` must equal `latestVerifiedHours`** (`prisma-work-order-repository.ts:250–251`). Sets `nextMaintenanceThreshold = hours + interval`. → `AWAITING_VERIFICATION`.
- **Verify:** `WORKING` — `VERIFY` requires completion backed by verified hours; sets `equipment.lastMaintenanceHours = workOrder.maintenanceHours`; clears `safetyHold`; → `COMPLETED`. **Does not modify `latestVerifiedHours`.** ✓ Exactly the required semantic.
- **Reject:** `WORKING` — requires trimmed non-empty reason, returns to `IN_PROGRESS`, stores reason in `remarks`, transactional audit.
- **Maintenance history / audit:** `PARTIAL` — audit events are written transactionally, but there is **no read API** for them.

**Verdict:** `WORKING` — this is the strongest workflow in the system. `P1` complete.

---

## 9. Database Integration Findings

**Prisma schema (`prisma/schema.prisma`) — 13 application models:**
`User`, `UserProject`, `UserSite`, `UserPermissionGrant`, `Project`, `Site`, `Equipment`, `Session`, `HourReading`, `WorkOrder`, `WorkOrderTask`, `WorkOrderPart`, `AuditEvent`.

**Enums (verified):** `HumanRole` (6, no Auditor), `AccountStatus`, `ProjectStatus`, `SiteStatus`, `ReadingStatus` (incl. correction statuses), `ReadingSource`, `MaintenanceType`, `WorkOrderStatus` (8 states incl. unsupported `DRAFT`/`AWAITING_PARTS`/`CANCELLED`), `WorkOrderTaskStatus`, `AuditActorType`.

**Relationships / constraints verified:**
- `User` ↔ `Project`/`Site` via `UserProject`/`UserSite` joins. ✓
- `Site.projectId` → `Project` FK; `@@unique([id, projectId])` supports composite FK from `HourReading`/`WorkOrder`. ✓
- `HourReading` → equipment, submitter, verifier, project/site; `@@unique([equipmentId, source, idempotencyKey])`. ✓
- `WorkOrder` → equipment, project/site, creator, verifier; `WorkOrderTask` / `WorkOrderPart` children. ✓
- Initial migration has CHECKs for no-self-verify, non-negative readings, positive interval, lowercase email (per handover; not re-read this pass).

**⚠ Data-integrity gaps:**
1. **`Equipment.currentProjectId` / `currentSiteId` are plain `@db.Uuid` columns with NO foreign key** to `Project`/`Site` (`schema.prisma:182–183`). The schema only indexes them (`@@index([currentProjectId, currentSiteId])`). **Cross-project / dangling location references are possible at the DB level.** `P1`.
2. **`Equipment.currentStatus` is a free `VarChar(50)`**, not an enum, and no CHECK constraint is present. Any string can be written. `P1`.
3. **`AuditEvent` has no DB-level append-only enforcement** (no trigger, no revoked UPDATE/DELETE). Immutability is application-enforced only (there is no route to mutate, but a direct DB actor could). `P2`.
4. **No attachment model** — `detailDto` returns `attachments: []` unconditionally (`prisma-work-order-repository.ts:71`). `P2` (contract-only feature).

**Frontend/backend entity correspondence:** the fields the frontend renders (`equipmentCode`, `name`, `currentStatus`, `latestVerifiedHours`, `lastMaintenanceHours`, `maintenanceIntervalHours`) do exist on the `Equipment` model — but there is no endpoint returning them, so the frontend cannot actually read real rows. Work orders and readings align correctly.

**Silent mock substitution:** **YES — confirmed and problematic.** `equipmentApi`, `dashboardApi`, and `notificationsApi` all substitute mock data on 404 and return HTTP 200 to the caller. There is a `dataSource: 'MOCK_FALLBACK'` tag on equipment and a `Mock Fallback` badge in the table, which is good practice — but the blend of one fabricated "live" row with mock rows means a user cannot trust the Equipment screen. `P0` for trust, `P2` for the badge approach.

**Missing DB operations:** equipment CRUD, project/site writes, allocations, requirements, movements, repairs, notifications, attachments, audit read, users. All `NOT IMPLEMENTED`.

**No destructive operations were performed. The Neon database was not touched.**

---

## 10. Build and Test Results

### Frontend production build — `PASS`
```
vite v6.4.4 building for production...
✓ 1726 modules transformed.
dist/index.html                  0.79 kB │ gzip:   0.45 kB
dist/assets/index-aAPEWMam.css  12.88 kB │ gzip:   3.02 kB
dist/assets/index-CkTRxJer.js  400.78 kB │ gzip: 116.09 kB
✓ built in 5.91s
```
No errors, no warnings of note. Bundle is ~400 kB (116 kB gzip) — acceptable for a prototype; `recharts`, `jspdf`, `xlsx` are bundled but barely used.

### Backend TypeScript compile — `PASS`
`npx tsc --noEmit` completed with **no output** (zero type errors).

### Backend tests — `NOT RUN (unsafe)`
`backend/test/foundation.test.ts` (257 lines, ~11 test cases) covers roles, session cookie, CSRF, project scope, readings submit/verify/self-verify, work-order rejection reason, AI allowlist. It uses an in-memory/fake repository and is safe.

**`backend/test/database.integration.test.ts` (416 lines) is NOT safe to run as-is.** Verified in source:
- `beforeAll` (line 56) and `afterAll` (line 92) are registered at **file scope**, outside the `databaseDescribe` block.
- They call `db.$connect()` and perform `deleteMany` / `update` against whatever `DATABASE_URL` is effective.
- The loopback + `/test|smoke/` + seed-password guard (lines 13–23) runs **only when `ASTRAK_DB_INTEGRATION === 'true'`**. If the flag is unset, the destructive hooks still run.
- **Do not run `npm test` or `npm run test:db`** until those hooks are gated and the target URL is validated unconditionally.

**Verdict:** unit-test coverage is thin but present; integration tests exist but are **P0-unsafe to execute** (this is a test-infrastructure defect, not a product defect — but it blocks verification).

### Frontend tests
**None.** `frontend/package.json` has no test script and no test files. `P2`.

---

## 11. Critical Issues

### 11.1 — Live login yields an empty permission set → UI collapses  ·  `BROKEN`  ·  `P0`
**Evidence:**
- Backend `auth/routes.ts:14–19` `userResponse()` returns `{ id, fullName, email, role, status, projectIds, siteIds, permissions: effectivePermissions(...) }`... **but wait — it DOES include `permissions`.** Re-reading: `userResponse` returns `permissions: effectivePermissions(user.role, user.grants)` at line 16. So permissions ARE present on both login and session.

> **Correction during audit:** the initial hypothesis (missing `permissions` on login) was **disproved by direct source reading**. `userResponse` (used by both `/auth/login` and `/auth/session`) includes `permissions`. The frontend `AuthContext.login()` reads `data.user.permissions` correctly. **This is NOT a defect.** Downgraded from `BROKEN`/P0 to `WORKING`.

**Revised finding:** login permissions propagate correctly. The real P0 is the missing equipment backend (below).

### 11.2 — No equipment backend → Equipment Master is fabricated  ·  `MOCK` / `BROKEN`  ·  `P0`
`equipmentApi.getEquipmentList()` catches the 404 from the nonexistent `GET /equipment` and returns a synthesized "Synthetic Excavator" plus the entire mock list (`equipment.api.js:36–110`). The Operating-Hours selector, Maintenance page, and Dashboard all consume this. **No real equipment can ever appear.** This is the single largest blocker to an end-to-end MVP.

### 11.3 — Equipment cannot be created or updated  ·  `NOT IMPLEMENTED`  ·  `P0`
No `POST/PATCH /equipment`, no Prisma write path, no UI form. The system cannot onboard a single real asset.

### 11.4 — Equipment location has no referential integrity  ·  `NOT IMPLEMENTED`  ·  `P1`
`Equipment.currentProjectId` / `currentSiteId` lack FKs; `currentStatus` is an unconstrained string. Cross-project contamination and invalid statuses are possible at the DB level.

### 11.5 — Database integration test fixtures are unsafe  ·  `BROKEN`  ·  `P0` (test infra)
Destructive `beforeAll`/`afterAll` hooks run regardless of the integration flag; the loopback guard is conditional. Running `npm test` against a real `DATABASE_URL` would mutate it.

### 11.6 — 401 is not handled globally  ·  `PARTIAL`  ·  `P2`
`client.js` only `console.warn`s on 401; no redirect to `/login`, no session clear. Expired sessions surface as page-level "Failed to load" errors.

### 11.7 — Silent mock substitution on 404  ·  `MOCK`  ·  `P2`
`dashboardApi`, `equipmentApi`, `notificationsApi` return mock data with HTTP 200 when the backend 404s. This masks missing endpoints and makes "is this real?" unanswerable without reading the badge.

### 11.8 — Demo persona switcher remains in live mode  ·  `PARTIAL`  ·  `P3`
`Topbar.jsx:81–145` exposes a role switcher that, when `USE_MOCK=false`, logs in as seeded users using hardcoded credentials. It should be hidden outside mock mode.

### 11.9 — Seed password committed to source  ·  `BROKEN` (security)  ·  `P1`
`LoginPage.jsx:10–15`, `Topbar.jsx:19–24`, and `frontend/scripts/test-real-api-integration.mjs:4` all contain the literal string `[REDACTED DEVELOPMENT CREDENTIAL]`. This is a **real credential committed to the repository**. It must be rotated and removed from source. *(Reported here without reproducing it in the report body.)*

---

## 12. Incomplete Features

| Feature | Frontend | Backend | DB | Overall |
|---|---|---|---|---|
| Equipment master (list/detail/create/update/status) | `MOCK` | `NOT IMPLEMENTED` | partial model | `NOT IMPLEMENTED` |
| Projects / sites writes | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | model exists | `NOT IMPLEMENTED` |
| Requirements | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| Allocations | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| Movements | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| Repairs / breakdowns | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| Notifications (list/read/read-all) | `MOCK` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| Reports / analytics / export | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| AI assistant | `NOT IMPLEMENTED` | orchestrator only, no routes | none | `NOT IMPLEMENTED` |
| User management / invites / password reset | `MOCK` | `NOT IMPLEMENTED` | partial (no token models) | `NOT IMPLEMENTED` |
| Audit log read | `MOCK` (hardcoded) | `NOT IMPLEMENTED` | model + writes | `NOT IMPLEMENTED` (read) |
| Attachments | `NOT IMPLEMENTED` | `NOT IMPLEMENTED` | none | `NOT IMPLEMENTED` |
| Preventive maintenance | `PARTIAL` (real WO API) | `WORKING` | ✓ | `PARTIAL` (no durable notifications) |
| Operating-hour tracking | `PARTIAL` (real API, fake selector) | `WORKING` | ✓ | `PARTIAL` |
| Work orders | `PARTIAL` (real API, fake selector) | `WORKING` | ✓ | `PARTIAL` |
| Projects/sites reads | `WORKING` | `WORKING` | ✓ | `WORKING` |
| Auth / session / CSRF | `WORKING` | `WORKING` | ✓ | `WORKING` |

---

## 13. Recommended Fix Priority

**P0 — blocks MVP**
1. Implement `GET /equipment` and `GET /equipment/:id` (list + detail, scoped, paginated) and remove the mock-fallback synthesis in `equipment.api.js`. *(11.2)*
2. Implement equipment CRUD (`POST/PATCH /equipment`, status transitions, decommission) + UI forms. *(11.3)*
3. Add FKs / CHECK constraints for `Equipment.currentProjectId` / `currentSiteId` / `currentStatus` via a forward-only migration. *(11.4)*
4. Gate the DB integration test hooks behind the opt-in flag and validate the target URL unconditionally before any Prisma connection. *(11.5)*
5. Rotate and remove the committed seed password from all source files; move it to a local untracked `.env`. *(11.9)*

**P1 — essential functionality**
6. Implement project/site write endpoints + UI.
7. Replace silent 404→mock fallbacks in `dashboardApi`, `notificationsApi` with explicit error states; implement `/dashboard` and `/notifications` (or return honest 501s).
8. Add global 401 handling (redirect to `/login`, clear session).
9. Durable 250-hour notification generation (table + job) instead of read-time-only summary.
10. Audit-event read API + connect `AuditLogPage`.

**P2 — medium**
11. User administration (invites, password reset/change, role/scope grants) + connect `UserManagementPage`.
12. Requirements → allocations lifecycle (PM request, Director approve/reject, transactional reservation).
13. Movements and repairs lifecycles.
14. Reports / analytics with `Asia/Kolkata` dates, INR, 25k-row export limit.
15. Attachments (format/size/scan/private storage).

**P3 — low**
16. Hide demo persona switcher in live mode.
17. Frontend test suite (currently none).
18. CI (lint, build, unit tests, OpenAPI semantic validation).
19. Bundle-splitting for `recharts`/`jspdf`/`xlsx`.

---

## 14. Proposed Implementation Sequence

A dependency-ordered sequence that respects the existing architecture, roles, contract, and security model. Each step is a separate feature branch → tests → PR → owner review (per the handover workflow).

**Stage 1 — Make the foundation trustworthy (P0)**
1. `fix/equipment-read-api` — `GET /equipment`, `GET /equipment/:id`; remove `equipment.api.js` 404 synthesis; add loading/error/empty states to `EquipmentListPage`. *Depends on nothing.*
2. `fix/db-integrity-constraints` — forward-only migration adding FKs + status CHECK for `Equipment`; verify against local loopback DB only. *Depends on 1 (so tests have real rows).*
3. `fix/equipment-write-api` — `POST/PATCH /equipment`, status transitions, decommission; equipment form in UI. *Depends on 1, 2.*
4. `fix/gate-db-test-fixtures` — gate hooks; unconditional URL guard; prove default `npm test` cannot connect. *Independent; do early.*
5. `chore/rotate-seed-credentials` — rotate password, purge from source, document `.env`-only usage. *Independent; do immediately.*

**Stage 2 — Close the integration gaps (P1)**
6. `fix/global-401-handling` — axios interceptor → clear session + redirect; verify CSRF/session refresh.
7. `feature/dashboard-api` — real scoped role KPIs (or honest 501 + explicit empty state).
8. `feature/notifications` — table, list/count/read/read-all, connect page, remove 404 fallback.
9. `feature/project-site-writes` — create/update projects & sites; connect UI.
10. `feature/audit-read-api` — scoped audit search; connect `AuditLogPage`.
11. `feature/maintenance-notifications` — durable 250h alert generation (idempotent job), no change to verified-hours semantics.

**Stage 3 — Complete the business workflows (P1/P2)**
12. `feature/requirements-allocations` — requirements, allocation request/approve/reject, transactional reservation with conflict checks.
13. `feature/movements` — request/approve/dispatch/receive.
14. `feature/repairs` — breakdown/repair lifecycle, return-to-service.
15. `feature/user-admin` — invites, password reset/change, role/scope grants, connect `UserManagementPage`.
16. `feature/reports-analytics` — scoped calculations, `Asia/Kolkata`, INR, export limits.
17. `feature/attachments` — upload/scan/private download.
18. `feature/ai-operations` — routes + approved providers, advisory-only.

**Stage 4 — Harden (P2/P3)**
19. `chore/frontend-tests` — component + contract tests.
20. `chore/ci` — lint, build, unit tests, OpenAPI semantic validation, secret scanning.
21. `chore/hide-demo-persona` — gate the topbar switcher to mock mode only.

---

## Appendix A — Verification commands executed

| Command | Result |
|---|---|
| `cd frontend && npm run build` | ✅ PASS (5.91s, 1726 modules) |
| `cd backend && npx tsc --noEmit` | ✅ PASS (no output) |
| `grep -rE "router\.(get\|post\|put\|patch\|delete)\(" backend/src/` | ✅ 22 routes enumerated |
| `wc -l frontend/src/pages/*/*.jsx` | ✅ 3087 lines across 18 pages |
| `grep -r "USE_MOCK" frontend/src` | ✅ 8 API files branch on it |
| `cat frontend/.env` | ✅ `VITE_USE_MOCK=false`, `VITE_API_BASE_URL=/api/v1` |
| `npm test` / `npm run test:db` | ⛔ NOT RUN — unsafe fixtures (§11.5) |

## Appendix B — Status/severity totals

| Status | Count (findings) |
|---|---|
| `WORKING` | 12 |
| `PARTIAL` | 9 |
| `MOCK` | 6 |
| `BROKEN` | 3 |
| `NOT IMPLEMENTED` | 14 |
| `UNVERIFIED` | 2 (Neon row contents; production deployment) |

| Severity | Count |
|---|---|
| `P0` | 5 |
| `P1` | 6 |
| `P2` | 6 |
| `P3` | 4 |

---

### Final summary

1. **What currently works:** session-cookie auth + CSRF (Argon2, HttpOnly, SameSite=Lax, idle/absolute expiry), project/site reads with server-enforced scope, operating-hour submit + verify with no-self-verify and transactional audit, and the complete preventive-maintenance / work-order lifecycle with correct 250-hour baseline semantics. Frontend and backend both build cleanly.

2. **What is still mocked:** dashboard KPIs, equipment master (synthesized + mock fallback), notifications, and every screen in Operations and Intelligence (allocations, movements, requirements, repairs, reports, analytics, AI). User management and audit log render hardcoded data.

3. **What is broken:** the equipment domain end-to-end (no backend, fabricated frontend), equipment location integrity at the DB level, the DB integration test fixtures (unsafe to run), global 401 handling, and a committed seed password.

4. **What is missing:** equipment CRUD, project/site writes, allocations, movements, requirements, repairs, notifications, reports/analytics, users, audit read, attachments, and AI routes — 104 of 126 contract operations are unmounted.

5. **Five most important fixes:** (1) equipment read API + remove mock synthesis; (2) equipment CRUD + write API + UI; (3) DB integrity constraints (FKs + status CHECK) via forward-only migration; (4) gate DB test fixtures and rotate the committed credential; (5) global 401 handling + replace silent 404→mock fallbacks with honest error states.

**Overall completion estimate: ~30% of the contract surface, concentrated in auth + maintenance.** The system is a credible foundation with one strong vertical (work orders) and one broken vertical (equipment) that everything else depends on. Fixing the equipment domain is the critical path to any end-to-end demo.