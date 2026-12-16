# GitHub source checkpoint — 2026-12-16

This checkpoint records the repository sync and validation before demo finalization. It is a source-code recovery point, not release acceptance or a backup of live PostgreSQL data.

## Database identity and migration evidence

- No database records, credentials, schema, or migrations were changed.
- The tracked verifier expects Neon project `sparkling-grass-96353908`, branch `br-wispy-sunset-b3dp9jzg`, database `astrak_review`, and runtime role `astrak_review_runtime` (see `backend/scripts/review-target.ts`). These are the repository's expected identifiers; they do not prove the live connection is approved.
- The read-only target verifier rejected the locally configured `DATABASE_URL` at its allowlist check, before opening a database connection. It therefore returned no live migration state.
- Local ignored database notes conflict and predate the current 15 migration directories: one describes a `development` branch with a production parent and 11 of 14 migrations applied; another says the target and migration history were not verified. The tracked acceptance report also records that the local target guard rejected `astrak` instead of `astrak_review`.
- The live approved review database identity and current migration history remain unverified for this checkpoint. No migration was applied, and no live data was inspected.

## Deployment trigger check

- The linked Vercel project is named `astrak-review`. Its current project settings report no Git repository connection, and the project has zero Vercel deploy hooks. The repository also has no GitHub Actions deployment workflow. Under those settings, pushing these Git branches should not trigger a Vercel preview deployment.
- The five most recent Vercel deployment records were labeled `production` and referenced `codex/astrak-neon-review`. They were left untouched. This checkpoint did not deploy, promote, roll back, or change any alias.

## Validation

- Frontend unit tests: 17 passed, 0 failed.
- Frontend production build: passed. Vite reported the main JavaScript bundle above its 500 kB advisory threshold.
- Backend Vitest: 392 passed, 106 skipped, 0 failed. The run used a non-listening loopback database URL and cleared the approved integration-database variables; PostgreSQL-backed cases were not exercised.
- Backend production build (`npm run build`, Prisma client generation and TypeScript compilation): passed.
- Secret scan: no known high-confidence provider-token or private-key patterns were found in tracked files, checkpoint candidates, or committed history. Environment files, backend temporary files, private local data, and generated directories were excluded by ignore rules and not staged. The `gitleaks`, `trufflehog`, and `detect-secrets` executables were unavailable, so the scan used local pattern checks rather than those dedicated scanners.

The checkpoint preserves the actual development state and its limits. It does not claim final demo or release acceptance.
