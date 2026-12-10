# Astrak backend local acceptance

## Current verdict — 9 December 2026

**Phase 9 local MVP acceptance: PASS.** The guarded PostgreSQL 19 regression passed 531 tests across 53 files with zero failures or skips. Prisma validation, client generation, backend build, exact database identity, and all 14 migration checksums passed. All 15 former Class B API items are reconciled: 13 are directly behavior-tested; password recovery is explicitly unavailable pending an approved recovery policy, with the safe response and unchanged account state verified. The API matrix now records 120 A, 0 B, 0 C, 13 D, and 0 E operations. The focused API/worker run passed 18 tests across two files and the complete equipment lifecycle run passed 1 test; focused counts overlap the full regression.

Acceptance covers the local MVP backend only. It does not authorize Phase 10 implementation, remote deployment, production data migration, or production security certification. The existing Phase 10 document remains a plan.

## Remaining dependencies and limits

- Password recovery remains unavailable until an approved recovery and delivery policy exists. Notification settings remain deferred until their safe keys, ranges, templates, and mandatory-event rules are approved.
- Live AI answers require an approved provider. Attachment download remains quarantined until an approved scanner marks content CLEAN. Numeric utilization and idle duration remain unavailable where operational evidence is insufficient.
- Import jobs retain the existing five-second retry polling and have no per-job attempt cap. No new retry policy was invented; set an operational limit before hosted worker deployment.
- Hosted worker topology, multi-host behavior, Neon identity, backup/PITR, production recovery, corporate SSO, and remote deployment require separate approvals. No Neon access, `astrak_demo` changes, frontend changes, or remote changes were made.

## Latest measured verification

| Check | Result |
|---|---|
| Guarded database identity | PostgreSQL 19 at `127.0.0.1:5433/astrak_phase7b_regression_test` |
| Migration history | All 14 names and checksums match |
| Prisma | Validation and client generation passed |
| Backend build | Passed |
| Full guarded PostgreSQL regression | 531 passed, 0 failed, 0 skipped across 53 files |
| Guarded verification groups | OpenAPI 1; AI/PostgreSQL 1; readiness 4; connection policy 3; worker/scheduler 15; authenticated smoke 18 |
| Focused Class B API and import worker run | 18 passed across 2 files |
| Focused complete equipment lifecycle | 1 passed across 1 file |

Verification groups and focused runs are separate measurements and overlap the full-suite total; they are not added to 531.

## Historical checkpoint

The previously reported baseline of 525 passed tests across 52 files and its maintenance/API follow-up counts are retained here as historical evidence. The 531-test run above supersedes that baseline. The additive maintenance migration was previously verified to preserve prior-table row counts; no migration was changed or applied during this final acceptance continuation.
