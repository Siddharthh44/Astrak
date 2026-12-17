# Astrak database integrity report

The review database is `astrak_review` on Neon project `sparkling-grass-96353908`, branch `br-wispy-sunset-b3dp9jzg`. The PostgreSQL runtime is 18.7. The pooled connection negotiated TLS 1.3 using the restricted database role. The review snapshot before population is held by the recovery branch `br-proud-fire-b3xwhh0x`.

## Schema and migration evidence

- Prisma validation and client generation succeeded. The Vercel build generated the PostgreSQL client, and the hosted readiness endpoint executed its schema queries successfully.
- The local `astrak_demo` reference was inspected in a read-only session. It contains 32 public tables and 14 applied migrations. The review database and a separate clean replay of the committed migrations both contain 33 public tables and 15 migrations. The Prisma live-database-to-replay diff was empty. SQL-managed constraints, expression indexes, and rate-limit storage appear in the catalog alongside Prisma-managed objects.
- Prisma status and the actual controlled migration deployment reported zero pending migrations. Thirteen migration checksums match after Prisma's newline normalization. Two review ledger checksums differ for `20261207010000_phase5_invitations` and `20261207020000_corporate_identity`. Their SQL-visible objects were compared against a clean replay, and the review script accepts only the exact recorded/replayed checksum pairs together with verified identity constraints. The original ledger entries remain intact.
- The runtime role can read the migration ledger and append genuine audit events. Create, migration writes, audit updates/deletes, and fleet deletion privileges were checked in PostgreSQL and denied.

## Relational assertions

The integrity command joins every foreign key against its referenced table, including composite site/project references. It also checks the application-managed arrays and polymorphic references. In the review run, all 56 foreign-key anti-joins returned zero orphans.

| Integrity assertion | Observed exceptions |
| --- | ---: |
| Unvalidated constraints and invalid indexes | 0 |
| Duplicate case-insensitive user identifiers | 0 |
| Prohibited overlapping current allocations | 0 |
| Reversed allocation, movement, or work-order date sequences | 0 |
| Future operating-hour observations | 0 |
| Verified readings with an invalid verifier in the checked relationships | 0 |
| Invalid current equipment locations | 0 |
| Orphaned allocation responsible-user entries | 0 |
| Site scopes without matching project scope | 0 |
| Invalid maintenance baseline values | 0 |
| Completed import jobs with missing source results | 0 |
| Completed report jobs lacking file metadata | 0 |
| Attachments with missing owners | 0 |

Attachment content is checked separately by ClamAV validation and the authenticated download hash. The inventory export is reconciled to its live Neon row count. Database counts come from exact queries. Seed output and the separate browser evidence are kept below the ignored local `backend/tmp` directory.

## Verification commands

```powershell
node --env-file=tmp/.env.review --import tsx scripts/verify-review-target.ts
node --env-file=tmp/.env.review --import tsx scripts/review-runtime-grants.ts
node --env-file=tmp/.env.review --import tsx scripts/review-integrity.ts --strict
```

See the [schema inventory](DATABASE_SCHEMA_INVENTORY.md) for table keys and the [population report](RELATIONAL_DATA_POPULATION_REPORT.md) for row counts and workflow coverage.
