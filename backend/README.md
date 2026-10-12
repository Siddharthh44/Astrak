# Astrak backend foundation

TypeScript + Express modular monolith, PostgreSQL, and Prisma. API paths are mounted under `/api/v1`; `docs/openapi.yaml` remains the API contract. The first implemented slice is session authentication, project/site scope, hour-reading submit/verify, and derived maintenance-cycle state. Other paths in OpenAPI remain planned.

## Local development

Requirements: Node.js 20 or newer and PostgreSQL 15 or newer.

1. Copy `.env.example` to `.env` and set `DATABASE_URL` for a local database. Leave `AI_ENABLED=false` and use only synthetic data.
2. Install dependencies: `npm ci`.
3. Generate Prisma Client: `npm run db:generate`.
4. Apply migrations: `npm run db:migrate:dev`.
5. Set a throwaway `ASTRAK_SEED_PASSWORD` (12+ characters) in `.env` and run `npm run db:seed`. Seeded users use `example.test` email addresses.
6. Start the API: `npm run dev`.

The optional database-backed smoke suite uses a dedicated local PostgreSQL database whose name contains `test` or `smoke`; it refuses non-loopback hosts and `NODE_ENV=production`. Apply migrations and seed only synthetic data first, then set `ASTRAK_DB_INTEGRATION=true`, `ASTRAK_SEED_PASSWORD` and `DATABASE_URL` in the shell and run `npm run test:db`. The ordinary `npm test` suite skips this integration file unless that explicit flag is set.

Health probes are `/api/v1/health/live` and `/api/v1/health/ready`. Login returns an opaque `HttpOnly` session cookie and CSRF token. Authenticated mutations send `X-CSRF-Token`; `GET /api/v1/auth/session` rotates and returns a fresh CSRF token. Production requires `SESSION_COOKIE_SECURE=true`, TLS, correctly configured `TRUST_PROXY`, restricted `APP_ORIGINS`, and externalized secrets. Do not use production data until Cemindia Projects Limited's data-residency requirements and every service/provider region are confirmed.

The synthetic seed refuses to run with `NODE_ENV=production`. No production credentials or provider keys belong in this repository.

See [SECURITY-OPERATIONS.md](./SECURITY-OPERATIONS.md) for development-only authentication/network defaults and production deployment requirements.

## Validation

- `npm run build`
- `npm test`
- `npx prisma validate` (requires `DATABASE_URL` to be present; schema validation does not connect to the database)
- `npm run db:migrate` requires a reachable configured PostgreSQL service.

Migration adds database checks against self-verification and negative meter values. Prisma does not model these PostgreSQL `CHECK` constraints in its schema language; preserve the custom migration SQL when evolving the schema.

## Current slice limits

- Project/site reads and verified operating-hour records are implemented. Equipment, project, and site master-data write endpoints, work orders, and other operations are not yet implemented.
- The equipment maintenance-history route returns the authoritative derived maintenance summary; its `items` are empty until the work-order slice adds that model.
- Rate limits use the configured Express in-memory store and are per running process. A distributed store is required before multi-instance production deployment.
- AI orchestration is provider-independent, allowlist/fallback based, timeout bounded, and validates output/record scope. No provider adapters are configured; AI stays disabled by default.
- Database migration application has not been run unless a configured PostgreSQL server is available and `npm run db:migrate:dev` succeeds.
