# 09 — Live demonstration and backup plan

## Preparation checklist

- Verify the chosen hosted/local URL, TLS, `/health/ready`, login and session on presentation day.
- Use an approved demo account; confirm its role, permissions, project/site scope and synthetic records. Do not include its password or tokens in slides.
- Confirm environment/branch is the review/demo target, never production. Check worker and scheduler state for queued imports/exports/notifications.
- Close unrelated tabs, select readable zoom, check network access and keep an offline slide/PDF copy.
- Prepare sanitized screenshots of dashboard, equipment, requirements/allocation, movement, readings/maintenance and reports.
- Avoid risky live mutations. If a record must be created, rehearse it and confirm a safe reset plan.
- Explain AI and hosted attachment limitations unless those services have been separately configured and verified.

## Recommended 6–8 minute sequence

| Step | Page/action | Expected observation | Concept to explain |
|---|---|---|---|
| 1 | Sign in with approved demo role | Session and permitted navigation load | HttpOnly server session; permissions from API |
| 2 | Dashboard | KPI cards/charts or documented empty states | API aggregation; unknown is not zero |
| 3 | Equipment list; search a fictional asset | Category, status and project/site context | Relational asset register |
| 4 | Requirements; open seeded request | Requirement and state | Demand is separate from supply |
| 5 | Allocation view or diagram | Current allocation state if seeded | Availability/conflict rules are server-side |
| 6 | Movement history | Receipt/dispatch lifecycle if present | Physical chain-of-custody |
| 7 | Operating-hour record | Status, time, verified value | Submitted data needs verification |
| 8 | Maintenance summary/work order | Threshold and order/tasks | Baseline + interval; independent completion |
| 9 | Notification/report | In-app notice or scoped report | Outbox, access scope and evidence quality |
| 10 | Limitations slide | AI/storage/worker boundaries | Functional MVP versus production operations |

Prefer read-only viewing. Do not perform admin, password, destructive, import-commit or production changes during the demo.

## Contingency plan

| Observed condition | Meaning | Safe fallback | Truthful wording |
|---|---|---|---|
| Session unavailable / 401 | Session expired or auth dependency failed | Re-login once if safe; show auth diagram/test | “The hosted session could not be established just now.” |
| HTTP 429 | Rate threshold reached | Pause; show error handling and configured limiter | “The endpoint is temporarily rate-limited; we will not retry rapidly.” |
| HTTP 500 | Server path/configuration error | Record request ID; show source and sanitized report | “The live API returned an error; this is not a successful demo.” |
| DB/readiness 503 | Database or schema dependency unavailable | Show readiness path and dated local PostgreSQL evidence | “The current hosted database dependency is unavailable.” |
| Empty/blank screen | UI, route, build or data problem | Verify URL/refresh once; use screenshot/source | “The live screen is not rendering; here is the documented workflow.” |
| Attachment 503 | Durable hosted file storage missing/unavailable | Show metadata/list flow and architecture | “Attachment storage needs the configured object store/scanner.” |
| AI unavailable | Provider disabled or unreachable | Show orchestration design and disabled status | “No live AI provider is configured, so we do not claim an AI result.” |
| Job stays queued | Worker absent or unhealthy | Show job state and worker entry/config | “The API can enqueue it; completion depends on a worker.” |
| Build/deploy failure | Build configuration or runtime mismatch | Explain historical ESM/CommonJS work and local evidence | “Historical fixes do not prove today's deployment is healthy.” |
| Internet failure | Hosted app cannot be reached | Offline screenshots, diagrams, source and test evidence | “We can explain verified behavior, but cannot claim the live operation succeeded.” |

## Evidence to show safely

Use sanitized source paths, synthetic fixture values, diagrams, test names/results, and dated acceptance extracts. Never show `.env`, database URLs, session/invitation tokens, personal records or passwords. Useful records: `BACKEND_FINAL_ACCEPTANCE.md`, `FUNCTIONAL_COMPLETION_REPORT.md`, `AI_ORCHESTRATION.md` and focused tests.
