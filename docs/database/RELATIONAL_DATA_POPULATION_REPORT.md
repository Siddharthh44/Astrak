# Astrak relational data population report

**Snapshot:** 14 December 2026 at 10:30:16 pm, Asia/Kolkata.

The isolated Neon review environment contains six additional fictional construction programmes and 12 new work sites. The foundation created 20 accounts across the six canonical roles, 10 equipment categories, 60 fleet assets, 60 effective-dated preventive schedules, and 600 verified historical meter samples. The existing records provided the baseline for the additive population. Database-backed login, deployment, movement, repair, maintenance, import, export and outbox operations generated the audit history. The frontend renders values from the live API.

## Hosted evidence

- Six canonical roles passed real login and scoped frontend-backed API checks. The verification also checked an unauthorized project and asset read, a maintenance scope denial, admin permissions, and the presence of CSRF protection.
- The hosted review exercised the requirement, allocation, schedule, dispatch, deployment and release lifecycle. The linked received movement and the final available equipment status were checked in Neon.
- A site supervisor submitted real meter observations and an engineer verified them. The overdue event entered the outbox. An independent engineer verified preventive maintenance, and the equipment baseline advanced to the verified service meter.
- Five validated CSV import jobs completed through the import worker. Ten CSV, XLSX and PDF export jobs completed and their stored outputs were read back through the authorized download route. An inventory preview and CSV/XLSX counts were reconciled against their Neon source.
- ClamAV scanned 25 synthetic files. Each ready attachment downloaded successfully with a matching SHA-256 digest from private Vercel Blob storage.
- The hosted browser created a synthetic equipment record, its Neon row was checked, and the saved entry remained visible after reload and in a separate authenticated browser context. Seventeen route checks confirmed successful live API calls. Additional browser checks covered the reporting preview, the Historical Import page, and the overdue notification filter and mark-all-as-read operation.
- Thirty-one completed Groq interactions referenced scoped Neon records. The hosted provider run recorded 19 successes, and an additional hosted request verified grounding after the final promotion. The remaining successes used the same application API and real provider adapter against the review database. Failed provider attempts remain genuine audit history. The schema retains scoped interaction results and record references for a limited time.

## Exact table counts

Inserts are net additions from the recorded pre-population inventory. The baseline was retained; the existing provider settings row was updated through the administrator configuration route. Lifecycle updates to new records are reflected in the audit table. Session, rate-limit and job-validation counts are point-in-time measurements.

| Table | Final total | Before | Net additions | Baseline rows updated | Baseline rows retained | Target |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| _prisma_migrations | 15 | 15 | 0 | 0 | 15 | 15 |
| ai_interactions | 111 | 0 | 111 | 0 | 0 | 30 provider-backed requests |
| ai_settings | 1 | 1 | 0 | 1 | 1 | 1 |
| allocations | 54 | 5 | 49 | 0 | 5 | 45 |
| api_rate_limits | 75 | 0 | 75 | 0 | 0 | Active request windows |
| attachments | 25 | 0 | 25 | 0 | 0 | 25 |
| audit_events | 1269 | 70 | 1199 | 0 | 70 | 300 |
| breakdowns | 23 | 5 | 18 | 0 | 5 | 15 |
| equipment | 67 | 5 | 62 | 0 | 5 | 60 |
| equipment_categories | 15 | 5 | 10 | 0 | 5 | 10 |
| external_identities | 0 | 0 | 0 | 0 | 0 | Corporate identity only |
| hour_readings | 643 | 5 | 638 | 0 | 5 | 600 including 450 verified |
| import_batches | 5 | 0 | 5 | 0 | 0 | 5 |
| import_rows | 5 | 0 | 5 | 0 | 0 | Source-driven |
| import_validations | 5 | 0 | 5 | 0 | 0 | Temporary |
| invitations | 0 | 0 | 0 | 0 | 0 | Outstanding invitations only |
| maintenance_schedules | 65 | 5 | 60 | 0 | 5 | 60 |
| meter_events | 1 | 0 | 1 | 0 | 0 | Valid meter events |
| movements | 91 | 5 | 86 | 0 | 5 | 80 |
| notification_outbox | 797 | 15 | 782 | 0 | 15 | 80 |
| notifications | 797 | 15 | 782 | 0 | 15 | 80 |
| projects | 12 | 6 | 6 | 0 | 6 | 6 |
| report_export_jobs | 10 | 0 | 10 | 0 | 0 | 10 |
| requirements | 48 | 5 | 43 | 0 | 5 | 30 |
| sessions | 250 | 18 | 232 | 0 | 18 | Real logins only |
| sites | 18 | 6 | 12 | 0 | 6 | 12 |
| user_permission_grants | 0 | 0 | 0 | 0 | 0 | Only intentional overrides |
| user_projects | 42 | 6 | 36 | 0 | 6 | Project role scopes |
| user_sites | 14 | 2 | 12 | 0 | 2 | Site role scopes |
| users | 26 | 6 | 20 | 0 | 6 | 20 |
| work_order_parts | 18 | 0 | 18 | 0 | 0 | Work performed |
| work_order_tasks | 126 | 0 | 126 | 0 | 0 | 120 |
| work_orders | 49 | 5 | 44 | 0 | 5 | 40 |

## Preventive maintenance and delivery

The actual 250-hour schedule resolver classified the 60 review fleet assets as 30 normal, 12 upcoming, 6 due, and 12 overdue at the snapshot. There were 621 verified readings across the database. The review dataset retains multiple active repairs, scheduled inspections, and completed independently verified maintenance records. Daily reconciliation applies the same thresholds and the outbox idempotency keys prevent duplicate alerts.

At the snapshot the outbox was drained, and a second reconciliation processed zero additional events. Users marked 36 delivered notifications read. Available, idle, deployed, scheduled, in-transit and repair states are represented through application workflows.

## Intentional omissions

- Corporate identities are empty because this review environment uses the application's local authentication mode. No synthetic invitation or password-reset tokens were created.
- The canonical role defaults and project/site assignments cover the demonstration roles, so explicit user permission overrides are empty.
- Utilization is computed from dates, allocations, readings and maintenance records. The schema has no persisted utilization rollup to populate.
- The schema supplies no manufacturer-year or acquisition-value field. Relevant supported fleet and product details are present in the existing equipment fields.
- This application exposes submission, review and correction operations. Statuses with no available transition were left to the supported workflows instead of inserting simulated transactions for coverage.

See the [demo guide](DEMO_SCENARIO_GUIDE.md), [relational checks](DATABASE_INTEGRITY_REPORT.md), and [deployment evidence](../deployment/NEON_VERCEL_INTEGRATION_REPORT.md).
