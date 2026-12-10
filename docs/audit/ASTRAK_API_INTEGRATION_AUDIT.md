# Astrak — API Integration Audit

**Audit Date:** 2026-12-06  
**Auditor:** Technical Architect & QA Engineering Lead  
**Scope:** Frontend-to-Backend Endpoint Coverage, OpenAPI Contract Alignment, and Integration Gaps

---

## 1. Overview & Statistics

| Metric | Count | Percentage |
| :--- | :--- | :--- |
| **Total Specified OpenAPI Operations** | 126 | 100.0% |
| **Backend API Endpoints Implemented** | 22 | 17.5% |
| **Frontend API Clients Defined** | 9 files (45 methods) | 35.7% |
| **Fully Integrated & Verified Endpoints** | 18 | 14.3% |
| **Endpoints Implemented in Backend but Unused by Frontend** | 4 | 3.2% |
| **Frontend Clients Targeted to Unimplemented Endpoints** | 27 | 21.4% |
| **Contract-Only (Unimplemented) Endpoints** | 104 | 82.5% |

---

## 2. Backend Endpoint Inventory & Integration Matrix

| Endpoint Route | Method | Backend Handler | Auth / RBAC Required | Frontend Consumer | Integration Status | Notes / Discrepancies |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/v1/auth/login` | POST | `src/auth/routes.ts` | None (Public) | `auth.api.js` (`login`) | **COMPLETE** | Sets HttpOnly session cookie + returned user object. |
| `/api/v1/auth/session` | GET | `src/auth/routes.ts` | Session Cookie | `auth.api.js` (`getSession`) | **COMPLETE** | Returns current user & session status. |
| `/api/v1/auth/logout` | POST | `src/auth/routes.ts` | Session + CSRF | `auth.api.js` (`logout`) | **COMPLETE** | Destroys session record & clears cookie. |
| `/api/v1/auth/csrf` | GET | `src/auth/routes.ts` | Session Cookie | `client.js` (`getCsrfToken`) | **COMPLETE** | Obtains CSRF token for state-changing requests. |
| `/api/v1/me` | GET | `src/auth/routes.ts` | Session Cookie | `auth.api.js` (`getProfile`) | **COMPLETE** | Returns authenticated user details. |
| `/api/v1/equipment` | GET | `src/equipment/routes.ts` | `EQUIPMENT_READ` | `equipment.api.js` | **COMPLETE** | Supports search, pagination, category & status filters. |
| `/api/v1/equipment/:id` | GET | `src/equipment/routes.ts` | `EQUIPMENT_READ` | `equipment.api.js` | **COMPLETE** | Equipment detail lookup. |
| `/api/v1/projects` | GET | `src/projects/routes.ts` | `PROJECT_READ` | `projects.api.js` | **COMPLETE** | Project listing with status filtering. |
| `/api/v1/projects/:id` | GET | `src/projects/routes.ts` | `PROJECT_READ` | `projects.api.js` | **COMPLETE** | Project detail with nested sites. |
| `/api/v1/projects/:id/sites` | GET | `src/projects/routes.ts` | `SITE_READ` | `projects.api.js` | **COMPLETE** | Site listing for project. |
| `/api/v1/hours` | GET | `src/readings/routes.ts` | `OPERATING_HOURS_READ` | `readings.api.js` | **COMPLETE** | Paginated hour readings history. |
| `/api/v1/hours` | POST | `src/readings/routes.ts` | `OPERATING_HOURS_SUBMIT` | `readings.api.js` | **COMPLETE** | Hour reading submission (creates `UNVERIFIED` reading). |
| `/api/v1/hours/:id/verify` | POST | `src/readings/routes.ts` | `OPERATING_HOURS_VERIFY` | `readings.api.js` | **COMPLETE** | Verification/rejection of hour reading; updates equipment official hours. |
| `/api/v1/work-orders` | GET | `src/maintenance/routes.ts` | `MAINTENANCE_READ` | `maintenance.api.js` | **COMPLETE** | Work orders listing with status & equipment filters. |
| `/api/v1/work-orders/:id` | GET | `src/maintenance/routes.ts` | `MAINTENANCE_READ` | `maintenance.api.js` | **COMPLETE** | Detailed work order view with tasks. |
| `/api/v1/work-orders/:id/start` | POST | `src/maintenance/routes.ts` | `MAINTENANCE_MANAGE` | `maintenance.api.js` | **COMPLETE** | Transitions `OPEN`/`SCHEDULED` -> `IN_PROGRESS`. |
| `/api/v1/work-orders/:id/complete` | POST | `src/maintenance/routes.ts` | `MAINTENANCE_MANAGE` | `maintenance.api.js` | **COMPLETE** | Validates meter reading & moves to `AWAITING_VERIFICATION`. |
| `/api/v1/work-orders/:id/verify` | POST | `src/maintenance/routes.ts` | `MAINTENANCE_VERIFY` | `maintenance.api.js` | **COMPLETE** | Final verification/rejection by authorized engineer. |
| `/api/v1/admin/users` | GET | `src/admin/read-routes.ts` | `USER_MANAGE` | `users.api.js` | **IMPLEMENTED — UNVERIFIED** | User administration read API. Frontend relies on mock users. |
| `/api/v1/admin/audit` | GET | `src/admin/read-routes.ts` | `AUDIT_READ` | `audit.api.js` | **IMPLEMENTED — UNVERIFIED** | Audit log query endpoint. Frontend relies on mock audit data. |
| `/api/v1/dashboard/overview` | GET | `src/dashboard/routes.ts` | `DASHBOARD_READ` | `dashboard.api.js` | **IMPLEMENTED — UNVERIFIED** | Metric aggregator endpoint. Frontend uses mock dashboards. |
| `/api/v1/notifications` | GET | `src/notifications/routes.ts` | `NOTIFICATION_READ` | `notifications.api.js` | **IMPLEMENTED — UNVERIFIED** | Notification inbox reader. Frontend uses mock notification objects. |

---

## 3. Discrepancies & Contract Violations

1. **Unmounted Allocation Routes:** Backend allocation router (`src/allocations/routes.ts`) exists with complete validation logic for drafting, submitting, reviewing, and deploying equipment allocations, but is NOT mounted in `src/app.ts`. Frontend page (`LiveAllocationPage.jsx`) calls mock allocation functions.
2. **Unmounted Requirement Routes:** Requirements router (`src/requirements/routes.ts`) exists but is not mounted in `src/app.ts`. Frontend page (`RequirementListPage.jsx`) uses internal component state without real persistence.
3. **Missing Write Operations in Mounted Endpoints:**
   - Equipment mutations (`POST /equipment`, `PATCH /equipment/:id`) are absent in backend.
   - User creation and role assignment (`POST /admin/users`, `PATCH /admin/users/:id/role`) are absent in backend.
   - Project and site creation (`POST /projects`, `POST /sites`) are absent in backend.
4. **Mock Mode Bypass:** Frontend `USE_MOCK` toggle in `src/api/client.js` defaults to `true`, shielding the application from backend failures but preventing end-to-end operational verification without code editing.

---

## 4. Remediation Steps for Integration Complete MVP

1. **Mount Pending Backend Routers:** Import and register `createAllocationRouter` and `createRequirementRouter` in `backend/src/app.ts`.
2. **Connect Live Frontend Pages:** Refactor `LiveUsersPage`, `LiveAuditPage`, `LiveNotificationsPage`, `LiveAllocationPage`, `RequirementListPage`, and `DashboardPage` to consume API endpoints via TanStack Query hooks when `VITE_USE_MOCK=false`.
3. **Set Production API Defaults:** Set `USE_MOCK = false` in production builds and ensure fallback mechanisms report graceful error notifications rather than silent mock substitutions.
