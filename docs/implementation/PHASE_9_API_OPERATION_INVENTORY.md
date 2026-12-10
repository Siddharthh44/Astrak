# Phase 9 final OpenAPI operation inventory

This inventory reconciles every unique OpenAPI method/path operation with the behavioral verification matrix. Paths are relative to `/api/v1`.

Total operations: 133. Mounted: 129. Explicitly unavailable/unmounted: 4.

| Class | Operations |
|---|---:|
| A — behavior verified | 120 |
| B — incomplete | 0 |
| C — required, absent | 0 |
| D — explicitly unavailable/deferred | 13 |
| E — outside local MVP | 0 |

| Method | Path | Class | Mounted | Evidence |
|---|---|:---:|:---:|---|
| POST | `/auth/login` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/auth/logout` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/auth/session` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/auth/password/forgot` | D | No | Direct HTTP checks for known and unknown accounts return the same safe 404; stored password hash and timestamp remain unchanged. Recovery awaits an approved policy. |
| POST | `/auth/password/reset` | D | No | Direct HTTP invalid-token request returns the documented safe 404; stored password hash and timestamp remain unchanged. Recovery awaits an approved policy. |
| POST | `/auth/password/change` | A | Yes | Direct HTTP test: `backend/test/phase5-password.integration.test.ts`. |
| GET | `/auth/invitations` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations/accept` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/auth/invitations/{invitationId}` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations/{invitationId}/revoke` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/auth/invitations/{invitationId}/resend` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/me` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| PATCH | `/me` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/users` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/users/{userId}` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| PATCH | `/users/{userId}` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users/{userId}/role` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users/{userId}/status` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/users/{userId}/sessions/revoke` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| PUT | `/users/{userId}/permissions` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/roles` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| GET | `/permissions` | A | Yes | Direct HTTP/OpenAPI test: `backend/test/phase5-openapi.integration.test.ts`. |
| POST | `/imports/validate` | A | Yes | Direct HTTP test: `backend/test/phase9-imports.integration.test.ts`. |
| POST | `/imports/{validationId}/commit` | A | Yes | Direct HTTP test: `backend/test/phase9-imports.integration.test.ts`. |
| GET | `/imports/jobs/{jobId}` | A | Yes | `phase9-imports.integration.test.ts`: authenticated HTTP polling observes the persisted job reach worker completion; non-owner denial and replay are also checked. |
| GET | `/equipment-categories` | A | Yes | Direct HTTP test: `backend/test/phase9-categories.integration.test.ts`. |
| POST | `/equipment-categories` | A | Yes | Direct HTTP test: `backend/test/phase9-categories.integration.test.ts`. |
| PATCH | `/equipment-categories/{categoryId}` | A | Yes | Direct HTTP test: `backend/test/phase9-categories.integration.test.ts`. |
| GET | `/projects` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/projects` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/projects/{projectId}` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| PATCH | `/projects/{projectId}` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/projects/{projectId}/sites` | A | Yes | Direct HTTP test: `backend/test/phase5-nested-scope.integration.test.ts`. |
| POST | `/projects/{projectId}/sites` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/sites` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/sites/{siteId}` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| PATCH | `/sites/{siteId}` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/equipment` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment/{equipmentId}` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| PATCH | `/equipment/{equipmentId}` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment/{equipmentId}/ai-insights` | D | Yes | AI answer is blocked while providers remain disabled; fallback behavior requires an approved provider. |
| GET | `/equipment/{equipmentId}/maintenance-risk` | D | Yes | AI answer is blocked while providers remain disabled; fallback behavior requires an approved provider. |
| GET | `/equipment/{equipmentId}/timeline` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: success envelope/schema, unauthenticated denial, hidden resource 404, and invalid sort 400. |
| GET | `/equipment/{equipmentId}/availability` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/equipment/{equipmentId}/status-transitions` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/equipment/{equipmentId}/decommission` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/equipment/{equipmentId}/maintenance` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: success envelope/schema, unauthenticated denial, hidden resource 404, and page-size boundary 400. |
| GET | `/requirements` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: scoped list includes the persisted draft and validates its response schema. |
| POST | `/requirements` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| GET | `/requirements/{requirementId}` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| PATCH | `/requirements/{requirementId}` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: draft edit persists version 2, missing CSRF is 403, stale version is 409, response schema validates. |
| POST | `/requirements/{requirementId}/submit` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/requirements/{requirementId}/review` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| GET | `/requirements/{requirementId}/availability` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: persisted requirement availability, auth denial, missing scoped item 404 and OpenAPI response schema. |
| POST | `/requirements/{requirementId}/allocation-recommendations` | D | Yes | AI answer is blocked while providers remain disabled; fallback behavior requires an approved provider. |
| GET | `/allocations` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| GET | `/allocations/{allocationId}` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: reads the persisted draft; status and response schema verified. |
| PATCH | `/allocations/{allocationId}/draft` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: versioned draft edit persists, missing CSRF returns 403, and response schema validates. |
| POST | `/allocations/{allocationId}/submit` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/review` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/deploy` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/request-release` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/release` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/schedule` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/dispatch` | A | Yes | Direct HTTP test: `backend/test/phase5-allocation-lifecycle.integration.test.ts`. |
| POST | `/allocations/{allocationId}/cancel` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: cancellation persists, response schema validates, repeated invalid transition returns 409. |
| GET | `/movements` | A | Yes | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements` | A | Yes | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| GET | `/movements/{movementId}` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: scoped movement details and schema; unauthenticated, missing, and out-of-scope IDs are denied. |
| POST | `/movements/{movementId}/approve` | A | Yes | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements/{movementId}/dispatch` | A | Yes | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements/{movementId}/receive` | A | Yes | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| POST | `/movements/{movementId}/cancel` | A | Yes | Direct HTTP test: `backend/test/phase9-movements.integration.test.ts`. |
| GET | `/equipment/{equipmentId}/hour-readings` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/equipment/{equipmentId}/hour-readings` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/hour-readings/{readingId}/verify` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/hour-readings/{readingId}/corrections` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/equipment/{equipmentId}/meter-events` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/maintenance/overview` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: scoped page and OpenAPI schema validated against projected equipment summaries. |
| GET | `/work-orders` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/work-orders/{workOrderId}` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| PATCH | `/work-orders/{workOrderId}` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders/{workOrderId}/tasks` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| PATCH | `/work-orders/{workOrderId}/tasks/{taskId}` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders/{workOrderId}/complete` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/work-orders/{workOrderId}/verify` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/breakdowns` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: paged response and schema; unauthenticated denial verified. |
| POST | `/breakdowns` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/breakdowns/{breakdownId}` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/breakdowns/{breakdownId}/status` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| POST | `/breakdowns/{breakdownId}/return-to-service` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |
| GET | `/notifications` | A | Yes | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| GET | `/notifications/count` | A | Yes | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| POST | `/notifications/{notificationId}/read` | A | Yes | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| POST | `/notifications/read-all` | A | Yes | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| GET | `/analytics/utilization` | A | Yes | Guarded HTTP, scope, filter validation and OpenAPI schema tested; values stay unavailable with `SERVICEABLE_SCHEDULE_NOT_RECORDED`. |
| GET | `/analytics/idle` | A | Yes | Guarded HTTP, scope, date/duration filters, sensitive-field redaction and OpenAPI schema tested; durations remain null with an explicit evidence reason. |
| GET | `/analytics/availability` | A | Yes | Direct HTTP test: `backend/test/phase9-analytics.integration.test.ts`. |
| GET | `/analytics/demand` | A | Yes | Direct HTTP test: `backend/test/phase9-analytics.integration.test.ts`. |
| GET | `/search` | A | Yes | Direct HTTP test: `backend/test/phase9-analytics.integration.test.ts`. |
| GET | `/reports` | A | Yes | `phase9-api-b-gaps.integration.test.ts`: inventory report returns the fixture row and validates the response schema; missing type returns 400. |
| GET | `/dashboard` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/reports/{type}` | A | Yes | Direct HTTP test: `backend/test/phase9-reports.integration.test.ts`. |
| POST | `/report-exports` | A | Yes | CSV/XLSX/PDF async threshold and all-format 25,001-row rendering, sync boundary, and bounded output verified by `phase9-large-export.integration.test.ts`. |
| GET | `/report-exports/{exportId}` | A | Yes | Owner-authorized queued job polling and completed status verified for CSV/XLSX/PDF. |
| GET | `/report-exports/{exportId}/download` | A | Yes | Owner-authorized full CSV/XLSX/PDF content verified; revocation cases in `phase9-report-revocation.integration.test.ts`. |
| POST | `/ai/operations-assistant` | D | Yes | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/management-summaries` | D | Yes | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/idle-redeployment` | D | Yes | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/maintenance-summaries` | D | Yes | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| POST | `/ai/data-quality-insights` | D | Yes | Disabled-provider failure behavior is verified; live answer requires approved provider. |
| GET | `/ai/provider-status` | A | Yes | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/ai/interactions` | A | Yes | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/ai/interactions/{interactionId}` | A | Yes | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/audit-events` | A | Yes | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| GET | `/audit-events/{eventId}` | A | Yes | Direct HTTP test: `backend/test/phase6-http-contract.integration.test.ts`. |
| POST | `/attachments` | A | Yes | Direct HTTP test: `backend/test/phase9-attachments.integration.test.ts`. |
| GET | `/attachments/{attachmentId}` | A | Yes | Direct HTTP test: `backend/test/phase9-attachments.integration.test.ts`. |
| DELETE | `/attachments/{attachmentId}` | A | Yes | Direct HTTP test: `backend/test/phase9-attachments.integration.test.ts`. |
| GET | `/attachments/{attachmentId}/download` | D | Yes | Quarantine rejection verified; successful CLEAN release needs an approved scanner. |
| PATCH | `/equipment/{equipmentId}/maintenance-schedule` | A | Yes | PostgreSQL HTTP tests cover history, effective dates, alerts, permissions, CSRF, scope, concurrency, transaction authorization and baseline invariants in `phase9-maintenance-schedule.integration.test.ts`. |
| GET | `/settings/ai` | A | Yes | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| PATCH | `/settings/ai` | A | Yes | Direct HTTP test: `backend/test/phase8-ai.integration.test.ts`. |
| GET | `/settings/notifications` | D | No | Policy for editable settings is unapproved; route absent. |
| PATCH | `/settings/notifications` | D | No | Policy for editable settings is unapproved; route absent. |
| GET | `/health/live` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| GET | `/health/ready` | A | Yes | Direct HTTP test: `backend/test/foundation.test.ts`. |
| POST | `/work-orders/{workOrderId}/start` | A | Yes | Direct HTTP test: `backend/test/database.integration.test.ts`. |

See [BACKEND_FINAL_API_VERIFICATION_MATRIX.md](BACKEND_FINAL_API_VERIFICATION_MATRIX.md) for test-level evidence and dependency notes.
