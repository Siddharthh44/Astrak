# Cross-module synchronization matrix

Successful mutations invalidate the matching query roots. Active views refetch and inactive views become stale so the next visit reads current data. Focus refresh uses the configured stale interval. Session changes clear the query cache. [Query registry](../../frontend/src/api/query-sync.js)

| Write | Invalidation and visible consumers | Evidence tier |
| --- | --- | --- |
| Equipment create, edit, transition, decommission | Master, details, timeline, availability, other module fleet selectors, maintenance, reports, analytics, dashboard and audit | Frontend regression and local API tests |
| Category changes | Category list variants, fleet, requirements and dashboard/report consumers | Source wiring and regression |
| Project and site changes | Shared scope options, equipment, requirement and allocation lists, movement views and reporting | Source wiring and regression |
| Requirement changes | List, linked detail, dashboard/report metrics, audit and notifications | Source and service regression |
| Allocation lifecycle | Allocations, requirement fulfillment, equipment, movements, dashboard, reporting, audit and notifications | Frontend invalidation test and PostgreSQL lifecycle regression |
| Movement lifecycle | Movements, allocations, equipment location, timeline, dashboard and audit | Source and PostgreSQL lifecycle regression |
| Reading submission | Readings, dashboard, notifications and reports | Frontend invalidation test and role-scoped API regression |
| Verification, correction and meter event | Official fleet hours, future maintenance, work-order views, timeline, analytics and reports | Frontend invalidation test and PostgreSQL regression |
| Work orders, schedules and breakdowns | Maintenance and repair views, equipment, availability, dashboard, reports, analytics and audit | Source and PostgreSQL regression |
| Notification read actions | List variants and topbar unread count via the same root | Frontend invalidation test |
| Attachment upload | Attachment listings and equipment timeline | Source plus upload integration regression |
| User, scope and invitation changes | Administration, invitations and dependent scope lookups | Source plus authorization regression |
| Import job completion | Registry, equipment, hours, maintenance, reports, analytics, dashboard and audit | Frontend job status regression and PostgreSQL worker regression |
| AI question | History and audit after successful question; the server retrieves live scoped records on each ask | Source plus orchestrator tests |

Invalidation is local to one browser tab. Other tabs refresh when stale and focused or when their polling interval runs. Outbox delivery and file scanning are asynchronous and remain subject to their worker schedules. Bulk scope lookups fetch API pages sequentially and cancel when the last consumer unmounts.
