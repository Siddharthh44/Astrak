# Astrak — Functional Completion Report

## 15 December 2026 frontend and integration audit

The audit targets the `codex/astrak-neon-review` branch and the `astrak_review` database. The sections below this entry describe the separate 10 December baseline.

- [Interaction inventory](../audit/FRONTEND_INTERACTION_MATRIX.md)
- [Functional defect register](../audit/FUNCTIONAL_DEFECT_REGISTER.md)
- [Page, API and database mapping](../audit/PAGE_API_DATABASE_MAPPING.md)
- [Cross-module synchronization](../audit/CROSS_MODULE_SYNCHRONIZATION_MATRIX.md)
- [Role-based browser evidence](../audit/ROLE_BASED_FUNCTIONAL_TEST_REPORT.md)
- [End-to-end journey evidence and remaining acceptance](../audit/END_TO_END_BROWSER_TEST_REPORT.md)

| Check | Result |
| --- | --- |
| Named page routes | 21, plus root redirect and wildcard fallback |
| Nested tabs and view buttons | 13 declarations across equipment, notifications and maintenance. Three equipment tabs were exercised in the local action flow. |
| Control counts | The source-generated inventory records baseline and current declaration counts. Initial functional, broken and partial counts remain unclassified where no baseline interaction ran. |
| Defect groups repaired | 16 source-traced groups in the defect register. A group may cover multiple controls. |
| Backend changes | Session CSRF bootstrap, scope-safe dashboard availability filtering, equipment status version enforcement and dedicated decommission routing. |
| Frontend regression | 17 passing tests. |
| Backend and PostgreSQL regression | 545 passing tests in 59 files, with all 15 migrations applied to an isolated PostgreSQL 19 database. The notification follow-up and session contracts passed a 35-test targeted PostgreSQL rerun. |
| Builds and type checks | Vite production build and backend Vercel TypeScript build passed. Vite reports a bundle-size warning. |
| Local browser | 114 protected route checks across six roles, 14 intended route denials, no browser exceptions and no unexpected API errors in the role run. Five local smoke actions, five fleet workflow checks and four registry/access workflow checks passed. |
| Review Neon | 14 integrity checks returned zero violations, including overlapping reservations, locations, baselines and orphans. The strict check covered 56 foreign keys with zero orphan failures. |
| Hosted baseline | Route sweep completed for Administrator, Director, Project Manager and Site Supervisor. Maintenance Engineer and Management completed the protected route suite after a connectivity retry. |
| First stage | `12b00e5` reached Ready without assigning the review domain. Browser evidence included the Administrator action flow. The API confirmed all six roles and reconciled three export formats to 13 Neon inventory records. Browser upload, ClamAV scanning, download, and historical import processing also passed. [Staged build](https://astrak-review-ozcg042x8-siddharth-mugadur-s-projects.vercel.app) |
| Latest staged source | [`8f4f487`](https://github.com/Siddharthh44/Astrak/commit/8f4f487fdef855c752ac8091c6a76c19baab2dfd) |
| Latest candidate | [Staged review deployment](https://astrak-review-qcyhsz6sx-siddharth-mugadur-s-projects.vercel.app), ready with JSON database readiness. No production URL was assigned. |
| Latest hosted API | All six sessions, scope and CSRF checks passed. CSV, XLSX and PDF previews/exports reconciled to 13 scoped Neon inventory records. |
| Latest administrator browser check | Six actions passed, including dashboard count reconciliation, equipment pagination and detail tabs, filtered CSV download, two-tab CSRF and profile persistence, and same-browser role isolation. An earlier count assertion differed while synthetic writes were active. |
| Latest notification check | Browser opened a delivered requirement notification and persisted the read action. The unread count decreased by one. The scheduler rerun processed one pending synthetic event. |
| Promotion blockers | Exhaustive per-control and hosted mutation replay remain incomplete. A Groq-backed question returned HTTP 503. An earlier scheduler invocation returned HTTP 503 and the latest scheduler rerun passed. |
| Canonical review deployment | Existing review deployment continues to serve [astrak-review.vercel.app](https://astrak-review.vercel.app). Promotion requires the outstanding candidate acceptance documented in the journey report. |



**Date:** 2026-12-10  
**Working Baseline Commit:** `df0259f`  
**Recovery Tag:** `astrak-working-deployment-baseline`  
**Deployment URL:** `https://astrak-review-cwk05flz5-siddharth-mugadur-s-projects.vercel.app`  

### Page-by-page outcome

| Page | Baseline observation | Audit result |
| --- | --- | --- |
| Login | Session bootstrap rotated CSRF on each tab. | Stable per-session token and preserved deep-link query. Same-browser role isolation passed locally and on the first stage. |
| Accept invitation | Public acceptance form was present. | Local synthetic invitation accepted and its session later revoked from the administrator UI. |
| Dashboard | Available Now had no matching inventory link. | Dashboard-to-inventory count reconciliation passed. |
| Equipment | One master page, raw location IDs, and incomplete status controls. | Added filters, pagination, named choices, status actions and scoped links. Local registration, edit and status writes persisted. |
| Projects | Registry showed live data with limited in-page navigation. | Search, status filters and scoped links added. Local project create and edit passed. |
| Sites | Table displayed a project UUID. | Named project, search, status filter and equipment link added. Local create and edit passed. |
| Requirements | Linked allocation control could open for ineligible status. | Names replace UUIDs in the table. Eligible rows link to allocation, and local submission/review passed. |
| Allocations | A saved draft could be followed by a failed submit and an unclear retry state. | Existing draft surfaced for retry. Local request through release passed and the hosted API workflow reconciled. |
| Movements | Action-level refresh omitted affected consumers. | Shared refresh covers location consumers. Local independent movement through receipt passed. |
| Operating hours | Effect-based refresh and UTC-prefilled local timestamp. | Query-backed verified data and a local datetime default. Supervisor-to-Engineer browser verification passed. |
| Maintenance | Local caches and page-one work-order assumptions. | Shared query keys and paged selectors. Hosted API verified independent maintenance completion. |
| Breakdowns and repairs | Repair refresh omitted some consumers. | Related work-order, fleet and reporting queries invalidate. Local browser reported a breakdown, verified the linked corrective order independently and returned equipment to service. |
| Reports | Project/site filters required raw IDs. | Named filters and job states. Browser CSV and hosted API CSV, XLSX and PDF were exercised. |
| Analytics | Project links did not carry scope. | Project links prefill the selected scope and source writes invalidate analytics. Browser route and API checks ran. |
| AI assistant | Live prompts depended on provider availability. | Scoped inventory answers reflected an authorized rename. A separate Groq-backed prompt returned HTTP 503. |
| User administration | Scope editing required pasted UUIDs. | Named project and site choices and a user selector. Invitation, login and suspension replayed locally. |
| Audit | Existing scoped read route. | Route checked by role and audit queries now invalidate after domain writes. |
| Notifications | Generic resource links and intermittent unread count errors on hosting. | Record-specific links and worker-failure isolation with focused PostgreSQL coverage. A hosted browser read updated the unread count. The latest scheduler rerun processed a pending synthetic event. |
| Profile | Full-session reload hid save feedback. | A successful edit updates the visible identity. Browser two-tab reload check passed. |
| Attachments | Upload required the owner's UUID. | Scoped owner selection, quarantine verification, ClamAV scan and byte-for-byte browser download on stage. |
| Imports | Editing the selected file could leave stale job context. | Separate validation and job state. A staged import completed and appeared in the project registry. |

## 1. Phase 0 — Baseline Preservation
- Verified clean `main` branch synced with `origin/main` at `df0259f`.
- Created and pushed recovery tag `astrak-working-deployment-baseline`.
- Verified Neon `Astrak` (`sparkling-grass-96353908`) isolated `development` branch (`br-wispy-sunset-b3dp9jzg`) with 6-hour PITR (`history_retention_seconds: 21600`), leaving `production` (`br-super-field-b3kh305b`) untouched.

## 2. Phase 1 — Module-by-Module Diagnosis
| Module | Root Cause(s) | Implemented Fix |
|---|---|---|
| **Notifications** | 14 rows existed in `notification` & `notification_outbox`; `GET /notifications/count` already runs `processOutboxBatch` on Vercel. | Verified recipient scoping & outbox processing. |
| **Attachments** | `localQuarantineStorage` throws `503 ATTACHMENT_STORAGE_UNAVAILABLE` on Vercel; `AttachmentPanel.jsx` lacked a list view (`GET /attachments`). | Added `GET /attachments` list endpoint & updated `AttachmentPanel.jsx` to display a table with Download actions. Vercel persistent object storage (e.g. Vercel Blob) requires `BLOB_READ_WRITE_TOKEN` configuration. |
| **Requirements** | `requirements` table had 0 rows. Backend routes & UI were already wired. | Seeded 6 realistic requirements across `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `FULFILLED`, `REJECTED` via `backend/scripts/seed-workflows.mjs`. |
| **Movement Logs** | `movements` table had 0 rows. | Seeded 6 realistic movement records (`RECEIVED`) linked to equipment, allocations, projects, and sites. |
| **Operating Hours** | `hour_readings` had 12 rows; equipment/project names had `SYN-*` test prefixes. | Cleaned equipment/project/site names and preserved 250-hour PM baselines. |
| **Utilization Hours** | `LiveAnalyticsPage.jsx` required manual date entry before fetching (`enabled: !!params`), appearing empty on load. | Defaulted `from` (30 days ago) and `through` (today) so utilization analytics auto-load on mount. |
| **AI Operations** | `ai_settings` has `enabled: false`, `primaryProvider: null`, and no provider API key (`GEMINI_API_KEY` / `OPENAI_API_KEY`) is configured in `.env`. | Preserved read-only AI architecture; accurately reports unconfigured provider status without fabricating responses. |

## 3. Phase 2 — Demonstration Data Cleanup
- Renamed all 10 `SYN-*` / `SYNTH-*` equipment records to realistic assets (`EQ-EXC-001` through `EQ-FLT-001`) with manufacturers, models, categories (`EquipmentCategory`), and 250h PM baselines via `backend/scripts/seed-demo.mjs`.
- Renamed all 6 projects (`PRJ-MTR-01` .. `PRJ-PRT-06`) and 6 sites (`SITE-MTR-A` .. `SITE-PRT-A`).

## 4. Remaining External-Service Blockers
- **AI Operations:** Requires `AI_ENABLED=true`, `primaryProvider`, and a valid provider API key.
- **Attachments on Vercel:** Requires a persistent object store (e.g. Vercel Blob `BLOB_READ_WRITE_TOKEN`) for serverless file uploads.

### 15 December final acceptance checkpoint

The readiness candidate is dpl_6tvZ7cd1yxnYdpqp8GNhwKQXPzdj, built from d16770d. All six roles passed the same staged deployment with 114 route results, 14 expected denials and zero uncaught page exceptions. Exact-candidate results include genuine Groq before and after a scoped data change, repeated authorized scheduler success, the hosted preventive maintenance journey, and a successful requirement edit-to-approval handoff after fixing stale version refresh.

The application now has 397 tracked control declarations. Release acceptance remains open for the unresolved controls and hosted cases, reliable AI retry, prior Groq key rotation, and continuous attachment scanning. Canonical review traffic stays on the previous deployment. The full release record includes the evidence split by stage, integrity, tests and rollback target. [Final acceptance report](FINAL_ACCEPTANCE_REPORT.md)
