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
| Canonical review deployment | Existing review deployment continues to serve [astrak-review.vercel.app](https://astrak-review.vercel.app). Promotion requires the outstanding candidate acceptance documented in the journey report. |



**Date:** 2026-12-10  
**Working Baseline Commit:** `df0259f`  
**Recovery Tag:** `astrak-working-deployment-baseline`  
**Deployment URL:** `https://astrak-review-cwk05flz5-siddharth-mugadur-s-projects.vercel.app`  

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
