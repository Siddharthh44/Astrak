# End-to-end browser test report

The local run used Chrome through Playwright, Vite's same-origin API proxy, Express and a disposable PostgreSQL 19 database. The role run exercised 114 protected route visits. The action run asserted that data and UI state changed as expected on the routes below. Browser assertions, backend acceptance and source inspection are reported separately.

| Journey | Browser evidence in this audit | Service or database evidence | Remaining acceptance |
| --- | --- | --- | --- |
| A · Equipment | Dashboard availability matched the equipment API. Direct links opened the correct asset and tabs. Registration, edit, reload and two status changes passed in the local browser. | PostgreSQL create/edit, filter, lifecycle and scope tests passed. | Hosted equipment mutation replay and the remaining equipment controls. |
| B · Projects and sites | Local browser created and edited a project and site and opened the site-scoped equipment list. | Registry writes and scope covered by PostgreSQL tests. | Hosted registry mutation replay. |
| C · Requirements and allocations | Local Manager created and submitted a demand, Director approved it and the browser completed a linked allocation through release. | Requirement approval, conflicts and allocation lifecycle covered by PostgreSQL regression. | Hosted browser mutation replay, including rejected and competing requests. |
| D · Movements | Local browser requested, approved, dispatched and received an independent transfer. The equipment API returned the destination site. | Independent movement transitions and concurrent claims covered by regression. | Hosted independent movement replay. Allocation-created movement was covered by the hosted API test. |
| E · Hours and maintenance | Local Supervisor submitted hours, Engineer verified them, and a separate scoped API read confirmed the official meter advanced only after verification. | Official hour verification and work-order independence covered by PostgreSQL regression. | Browser work-order completion, independent sign-off and maintenance threshold crossing. |
| F · Breakdown | Local Supervisor reported a high-severity breakdown. Engineer started the corrective order and submitted completion, a second role verified it, and Engineer returned the equipment to service. | Breakdown, corrective work order and return-to-service invariants covered by regression. | Hosted corrective order and return-to-service replay. |
| G · Reports | Applied filters and downloaded CSV in the browser. | Report endpoint, export format and job tests passed. | Reconcile the downloaded result and asynchronous exports on the candidate. |
| H · Notifications | The latest stage opened a delivered requirement notification, navigated to its scoped record, persisted the browser read action and decremented the unread count by one. | Outbox, visibility and read-state tests passed. | A separate scheduler invocation passed on the latest stage and processed one pending synthetic event. An earlier invocation returned HTTP 503. |
| I · Attachments | Staged browser upload entered quarantine, download was denied, ClamAV cleared the exact generated fixture, and the browser downloaded matching bytes. | Upload, quarantine and download authorization covered by integration tests. | The synthetic attachment was soft-deleted through the API after verification. |
| J · AI | The staged assistant took a scoped inventory question, returned current Neon records and reflected a synthetic equipment rename when asked again. | Orchestrator and scope regression passed. The scratch instance disables live calls. | A separate Groq-backed prompt returned HTTP 503. Model-backed before-and-after behavior remains unverified. |
| K · Administration | Local Administrator invited a synthetic Management user. The user accepted and signed in. Suspension from the Administrator browser revoked the active session. | Role, scope and revocation regression passed. | Hosted user editing and scope-change replay. |
| L · Session isolation | Two tabs shared a CSRF token, a profile edit persisted after reload and the original fixture name was restored. Signed out of Administrator and into Management in the same context. Direct user administration access remained denied. | Auth and permission regression passed. | The first staged build also passed the same browser session-isolation flow. |
| M · Imports | Staged browser validated and committed one synthetic project. The scheduler completed it and the new project appeared in the registry and Neon. | PostgreSQL validation, idempotency, worker claim and crash recovery tests passed. | The synthetic project was archived as cancelled after verification. |

Set `ASTRAK_BROWSER_MUTATIONS=1` and `ASTRAK_BROWSER_ROLES=admin` to reproduce the local action suite. It temporarily changes the synthetic administrator display name and restores it even when a subsequent check fails. Run `npm --prefix frontend run test:browser:journeys` against the disposable loopback database for the equipment, reading, requirement and allocation mutations. The action report counts assertions only when the entire interaction completed.

Run `node --env-file=tmp/.env.review --import tsx scripts/test-hosted-review-browser-jobs.ts` from `backend` to replay the staged attachment and import journeys. Set the candidate origin, approved ClamAV executable and signature paths, and browser channel in the environment. The script limits scanning to its own generated attachment.

Run `npm --prefix frontend run test:browser:registry` against the disposable loopback fixture for project/site, independent movement, breakdown reporting and invitation/session revocation.

### 15 December closure replay

The exact candidate passed 114 route checks across six independently signed-in roles. Hosted journeys confirmed requirement and allocation transitions, independent movement receipt, operating-hour correction and meter replacement, preventive and corrective maintenance, scoped registry changes, three export formats, queued export recovery, attachment quarantine and the synthetic CSV import. A live Groq query reflected the Neon fixture before and after an authorized rename. Each stage and remaining verification gap is identified in the [final acceptance report](../deployment/FINAL_ACCEPTANCE_REPORT.md).

The guarded replay scripts are in backend/scripts. From backend, use Node with the tsx import and the approved local review environment and credentials. Set ASTRAK_REVIEW_ORIGIN to the intended staged URL. The candidate writers reject non-review origins and verify the Neon database identity before touching synthetic records.

| Script | Browser evidence |
| --- | --- |
| test-hosted-closure-controls.mts | Shared navigation, tabs, reports, analytics and scoped filters |
| test-hosted-closure-filters.mts | Registry and list filters and the forbidden-route return |
| test-hosted-closure-export.mts | Background queue, URL recovery, download reconciliation and unrelated-user denial |
| test-hosted-closure-hosted-fleet.mts | Fleet, requirement and linked allocation browser replay with independent role sessions |
| test-hosted-closure-maintenance.mts | Submit, verify and reject readings, preventive threshold, checklist, parts, safety hold and independent verification |

The [control matrix](FRONTEND_INTERACTION_MATRIX.md) classifies tested controls individually. Report, notification and scoped Groq recovery used a controlled browser transport failure followed by live responses. Earlier retry of a broader maintenance query returned 503 and remains open in the defect register.

Scheduler routes append start and completion audit events for authenticated executions. Unit tests cover unauthorized, successful, and sanitized failure records. These events deliberately identify the transport as authenticated HTTP and do not assert that a request came from Vercel Cron. The candidate was not redeployed with this change, and no scheduled execution was observed.

## Remaining-control release batches

The machine-readable [ledger](FRONTEND_REMAINING_LEDGER.json) preserves the original 166 unresolved IDs and records the new clear-deployed-filter declaration. Run the targeted scripts from backend using the approved review environment and exact staged origin. Replays persist outcomes to an ignored JSON path. Apply an evidence batch with node frontend/test/acceptance-ledger.mjs and the batch path from the repository root.

| Script | Observable result |
| --- | --- |
| test-hosted-release-navigation.mts | Role dashboard shortcuts, count reconciliation, project drilldowns and controlled transport recovery |
| test-hosted-release-schedules.mts | Browser changes to current and future schedules on one disposable asset, with Neon and independent account readback |
| test-hosted-release-audit-report.mts | Eight audit filter inputs, event details, both pagination directions and scoped utilization report dates |
| test-hosted-release-groq.mts | Live retry preserves the failed prompt after its text box changes. Provider-backed results and source records are checked in Neon |
| test-hosted-release-identity.mts | Fresh sign-in after explicit equipment denial and restoration, password change and revocation of a peer session |
| test-hosted-release-equipment.mts | Equipment registry refresh, cancellation, fields and record-scoped history links |
| test-hosted-release-readings.mts | Scoped asset selector and recovery, read-only field, empty-state submit, source and remarks, refresh and cancellation |
| test-hosted-release-candidates.mts | Find candidates used genuine Groq-backed scope evidence, excluded mismatched equipment and created no allocations |
| test-hosted-release-pdf.mts | Extracted text from the scoped PDF and checked every displayed field against its live report row |
| test-local-attachment-worker.mts | Local persistent worker automatically clears a fresh quarantine upload and writes one audit event |

The full report lists partial journeys and controls still awaiting eligible evidence. [Final acceptance report](../deployment/FINAL_ACCEPTANCE_REPORT.md)

### 15 December guarded replay

The first remaining-control script stopped at the local review-target assertion. The local `DATABASE_URL` names database `astrak`, while the script requires the approved `astrak_review` identity. It stopped before opening a browser or making a database request. Therefore the requirements controls in this attempt remain untested. No remote write was issued. Other hosted batches remain gated until the approved connection can be supplied and verified without exposing its credential.
