# Prepared local demonstration initialization

## Status and target

`backend/scripts/prepare-demo.ts` is prepared but has not been executed in write mode. It permits only PostgreSQL `127.0.0.1:5433/astrak_demo`, verifies the connected database/address/port, checks every local migration name and SHA-256 checksum against completed migration history, and runs the existing schema-readiness query. It refuses production mode, alternative hosts, database names, host overrides, incompatible migrations, missing permissions or scope. It does not connect to Neon. It uses existing Prisma and application routes; no database is created, reset, migrated or seeded.

Run the offline preview from `backend`:

```powershell
npx tsx scripts/prepare-demo.ts --preview
```

The preview does not read configuration or connect to a database. Counts are maximum intended additions to an empty `ASTRAK-DEMO-V1` namespace, not a prediction of the current database delta. Execution performs read-only checks for matching records before each creation; it refuses collisions. It uses a Postgres advisory lock against another copy of this initializer. It does not lock out unrelated users or processes, and the multi-request initialization is not atomic: a failed API request may leave earlier successfully created records in place. Existing matching completed records are reused. If a previous run stopped with an existing marked requirement in DRAFT/SUBMITTED or movement in REQUESTED, the initializer stops instead of changing it; inspect and resolve that record through the application before a rerun. Never run multiple competing data writers during initialization.

## Planned maximum additions

Five each of projects, sites, categories, equipment, requirements, allocations, independent movements, operating-hour submissions, schedules and breakdowns. The breakdown API itself creates five linked OPEN repair work orders. Projects and sites are synthetic reference records; equipment and related workflows use one existing project/site shared by the supplied manager and director. That avoids changing any user assignment. The five categories and machines are excavation/tracked excavator, loading/wheel loader, lifting/mobile crane, compaction/soil compactor and power/site generator. The project names represent a metro viaduct, river bridge, highway widening, water treatment plant and industrial warehouse.

For each machine, an existing project manager submits a reading, creates and submits a requirement, and creates a linked DRAFT allocation after a different existing project director approves the requirement. The independent movement is requested then cancelled through its normal endpoint. An administrator sets a 250-hour schedule and reports a high-severity synthetic breakdown, creating an open repair work order and safety hold. Requirement dates are 2031-01-15 through 2031-01-20, inclusive. Markers such as `ASTRAK-DEMO-V1-1` identify synthetic reasons and records.

The application produces its own audit events and notification-outbox events during legitimate transitions. At least one eligible director and manager notification recipient requires the existing accounts' scope and permissions; notification delivery requires the normal configured outbox worker. Counts are not guaranteed, and this script does not process other existing outbox entries. No notification records, verified readings, analytics metrics, audit history or maintenance completions are inserted by hand. The script does not approve, deploy or release an allocation. All readings remain submitted; no official verified hours or maintenance baseline are invented. Breakdown holds mean the draft allocations are not currently dispatchable.

## Requirements after separate approval

A separately approved write run requires the local runtime configuration, existing active session and CSRF token pairs for three distinct users: ADMINISTRATOR, PROJECT_MANAGER and PROJECT_DIRECTOR. The manager and director must already be assigned the chosen existing project/site, with the required effective permissions and notification access. Supply the raw session-cookie value and its matching CSRF token in process-only environment variables `ASTRAK_DEMO_ADMIN_SESSION`, `ASTRAK_DEMO_ADMIN_CSRF`, `ASTRAK_DEMO_MANAGER_SESSION`, `ASTRAK_DEMO_MANAGER_CSRF`, `ASTRAK_DEMO_DIRECTOR_SESSION`, and `ASTRAK_DEMO_DIRECTOR_CSRF`; supply `ASTRAK_DEMO_SCOPE_PROJECT_ID` and `ASTRAK_DEMO_SCOPE_SITE_ID`. Never commit credentials or print them. Existing sessions are authenticated and touched by normal middleware; no account/password/assignment is created or changed. Tokens can expire while the run is being prepared.

Only after explicit separate approval, the operator must deliberately set process-only `ASTRAK_DEMO_EXECUTION_APPROVED=astrak_demo` and run `npx tsx scripts/prepare-demo.ts --execute` from `backend`. Setting the variable is a technical guard, not approval by itself. Review the offline preview and existing scope beforehand. Errors stop immediately and should be investigated rather than bypassed.

## Demonstration walkthrough after execution

1. View Projects and Sites for the five `ASTRAK-DEMO-V1-P*` synthetic project/site references. Existing account scope determines visibility.
2. In Equipment, filter categories `ADV1-*` and inspect `ASTRAK-DEMO-V1-E1` through `E5`. They belong to the pre-existing shared project/site and show repair holds after breakdown reporting.
3. Open Operating Hours for one unit. Its synthetic reading is SUBMITTED; official verified hours and calculated maintenance state remain unavailable until an authorized independent verification. Do not claim a service is due or complete without backend evidence.
4. Inspect the 250-hour effective schedule and the linked OPEN repair order. Review the high-severity breakdown, hold and genuine audit events. A real authorized user can progress the workflow according to backend rules; this initializer does not complete it.
5. In Requirements, find the `ASTRAK-DEMO-V1-*` justifications. Each is approved and linked to a draft allocation; inspect dates and equipment match. Do not approve or dispatch held equipment.
6. In Movements, inspect the cancelled independent requests. Notifications may appear only after the normal worker delivers eligible outbox events; if not, report them as pending rather than inventing records.

## Verification performed

Only offline preview and static checks were run while preparing this artifact. The initializer has not been run against `astrak_demo`, Neon, or any other database, and successful multi-role execution has not been integration-tested. Final execution depends on suitable existing scope, active sessions, matching migrations and running application dependencies.
