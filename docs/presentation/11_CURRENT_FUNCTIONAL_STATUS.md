# 11 — Current functional status

**Evidence date:** repository snapshot 10 Dec 2026. This matrix reconciles current source with the latest reports available. “Present” means implementation evidence exists, not that a live hosted path was independently exercised today.

| Area | Source evidence | Status | Demo suitability / limitation |
|---|---|---|---|
| Frontend shell/navigation | `frontend/src/App.jsx`, `components/layout/*` | Present; workspace contains uncommitted shell/UI changes | Build/browser state of those uncommitted changes not measured |
| Login/session/profile | frontend auth + backend `auth/routes.ts`, `middleware.ts` | Implemented and integration-tested in reports | Verify approved account/session before demo; no passwords in guide |
| Dashboard | `dashboard/routes.ts`, `DashboardPage.jsx` | API-backed | Values depend on demo data/service; recent UI integration report fixes null metrics |
| Equipment/catalogue | equipment/category routers, equipment pages, schema | Implemented | Search/list safest; check seed state |
| Projects/sites | `projects/routes.ts`, pages | Implemented with scoped relations | Verify sample account access |
| Requirements | router, API wrapper/page; completion report seeded 6 states | Implemented | Date report is evidence, not current count |
| Allocations | routes and live/list UI; phase 5 lifecycle/concurrency evidence | Backend workflow implemented; UI exists | Validate seed state and permission first |
| Movements | router/page; phase 9 report and demo seed | Implemented | Dec 10 report says 6 example records were seeded |
| Operating hours/corrections | readings router, maintenance calculation, pages | Implemented with verification/correction policy | Strong demo candidate with verified sample |
| Preventive maintenance/schedules | schedule and work-order services, pages, migrations/tests | Implemented and locally accepted | 250-hour default; absent baselines show unknown |
| Breakdowns/repairs | schema and repair page/routes in backend domain | Implemented to some extent | Confirm exact UI/API state before claiming complete lifecycle |
| Notifications/outbox | outbox, visibility, worker, routes, page | In-app pipeline implemented; bounded retries | Email/SMS not evidenced; hosted worker scheduling separate |
| Reports/exports | reports routes/data/job and worker code, pages, tests | Implemented; async above 25,000 rows | Needs worker for async completion; storage topology is deployment-specific |
| Analytics | analytics routes, live page | Implemented; recent default dates added per completion report | Metrics may be null where evidence insufficient |
| Attachments | routes/quarantine metadata and list UI | API/list/metadata implemented | Local quarantine path; hosted durable object store and approved scanning pending |
| Imports | validation/batch/row models, routes and worker UI | Implemented and tested locally | Requires configured worker; retry has no per-job attempt cap per acceptance report |
| Admin/users/audit | admin routes and LiveUsers/LiveAudit/AccessTools | Implemented | Admin-only; invitation token requires secure manual delivery, no email sent |
| AI orchestration | architecture and backend AI tests/routes | Infrastructure and read-only tools present; provider disabled | Not suitable to demo as live AI; report unavailable truthfully |
| Password recovery | OpenAPI reserves path; backend final acceptance says unavailable pending policy | Not implemented/enabled | Correct response is documented unavailable; no account changes/messages |
| Frontend test coverage | `frontend/test` and report | Limited focused tests; older report 2 passed, build passed | Not full E2E; uncommitted UI edits may be newer |
| Local backend acceptance | `BACKEND_FINAL_ACCEPTANCE.md` | 531 pass/0 fail/0 skipped across 53 files; build and Prisma checks passed | At test time 14 migration checksums; current directory count 15 |
| Vercel review | `FUNCTIONAL_COMPLETION_REPORT.md`, `backend/api/index.ts` | Deployment checkpoint documented | URL, health and external dependency state require day-of verification |

## Current known blockers/limitations

1. No configured live AI provider or model adapter.
2. Hosted attachments need durable object storage and approved malware scanning policy.
3. A serverless function cannot be assumed to run the required persistent workers; separate worker/scheduler deployment is required.
4. In-memory throttling is process-local; shared store is required for multi-instance enforcement.
5. Corporate SSO, production recovery and backup/PITR drill are not established here.
6. Password reset and notification preference configuration are intentionally deferred pending policy.
7. Numeric idle/utilization may be unavailable if data does not support it.
8. Historical frontend integration report states acceptance depended on approved demo authentication/browser; later UI work exists but is not included in that old measurement.

## How to phrase overall status

“Astrak has a locally accepted backend MVP with extensive database integration evidence and a documented hosted review setup. Several current flows are implemented. We are not presenting it as production-certified: live AI, durable hosted attachments, distributed worker/rate-limit operations, recovery and current deployment health need explicit verification.”
