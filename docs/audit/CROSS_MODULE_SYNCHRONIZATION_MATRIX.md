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
| Authenticated scheduled-worker route | Append-only audit start and completion events with worker category, authenticated HTTP source, duration, item count, and bounded error category | Scheduler route unit tests; hosted invocation source still unverified |

Invalidation is local to one browser tab. Other tabs refresh when stale and focused or when their polling interval runs. Outbox delivery and file scanning are asynchronous and remain subject to their worker schedules. Bulk scope lookups fetch API pages sequentially and cancel when the last consumer unmounts.

### 15 December closure readbacks

| Write | Observed downstream read | Evidence tier |
| --- | --- | --- |
| Equipment rename and category assignment | Independent Engineer read the rename. Review Neon held the selected category. Groq reflected a separate scoped rename on its next answer. | Exact candidate |
| Requirement draft edit then submit | List refresh exposed the new version before submit. Independent Director approved, and Manager read APPROVED. | Exact candidate |
| Reading verified at 351 | Equipment and maintenance readback was OVERDUE at the configured 350 threshold, with scoped outbox rows. Rejected reading left 351 as official. | Exact candidate |
| Preventive order and independent verification | Safety hold blocked availability while in progress. Verification cleared the hold, advanced baseline to 351 and set next threshold 601. | Exact candidate |
| Independent movement receipt | Movement status was RECEIVED and scoped equipment API reported destination site. | Exact candidate |
| Corrective order and return to service | Breakdown, corrective work order and equipment safety state agreed, then the authorized return restored availability. | Exact candidate |
| Queued report export | Reload resumed the owner's job and completed download matched review inventory and byte count. | Exact candidate |
| Competing allocation and release | Competing approval returned HTTP 409 while the approved reservation remained in place. In the separate full lifecycle the equipment moved through IN_TRANSPORT and IN_USE and became AVAILABLE on release. | Exact candidate |
| Read a scoped notification | Linked record opened, unread count fell by one and Neon held READ. | Earlier hosted stage |

Dashboard totals after each mutation and the remaining cross-module refresh states are tracked in the [final acceptance report](../deployment/FINAL_ACCEPTANCE_REPORT.md).

## Remaining-control release readbacks

| Change | Verified downstream outcome | Evidence |
| --- | --- | --- |
| Current and future maintenance schedules | The same browser updated the active interval to 200 hours and the upcoming band to 20 hours. Saving tomorrow's 325-hour interval left today's interval unchanged. An independent Engineer read the active schedule and Neon retained the verified hours and previous baseline. | Exact staged candidate |
| Explicit equipment denial and removal | Existing user sessions were revoked. A fresh denied session had no equipment navigation and direct API access returned 403. A fresh session after removal restored equipment access. | Exact staged candidate, disposable identity |
| Password update | A separate peer session returned 401 after a successful browser update. A new login succeeded with the replacement credential. | Exact staged candidate, same disposable identity |
| Attachment scanner | The standalone local worker picked up a newly uploaded file, cleared quarantine, and wrote the corresponding audit event. | Guarded loopback PostgreSQL and genuine ClamAV |

The four dashboard drilldowns matched scoped counts on this candidate. Reconciliation after all mutation types, bounded focus refresh in a second tab, and asynchronous notification delivery remain open.

The 15 December closure follow-up added no synchronization evidence. Its guarded browser replay stopped before login because the local connection named `astrak`, so no mutation or downstream read was attempted. Cross-tab, cached-page, independent-session and asynchronous-worker reconciliation remain open.

The scheduler routes now append one `SCHEDULER_EXECUTION_STARTED` and one success or failure event to `audit_events` for each authenticated invocation. The source is recorded as `AUTHENTICATED_HTTP` because the route cannot distinguish Vercel Cron from a direct caller. Unit tests verify that unauthorized calls produce no audit record and that failure records omit underlying error text. No staged execution record was observed in this follow-up.
