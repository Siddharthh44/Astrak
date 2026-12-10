# Authentication and network configuration

## Manual invitation delivery

An active administrator with `users.manage` can create or regenerate an invitation. The response contains a 256-bit random token exactly once and is marked `Cache-Control: no-store`; deliver it securely to the intended invitee over an approved channel. No email is sent. Never place the token in logs, tickets, or audit records. Only its SHA-256 hash is persisted. The token expires after `INVITATION_EXPIRY_HOURS` (default 24, maximum 720); regeneration or revocation invalidates earlier tokens. Acceptance is rate limited, checks the assigned privileges have not changed, enforces single use and checks the password against the Pwned Passwords range API, failing closed when that service is unavailable. Deploy behind HTTPS and keep plaintext access disabled. Administrators must protect the response and the manually delivered link as credentials.

This note describes the foundation implementation's current behavior and the configuration required before a production deployment. It does not establish production hosting, network topology, or data residency.

## Development-only values

The values in `.env.example` are for a local synthetic-data environment:

| Setting | Local default | Production requirement |
| --- | --- | --- |
| `SESSION_COOKIE_SECURE` | `false` for local HTTP | Must be `true`; terminate HTTPS at a trusted ingress and keep the API inaccessible over plaintext transport. Startup rejects `NODE_ENV=production` with this flag disabled. |
| `APP_ORIGINS` | `http://localhost:5173` | Replace with the exact approved frontend origins, including scheme and any nonstandard port. Do not use `*`; credentialed CORS is enabled. |
| `TRUST_PROXY` | `0` (trust no forwarded proxy headers) | Set only to the verified number of trusted proxy hops in the deployed request path. Do not select a value until Vercel/runtime ingress topology is confirmed; incorrect trust can let clients spoof IP/protocol data. |
| `RATE_LIMIT_WINDOW_MS` | 900,000 ms | Set to an approved production policy and monitor effectiveness. |
| `RATE_LIMIT_MAX` | 100 requests/window/IP | Production multi-instance deployments need a shared/distributed store; the current Express memory store is process-local and resets on restart. |
| `AUTH_RATE_LIMIT_MAX` | 10 login attempts/window per IP+normalized email key | Keep an effective shared limit across instances and review account lockout/abuse handling before launch. |
| `DATABASE_URL` | Example local connection only | Use a managed secret, least-privilege database credentials, TLS and verified database/backup locations. Never commit credentials. |
| `ASTRAK_SEED_PASSWORD` | Throwaway synthetic seed password | Development only. The seed refuses `NODE_ENV=production`; do not seed production accounts this way. |
| `AI_ENABLED` | `false` | Keep disabled until providers, processing regions, data-sharing rules and credentials are approved. |
| `AI_APPROVED_PROVIDER_ALIASES`, `AI_FALLBACK_ORDER` | Empty | Configure only reviewed server-side adapter aliases; request bodies cannot choose endpoints, credentials, models, or tool permissions. |
| `AI_TIMEOUT_MS`, `AI_REQUEST_TIMEOUT_MS` | 10 s / 30 s | Bound individual provider/tool turns and the complete request. Values are validated at startup. |
| `AI_MAX_TOOL_CALLS`, `AI_MAX_ITERATIONS`, `AI_MAX_REQUEST_CHARS`, `AI_MAX_CONTEXT_CHARS`, `AI_MAX_RESPONSE_CHARS` | 4 / 3 / 4,000 / 12,000 / 6,000 | Keep bounded; these caps include caller context, scoped tool results and structured responses. |
| `AI_RATE_LIMIT_WINDOW_MS`, `AI_RATE_LIMIT_MAX`, `AI_MAX_CONCURRENT_PER_USER` | 15 min / 20 / 1 | Current API rate limiting and concurrency are process-local. Use a shared store and distributed concurrency policy before multi-instance operation. |

The local seed identities use `example.test` and synthetic records. Do not replace them with production users or records in a development database.

## Seed credential rotation procedure

If a development seed password is exposed or suspected to be exposed:

1. Do not print, paste, or commit the existing value. Remove it from local files and any generated local artifacts without reproducing it in tickets or logs.
2. Revoke or replace the affected development credential through the approved local secret store. This procedure does not authorize changing hosted Neon accounts or production users.
3. Generate a new random throwaway password of at least 12 characters and set it only as the untracked local `ASTRAK_SEED_PASSWORD` value.
4. Run the synthetic seed only against a disposable local development database, never Neon or production. The seed refuses `NODE_ENV=production`.
5. If the exposed value was ever used outside disposable development, notify the owner and follow the organization's credential incident and rotation process.

The repository must contain only the empty `ASTRAK_SEED_PASSWORD=` placeholder in `.env.example`; source code and logs must never provide a fallback seed password.

## AI orchestration boundary

AI is disabled by default. The server ships with no provider adapter; configuring an alias does not install one. Keep AI disabled until an approved adapter, data-processing region, retention terms, credentials, and organizational data-sharing rules have been reviewed. Provider aliases and health metadata are visible to `ai.configure` users; secrets stay in managed secret storage and never appear in settings, provider status, requests, or logs.

When enabled, providers receive the user's question plus minimized, permission-scoped inventory, verified operating-hour, deterministic maintenance, work-order summary, or allocation-candidate facts. User input and retrieved values are untrusted. Tool access is allowlisted per task, read-only, independently scope checked, and budgeted. Raw attachments, free-form work-order notes, credentials, unrelated personal information, generated SQL, and workflow writes are excluded. Attachments and movement/deployment evidence are not available to the AI tools; those requests fail closed or return insufficient data. The equipment schema has no category field, so category-specific allocation candidates are withheld.

AI interaction history stores status, provider alias, scoped record references, normalized output and validation metadata without the prompt or conversation transcript. Records expire after 30 days and are capped at 100 per owner; history reads recheck current permissions and resource scope. Audit metadata records task, adapter alias, tool names, duration, token counts when reported, and validation outcome, never prompt text or credentials. Process-local rate and concurrency limits are not a multi-instance abuse guarantee.

## Session cookie and CSRF behavior

- The API issues an opaque `HttpOnly` cookie scoped to `/api/v1`, with `SameSite=Lax`; `Secure` follows `SESSION_COOKIE_SECURE`. `SESSION_COOKIE_DOMAIN` is unset by default. Production should use host-only cookies unless a reviewed domain requirement exists.
- The database stores hashes of the session identifier and CSRF value. Session expiry is 30 minutes idle and 12 hours absolute by default; the cookie expiry is capped by the absolute lifetime.
- Login returns an initial CSRF value. `GET /api/v1/auth/session` rotates it. Keep that value in frontend memory and send `X-CSRF-Token` with every authenticated state-changing request, including logout. Do not persist the cookie/session identifier in JavaScript storage.
- CORS allows credentials only from exact `APP_ORIGINS` entries. Missing `Origin` is accepted for non-browser clients; browser mutations still require the CSRF token. CORS is an origin boundary, not a substitute for CSRF.
- `SESSION_COOKIE_SECURE=false` is suitable only for loopback/local HTTP. Production requires HTTPS end to end to the trusted ingress, `SESSION_COOKIE_SECURE=true`, a reviewed host/domain policy, and exact frontend origins.

## Rate limits, proxies, and logs

- General API and login limits currently use Express's in-memory store. The login bucket key combines the normalized email and client IP. These are development/single-instance limits, not a production abuse-control guarantee.
- Before multi-instance production, configure a shared rate-limit store and confirm limits remain effective across instances, restarts, and proxy routes. Set `TRUST_PROXY` from the actual trusted hop count only; this setting also affects the client IP used by the rate limiter.
- The API uses Helmet, disables `X-Powered-By`, and redacts Cookie, Authorization, and Set-Cookie values from Pino HTTP logs. Production log retention, access, redaction, and processing regions still require deployment policy.
- The current `TRUST_PROXY` setting is a numeric hop count (0–3), not a proxy CIDR allowlist. If the selected hosting path cannot be represented safely with a fixed hop count, change the implementation before production.

## Verified development settings vs. deployment gates

Cookie attributes, CSRF enforcement, exact-origin CORS behavior, and the configured rate-limit logic are implemented and covered by foundation tests. The production secure-cookie startup guard is implemented. The database-backed test run used a isolated local PostgreSQL 19 cluster on port 5433 and synthetic records. No production proxy, distributed rate-limit store, hosting region, MFA provider, or log-retention configuration has been verified here.

Production release still requires an operator to verify the proxy chain, TLS termination, approved frontend origins, shared rate-limit store, component-specific data locations, and session/MFA policy. These are deployment requirements, not completed backend configuration.

## Corporate credentials

See docs/architecture/CORPORATE_AUTHENTICATION.md. Corporate-only accounts cannot use local password authentication or password changes. Corporate sign-in stays disabled until a trusted provider adapter exists. Local production password recovery has no approved delivery mechanism; manual invitation delivery does not authorize manual password-reset token delivery.

## Phase 7 deployment gates

Startup now validates PostgreSQL URL shape and exact HTTP(S) origins. Production rejects loopback/non-HTTPS origins, database URLs lacking explicit sslmode=require/verify-ca/verify-full, and pooled migration endpoints when a direct URL is supplied. Runtime does not require the direct migration secret; the separately invoked hosted migration command validates it. These checks validate configuration shape; they do not establish provider identity, certificate verification, least privilege or recovery readiness. Verify those separately. Runtime API responses use private, no-store cache controls unless a handler sets a stricter specific value. HTTP logs omit query strings and raw error messages/query arguments; unhandled failures retain safe error type and request ID. Raw Prisma error logging is disabled.

The in-memory rate limiter, numeric trusted-proxy hop count, provider regions, distributed execution policy and shutdown budget remain deployment decisions. Keep OUTBOX_WORKER_ENABLED=false for serverless API execution. An approved long-running worker or protected scheduled bounded invocation is required for unattended notification processing. No external worker/scheduler infrastructure is provisioned.

See docs/implementation/BACKEND_PHASE_7_REPORT.md and its approval checklist. No remote migration is authorized by local test success.
