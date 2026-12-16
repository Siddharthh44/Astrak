# Functional defect register

The rows record specific defects or missing behavior found by source tracing and resolved in this change. They are grouped by cause because one shared fix can affect many JSX declarations.

| ID | Module | Before | After | Evidence |
| --- | --- | --- | --- | --- |
| F01 | Authentication | A session bootstrap rotated the CSRF hash and invalidated sibling tabs. A delayed unauthorized response could clear a newer session. | CSRF is stable for one opaque session, existing sessions upgrade on bootstrap, and 401 handling checks the request's session snapshot. | Foundation regression and browser profile flow |
| F02 | Authorization | A permission-denied button depended on history, which could be empty or point outside Astrak. Allocation row actions also missed effective permission checks. | Denial links to the dashboard. Review and draft actions require effective permission as well as role and record state. | Local browser denial and backend permission tests |
| F03 | Equipment | Master stopped after the first page, exposed raw location IDs and had no project, site, category or order filter. Hours and PM links ignored their asset. | Scope-derived filters, paged results, stable sort and asset-specific links. | Browser and frontend tests |
| F04 | Equipment status | The detail drawer had no lifecycle controls. The generic transition path accepted decommission and the PostgreSQL implementation ignored the expected version. | Status changes use the current snapshot timestamp with a conditional write. Decommission uses its dedicated endpoint and confirmation control. | Foundation regression, backend type check |
| F05 | Dashboard | Available Now had no filtered drill-down. | It opens equipment filtered using the same business date, reservation states and safety holds as the metric. | Browser compares the filtered total to the dashboard KPI |
| F06 | Cross-module state | Most mutation handlers refreshed only their current list. Some dependent registries, readings and maintenance used uncached effect state. | Endpoint-to-query invalidation covers dependent consumers, and those readers use shared query state. | Targeted frontend tests and all-role browser route checks |
| F07 | Attachments | Upload required a pasted owner UUID and left the previous file name in the browser after success. | Named records come from authorized resource routes. A successful upload clears the file input and retains quarantine restrictions. | Source and multipart integration coverage |
| F08 | Reports | Project and site filters required raw UUIDs, and queued job failures could remain unexplained. | Scoped selectors, date range constraints, correct queued filenames and explicit retry/failure states. | Source, browser export flow and report integration |
| F09 | Imports | Editing input could leave an earlier job tied to new validation. Worker completion left dependent screens stale. | The UI tracks one active import, separates validation and job status, and refreshes dependent data after completion. | Frontend status tests and PostgreSQL import suite |
| F10 | Notifications | Equipment, work-order and requirement notification links opened general pages. | Deep links use scoped resource reads and show errors for unavailable resources. | Source and scope tests |
| F11 | Profile | Saving a name re-bootstrapped the entire route, losing feedback and disrupting other tabs. | Updates the active identity after the server succeeds and keeps the save confirmation on screen. | Browser reload and same-session tab flow |
| F12 | Administration | User scope forms expected comma-separated UUIDs and overrides required a raw user ID. | Named project/site selectors and a list-bound user selector keep IDs behind the form. | Source and user management regression |
| F13 | Shared interaction | Table rows depended on pointing devices, and drawers left focus behind the overlay. | Keyboard row activation, drawer focus containment and focus restoration. | Source and local detail browser coverage |
| F14 | Regression harness | Worker recovery expected PostgreSQL to drop a disconnected transaction's lock at the exact moment the worker process exited. | The test waits for the existing lock-safe worker to claim the job and still checks atomic rollback and single completion. | PostgreSQL 19 rerun |
| F15 | Allocation submissions and navigation | A saved draft could be followed by a failed submit. Repeating the form could create a second draft. Login also discarded routing query parameters. | The existing draft is surfaced for retry. Sign-in preserves the requested resource and filters. | Local linked allocation and session browser tests |
| F16 | Hosted notifications | An opportunistic outbox failure escaped the unread-count route as HTTP 500. | Failed claims stay eligible for scheduler retry while the route reads the persisted count. | Targeted PostgreSQL HTTP regression |

Open verification items are tracked by journey in the [end-to-end report](END_TO_END_BROWSER_TEST_REPORT.md). The static inventory does not provide a verified initial functional status for every control.

### 15 December closure additions

| Defect or gap | Disposition | Evidence |
| --- | --- | --- |
| Background export lacked a browser entry point and reload recovery | Fixed in the application. Hosted browser queued a job and recovered its ID from the URL. Failed and expired job fixtures remain open. | CSV download reconciled to 15 Neon review rows and another account received HTTP 404. |
| Preventive completion lacked part entry | Fixed and exercised on the exact candidate. | Part name, quantity and unit persisted. Independent verification advanced the baseline. |
| Operating hours could be submitted while the scoped asset was still loading | Fixed with a UI and mutation guard. | Exact-candidate browser submitted and verified authorized readings. Rejection left official hours unchanged. |
| Requirement draft save left the previous optimistic-concurrency version in the list | Fixed by invalidating list and linked detail and holding Submit while the edit completes. | Exact-candidate browser saved, submitted and reached approval by an independent Director. The previous candidate returned HTTP 409 immediately after save. |
| Private scheduled batch returned 503 | Recovered on the regional candidate. | Singapore runtime and repeated authenticated HTTP 200 with unauthorized HTTP 401. Early failures did not retain enough detail to identify the original exception. |
| Assistant retry reached the provider path and returned 503 | Open for the retried question. | The prior regional attempt recorded AI_PROVIDERS_UNAVAILABLE. A previous reproduction recorded UNSUPPORTED_CAPABILITY. Exact-candidate Groq happy paths and before/after data passed. |
| Credential revocation and unattended attachment scanning | External release gates. | Credential management access and an approved continuous scanner identity are outstanding. |

The [final acceptance report](../deployment/FINAL_ACCEPTANCE_REPORT.md) records the release decision. The [interaction matrix](FRONTEND_INTERACTION_MATRIX.md) records the open control contexts.

### Closure environment gate

The current workspace database connection names `astrak`; the approved test target for hosted fixture scripts is `astrak_review`. `connectReview` rejected the mismatch before opening a database connection, and the requirement browser did not launch. No product defect or new control outcome was inferred from that attempt. Correct the local connection through the approved secret source, then verify the review project, branch, database and role before resuming mutations. The full group of 97 remaining controls stays in the ledger.

## Remaining-control release follow-up

| Defect | Disposition | Evidence |
| --- | --- | --- |
| UI-319 named-project maintenance query returned 503 | Fixed on the staged build. Groq HTTP 400 invalid_request_error with tool_use_failed came from the generated maintenance.search projectId argument. It contained a name where a UUID was required. | Scoped projectName lookup, exact hosted browser Retry with edited draft left unsent, and stored Groq interaction c937f829-77ea-4759-a676-ed6cf7ae6e5c. |
| Dashboard drilldowns used different populations from their tiles and queue count | Fixed on the staged build. Deployed equipment uses the same active deployment and safety hold rules. The maintenance view initially shows due and overdue equipment, and pending review selects submitted and under-review allocations. | All four Administrator KPI totals and the Director's scoped pending-review count reconciled through the browser. |
| Fresh authentication after a permission override was unverified | Closed for a disposable Management user. | Prior session revoked, fresh authenticated equipment request returned 403, equipment navigation was removed, and removing the override restored access. |
| Quarantine depended on fixture-specific scans | A continuous worker is implemented and verified locally. | Worker picked up an ordinary upload automatically. Hosted worker environment and dedicated identity remain outstanding. |
