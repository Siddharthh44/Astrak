# Notification and audit operations

Maintenance schedule updates recalculate the current threshold through the shared effective schedule resolver and enqueue any applicable maintenance alert in the same PostgreSQL transaction as the schedule history and audit event. Outbox idempotency keys deduplicate alerts by equipment, threshold and alert level. Global notification-settings configuration remains deferred; mandatory server-side maintenance alerts continue.

## Worker execution

OUTBOX_WORKER_ENABLED defaults to false. Enable it only for an approved long-running process. server.ts uses startConfiguredOutboxWorker; startup with disabled mode performs no queue/scanner work. Enabled processing runs a maximum of 50 events per 15-second cycle and scans maintenance/release reminders every five minutes. Local overlap guards prevent concurrent instances of the same cycle; separate application instances coordinate through PostgreSQL row locks and durable uniqueness. Shutdown stops scheduling, awaits active process/scan promises, then disconnects Prisma. No external scheduler is configured. A Vercel/serverless deployment requires an approved scheduler invocation or dedicated worker; process-local timers are not a serverless execution guarantee.

## Claims, failures and recovery

Each event is selected with FOR UPDATE SKIP LOCKED and attempts < 8, due by next_attempt_at. Notification materialization and processed marking are one transaction. A delivery savepoint permits rollback of failed delivery followed by retry scheduling while retaining the original event lock. There is no released-lock failure-bookkeeping interval and no persistent lease. Process/connection interruption before commit rolls the transaction back and releases the lock for retry. Unique outbox_id prevents repeated materialization. Guarantees are transactional/idempotent in-app creation, not exactly-once external delivery.

Retry delay starts at one minute, doubles and caps at one hour. Eight failures stop automatic attempts. Operational errors are generic and exclude payloads. Suppression is recorded as processed with a generic eligibility reason; it is not automatically replayed after later access restoration.

## Internal diagnostics and authorized retry

Use outboxDiagnostics(db) from src/notifications/diagnostics.ts only in trusted operator code. It returns pending, retrying and terminal counts, oldest nonterminal pending age, and process-local worker snapshots (enabled/activity/cycle/event/failure counters and timestamps). Activity resets on restart; queue counts persist in PostgreSQL. It returns no event payloads or credentials and is not mounted on public health endpoints.

Investigate a terminal event by id, attempts, next_attempt_at, processed_at and generic last_error through a positively identified trusted database session. Fix the cause, confirm recipient eligibility and obtain explicit operational authorization before resetting attempts/next_attempt_at for that specific unprocessed row. Preserve id and idempotency key; never blanket-reset or truncate the queue. There is no unrestricted retry endpoint. Failed retries must retain the same durable identity.

## Authorization and history

Delivery and APIs require ACTIVE account, notifications.read, resource-read capability and current resource-specific scope. Actionable review/verification reminders also require the current action permission and hard role where applicable. Unknown/inaccessible resources are hidden. List/count/read/read-all apply the same policy; removing access hides previously delivered records and links never bypass resource authorization. Director global equipment/work-order scope is distinct from assigned allocation scope.

Audit APIs remain append-only application reads. Project/site, actor/action/resource and offset-aware timestamp filters combine with current-resource authorization; id tie-breaking stabilizes pages. Historical events for moved resources follow current resource visibility, not historical assignment snapshots. API redaction is separate from application-generated auth-event persistence checks; arbitrary direct database writes are not guaranteed safe or tamper-proof.

## Configuration and test prerequisites

Persisted GET/PATCH /settings/notifications are explicitly deferred by product approval (2026-12-08) to the Phase 9 backend completion backlog. No placeholder endpoint, model or migration is provided. Existing essential maintenance/safety policies remain active. Maintenance uses the established 250 verified-hour default, upcoming <=50 hours, due at zero and overdue below zero. Only verified PREVENTIVE work advances the baseline; repairs/inspections and meter changes preserve it. Release reminders use the Asia/Kolkata due date and overdue transition; no speculative pre-due horizon or idle-duration threshold is introduced.

Run Node/npm with installed backend dependencies, PostgreSQL 19 tools and the isolated loopback port-5433 cluster. HTTP contract tests additionally require Python with PyYAML and jsonschema (including date/time format support). Run Prisma validation, backend build, then npm run test:db:local sequentially on Windows. The runner serializes test files sharing the global queue while explicit concurrent-worker scenarios remain concurrent inside a test. Do not generate Prisma Client while tests hold its Windows query-engine DLL.
# Local background worker entry points (Phase 9C)

From `backend`, after `npm run build`, run each worker in a separate PowerShell process with a separately approved local `DATABASE_URL` configured for that process:

```powershell
$env:OUTBOX_WORKER_ENABLED='true'; node dist/src/worker.js
$env:ASTRAK_IMPORT_WORKER_ENABLED='true'; node dist/src/imports/main.js
$env:ASTRAK_REPORT_WORKER_ENABLED='true'; $env:ASTRAK_REPORT_EXPORT_DIR='<private writable directory>'; node dist/src/reports/main.js
```

Each command is intended for its own process; the report directory must be private and shared with the API instance that serves downloads. The workers poll every five seconds. SIGINT and SIGTERM initiate graceful shutdown. Local PostgreSQL process tests cover import/report startup, processing, HTTP status/download, graceful shutdown, interrupted work recovery and duplicate-claim prevention. The import queue has no per-job attempt cap; preserve this current retry behavior until an operational limit is approved. Hosted or multi-host deployment still requires separate infrastructure approval.
