# Astrak Neon and Vercel integration

**Review date:** 14 December 2026, Asia/Kolkata.

The selected Vercel project is `astrak-review` (`prj_96vOTTJk9xG8a6kUsfUDsTgyy5KV`). The `astrak` project (`prj_jZ8KoKVVBf2wzLR7AEZ125KLgIN8`) was inspected and had no production `DATABASE_URL`. The review project serves the same-origin frontend and Express API. Open the [review application](https://astrak-review.vercel.app) or check [database readiness](https://astrak-review.vercel.app/api/v1/health/ready).

Deployment `dpl_ErVCTFC3WkT2nJ8qcNQV3vra8TMH` was promoted after the candidate returned HTTP 200 for login, equipment, and database readiness. A fresh session then verified a Groq answer and its database record references on the canonical alias. [Vercel deployment](https://vercel.com/siddharth-mugadur-s-projects/astrak-review/ErVCTFC3WkT2nJ8qcNQV3vra8TMH) · [GitHub source commit f2a167d](https://github.com/Siddharthh44/Astrak/commit/f2a167d).

| Item | Verified selection |
| --- | --- |
| Neon project | `sparkling-grass-96353908` (`Astrak`) |
| Neon branch | `br-wispy-sunset-b3dp9jzg` (`development`) |
| Database | `astrak_review`, database ID `973192` |
| Region and version | `aws-ap-southeast-1`, PostgreSQL `18.7` |
| Compute | `ep-bitter-rice-b3dn3my3` |
| Runtime role | `astrak_review_runtime`, pooled TLS connection |
| Migration role | `astrak_review_migrator`, local direct TLS connection |
| Recovery | `br-proud-fire-b3xwhh0x`, created from the review branch before writes at LSN `0/3004FF0`; project PITR retention is six hours |
| Private object store | `astrak-review-private`, `store_g0uEzhzIw0fXmqYW` |

The Neon default production branch is `br-super-field-b3kh305b`. All review mutations used the verified non-default branch and the `astrak_review` database. The historical local `astrak_demo` database was opened with `default_transaction_read_only=on` for comparison and shut down afterward. It had 32 public tables and 14 migrations. Hosted operation uses the Neon endpoint independently of the local PostgreSQL service.

The Vercel runtime uses pooled `DATABASE_URL`. Its existing `DIRECT_URL` entry now holds the direct connection for the **runtime** role. The migration role remains in the local secret file. Vercel's CLI required separate human approval to remove the old environment key. The deployed identity cannot create schema objects, manipulate migration history, alter audit events, or delete fleet records. The runtime retains delete privileges for session-independent housekeeping and supported relationship or job cleanup.

The first staged builds exposed missing Express dependencies, invalid Vercel environment values, and a Vite deep-link routing failure. The Vercel build now generates Prisma and type-checks while the platform traces the TypeScript service directly. The service config includes native and PDF assets. The frontend service checks static files first and serves the SPA shell for deep links. The corrected candidate passed readiness, `/login`, `/equipment`, and JavaScript asset checks before promotion. [Vercel Services routing](https://vercel.com/docs/services/routing).

Vercel lists two registered cron jobs. The authenticated GET notification endpoint runs daily at 13:30 IST and the bounded import/export worker at 14:30 IST. Manual acceptance invokes the same token-protected routes. Reports and attachments use private Blob storage with application authorization for downloads. The review documents were scanned with ClamAV. General uploads remain quarantined until scanned. [Vercel private storage](https://vercel.com/docs/vercel-blob/private-storage).

The project uses Groq `openai/gpt-oss-20b`. The first provider request selects a read-only tool. A second request uses a strict JSON schema for the answer based on the tool result. The API key lives in Vercel as a server secret. GitHub push protection rejected the initial local commit because a pre-existing example env file contained the active key. The outgoing commit was amended to remove it and the amended push succeeded. The clean deployment was created from sanitized source. The key remained active during verification. [Groq structured outputs](https://console.groq.com/docs/structured-outputs).

## Acceptance evidence

The PostgreSQL-backed regression suite passed all 545 tests on a disposable local cluster. Thirteen focused backend tests passed after the later routing and Groq changes. All 13 frontend tests passed. Hosted API evidence includes six sessions, scoped authorization, allocation and release, maintenance verification and notifications, report reconciliation, ten stored exports, five completed imports, and real Groq calls. Browser evidence includes a saved equipment record read after reload and after a separate login, plus report, imports, and notification views.

See the linked [database integrity report](../database/DATABASE_INTEGRITY_REPORT.md) and [population report](../database/RELATIONAL_DATA_POPULATION_REPORT.md) for measured counts, migration evidence, and acceptance results.
