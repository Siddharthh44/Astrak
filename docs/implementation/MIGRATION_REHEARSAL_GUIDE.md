# Phase 7B migration rehearsal guide — local-only

## Authorized Phase 8 regression continuation

Phase 8 adds one additive migration, `20261208000000_ai_orchestration`, for the documented AI settings and owner-scoped interaction history. It does not alter the nine prior migrations. Only the retained synthetic regression database is authorized; the rehearsal databases and all remote databases remain out of scope.

Supply `ASTRAK_TEST_DATABASE_URL` from the approved local secret source for exactly `127.0.0.1:5433/astrak_phase7b_regression_test`. Never put the URL in command history or report output. The dedicated guarded migration mode verifies PostgreSQL 19 and the exact loopback database identity, verifies all nine prior migration checksums and the exact local migration inventory, applies the single pending migration, then checks the ten migration checksums, default-disabled settings row, empty interaction table, and preserved row counts:

```powershell
node scripts/run-db-integration.mjs --apply-phase8-migration-only
```

After that guard succeeds, run the populated-target full regression mode required for this task:

```powershell
node scripts/run-db-integration.mjs --full-suite-only
```

This mode does not seed, reset, or apply migrations. It requires all ten migrations and the retained synthetic administrator fixture. It runs the full suite plus focused OpenAPI, readiness, connection-policy, worker/scheduler, and authenticated API checks. If the approved local secret is unavailable, stop before attempting any database connection; do not use `.env`, `astrak_test`, either rehearsal database, or a remote URL.

The completed local rehearsal used only synthetic data on PostgreSQL 19 loopback port 5433. The two approved and retained databases are `astrak_phase7b_rehearsal_test` and `astrak_phase7b_regression_test`. The earlier `astrak_phase7_rehearsal_test` evidence is preserved as historical evidence; do not reuse or modify it.

## Expanded six-to-nine rehearsal

Supply `PHASE7B_REHEARSAL_DATABASE_URL` from a local secret source for the exact approved database, then run from `backend`:

```powershell
npx tsx scripts/rehearse-six-to-nine.ts
```

The script permits only `127.0.0.1:5433/astrak_phase7b_rehearsal_test`, checks the PostgreSQL 19 server and exact database identity, and refuses a target containing user relations. Administrative access to `postgres` is used solely to check existence or create that exact database. It does not reset or drop anything. Do not pass other target names or remote URLs.

The runner stages the six original migrations unchanged, inserts linked synthetic records in users/access assignments, projects/sites, equipment, sessions, readings, work orders/tasks, requirements, allocations, notifications/outbox and audit events, records original-column fingerprints and then applies the original three pending migration files unchanged. It verifies fingerprints, relationships, password-hash equality, `LOCAL` defaults, all nine migration records, validated constraints, required new schema and authenticated login/equipment reads.

Evidence files:

- [Expanded rehearsal](PHASE_7B_EXPANDED_REHEARSAL_EVIDENCE.json) records fixture counts before and after migration, relationship counts, migration checksums and compatibility results.
- [Original rehearsal](PHASE_7B_REHEARSAL_EVIDENCE.json) remains unchanged and describes the earlier four-table rehearsal.
- [Contention assessment](PHASE_7B_CONTENTION_EVIDENCE.json) reports the separate bounded transition exercise on the regression database.

The evidence-only switch performs guarded read-only queries and updates only the expanded evidence JSON:

```powershell
npx tsx scripts/rehearse-six-to-nine.ts --evidence-only
```

## Negative-integrity tests and regression

Supply `ASTRAK_TEST_DATABASE_URL` (or `PHASE7B_LOCAL_DATABASE_URL`) from a local secret source for the exact approved regression database. The runner refuses other hosts, ports or database names. It creates that exact database through the local `postgres` administrative connection only when absent. A populated target is retained and rejected by default; there is no default connection URL, reset or `astrak_test` fallback. The connection URL is not logged or included in evidence.

For a new, empty approved regression database:

```powershell
node scripts/run-db-integration.mjs
```

This guarded flow applies the first six migrations, runs the deterministic lock/timeout transition rehearsal while applying the final three, checks migration status, seeds synthetic accounts and runs the PostgreSQL integration suite. The completed final regression evidence is in [PHASE_7B_FULL_REGRESSION_EVIDENCE.json](PHASE_7B_FULL_REGRESSION_EVIDENCE.json); PostgreSQL-only counts are in [PHASE_7B_POSTGRES_INTEGRATION_EVIDENCE.json](PHASE_7B_POSTGRES_INTEGRATION_EVIDENCE.json).

Guarded follow-up modes for the already populated target:

```powershell
node scripts/run-db-integration.mjs --status-only
node scripts/run-db-integration.mjs --full-suite-only
node scripts/run-db-integration.mjs --postgres-count-only
```

`--status-only` is read-only. The suite modes first verify the exact approved database identity and require all ten migrations and the synthetic admin seed. `--apply-phase8-migration-only` is an additive, checksum-guarded continuation restricted to the one approved synthetic regression database and the single new migration; it refuses any unrecognized or pending migration. The special `--resume-six-migration-transition` mode was used only to continue the earlier retained regression target after the initial six migrations; it is not a general rerun/reset mode.

The PostgreSQL-negative suite checks duplicate normalized emails and issuer/subject identities, user foreign keys and invitation ownership, allocation primary-key uniqueness and date/quantity checks, outbox idempotency and foreign keys, one notification per outbox event, and required versus nullable fields. Expected failures use savepoints and outer rollback; no fixture rows remain from those negative cases. The existing allocation schema has a primary-key uniqueness constraint and transactional business conflict checks; no extra database uniqueness constraint was invented.

## Contention workload and limits

On the new synthetic regression target, a controlled transaction held `ACCESS EXCLUSIVE` on `users`. A separate 150 ms lock acquisition probe timed out and rolled back. The original pending migrations then waited under a 1,500 ms lock timeout; the holder was released after synchronization, and migration/read/write work completed. Recorded local pending-migration time was 4,179 ms; the blocked concurrent read and write waited 612 ms and 828 ms.

This is a single local PostgreSQL 19 instance with a synthetic table and one fixture. It does not model provider storage, real business volume, network latency, multi-instance traffic, backup or host scheduling. Do not use these durations to promise a Neon migration window.

## Deployment boundary

No remote endpoint was contacted and no remote branch, migration or deployment was approved. Preserve the three migration SQL files. Do not run drift SQL, remove valid constraints or reset either retained database. Provider identity, PITR/recovery evidence, host capacity and a separately approved exact migration window remain prerequisites. Do not begin Phase 8 automatically.
