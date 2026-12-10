# Frontend Phase 10.1 Integration Report

Date: 9 December 2026  
Status: **Implementation in progress; acceptance blocked on approved demo authentication and browser availability.**

## Changes completed

- Route visibility and direct navigation now use the authenticated session's effective permission array. The users administration route checks `users.manage`; it no longer gates by role name alone.
- Session bootstrap distinguishes an unauthenticated `401` from network/service failure. A failed session check preserves the distinction and offers retry instead of redirecting to login as if the session had expired.
- A `401` clears the in-memory CSRF token and cached query data. Logout clears the token even if its HTTP request fails. CSRF material remains in memory only.
- Removed the unused demo-role switching path. Login continues to use the server-issued session and permissions/scope.
- Profile now reads `GET /me`, edits with `PATCH /me`, displays assigned scope, and provides the documented current/new password form through `POST /auth/password/change`. Password recovery is identified as unavailable; no credential was changed.
- Added a shared API error normalizer for the standard error envelope, request IDs, conflict, rate-limit, unavailable, cancellation and network cases. Corrected the dashboard's null metric rendering and removed an unsupported claim that the database is Neon.
- Added focused Node tests for API error normalization.

## Verification evidence

| Check | Result |
|---|---|
| Frontend tests (`npm test`) | 2 passed, 0 failed, 0 skipped |
| Production build (`npm run build`) | Passed (2,343 modules); Vite reports the single JS bundle at 821.39 kB exceeds its 500 kB advisory threshold |
| Local backend readiness (`GET /api/v1/health/ready`, port 4000) | HTTP 200 |
| Approved demo login attempts | 0 of 6 successful; all six documented synthetic accounts returned HTTP 401 using the existing local credential document |
| Browser smoke | Not run: browser inventory reported local browser access unavailable in this chat |
| Authenticated dashboard/profile/projects/sites/equipment and scope verification | Blocked by login failures; no protected data response was treated as verified |
| Database mutations or account changes | None |

The existing `scripts/test-real-api-integration.mjs` is a mutating integration script: it requires `ASTRAK_SEED_PASSWORD`, creates/updates records and was not run against the demonstration database. The generic `node --test` discovery initially selected that script; it failed before issuing a request because its required seed variable was absent. The package test command is now explicitly scoped to `test/api-error.test.js`.

No password hashes were reset, no alternative credentials were tried, and no credential values were included in command output or this report. Authentication root cause remains unresolved; the credential document's value was rejected by the running local backend. Do not infer that the accounts are outdated without checking which database the backend process is connected to and reconciling its approved local credential source.

## Remaining Phase 10.1 acceptance

- Reconcile the authorized local demo authentication source and establish successful login/session/logout for all six roles. If no approved source works, obtain separate authorization for any recovery action; do not change passwords as part of this report.
- Run browser checks when local browser access is available, covering login/session restore/logout, effective permissions, scope, dashboard, profile, projects, sites and equipment against actual backend responses.
- Verify permission-denied direct navigation, session expiry/401 handling, CSRF behavior, retry and shared empty/error/rate-limit/unavailable/conflict states.
- Run authenticated read-only API checks and the authorized isolated fixture workflow where one is available. The current browser/API evidence is insufficient to declare connected-page acceptance.
- Keep recovery and corporate SSO unavailable, preserve null analytics as unavailable, and keep UI/UX refinement last.

Frontend only was modified in this task, in addition to this evidence and the Phase 10 plan status. Existing uncommitted repository changes were preserved; no commit or push was made.
