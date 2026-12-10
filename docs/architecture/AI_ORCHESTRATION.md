# Astrak AI orchestration

## Runtime boundary

AI is an optional, read-only decision-support capability inside the backend. The application has no bundled provider adapters and starts with `AI_ENABLED=false`; no provider is called until an approved adapter is explicitly injected and the deployment flag, persisted setting, and allowlist agree.

```mermaid
flowchart LR
  R[Authenticated API route] --> P[Task and permission policy]
  P --> O[Bounded orchestrator]
  O --> T[Allowlisted read-only tools]
  T --> S[Existing scoped repositories and deterministic services]
  S --> O
  O --> V[Structured output and source validation]
  V --> H[Owner-scoped interaction history]
  O -. only when an approved adapter is installed .-> A[Provider adapter]
```

Routes authorize the task and validate bounded inputs. The orchestrator refreshes the actor before every turn and tool call, filters tools by task and permissions, checks current resource scope before provider calls and before returning, and validates provider output against a strict structured schema. Providers never receive a database client, SQL access, credentials, arbitrary endpoints, or write-capable tools.

## Tool data

Tools reuse the existing repositories and deterministic maintenance and availability calculations:

- Equipment search/detail return a minimized allowlist of current inventory facts, without serial or asset-tag values.
- Maintenance status and risk use verified operating-hour values and the existing 250-hour maintenance calculation; risk is advisory and does not create a hold.
- Verified-reading history includes only records with `VERIFIED` status.
- Allocation candidates are restricted to the requirement's project/site and only include exact type/specification matches that pass current availability and safety checks. Since equipment currently has no category column, categorized requirements return the requirement evidence but no candidates.
- Work-order summaries contain state and task statuses. Free-form notes and attachment content are excluded.
- Data-quality output is a set of deterministic review flags, not a claim that a record is wrong.

Current movement/deployment evidence cannot establish an idle period, so idle redeployment is constrained to `INSUFFICIENT_DATA` with no recommendations. Attachment scanning/storage is unavailable; attachment IDs on maintenance-summary requests return `501 UNSUPPORTED_FEATURE`. Missing sources, stale scope, or unsafe output fail closed.

## Bounds and failure behavior

The orchestrator enforces request, context and response size limits; per-user concurrency; per-request, per-turn and per-tool timeouts; tool-call and iteration budgets; retry/backoff and circuit-breaker limits; provider alias allowlists and fallback order; cancellation; and per-task tool permissions. Context size includes caller-controlled filters/preferences so arbitrary nested values cannot bypass the provider budget.

Provider output is untrusted. Unknown tools/arguments, malformed structures, fabricated source references, unsupported capabilities, or ungrounded recommendation facts are rejected. If every approved adapter is unavailable, the API returns `503 AI_PROVIDERS_UNAVAILABLE`. If provider output fails validation and grounding, the API returns `422 AI_OUTPUT_REJECTED`. An unavailable adapter is not replaced by a runtime mock.

The current request-rate and concurrency controls are process-local. A shared rate-limit store and distributed concurrency policy are required before multi-instance deployment.

## Configuration and records

Only `ai.configure` may read or change settings and provider status. Settings accept aliases from the server allowlist, bounded timeouts/retries/circuit limits, and a fixed set of feature flags. Credentials and model/end-point selection are never accepted from request bodies or stored in `ai_settings`.

`ai_settings` contains the single default-disabled organization configuration row. `ai_interactions` records task/status, adapter alias, bounded source references, normalized output, validation metadata, latency, and expiry. It does not store prompts or conversation transcripts. History is owner-only except Administrator oversight with `audit.read`; every record reference is checked against current scope when history is read. Entries expire after 30 days and are capped at 100 per owner. The additive migration is `20261208000000_ai_orchestration`; earlier migration files remain unchanged.

Audit events retain task, adapter alias, tool names, duration, token counts when supplied, and validation outcome without prompt text or credentials. Current history and audit retention settings are implementation defaults and must be reconciled with organizational policy before enabling a real provider.

## Deployment state

No production provider is installed or configured. Provider processing location, legal/data-processing approval, credential storage, provider retention, model selection, production rate limits, and distributed concurrency remain unverified deployment decisions. Keep AI disabled until those decisions are approved and verified.
