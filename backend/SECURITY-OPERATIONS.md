# Authentication and network configuration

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

The local seed identities use `example.test` and synthetic records. Do not replace them with production users or records in a development database.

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

Cookie attributes, CSRF enforcement, exact-origin CORS behavior, and the configured rate-limit logic are implemented and covered by foundation tests. The production secure-cookie startup guard is implemented. The database-backed test run used a local native PostgreSQL 18.4 cluster and synthetic records. No production proxy, distributed rate-limit store, hosting region, MFA provider, or log-retention configuration has been verified here.

Production release still requires an operator to verify the proxy chain, TLS termination, approved frontend origins, shared rate-limit store, component-specific data locations, and session/MFA policy. These are deployment requirements, not completed backend configuration.
