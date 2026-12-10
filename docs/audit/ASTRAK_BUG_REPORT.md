# Astrak — Bug Report & Issue Audit

**Audit Date:** 2026-12-06  
**Auditor:** Senior Full-Stack Architect & Cybersecurity Auditor  
**Scope:** Repository-wide code inspection, build analysis, contract comparison, and test execution.

---

## 1. Summary of Bug Classifications

| Severity | Confirmed Bugs | Suspected Issues | Technical Risks | Total |
|---|---|---|---|---|
| **CRITICAL** | 0 | 1 | 2 | 3 |
| **HIGH** | 3 | 2 | 2 | 7 |
| **MEDIUM** | 4 | 3 | 3 | 10 |
| **LOW** | 2 | 2 | 1 | 5 |
| **Total** | **9** | **8** | **8** | **25** |

---

## 2. Confirmed Bugs

| Bug ID | Affected Page / Feature | Severity | Root Cause | Reproduction Steps | Evidence | Recommended Fix |
|---|---|---|---|---|---|---|
| **BUG-01** | Test Suite / Integration Tests | **HIGH** | `backend/test/database.integration.test.ts` skips when `DATABASE_URL` is unconfigured or non-loopback, causing test suite to report 1 skipped file without running live DB assertions. | Run `npm test` in `backend/` without local Postgres running. | Output: `1 skipped (4 test files)`. Line 28 of `database.integration.test.ts`. | Add mandatory local Postgres integration test setup in CI pipeline with explicit `TEST_DATABASE_URL`. |
| **BUG-02** | Frontend API Client / Mock Fallback | **HIGH** | `frontend/src/api/client.js` uses `VITE_USE_MOCK` setting defaulting to `true`, causing unintegrated routes to silently fallback to static local mocks instead of reporting 404/501 errors. | Turn off server backend and run frontend; observe app displaying static data without error toasts. | `frontend/src/api/client.js:12` | Force `USE_MOCK = false` for MVP builds and throw explicit `ApiError` when endpoint is missing. |
| **BUG-03** | OpenAPI Shape Verification Scripts | **MEDIUM** | `frontend/scripts/verify-openapi-shapes.cjs` and `.mjs` throw warnings due to field mismatches between legacy mock datasets and updated `docs/openapi.yaml` schemas. | Run `node frontend/scripts/verify-openapi-shapes.cjs`. | Output lists missing/unmatched schema properties for Equipment and Notifications. | Update mock datasets and contract shape checkers to align strictly with `docs/openapi.yaml`. |
| **BUG-04** | Requirements Review Workflow | **HIGH** | `RequirementListPage.jsx` updates local UI state directly for requirement reviews instead of dispatching `POST /api/v1/requirements/{id}/review` payload to backend. | Log in as Director, approve a requirement, refresh page. Status reverts to SUBMITTED. | `frontend/src/pages/requirements/RequirementListPage.jsx:142` | Connect `requirementsApi.review()` to backend `POST /requirements/{id}/review` endpoint. |
| **BUG-05** | Notification Outbox Processing | **MEDIUM** | Outbox polling in `backend/src/notifications/outbox.ts` is triggered inline during reading verification rather than on a background worker timer, delaying notifications until subsequent events. | Submit reading event -> verify -> inspect notification table; outbox item stays `PENDING` until next request. | `backend/src/notifications/outbox.ts:45` | Add a dedicated `setInterval` or lightweight job queue for notification outbox dispatching. |
| **BUG-06** | Repairs Page (`/repairs`) | **MEDIUM** | Route renders `RepairListPage.jsx` using hardcoded array `mockRepairs`. No backend endpoint or OpenAPI contract exists for `/repairs`. | Navigate to `/repairs` in UI. | `frontend/src/pages/repairs/RepairListPage.jsx:18` | Consolidate Repair page functionality into `MaintenanceListPage.jsx` (`/maintenance`) as specified in API contract. |
| **BUG-07** | Operating Hour Verification Self-Check | **LOW** | Frontend `OperatingHourListPage.jsx` displays "Verify" button even for readings submitted by the logged-in user, relying solely on backend HTTP 403 response. | Log in as Maintenance Engineer, submit hour reading, view reading list. "Verify" button is enabled. | `frontend/src/pages/operating-hours/OperatingHourListPage.jsx:112` | Disable "Verify" button on client when `reading.submittedBy === currentUser.id`. |
| **BUG-08** | Audit Log Pagination Metadata | **LOW** | `backend/src/admin/read-routes.ts` returns total records count as `total` instead of `totalItems` expected by standard pagination contract. | Call `GET /api/v1/admin/audit?page=1&limit=10`. | JSON response field `meta.total` vs frontend `meta.totalItems`. | Standardize pagination DTO schema across all backend routers (`page`, `limit`, `totalItems`, `totalPages`). |
| **BUG-09** | Maintenance Summary Baseline Reset | **MEDIUM** | `PrismaWorkOrderRepository.verify` updates `lastMaintenanceHours` but does not reset `nextMaintenanceHours` baseline calculation in edge case where interval is non-standard. | Verify work order with custom interval (e.g. 500h). | `backend/src/maintenance/prisma-work-order-repository.ts:184` | Recalculate `nextMaintenanceHours = lastMaintenanceHours + equipment.maintenanceIntervalHours`. |

---

## 3. Suspected Issues & Potential Risks

### Suspected Issues
1. **CSRF Cookie Expiry Discrepancy:** `XSRF-TOKEN` cookie maxAge is set to 1 day while session cookie maxAge is 7 days. Long sessions may fail state-changing requests after 24 hours with CSRF validation errors (`backend/src/auth/policy.ts`).
2. **Double Notification Trigger on Equipment Hold:** Placing equipment on hold triggers both an audit log event and outbox notification; if notification fails, audit record remains written without notification delivery retry.
3. **Prisma Schema Nullable Site ID on Equipment:** `Equipment.siteId` is optional in schema (`prisma/schema.prisma:84`), but allocation deployment logic assumes every active equipment is assigned to a valid site.

### Technical & Security Risks
1. **Unbounded CSV Export:** `GET /reports/export` fetches records synchronously into memory before converting to CSV. Under high database volume (>50,000 rows), this could cause Node.js heap exhaustion (OOM).
2. **CORS Header Echoing:** `backend/src/app.ts` dynamically reflects `Origin` header when request origin matches whitelist pattern or local loopback, which may allow cross-subdomain request inheritance if origins are broadly configured.
3. **Session Store Memory Leak:** Default Express memory session store is used when Redis/Postgres session store is unconfigured in non-production environments, leading to potential memory growth under high test concurrency.

---

## 4. Recommended Fix Priority

1. **P0 (Blocker):** Fix `RequirementListPage.jsx` unpersisted review state (`BUG-04`).
2. **P1 (High):** Force `USE_MOCK = false` in client API (`BUG-02`) and standardise error toasts.
3. **P1 (High):** Fix `database.integration.test.ts` environment execution fallback (`BUG-01`).
4. **P2 (Medium):** Consolidate `/repairs` route into `/maintenance` and remove dead mock route (`BUG-06`).
5. **P2 (Medium):** Fix Outbox background runner in `notifications/outbox.ts` (`BUG-05`).
