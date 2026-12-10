# Maintenance and operating-hour operations

## Implementation

`frontend/src/pages/operating-hours/OperatingHourListPage.jsx` loads equipment and the paged reading response, submits readings through `api/readings.api.js`, and presents submitted and verified states. A maintenance engineer with `readings.verify` can verify another person's submitted reading or reject it. `ReadingCorrections.jsx` posts corrections and reset/replacement meter events with reasons; correction responses are new records and require backend verification. Only verified readings are used for the official meter and maintenance summary.

`pages/maintenance/MaintenanceListPage.jsx` loads work orders and per-equipment maintenance summaries. It creates orders, including an optional safety hold, starts them, submits completion with the actual work performed and a verified meter value, and exposes verify/reject decisions. `MaintenanceOperations.jsx` loads the backend overview and schedule, changes effective-dated schedules for `maintenance.configure`, and fetches work-order details for adding tasks and changing task status. A work-order list does not include task details. Failed initial task creation reports the partial work-order creation rather than claiming complete success.

`pages/repairs/RepairListPage.jsx` reports breakdowns, uses versioned permitted status transitions and requests return to service. The backend creates the linked repair work order, determines safety holds from severity and safety implications, and refuses return while the linked order is incomplete or its hold remains active. The UI displays server errors rather than bypassing these checks.

The common Axios client uses the session cookie and attaches the session CSRF token to mutations. Controls use effective session permissions; backend authorization and project/site scope checks remain authoritative. Reading verification also requires the maintenance-engineer role and cannot verify one's own reading. Work-order verification now checks the most recent successful completion-submission audit event and rejects the completion submitter or a missing audit record. Existing historical work orders without that audit evidence therefore require investigation; they cannot be verified through this path. This check enforces separation from the completion submitter, not from everyone who participated in the work.

## Backend calculation and relationships

`backend/src/readings/maintenance.ts` calculates the authoritative summary. The next threshold is the verified preventive-service baseline plus the resolved interval. Hours remaining is the threshold minus current verified hours: negative is overdue, zero is due, and a positive value within the configured upcoming band is upcoming. Missing verified hours or baseline yields an unavailable state. The equipment default interval is 250 hours; `backend/src/maintenance/schedule.ts` resolves the latest schedule effective on the Asia/Kolkata business date, falling back to the equipment interval and a 50-hour upcoming band. The frontend does not determine the alert state or service threshold.

A submitted reading does not advance official hours. Verification changes the official meter; correcting a verified reading supersedes it and recalculates the latest verified reading pending verification of its replacement. A meter event is an audited record of reset or replacement and does not itself verify hours. Completion requires all work-order tasks to be complete and the supplied maintenance hours to equal the latest verified meter. Only verification of an eligible preventive work order advances `lastMaintenanceHours`; other order types do not advance the baseline. Verification clears the order's safety hold, subject to the server checks.

In `backend/prisma/schema.prisma`, equipment has readings, meter events, work orders, breakdowns and effective-dated maintenance schedules. Tasks and parts belong to work orders. A breakdown links to equipment and its repair work order. Audit events record submissions, decisions and schedule changes. Permission, scope, state and concurrency checks are implemented by `backend/src/readings/routes.ts`, `backend/src/db/prisma-repository.ts`, `backend/src/maintenance/routes.ts`, `backend/src/maintenance/schedule-routes.ts` and `backend/src/maintenance/prisma-work-order-repository.ts`.

## Demonstration

1. Sign in with an authorized scoped user and submit a reading for equipment. Confirm it is submitted, not yet the official meter.
2. Sign in as a different authorized maintenance engineer and verify the reading. Reopen the equipment summary to inspect backend-provided hours and alert level.
3. If necessary, create a correction or record a meter event with its reason. Verify an eligible correction separately.
4. Configure a future or current effective schedule with an interval, upcoming band and reason. Review the resolved schedule and backend summary; 250 hours remains the default.
5. Create a preventive work order with tasks and a hold if needed. Start it, finish all tasks and submit actual work and the latest verified hours. A different authorized user verifies the completion. Reopen the summary to inspect the updated baseline.
6. Report a breakdown, progress its repair, complete and independently verify its linked repair work order, then record condition and reason for return to service. A hold or unfinished order blocks return.

## Verification and limitations

Frontend test and production-build results are reported in the accompanying change summary. These checks do not establish a live multi-user workflow. Equipment choices and overview currently request up to 100 records; the existing work-order and readings lists do not provide full pagination controls. Task detail permits creating tasks and changing their status but does not expose editing descriptions or findings. The independent-work-order-verification check uses existing audit evidence and needs integration testing with real sessions and historical data. The backend has no explicit completion-submitter field in the work-order response, so the UI relies on the server to reject a self-verification attempt. The backend must be restarted or reloaded to use the new check.
