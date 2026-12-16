# Groq AI and Maintenance Notifications

**Implementation status:** code changes prepared; provider activation and hosted verification are pending configuration.

## Architecture

Groq is registered as the `groq` adapter through Astrak's existing provider independent orchestrator. The adapter uses Groq's OpenAI compatible chat completions endpoint, sends only the server prepared prompt, scoped records and allowlisted read only tools, and parses structured tool calls and JSON responses. Provider errors are mapped to bounded retry classes, timeouts are enforced, and Groq usage counts are written to the existing AI audit metadata when returned. No AI write tools, arbitrary SQL, database credentials or client side API key were added.

The default model is `openai/gpt-oss-20b`. Groq's current supported models page lists it as a production model with tool use; the model page also lists JSON object and JSON schema support. The Groq Models API requires a server API key, which was not available for a live API check during this implementation. See [Groq supported models](https://console.groq.com/docs/models) and [GPT OSS 20B capabilities](https://console.groq.com/docs/model/openai/gpt-oss-20b).

The existing scoped operational tools remain in use. A `maintenance.search` read only tool now returns equipment maintenance states computed by the shared maintenance schedule resolver and verified hour calculation. Per execution it reloads the user, checks required permissions and project/site scope, and returns a small allowlist of facts.

## Configuration

Set these only in the backend environment. For local development, use `backend/.env` (ignored by Git). For hosted deployment, add them under Vercel **Project Settings → Environment Variables** for the backend service:

```dotenv
AI_ENABLED=true
GROQ_API_KEY=<paste the key into the secret value field>
GROQ_MODEL=openai/gpt-oss-20b
AI_APPROVED_PROVIDER_ALIASES=groq
AI_FALLBACK_ORDER=groq
```

Keep the key server side; do not add it to the frontend project, source code, reports, or screenshots. The deployment also needs the existing `ai_settings` record enabled by an administrator after key configuration. Live credential and connectivity verification has not been completed, so the provider is not reported as active.

For the Vercel maintenance reconciliation cron, set `OUTBOX_SCHEDULER_ENABLED=true` and configure a random secret as Vercel `CRON_SECRET`. The scheduler token reads that secret, and the scheduled function authenticates the request before running. The root `vercel.json` schedule invokes the job daily at 08:00 UTC (13:30 Asia/Kolkata). This daily cadence works with Vercel Hobby scheduling; verified readings and maintenance schedule changes still enqueue alerts transactionally at event time.

## Notification investigation

The repository already generated maintenance alerts when readings were verified or schedules changed, and it already had an idempotent transactional outbox. The Vercel API entry point correctly avoided starting a permanent worker, but its scheduled endpoint only processed queued outbox rows and did not run maintenance reconciliation. As a result, older already overdue equipment could remain without an alert until a new event or a separate worker scan. The scheduled invocation now reconciles with the shared maintenance engine before processing the outbox. The notification centre supports maintenance and overdue filters and displays dynamically calculated hours and project/site names.

Recipients continue to be selected by project and site scope for active Maintenance Engineers and Project Directors with notification and maintenance read permissions. Delivery rechecks current visibility. Unique outbox idempotency keys and the notification's unique outbox reference keep repeated reconciliation and processing from creating duplicate deliveries for the same equipment, recipient, threshold and state.

No database was queried for this work. In particular, no production Neon database was accessed. Therefore existing overdue equipment counts, reconciliation counts, real recipients, live AI operation records, and hosted behavior are **not measured** and are not claimed here.

## Verification

- Backend TypeScript build check (`tsc --noEmit`): passed.
- Groq adapter, AI orchestrator, outbox and maintenance policy tests: 15 passed.
- Frontend production build: passed; Vite reported the existing large bundle warning.
- Prisma generation through `npm run build`: blocked by Windows `EPERM` replacing the generated Prisma query engine DLL. No schema change or migration was introduced.
- Live Groq API calls, PostgreSQL integration tests, browser end to end checks and Vercel runtime checks: not run because no Groq credential or verified non production database access was supplied, and production database access is explicitly prohibited.
- Git commit/push and deployment URL: none for this change set.

## Remaining work

1. Set the server side Groq and Vercel scheduler variables above.
2. Confirm credentials and connectivity, then enable Groq in `ai_settings` through the authorized administrator flow.
3. Run the integration and browser workflow against an identified non production Neon review database only.
4. Verify the first scheduled reconciliation and notification recipients, then record actual overdue and delivery counts.
5. Resolve the local Prisma DLL lock and rerun the complete backend build before committing or pushing.
