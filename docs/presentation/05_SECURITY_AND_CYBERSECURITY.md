# 05 — Security and cybersecurity guide

## Security summary

Astrak implements defense in depth at the backend. The browser can improve usability but is not trusted to enforce access. A user must authenticate, hold the permission for the action, fit the relevant project/site scope, pass CSRF validation for a state-changing cookie-authenticated request, and satisfy domain/business validation.

| Control | Implementation | Evidence / caveat |
|---|---|---|
| Password storage | Argon2id via `backend/src/auth/crypto.ts` | Never store or show plaintext passwords |
| Sessions | Random token in HttpOnly cookie; SHA-256 hash stored server-side; idle and absolute expiry; revocation | `auth/middleware.ts`, schema `Session`; current cookie flags are config-aware |
| Authentication | `requireAuth` loads session and active user, touches idle time, derives actor permissions/scope | `backend/src/auth/middleware.ts` |
| Authorization | Six roles mapped to granular permission keys; optional grants; `requirePermission`/role policy | `auth/policy.ts`; role name alone is insufficient |
| Resource scope | Project/site access derived from server-side user assignments and checked in repositories/routes | `UserProject`, `UserSite`; test nested scope cases |
| CSRF | State-changing routes require `X-CSRF-Token` matched safely to session hash | `requireCsrf`; browser keeps token in memory |
| Runtime validation | Strict Zod parsing of body, query and params | `http/validation.ts`, schemas; catches malicious/invalid input at runtime |
| SQL injection | Prisma parameterized query APIs; raw SQL uses tagged parameterized templates | Avoid string-concatenated SQL |
| Headers/CORS | Helmet and configured origin policy | `app.ts`; correct deployment origin configuration required |
| Rate limiting | Separate limiters for login, session, password, invites, notifications, attachments, general API | Dec 10 commit split endpoint limits; current local in-memory limiters are not safe for multi-instance hosted use without shared store |
| Audit | `AuditEvent` records actor/action/resource, before/after and request ID for critical events | Do not log secrets or assume immutable external audit retention |
| Error handling | Standard envelopes, sanitized generic 500, request ID; Pino structured logs | Operational log retention/redaction remain deployment concerns |
| Attachments | Size/signature validation, quarantine, owner/scope checks and retention metadata | CLEAN requires approved scanning; hosted persistent object store remains prerequisite |
| AI boundary | Read-only allowlisted tools, refreshed actor/scope, bounded inputs/output grounding | Provider disabled; current request controls are process-local |
| Secrets | Environment configuration; example env files | Never commit real values; production secret store configuration must be verified |

## Six roles

`ADMINISTRATOR`, `PROJECT_DIRECTOR`, `PROJECT_MANAGER`, `SITE_SUPERVISOR`, `MAINTENANCE_ENGINEER`, and `MANAGEMENT`. Permissions are explicit keys such as `projects.read`, `equipment.manage`, `readings.verify`, `maintenance.read`, etc. Effective permissions combine role policy and grants; current user project/site assignments further limit accessible resources. Avoid simplistic statements such as “all managers can see all records.”

## Authentication lifecycle

1. Login validates input and applies a dedicated rate limiter.
2. Backend retrieves account and verifies Argon2id hash.
3. Session and CSRF tokens are random; only their hashes are persisted.
4. Session cookie is HttpOnly, Secure in production and SameSite Lax according to the route/config.
5. Session middleware checks revocation, idle expiry, absolute expiry and active account; then refreshes idle expiry bounded by absolute expiry.
6. Actor receives current permissions and scope.
7. Logout is authenticated and CSRF protected; it revokes session and expires cookie.

Session storage avoids keeping a bearer JWT in browser-accessible storage and enables server revocation. JWTs can be appropriate in other architectures, but introduce revocation/rotation and storage tradeoffs.

## Threats and defenses

- **CSRF:** cookie travels automatically; custom token header and SameSite reduce risk.
- **Privilege escalation/IDOR:** API checks permission plus resource scope; front-end hidden links are not protection.
- **Credential stuffing:** dedicated login/IP/account limiter; production shared limiter required across instances.
- **SQL injection:** parameterized ORM/raw tagged queries; still validate values and review raw SQL.
- **Replay:** idempotency keys on selected operations; not every endpoint is automatically idempotent.
- **Concurrent writes:** transaction/row locking/optimistic versions for sensitive lifecycle transitions.
- **Notification leakage:** recipients are selected by role/permission/scope and eligibility is rechecked before materialization.
- **Malicious files:** quarantine and signature/size controls; scanner and durable storage are not currently approved/configured for hosted release.
- **AI prompt/tool abuse:** provider has no DB client or arbitrary SQL; tool names/arguments/results constrained and grounded; provider unavailable until approved.
- **Data loss/service loss:** readiness endpoint reports dependency state; actual backup, PITR and recovery procedure need current operational validation.

## Honest boundary and viva answers

**Q: Is it fully secure?** No system can be declared fully secure from a repository audit. The implementation has meaningful controls and tests, while hosted shared rate limits, file scanning/storage, identity/SSO, monitoring, recovery and formal penetration review need operational validation.

**Q: Why sessions instead of JWT?** “Our browser UI and API use server-issued cookies. Server-side sessions let us revoke access and keep bearer material out of JavaScript. We pair cookie auth with CSRF protection.”

**Q: Can a site supervisor change the URL to access another project?** “The frontend route is not the boundary. The API derives the actor's assigned scope and checks the resource on every operation.”

**Q: Is AI read-only?** “The orchestrator exposes allowlisted read-only tools and has no write-capable tool or database client. It is currently disabled until an approved provider is configured.”

## Evidence locations

`backend/src/auth/{crypto.ts,middleware.ts,policy.ts,routes.ts}`; `backend/src/http/{validation.ts,schemas.ts}`; `backend/src/app.ts`; `backend/src/notifications/{outbox.ts,visibility.ts}`; `backend/src/attachments/`; `docs/architecture/CORPORATE_AUTHENTICATION.md`; `docs/architecture/AI_ORCHESTRATION.md`; `docs/audit/ASTRAK_SECURITY_AUDIT.md`; phase 5/6 security, permission matrix, nested scope, last-admin, event atomicity and outbox tests.
