# Astrak final acceptance report

## Remaining-control release follow-up

**Release held.** The latest Ready review candidate is [dpl_6dxuY32iEwEnDcKNszhjgfiFbV4V](https://astrak-review-an2nfr9pm-siddharth-mugadur-s-projects.vercel.app), built from [2ac8dc6](https://github.com/Siddharthh44/Astrak/commit/2ac8dc68271c49ae0c5aca2374a4e0a7d9981bef). It was staged without moving [astrak-review.vercel.app](https://astrak-review.vercel.app). The canonical and rollback deployment remains dpl_ErVCTFC3WkT2nJ8qcNQV3vra8TMH. The [review branch](https://github.com/Siddharthh44/Astrak/tree/codex/astrak-neon-review) contains the application changes, evidence and targeted replays. The required release gates still hold promotion, PR creation and merge.

| Measure | Latest result |
| --- | --- |
| Interactive declarations | 398, with one added clear-deployed-filter control |
| Browser verified | 301. This follow-up resolved 69 original declarations and verified the newly added control. |
| Untested or partial | 97 |
| Failed declaration | 0. The genuine retry requirement for UI-319 passed. |
| Role and route sweep | 114 route checks, 14 expected denials, zero uncaught page exceptions. The Supervisor's first login timed out and the staged rerun passed. |
| Regression | 551 backend tests across 59 files on migrated disposable PostgreSQL with serial file execution, plus 17 frontend tests and a successful build. |
| Neon integrity | All 15 migrations recorded. Zero violations across 14 checks and zero orphan failures across 56 foreign keys after fixture cleanup. |

### 15 December closure status

The ledger remains at 398 declarations, 301 `PASS_BROWSER`, zero `FAILED`, and 97 `NOT_TESTED`. The exact 97-control batches did not advance in this attempt. The new requirements replay stopped before launching Chromium because `connectReview` found the local `DATABASE_URL` pointed at a database named `astrak`, not the approved `astrak_review`. The separate Vercel production secret is hidden from this workspace, so no hosted mutation was attempted. This does not establish the candidate's deployment database target. The review branch and staged deployment were rechecked, and the canonical alias still resolves to rollback deployment `dpl_ErVCTFC3WkT2nJ8qcNQV3vra8TMH`.

The offline frontend suite passed 17/17 and the production frontend build completed. Serial backend Vitest passed 392 tests across 25 files and skipped 106 tests across 34 files because the approved local PostgreSQL 19 test URL was unavailable. Backend project TypeScript validation and `tsc -p tsconfig.build.json` passed. `npm run build` stopped in `prisma generate` with Windows `EPERM` while replacing the native query engine. Docker is not installed in this workspace, so the new scanner image was not built. The prior 551-test serial PostgreSQL result remains evidence from the previous run, not a result of this closure attempt.

The scanner deployment configuration is now documented in the [hosting runbook](ATTACHMENT_SCANNER_HOSTING_RUNBOOK.md), with a Dockerfile and Compose configuration at `backend/Dockerfile.attachment-scanner` and `backend/attachment-scanner.compose.yaml`. The runbook's database grants are a draft and were not applied or tested under `astrak_review_scanner`. Scheduler routes now append start and completion events to the existing audit log. Unit tests cover authentication, success, failure and sanitized error categories. Vercel's function-invocation query required Observability Plus for the needed historical window, and the recent request log returned no internal worker records. The [fixture manifest](../audit/RELEASE_FIXTURE_MANIFEST.md) records known terminal states from the previous hosted acceptance. No continuous hosted scan, genuine scheduled invocation, Groq credential revocation, new exact-candidate run, functional acceptance, or hosted release acceptance was established by this attempt.

The [machine-readable ledger](../audit/FRONTEND_REMAINING_LEDGER.json) retains the original queue of 166 declarations and identifies each outstanding test context. Legitimate route denials are recorded in the role results and are independent of the control count.

### Verified changes and workflows

- All four Administrator KPI drilldowns reconciled to 87 fleet assets, 18 currently deployed assets, 19 available assets, and 18 due or overdue maintenance assets at the test snapshot. The staged equipment registry restored the full count after clearing its deployed filter. The Director's pending-review link opened the matching scoped queue and reconciled its zero-count snapshot.
- Browser changes to one disposable asset produced a current 200-hour schedule with a 20-hour warning band and a future 325-hour schedule. The future record left the current browser and independent Engineer readbacks unchanged. The verified reading remained 100 and the maintenance baseline was preserved.
- The audit browser submitted all eight filters, opened a persisted audit event, and navigated forward and back through actual result pages. The utilization report applied both business dates and a selected site. The staged inventory PDF reconciled 91 field values across 13 rows and seven columns to the scoped report preview and Neon count.
- A disposable Management user's existing session was revoked after an equipment.read denial. A fresh login reflected the denial in navigation, the protected view, and an HTTP 403 equipment request. Removing the override restored access through a fresh session. The password form rejected an incorrect current password, updated the password on a valid attempt, revoked the peer session and accepted the new password on fresh login.
- The operating-hours browser restored a failed equipment load, selected the disposable asset, opened its empty-state submission action, and cancelled without writing. A second attempt persisted telemetry source and remarks together. The browser refreshed and dismissed the success message. Cancelling rejection left the reading SUBMITTED until terminal cleanup.

### Groq evidence and ownership

The failed named-project question reproduced Groq HTTP 400 with type invalid_request_error, code tool_use_failed and a UUID argument validation error for maintenance.search. The request used model openai/gpt-oss-20b, the tool phase, a 4,839-byte request body and a 768-token tool response limit. Groq selected maintenance.search and generated projectId from the human-readable project name. The narrative schema was never reached in that attempt. A narrow equipment question succeeded with the same model and comparable size. The adapter now distinguishes tool argument failures from generic bad requests. Named maintenance requests have a scoped exact projectName lookup, and Retry reuses the prior submitted prompt. [Groq tool-call validation](https://console.groq.com/docs/tool-use/local-tool-calling)

| Staged query | Stored Groq interaction | Evidence |
| --- | --- | --- |
| Exact previously failing question through Retry | c937f829-77ea-4759-a676-ed6cf7ae6e5c | Original prompt was sent after the browser draft changed. One scoped overdue reference matched Neon. |
| Which equipment is overdue? | 372f0e90-6115-40bf-8fbb-e8bc1d1d563e | Two scoped overdue references. |
| Overdue equipment with verified hours and thresholds | cda8f7af-f6f6-4bee-806d-d0a50c30fb0c | Six referenced assets checked against derived maintenance state. |
| Equipment approaching maintenance | ccda4fbc-621e-46ce-be78-17e3cc1c6f45 | Two scoped upcoming references. |
| Project with the highest overdue count | d85481d6-c169-4c4f-9a28-223255234f4c | Provider used the scoped maintenance aggregate and 12 supporting asset references. |
| Work orders requiring verification | 7d2c50ad-2608-49df-b067-99430ad3f5c8 | Successful empty-queue response on retry after a temporary provider quota failure. |
| Equipment recommendation | 6bc442c3-3de1-4ceb-8951-b2a212d26d7b | Hosted Find candidates included the available matching asset and excluded the mismatched asset. No allocation was written. A separate quota retry produced a genuine requirement-only result. |

Groq organization credential management was unavailable. The owner must revoke the previously exposed key, provision the replacement in the approved Vercel secret store and make deployments that relied on the old key inactive according to the rollback plan. Then verify replacement authentication and genuine hosted responses. A successful request using the configured secret cannot establish rotation.

### Attachment worker, cron and fixture cleanup

The persistent attachment worker reads the actual stored bytes through the storage adapter, checks the uploaded SHA-256 and byte count, checks signatures, and verifies a ClamAV verdict inside a bounded PostgreSQL claim. It records CLEAN or REJECTED with an audit event. Unavailable storage, invalid digests, scanner failure and timeouts preserve quarantine, and interrupted transactions release their claims. The local daemon discovered an ordinary upload on its own and produced an authorized clean download and exactly one completion audit event. The integration suite exercised clean and harmless infected samples, unavailable scanner, mismatch, interruption, duplicate claim and blocked download or status mutation.

The hosted prerequisite is an approved persistent worker host with a maintained ClamAV signature directory, a private Blob credential for the approved review store, and an isolated database login named astrak_review_scanner. The worker verifies the Neon project and branch on startup. Its database access needs attachment reads and scan-status updates and audit reads and inserts. The HTTP application role and existing quarantine are preserved. Bind secrets through the host's secret store and keep the worker outside Vercel functions. No hosted daemon was provisioned. [Vercel private Blob access](https://vercel.com/docs/vercel-blob)

Three candidate notification endpoint calls returned 200. The import/export worker completed two authenticated empty-queue runs. Both endpoints returned 401 without authorization. Vercel cron is configured for daily notification and job execution. The canonical runtime log retention excludes the configured execution windows, and the available recent window has no matching logs. Actual scheduled cadence therefore remains unverified.

| Temporary fixture | Terminal outcome |
| --- | --- |
| RELEASE-PM-0a00e0e4 | Decommissioned through the review API after current and future schedule verification. Reading and schedule audit history retained. |
| Disposable Management user 147bc007-b149-4e39-9729-5b6068fbe469 | Suspended after session and password verification. Temporary credentials stayed in memory. |
| REL-EQ-EB8DD90F | Decommissioned after equipment field and history checks. |
| REL-EQ-0FB335E7 category | Disabled after category creation and filter verification. |
| Temporary candidate matching and mismatching assets | Decommissioned after candidate testing. Review requirements and audit history were preserved. |
| REL-READ-0c55e779 | Pending test reading rejected for cleanup and its disposable equipment decommissioned. |

Remaining gates include the open control declarations, full post-mutation synchronization, real failed and expired export-job browser states, verified credential rotation, and approved continuous hosting for attachment scanning. The original production Neon environment was outside the work.

## Previous candidate evidence

15 December 2026 · Review release held

## Release decision

The staged candidate is Ready. All six roles passed the route and access sweep against this one deployment. Functional acceptance remains open because interaction evidence is incomplete, a broader maintenance question returned a live 503, and the previous Groq credential's revocation and continuous attachment scanning remain unverified.

| Item | Outcome |
| --- | --- |
| Candidate application source | [d16770d](https://github.com/Siddharthh44/Astrak/commit/d16770dc2284e9166055e58d84350828d7bc5bab) |
| Review branch, including this report | [codex/astrak-neon-review](https://github.com/Siddharthh44/Astrak/tree/codex/astrak-neon-review) |
| Exact candidate | [dpl_6tvZ7cd1yxnYdpqp8GNhwKQXPzdj](https://astrak-review-dg3ycski4-siddharth-mugadur-s-projects.vercel.app) |
| Canonical review URL | [astrak-review.vercel.app](https://astrak-review.vercel.app) |
| Canonical deployment and rollback target | dpl_ErVCTFC3WkT2nJ8qcNQV3vra8TMH |
| Promotion, pull request and merge | Held under the mandatory acceptance gate. Canonical routing stayed on the previous deployment. |

## Interaction accounting

The inventory tracks 397 current declarations across 21 named routes. The 391 original IDs were retained, and six declarations cover background exports and maintenance parts. The [interaction matrix](../audit/FRONTEND_INTERACTION_MATRIX.md#status-totals) gives the classification, tested record states, observed endpoints, and outcomes. A role route sweep gives coverage of route access, navigation and expected denials. Individual acceptance additionally requires exercising the control with its eligible fixture.

| Interaction classification | Count |
| --- | ---: |
| Individually verified in a browser | 231 |
| Passed automated component or API-with-browser-binding classification | 0 |
| Expected permission restrictions classified as a control outcome | 0 |
| Expected record-state restrictions classified as a control outcome | 0 |
| External blockers classified as a control outcome | 0 |
| Failed | 1 |
| Untested or partially tested | 165 |

The exact candidate passed 114 role/route checks, 100 route admissions, 14 expected denials and zero uncaught page exceptions. This count is independent of the interaction matrix because a single declaration can render for several roles. [Role results](../audit/ROLE_BASED_FUNCTIONAL_TEST_REPORT.md)

## Hosted verification

| Area | Observed result | Open coverage |
| --- | --- | --- |
| Equipment, projects, sites | The exact candidate exercised equipment create, edit, category, availability, timeline, Idle/Available transitions and decommissioning. Browser created and edited a synthetic project and site and opened the scoped fleet. | Final dashboard reconciliation and remaining fixture states. |
| Requirements and allocations | The Manager created, edited and submitted a draft. An independent Director approved it. The linked allocation reached APPROVED, SCHEDULED, DISPATCHED, DEPLOYED, RELEASE_REQUESTED and RELEASED on the exact candidate. A targeted continuation reopened the record between final transitions and read back IN_TRANSPORT, IN_USE and AVAILABLE. The released allocation left the demand APPROVED with shortfall 1. A separately approved reservation blocked competing approval with HTTP 409. Director rejected the competing request and Manager cancelled the first. | Complete live dashboard, notification and requirement fulfillment readbacks. |
| Movements | The exact candidate requested, approved, dispatched and received an independent movement, with the final site verified in Neon. | Timeline and project distribution synchronization after the movement. |
| Operating hours and preventive maintenance | On the exact candidate the Supervisor submitted hours, an independent Engineer verified, and a separately rejected reading left official hours at 351. In a separate fixture a correction superseded 102, independent verification set official hours to 103, and a recorded meter replacement left official hours at 103. The preventive journey crossed 350, created three scoped outbox records, and saved a checklist and a part. A second Engineer verified the order, advancing the baseline from 100 to 351 and next threshold to 601 and returning classification to NORMAL. | Broader post-write view and notification delivery coverage. |
| Breakdowns and corrective work | Exact candidate created a breakdown, linked its corrective order and surfaced UNDER_REPAIR. An Engineer started and completed corrective work, an independent Administrator verified it, and the authorized Engineer returned the equipment to service. The scoped equipment API and Neon showed AVAILABLE. | Additional invalid actions and shared recovery controls. |
| Administration | Exact candidate accepted a synthetic invitation, suspended that user and verified that the existing session returned to login. A separate hosted user edit persisted a new name, two project scopes and one site scope, then saved an explicit equipment.read denial and revoked the prior session. | A fresh browser sign-in with the override did not complete, so effective permissions in a new session remain open. |
| Reports and analytics | Exact candidate downloaded CSV, XLSX and PDF with a project filter. Preview and CSV/XLSX matched 14 Neon records in the same run. Background job dda80c3c-2def-4a0b-bed5-0de07ab2c562 survived browser reload, produced 13 reconciled rows in its own run, and returned HTTP 404 to an unrelated user. Four scoped analytics types returned results with the selected dates. The hosted CSV import validated, committed and was processed by the scheduler and read back in the project registry. | PDF field-by-field reconciliation, failed and expired real job states, and post-mutation analytics reconciliation. |
| Notifications and navigation | Exact candidate passed all eight status/type tabs, desktop/mobile navigation and theme persistence. Earlier evidence covers a persisted read action, linked navigation, an unread counter change, retry after a controlled transport failure and all six sidebar toggles. | Mark-all and remaining loading, pagination, and permission contexts. |

See the [end-to-end report](../audit/END_TO_END_BROWSER_TEST_REPORT.md) for reproduction and the [cross-module matrix](../audit/CROSS_MODULE_SYNCHRONIZATION_MATRIX.md) for persisted readbacks.

## Groq

On the exact candidate, Project Manager and Maintenance Engineer operational questions returned HTTP 200 via Groq with two scoped records each. Neon interaction IDs are 9462f0ed-8e75-4aa5-8c12-aba28835e927 and aa87402b-d038-404b-8d46-89a91d6155e6. In a separate browser test, an authorized rename changed the subsequent Groq answer for the same synthetic asset. Both answers referenced that asset and matched Neon before and after. The corresponding IDs are 0c809c16-777b-4e13-81b3-889d2917b5be and d0f104b3-db59-466e-b49b-83cbd437b8eb.

After a controlled browser transport failure, Retry returned genuine Groq responses for the exact-candidate scoped equipment query. The two successful retry interaction IDs are df139bd3-d795-4414-90e3-f0daf5f7a327 and e4f426db-4623-4969-84fb-e1a613ffc482. The broader overdue-maintenance question still returned HTTP 503 AI_PROVIDERS_UNAVAILABLE on the exact candidate. Its audit request 8dae321d-784b-4763-801a-010cfb1b6a74 stored UNSUPPORTED_CAPABILITY, the adapter classification for an upstream HTTP 400. The original 503 predates this diagnostic and had an empty validation-issues record. The underlying provider error detail and the exact original cause remain open.

The previous exposed credential still requires verifiable revocation and replacement. The Vercel environment contains a hidden Groq secret and provider calls succeeded. The available workspace and connectors lack a Groq organization credential management session. A Groq organization owner must revoke the prior key and provision its replacement in the approved secret store without sharing it in chat or source.

## Scheduler

The pre-region stage repeatedly returned HTTP 503 after roughly 69–73 seconds. The candidate now routes the backend function in Singapore alongside the review database, and private logs distinguish reconciliation and delivery failures. The next regional stage processed 11 eligible rows in 1.65 seconds, then completed two empty repeats in under 0.6 seconds each. No duplicate notifications by outbox ID were found.

The exact candidate returned HTTP 200 three times against a settled queue in 0.69–0.75 seconds and HTTP 401 without authorization. The preventive workflow also reached the authenticated job endpoint, and the browser import job completed. These on-demand calls verify the deployed path. Independent observation of the configured scheduled invocation cadence remains open.

## Security, attachments and database

- The approved Neon identity is review project sparkling-grass-96353908, branch br-wispy-sunset-b3dp9jzg, database astrak_review. Hosted mutation scripts assert the exact target and use synthetic records. The original production Neon database and the existing canonical deployment were kept out of the mutation work.
- Read-only privilege checks confirmed the runtime role cannot perform schema DDL, modify migration entries, update or delete audit history, or delete equipment. The runtime can insert audit records. Browser route denials, scoped download denial, CSRF rejection and scheduler authorization were independently observed on the exact candidate.
- All 15 migrations replayed on disposable local PostgreSQL. Thirteen hosted checksums matched exactly. The two historic identity migration entries were checked against fresh schema replay and catalog objects. The original bytes behind their ledger checksums could not be recovered, and the existing ledger was preserved.
- Strict review checks observed zero violations across 14 integrity rules, with 56 foreign keys and zero orphan check failures.
- The exact candidate completed a scoped upload from the standalone and equipment-embedded attachment panels, verified HTTP 409 while quarantined, used the guarded ClamAV runner on an exact uploaded digest match, and verified that bytes downloaded after CLEAN matched that digest. A continuously running approved scanner and its private blob/status identity remain unavailable. Pending uploads stay quarantined until an authorized scan records CLEAN.
- A targeted credential signature scan over the tracked source identified zero matching files. Credential revocation remains a separate requirement.

## Regression and release gates

The exact candidate passed the full serial backend suite with 546 tests across 59 files after replaying 15 migrations on a fresh disposable PostgreSQL instance. The default parallel invocation showed interference between tests sharing the test database. The clean rerun used Vitest's no-file-parallelism option. Frontend tests passed 17 checks, local TypeScript validation and build passed, and Vercel built the exact candidate.

Promotion requires closing individually untested controls, reproducing the remaining hosted paths with eligible synthetic records, recovering the broader assistant question, verifying Groq key rotation, and establishing the approved continuous scanner. Expired and failed export recovery still requires real corresponding job fixtures. Canonical verification and any pull request or merge were held under the same gate.
