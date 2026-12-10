# Astrak MVP requirement traceability

Phase 9 local MVP acceptance passed on 9 December 2026. The guarded suite passed 531 tests across 53 files, zero failed/skipped; all 14 migration checksums match. Prisma validation, client generation, build, the 18-test API/import-worker focused run, and the one-test equipment lifecycle workflow passed. No frontend, demo database or remote environment was changed. The remote gate remains closed.

| Requirement | Implementation and persistence | Verification | Status or dependency |
|---|---|---|---|
| Six roles, 48 permissions, sessions, CSRF, administration | Auth, grants, assignments, invitations, sessions | Phase 5 HTTP/PostgreSQL and guarded regression | Local implementation; corporate SSO and production recovery external |
| Equipment, hours, maintenance, repairs | Equipment, effective-dated maintenance schedules, verified readings, work orders, breakdowns | Phase 4–6 and 9 maintenance schedule PostgreSQL tests | Local implementation; preventive baseline advances only after verified preventive work |
| Requirements, allocations, movement | Requirement, allocation, movement; linked dispatch/receipt transactions | Phase 5 lifecycle and Phase 9 movement PostgreSQL tests | Local implementation |
| Canonical categories | EquipmentCategory, nullable equipment FK; exact type/spec match | Phase 9 category PostgreSQL test | Local implementation; legacy records remain uncategorized |
| Attachments | Private storage, scoped owner, quarantine, retention | Phase 9 attachment PostgreSQL/HTTP tests | CLEAN release awaits approved scanner; physical purge external |
| Notifications | Outbox, eligibility, read state, mandatory producers | Phase 6 suites | Settings deferred: no approved threshold keys/ranges or mandatory-event override policy |
| Reports and analytics | PostgreSQL report types, async CSV/XLSX/PDF jobs; utilization/idle preserve unavailable values | Phase 9 report, large-export and analytics OpenAPI/PostgreSQL tests | Export formats verified; measured operating schedules and continuous idle intervals remain unavailable |
| AI | Provider independent read-only tools and grounding | Phase 8 HTTP, Phase 9 grounding tests | Live provider disabled |
| Demo data | Deterministic isolated fixture recipe | Phase 9 seed unit tests | Prepared only; regression database never reseeded |
| Historical imports | CSV validation, digest, idempotent commit, persisted rows and job polling through actual worker completion | PostgreSQL HTTP/worker process tests; OpenAPI status response check | Current five-second transient retry poll has no per-job attempt cap; define before hosted worker deployment |
| API contract | OpenAPI and `/api/v1` HTTP routes | 13 former Class B operations pass direct behavioral HTTP/schema checks; 120 A, 0 B, 13 D | Password recovery and notification settings remain explicitly unavailable pending approved policies; full inventory in final report |
| Complete equipment lifecycle | Requirement through equipment matching, allocation, linked movement/deployment, readings, preventive maintenance, release, timeline, reports and audit | `phase9-complete-equipment-lifecycle.integration.test.ts` guarded PostgreSQL workflow | Local synthetic accounts and assigned project/site only |
| Deployment | Guarded local migrations and tests | Fourteen local checksums match | Remote deployment gate closed |

## Explicitly unavailable or dependent

- `POST /auth/password/forgot` and `/auth/password/reset`: unavailable until a recovery/delivery policy is approved; direct checks confirm a safe 404 and unchanged account state.
- `GET/PATCH /settings/notifications`: no approved configurable keys, safe ranges or template override rules.
- Attachment download of QUARANTINED or REJECTED files: blocked until an approved scanner marks a file CLEAN.
- Numeric utilization and verified idle duration: insufficient serviceable schedule and complete interval evidence produce null with a reason.
- Live AI provider output: disabled until separately approved.
- New Phase 9B tables on `astrak_demo`: migration not authorized there; demo remains unchanged.
