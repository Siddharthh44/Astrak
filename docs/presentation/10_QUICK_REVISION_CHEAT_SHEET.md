# 10 — Quick revision cheat sheet

## Project in one breath

Astrak is a role- and project/site-aware construction equipment operations platform connecting the asset register, requirements, allocation, movement, verified operating hours, maintenance and reporting.

## Stack and architecture

React 18 + JS/JSX frontend, Vite 6, React Router 6, TanStack Query 5, Recharts 2; Express 5 + TypeScript 5.9 backend; Prisma 6.12; PostgreSQL; Neon-hosted branch documented; Vercel frontend/function deployment evidence. Runtime Node exact version not established. Tailwind appears in the requested stack but is not present as a frontend dependency in checked package manifest; verify before claiming.

Browser → REST `/api/v1` → auth/permission/CSRF/scope/validation → domain route/service → Prisma transaction → PostgreSQL. Notification intent is transactional outbox → worker. AI path is read-only and currently provider-disabled.

## Six roles

Administrator · Project Director · Project Manager · Site Supervisor · Maintenance Engineer · Management. Role permissions combine with project/site assignment; API decides access.

## Core workflow

Requirement (demand) → approval/match → Allocation (reservation/use) → Movement (physical transfer) → verified meter readings → preventive/corrective WorkOrder → notification/audit/report.

## Maintenance math

`next threshold = last verified service hours + interval` (default 250h). `remaining = threshold − current verified hours`. Positive beyond window NORMAL; within window UPCOMING; zero DUE; negative OVERDUE. Missing baseline/verified reading = unknown, not zero.

## Security memory words

Argon2id; random server-side session token with hash at rest; HttpOnly/Secure/SameSite cookie; idle + absolute expiry; CSRF token header on mutations; RBAC + project/site scope; Zod runtime validation; rate limits; Helmet/CORS; audit events; least privilege; sanitized errors.

## Acceptance and limitations

Latest local backend report: 531 pass / 0 fail / 0 skip across 53 files; build/Prisma passed; 14 migration checksums at that time. Current tree has 15 migration directories. Not production certification. AI provider disabled; hosted attachment object storage/scanning pending; shared hosted rate limit and worker topology need validation; password recovery unavailable by policy; no quantified savings claim.

## Twenty answers to remember

1. **What is Astrak?** Equipment operations and maintenance management for construction projects.
2. **Problem?** Connected visibility and accountability across equipment lifecycle; specific client claims only when documented.
3. **Why not Excel?** Excel can track records, but relational permissions, lifecycle checks, concurrency, audit and API views are built into Astrak.
4. **Why PostgreSQL?** Related operational records require FK integrity and transactions.
5. **Why Prisma?** Schema-driven typed client/migrations, with raw SQL reserved for lock patterns.
6. **Monolith or microservices?** Modular monolithic Express API plus separately invoked workers.
7. **How does request work?** Session, permission, scope, CSRF, validation, business rule, transaction, response.
8. **Authentication vs authorization?** Identity proof vs allowed action/resource.
9. **How limit access?** Effective permission plus assigned project/site scope on server.
10. **Why CSRF?** Browser automatically sends cookies; mutation token/header protects cookie-authenticated requests.
11. **Why Argon2id?** Memory-hard password hashing makes offline guessing more costly.
12. **How prevent duplicate readings?** Unique equipment/source/idempotency key plus validation.
13. **How maintenance works?** Compare verified hours to service baseline + interval.
14. **Why verify hours?** Submitted readings are not accepted operational evidence until checked.
15. **Why outbox?** Record notification intent atomically, process/retry separately.
16. **If notification fails?** Retry with bounded delay/attempts; operator review after limit.
17. **Is AI live?** No provider is configured; architecture is optional, bounded and read-only.
18. **Is it production-ready?** No such claim: local MVP accepted; external operations remain.
19. **What did tests prove?** Dated guarded local PostgreSQL cases and build, not current hosted health.
20. **What next?** Verify hosted identity/storage/workers/recovery and run a supervised pilot.

## Technical challenge / lesson

Vercel needs an exported serverless handler and cannot host an in-process persistent worker/local durable file store. Split API and worker responsibilities, require shared rate-limit storage, and configure durable object storage.
