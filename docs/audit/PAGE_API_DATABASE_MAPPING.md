# Page, API and database mapping

All protected paths use cookie-backed authentication. The server checks effective permissions and scope on reads and writes. JSON writes use the current session's CSRF token. The HTTP methods and payload schemas are in the [OpenAPI contract](../openapi.yaml). Table and relationship definitions are in the [schema inventory](../database/DATABASE_SCHEMA_INVENTORY.md).

| Page | Read endpoints | Write and export endpoints | Primary records |
| --- | --- | --- | --- |
| Login and invitation acceptance | `GET /auth/session` | `POST /auth/login`, `POST /auth/logout`, `POST /auth/invitations/accept` | `users`, `sessions`, `user_invitations`, scope and permission grants |
| Dashboard | `GET /dashboard` | Reads only | Equipment, active reservations, maintenance holds and schedules |
| Equipment | `GET /equipment`, `/:id`, `/:id/availability`, `/:id/timeline`, `GET /equipment-categories` | `POST /equipment`, `PATCH /equipment/:id`, `POST /equipment/:id/status-transitions`, `POST /equipment/:id/decommission`, `POST /equipment-categories` | Equipment, categories, status audit, allocations, work orders and linked events |
| Projects | `GET /projects` | `POST /projects`, `PATCH /projects/:id` | Projects and project access |
| Sites | `GET /sites`, `GET /projects` | `POST /projects/:id/sites`, `PATCH /sites/:id` | Sites, projects and site access |
| Requirements | `GET /requirements`, `GET /requirements/:id`, scope selectors | Create and patch draft, `POST /requirements/:id/{submit,review,allocation-recommendations}` | Requirements, allocations, AI interactions, audit events and outbox |
| Allocations | `GET /allocations`, `GET /allocations/:id`, linked requirement and selectors | `POST /allocations`, `PATCH /allocations/:id/draft`, lifecycle POSTs | Allocations, movements, equipment, requirements, outbox and audit |
| Movements | `GET /movements`, equipment and scope selectors | `POST /movements`, `POST /movements/:id/{approve,dispatch,receive,cancel}` | Movements, current equipment location, related allocation and audit |
| Operating hours | `GET /equipment`, `GET /equipment/:id/hour-readings` | Submit reading, verify/reject, append correction, record meter event | Hour readings, meter events, equipment's official hours and notification outbox |
| Maintenance | `GET /maintenance/overview`, `GET /work-orders`, `GET /work-orders/:id`, per-equipment schedule and history | Configure schedule, create/update order, task add/update, start, complete and verify | Work orders, work-order tasks, schedules, official equipment maintenance baseline, audit and outbox |
| Repairs | `GET /breakdowns`, equipment selector | `POST /breakdowns`, status and return-to-service actions | Breakdowns, corrective work orders, equipment safety status and audit |
| Reports | `GET /reports`, `GET /report-exports/:id`, download for a completed export | `POST /report-exports` with applied filters and selected format | Scoped data from report-specific tables, `report_exports` and private files |
| Analytics | `GET /analytics/*`, scoped projects and fleet | Reads only | Verified readings, movement, allocation and maintenance records |
| AI assistant | `GET /ai/provider-status`, interaction list/detail | `POST /ai/operations-assistant` | AI settings, interactions, tool calls and authorized operational records |
| Users | `GET /users`, `GET /auth/invitations`, projects and sites | User patch, role/status POSTs, permission replacement, invitation create/revoke/regenerate | Users, access tables, grants, invitations, sessions and audit |
| Audit | `GET /audit-events`, `GET /audit-events/:id` | Reads only | Audit events and authorization scope |
| Notifications | `GET /notifications`, `GET /notifications/count` | Item read and read-all POSTs | Notifications, recipient permissions and visibility, outbox |
| Profile | `GET /me` | `PATCH /me`, `POST /auth/password/change` | User, credentials, session revocation and audit |
| Attachments | `GET /attachments`, authorized owner lists and download | Multipart `POST /attachments` | Attachments, linked parent, private blob and scan audit |
| Imports | `GET /imports/jobs/:id` | Multipart validate and idempotent commit | Import validations, batches, source rows, domain records and audit |

IDs come from scoped reads or links containing a server-issued ID. Equipment status transitions send the snapshot timestamp as the expected version. Versioned workflow writes retain the server's conflict and authorization responses.
