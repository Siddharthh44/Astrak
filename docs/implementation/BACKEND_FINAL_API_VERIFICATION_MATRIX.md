# Backend final API verification matrix

Date: 9 December 2026. Source of truth: `docs/openapi.yaml` and `docs/api-contract.md`. The list below contains **all 133 OpenAPI method/path operations** (the duplicate `GET /equipment/{equipmentId}/maintenance-risk` appears once as an operation). Paths are relative to `/api/v1`.

**A** = implemented with a direct behavioral HTTP test for the principal path; **B** = implemented but contract verification remains incomplete or a material behavior is partial; **C** = required but not implemented; **D** = explicitly deferred or blocked by an external approval; **E** = outside the approved MVP. A does not imply every status code, role, boundary, or schema branch was tested. A reference to a test file identifies the direct behavior exercised, not blanket operation completeness.

The latest guarded full regression passed **531 tests in 53 files**, with zero failures or skips and all 14 migration checksums verified. Additional guarded groups passed OpenAPI 1, AI/PostgreSQL 1, readiness 4, connection policy 3, worker/scheduler 15, and authenticated smoke 18; these overlap the full suite and are not added. The API focused run passed **18 tests across two files**; it overlaps the full suite and is reported separately.

| Class | Operations |
|---|---:|
| A | 120 |
| B | 0 |
| C | 0 |
| D | 13 |
| E | 0 |

## Operation inventory

| Method | Path | Class | Mounted | Implementation area | Evidence or remaining check |
|---|---|:---:|:---:|---|---|
| POST | `/auth/login` | A | Yes | auth | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/auth/logout` | A | Yes | auth | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/auth/session` | A | Yes | auth | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/auth/password/forgot` | D | No | auth | Direct HTTP checks for known and unknown accounts return the same safe 404; stored password hash and timestamp remain unchanged. Recovery awaits an approved policy. |
| POST | `/auth/password/reset` | D | No | auth | Direct HTTP invalid-token request returns the documented safe 404; stored password hash and timestamp remain unchanged. Recovery awaits an approved policy. |
| POST | `/auth/password/change` | A | Yes | auth | Direct HTTP test: `backend/test/phase5-password.integration.test.ts`. |
| GET | `/auth/invitations` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations/accept` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/auth/invitations/{invitationId}` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations/{invitationId}/revoke` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations/{invitationId}/resend` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/me` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| PATCH | `/me` | A | Yes | auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/users` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/users/{userId}` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| PATCH | `/users/{userId}` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users/{userId}/role` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users/{userId}/status` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users/{userId}/sessions/revoke` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| PUT | `/users/{userId}/permissions` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/roles` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/permissions` | A | Yes | admin/auth | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/imports/validate` | A | Yes | imports | Direct HTTP test: `backend/test/phase9-imports.integration.test.ts`. |
| POST | `/imports/{validationId}/commit` | A | Yes | imports | Direct HTTP test: `backend/test/phase9-imports.integration.test.ts`. |
| GET | `/imports/jobs/{jobId}` | A | Yes | imports | `phase9-imports.integration.test.ts`: authenticated HTTP polling observes the persisted job reach worker completion; non-owner denial and replay are also checked. |
| GET | `/equipment-categories` | A | Yes | equipment/categories | Direct HTTP test: `backend/test/phase9-categories.integration.test.ts`. |
| POST | `/equipment-categories` | A | Yes | equipment/categories | Direct HTTP test: `backend/test/phase9-categories.integration.test.ts`. |
| PATCH | `/equipment-categories/{categoryId}` | A | Yes | equipment/categories | Direct HTTP test: `backend/test/phase9-categories.integration.test.ts`. |
| GET | `/projects` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/projects` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/projects/{projectId}` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| PATCH | `/projects/{projectId}` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/projects/{projectId}/sites` | A | Yes | projects | Direct HTTP test: `backend/test/phase5-nested-scope.integration.test.ts`. |
| POST | `/projects/{projectId}/sites` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/sites` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/sites/{siteId}` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| PATCH | `/sites/{siteId}` | A | Yes | projects | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/equipment` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment/{equipmentId}` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| PATCH | `/equipment/{equipmentId}` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment/{equipmentId}/ai-insights` | D | Yes | equipment/AI/readings/maintenance | AI answer is blocked while providers remain disabled; fallback behavior requires an approved provider. |
| GET | `/equipment/{equipmentId}/maintenance-risk` | D | Yes | equipment/AI/readings/maintenance | AI answer is blocked while providers remain disabled; fallback behavior requires an approved provider. |
| GET | `/equipment/{equipmentId}/timeline` | A | Yes | equipment/AI/readings/maintenance | `phase9-api-b-gaps.integration.test.ts`: success envelope/schema, unauthenticated denial, hidden resource 404, and invalid sort 400. |
| GET | `/equipment/{equipmentId}/availability` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/equipment/{equipmentId}/status-transitions` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/equipment/{equipmentId}/decommission` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment/{equipmentId}/maintenance` | A | Yes | equipment/AI/readings/maintenance | `phase9-api-b-gaps.integration.test.ts`: success envelope/schema, unauthenticated denial, hidden resource 404, and page-size boundary 400. |
| GET | `/requirements` | A | Yes | requirements/AI | `phase9-api-b-gaps.integration.test.ts`: scoped list includes the persisted draft and validates its response schema. |
| POST | `/requirements` | A | Yes | requirements/AI | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| GET | `/requirements/{requirementId}` | A | Yes | requirements/AI | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| PATCH | `/requirements/{requirementId}` | A | Yes | requirements/AI | `phase9-api-b-gaps.integration.test.ts`: draft edit persists version 2, missing CSRF is 403, stale version is 409, response schema validates. |
| POST | `/requirements/{requirementId}/submit` | A | Yes | requirements/AI | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/requirements/{requirementId}/review` | A | Yes | requirements/AI | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| GET | `/requirements/{requirementId}/availability` | A | Yes | requirements/AI | `phase9-api-b-gaps.integration.test.ts`: persisted requirement availability, auth denial, missing scoped item 404 and OpenAPI response schema. |
| POST | `/requirements/{requirementId}/allocation-recommendations` | D | Yes | requirements/AI | AI answer is blocked while providers remain disabled; fallback behavior requires an approved provider. |
| GET | `/allocations` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| GET | `/allocations/{allocationId}` | A | Yes | allocations | `phase9-api-b-gaps.integration.test.ts`: reads the persisted draft; status and response schema verified. |
| PATCH | `/allocations/{allocationId}/draft` | A | Yes | allocations | `phase9-api-b-gaps.integration.test.ts`: versioned draft edit persists, missing CSRF returns 403, and response schema validates. |
| POST | `/allocations/{allocationId}/submit` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/review` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/deploy` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/request-release` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/release` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/schedule` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/dispatch` | A | Yes | allocations | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/cancel` | A | Yes | allocations | `phase9-api-b-gaps.integration.test.ts`: cancellation persists, response schema validates, repeated invalid transition returns 409. |
| GET | `/movements` | A | Yes | movements | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements` | A | Yes | movements | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| GET | `/movements/{movementId}` | A | Yes | movements | `phase9-api-b-gaps.integration.test.ts`: scoped movement details and schema; unauthenticated, missing, and out-of-scope IDs are denied. |
| POST | `/movements/{movementId}/approve` | A | Yes | movements | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements/{movementId}/dispatch` | A | Yes | movements | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements/{movementId}/receive` | A | Yes | movements | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements/{movementId}/cancel` | A | Yes | movements | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| GET | `/equipment/{equipmentId}/hour-readings` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/equipment/{equipmentId}/hour-readings` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/hour-readings/{readingId}/verify` | A | Yes | readings | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/hour-readings/{readingId}/corrections` | A | Yes | readings | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/equipment/{equipmentId}/meter-events` | A | Yes | equipment/AI/readings/maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/maintenance/overview` | A | Yes | maintenance | `phase9-api-b-gaps.integration.test.ts`: scoped page and OpenAPI schema validated against projected equipment summaries. |
| GET | `/work-orders` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/work-orders/{workOrderId}` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| PATCH | `/work-orders/{workOrderId}` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders/{workOrderId}/tasks` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| PATCH | `/work-orders/{workOrderId}/tasks/{taskId}` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders/{workOrderId}/complete` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders/{workOrderId}/verify` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/breakdowns` | A | Yes | maintenance | `phase9-api-b-gaps.integration.test.ts`: paged response and schema; unauthenticated denial verified. |
| POST | `/breakdowns` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/breakdowns/{breakdownId}` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/breakdowns/{breakdownId}/status` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/breakdowns/{breakdownId}/return-to-service` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/notifications` | A | Yes | notifications | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| GET | `/notifications/count` | A | Yes | notifications | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| POST | `/notifications/{notificationId}/read` | A | Yes | notifications | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| POST | `/notifications/read-all` | A | Yes | notifications | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| GET | `/analytics/utilization` | A | Yes | analytics | Guarded HTTP, scope, filter validation and OpenAPI schema tested; values stay unavailable with `SERVICEABLE_SCHEDULE_NOT_RECORDED`. |
| GET | `/analytics/idle` | A | Yes | analytics | Guarded HTTP, scope, date/duration filters, sensitive-field redaction and OpenAPI schema tested; durations remain null with an explicit evidence reason. |
| GET | `/analytics/availability` | A | Yes | analytics | Direct HTTP test: `backend/test/phase9-analytics.integration.test.ts`. |
| GET | `/analytics/demand` | A | Yes | analytics | Direct HTTP test: `backend/test/phase9-analytics.integration.test.ts`. |
| GET | `/search` | A | Yes | analytics | Direct HTTP test: `backend/test/phase9-analytics.integration.test.ts`. |
| GET | `/reports` | A | Yes | reports/dashboard | `phase9-api-b-gaps.integration.test.ts`: inventory report returns the fixture row and validates the response schema; missing type returns 400. |
| GET | `/dashboard` | A | Yes | reports/dashboard | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/reports/{type}` | A | Yes | reports/dashboard | Direct HTTP test: `backend/test/phase9-reports.integration.test.ts`. |
| POST | `/report-exports` | A | Yes | reports/dashboard | CSV/XLSX/PDF async threshold and all-format 25,001-row rendering, sync boundary, and bounded output verified by `phase9-large-export.integration.test.ts`. |
| GET | `/report-exports/{exportId}` | A | Yes | reports/dashboard | Owner-authorized queued job polling and completed status verified for CSV/XLSX/PDF. |
| GET | `/report-exports/{exportId}/download` | A | Yes | reports/dashboard | Owner-authorized full CSV/XLSX/PDF content verified; revocation cases in `phase9-report-revocation.integration.test.ts`. |
| POST | `/ai/operations-assistant` | D | Yes | AI | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/management-summaries` | D | Yes | AI | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/idle-redeployment` | D | Yes | AI | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/maintenance-summaries` | D | Yes | AI | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/data-quality-insights` | D | Yes | AI | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| GET | `/ai/provider-status` | A | Yes | AI | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/ai/interactions` | A | Yes | AI | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/ai/interactions/{interactionId}` | A | Yes | AI | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/audit-events` | A | Yes | audit | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| GET | `/audit-events/{eventId}` | A | Yes | audit | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| POST | `/attachments` | A | Yes | attachments | Direct HTTP test: `backend/test/phase9-attachments.integration.test.ts`. |
| GET | `/attachments/{attachmentId}` | A | Yes | attachments | Direct HTTP test: `backend/test/phase9-attachments.integration.test.ts`. |
| DELETE | `/attachments/{attachmentId}` | A | Yes | attachments | Direct HTTP test: `backend/test/phase9-attachments.integration.test.ts`. |
| GET | `/attachments/{attachmentId}/download` | D | Yes | attachments | Quarantine rejection verified; successful CLEAN release needs an approved scanner. |
| PATCH | `/equipment/{equipmentId}/maintenance-schedule` | A | Yes | maintenance schedules | PostgreSQL HTTP tests cover history, effective dates, alerts, permissions, CSRF, scope, concurrency, transaction authorization and baseline invariants in `phase9-maintenance-schedule.integration.test.ts`. |
| GET | `/settings/ai` | A | Yes | AI/settings | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| PATCH | `/settings/ai` | A | Yes | AI/settings | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/settings/notifications` | D | No | AI/settings | Policy for editable settings is unapproved; route absent. |
| PATCH | `/settings/notifications` | D | No | AI/settings | Policy for editable settings is unapproved; route absent. |
| GET | `/health/live` | A | Yes | app | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/health/ready` | A | Yes | app | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/work-orders/{workOrderId}/start` | A | Yes | maintenance | Direct HTTP test: `backend/test/database.integration.test.ts`. |

## Resolved Class B items and unavailable operations

- All 13 implemented Class B operations now have direct PostgreSQL-backed HTTP success samples, documented response-schema validation, and relevant auth/scope/CSRF/validation/transition checks in `phase9-api-b-gaps.integration.test.ts` or the import worker lifecycle test. B is zero.
- Password recovery requests are safely unavailable (404) until an approved recovery policy exists. Direct known/unknown account and invalid-token checks confirm no account mutation. They are classified D alongside other explicit unavailable dependencies.
- Notification settings remain absent pending approved setting policy; AI task answers require approved providers; attachment download remains quarantined until an approved scanner marks content CLEAN. These are not reported as successful implementations.
- Large CSV/XLSX/PDF export jobs and HTTP import job polling through worker completion are verified. Operational attempt limits remain as recorded in the infrastructure evidence; no new retry policy was introduced.
- No Neon, live AI provider, scanner, remote deployment, demo database or frontend change was part of this verification.
