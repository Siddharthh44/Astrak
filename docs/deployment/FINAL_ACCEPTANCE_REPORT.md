# Astrak final acceptance report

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
