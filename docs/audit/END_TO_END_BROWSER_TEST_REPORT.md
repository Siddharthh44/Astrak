# End-to-end browser test report

The local run used Chrome through Playwright, Vite's same-origin API proxy, Express and a disposable PostgreSQL 19 database. The role run exercised 114 protected route visits. The action run asserted that data and UI state changed as expected on the routes below. Browser assertions, backend acceptance and source inspection are reported separately.

| Journey | Browser evidence in this audit | Service or database evidence | Remaining acceptance |
| --- | --- | --- | --- |
| A · Equipment | Dashboard availability drill-down total matched the equipment API. Direct equipment link opened the correct record, availability and timeline tabs. | PostgreSQL create/edit, filter, lifecycle and scope tests passed. | Browser registration, edits, transitions and timeline filters still need a complete replay. |
| B · Projects and sites | Both pages loaded under all six roles. | Registry writes and scope covered by PostgreSQL tests. | Browser create/edit, then verify fleet and operations selectors. |
| C · Requirements and allocations | Both pages loaded for all six roles with scoped data. | Requirement approval, conflicts and allocation lifecycle covered by PostgreSQL regression. | Browser replay of linked requirement through release. |
| D · Movements | Routes, actions as rendered, and network status recorded per role. | Independent movement transitions and concurrent claims covered by regression. | Browser request through receipt and location reconciliation. |
| E · Hours and maintenance | Hours and maintenance routes opened under all roles. | Official hour verification and work-order independence covered by PostgreSQL regression. | Browser submission through verification and maintenance threshold crossing. |
| F · Breakdown | Repair list loaded under all six roles. | Breakdown, corrective work order and return-to-service invariants covered by regression. | Browser record creation through return to service. |
| G · Reports | Applied filters and downloaded CSV in the browser. | Report endpoint, export format and job tests passed. | Reconcile the downloaded result and asynchronous exports on the candidate. |
| H · Notifications | Notification centre and topbar rendered under all six roles. | Outbox, visibility and read-state tests passed. | Trigger a new event and observe delivery, linked navigation and every unread counter. |
| I · Attachments | Attachment pages loaded under all six roles. | Upload, quarantine and download authorization covered by integration tests. | New upload, approved scan and browser download of matching bytes. |
| J · AI | AI route and provider state rendered. | Orchestrator and scope regression passed. The scratch instance disables live calls. | Compare candidate provider answers before and after a synthetic data change. |
| K · Administration | Administrator route accessible, with direct denial for the other five roles. | Role, scope and revocation regression passed. | Perform user editing and verify revoked browser sessions. |
| L · Session isolation | Two tabs shared a CSRF token, a profile edit persisted after reload and the original fixture name was restored. Signed out of Administrator and into Management in the same context. Direct user administration access remained denied. | Auth and permission regression passed. | Candidate confirmation. |
| M · Imports | Administrator import page opened. | PostgreSQL validation, idempotency, worker claim and crash recovery tests passed. | Browser validation, commit and cross-module visibility after candidate worker completes. |

Set `ASTRAK_BROWSER_MUTATIONS=1` and `ASTRAK_BROWSER_ROLES=admin` to reproduce the local action suite. It temporarily changes the synthetic administrator display name and restores it even when a subsequent check fails. The action report counts assertions only when the entire interaction completed.
