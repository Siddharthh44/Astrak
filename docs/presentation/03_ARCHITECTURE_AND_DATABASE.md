# 03 — Architecture and database guide

## 1. Overall architecture

```mermaid
flowchart LR
  U[Authorized user] -->|HTTPS browser| FE[React + Vite UI]
  FE -->|JSON REST /api/v1 + cookie + CSRF| API[Express 5 application]
  API --> SEC[Security middleware: session, permission, scope, validation, rate limit]
  SEC --> ROUTES[Domain routers and services]
  ROUTES --> PR[Prisma repositories / transactions]
  PR --> PG[(PostgreSQL)]
  ROUTES --> OB[Notification outbox]
  OB --> W[Configured worker or bounded scheduler]
  W --> PG
  ROUTES --> AI[Optional read-only AI orchestrator]
  AI -. only approved adapter configured .-> LLM[External LLM provider — currently unconfigured]
  API --> EXT[Attachment storage/scanner — hosted durable storage pending]
  FE --> HOST[Vercel frontend hosting]
  API --> FN[Vercel Node function entry point]
  FN --> PG
```

**Interpretation:** presentation/browser, API/security, domain logic, data access, database and background processing. This is a modular monolithic application with separately invoked worker entry points, not evidence of microservices. The AI and attachment external edges are deliberately marked unconfigured/conditional.

## 2. Frontend structure

`frontend/src/main.jsx` mounts React and `App`; `App.jsx` wires React Router routes and `AppShell`; `auth/` contains session state, permission helpers and `ProtectedRoute`; `api/` contains Axios client plus domain API wrappers; `pages/` contains dashboard, inventory and workflow modules; `components/layout` provides shell/sidebar/topbar; `components/ui` holds reusable tables, drawers, badges, KPI and state components. TanStack Query is the server-state layer where used. Axios `withCredentials` carries the HttpOnly session cookie; the client interceptor attaches the in-memory CSRF token to state-changing requests and clears it on 401.

```mermaid
flowchart TB
  MAIN[main.jsx] --> APP[App.jsx / Router]
  APP --> AUTH[Session bootstrap + ProtectedRoute]
  AUTH --> SHELL[AppShell / Sidebar / Topbar]
  SHELL --> PAGE[Domain pages]
  PAGE --> QUERY[TanStack Query / API wrappers]
  QUERY --> CLIENT[Axios apiClient]
  CLIENT --> API[Express /api/v1]
```

## 3. Backend structure

`backend/src/server.ts` constructs Prisma repositories, calls `createApp`, opens a local HTTP listener and conditionally starts the outbox worker. `backend/api/index.ts` exports the app for Vercel, checks hosted readiness, and rejects an enabled in-process worker. `backend/src/app.ts` configures request IDs/logging, security headers/CORS/cookies/body parsing/rate limiters, mounts domain routers and maps errors to a standard envelope. `auth/`, `http/`, `db/`, and domain folders implement identity/policy, validation/errors, persistence, and workflows. `worker.ts` starts a dedicated notification worker.

```mermaid
flowchart TB
  ENTRY[server.ts or api/index.ts] --> APP[createApp]
  APP --> MW[Request ID, Pino, Helmet, CORS, cookie/body parsing, rate limits]
  MW --> ROUTER[Versioned /api/v1 routers]
  ROUTER --> AUTH[Session + permission + CSRF + resource scope]
  AUTH --> VALID[Zod validation]
  VALID --> DOMAIN[Domain route/service logic]
  DOMAIN --> REPO[Repository / Prisma transaction]
  REPO --> DB[(PostgreSQL)]
  DOMAIN --> OUTBOX[Transactional notification outbox]
  OUTBOX --> WORKER[Dedicated worker / bounded scheduler]
```

## 4. Authentication and deployment diagrams

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Auth API
  participant D as PostgreSQL
  B->>A: POST /auth/login (credentials)
  A->>D: verify active account and Argon2id hash
  A->>D: save SHA-256 hashes of random session/CSRF tokens
  A-->>B: HttpOnly cookie + CSRF token + effective permissions/scope
  B->>A: GET with cookie
  A->>D: resolve session, expiry, user and scope
  A-->>B: authorized response
  B->>A: state-changing request + X-CSRF-Token
  A->>D: validate session, permission, scope, business rules
```

```mermaid
flowchart LR
  GH[Git remote / push] --> V[Vercel build/deploy]
  V --> UI[Static frontend]
  V --> FUNC[Node function: backend/api/index.ts]
  FUNC --> N[(Hosted PostgreSQL branch)]
  FUNC -. worker disabled in serverless .-> Q[Dedicated external worker/scheduler required]
  FUNC -. future configured service .-> BLOB[Persistent object storage/scanner]
```

Hosted branch identity and current deployment health must be verified at presentation time. The repository reports an isolated development branch and historical review URL; don't expose opaque IDs unnecessarily.

## 5. Notification and AI architecture

```mermaid
flowchart LR
  TX[Business transaction] -->|same transaction| O[notification_outbox + audit/business records]
  O --> P[Worker claims row with lock / SKIP LOCKED]
  P --> ELIG[Re-check recipient eligibility/scope]
  ELIG -->|authorized| N[In-app notification]
  ELIG -->|no longer eligible| SUP[Suppressed and marked]
  P --> RETRY[Bounded exponential retry, maximum attempts]
```

```mermaid
flowchart LR
  R[Authenticated AI route] --> POLICY[Task, permission and fresh scope]
  POLICY --> ORCH[Bounded orchestrator]
  ORCH --> TOOL[Allowlisted read-only tools]
  TOOL --> DATA[Existing scoped repositories/deterministic calculations]
  DATA --> ORCH
  ORCH --> VALID[Schema/source grounding checks]
  VALID --> HIST[Owner-scoped interaction history]
  ORCH -. adapter only when approved .-> PROVIDER[LLM provider — unconfigured]
```

## 6. Example request lifecycle: create a requirement

1. A project manager opens a requirement form in a React page; client-side required-field feedback improves usability but is not trusted as a security control.
2. Frontend sends `POST /api/v1/requirements` with JSON, session cookie and CSRF header.
3. Express request middleware assigns request ID, parses cookies/body, applies headers/CORS and rate limits.
4. Authentication resolves a server-side session; permission middleware checks requirement-create permission.
5. CSRF middleware validates the header for this mutation. Zod validates body and scope identifiers.
6. Route/service checks actor's current project/site access and that the site belongs to the specified project.
7. Business validation checks category/type/specification and request invariants.
8. Prisma transaction persists the requirement and relevant audit/outbox event(s), where emitted by this workflow.
9. PostgreSQL commits or rolls back the transaction atomically.
10. API returns a structured success/error response with request ID.
11. TanStack Query invalidates/refetches affected views; the user sees the persisted state.

Exact side effects depend on route and state transition; see `backend/src/requirements/routes.ts` before claiming a particular notification. The invariant is that the browser is not authoritative for permission, scope or persistence.

**Plain explanation:** the screen sends a request, the server checks who the user is and what they may do, validates the business data, saves related changes together, then tells the screen the result.

## 7. Data model inventory

Current `backend/prisma/schema.prisma` has **31 models and 15 enum declarations**. Repository contains **15 migration directories** at this snapshot. The latest local acceptance report verified 14 migration checksums at its run; migration 15 should not be implied included in that evidence. Model list:

| Group | Models | Purpose |
|---|---|---|
| Identity/access | `User`, `ExternalIdentity`, `Invitation`, `Session`, `UserProject`, `UserSite`, `UserPermissionGrant` | Account, identity binding, invitation, sessions, assigned scope and permission overrides |
| Organization/asset | `Project`, `Site`, `Equipment`, `EquipmentCategory` | Project/site hierarchy and asset catalog |
| Operations | `Requirement`, `Allocation`, `Movement` | Demand, reservation/deployment lifecycle and physical movement |
| Meter/maintenance | `HourReading`, `MeterEvent`, `MaintenanceSchedule`, `WorkOrder`, `WorkOrderTask`, `WorkOrderPart`, `Breakdown` | Verified usage, reset/replacement, service schedules, work and repair records |
| User-facing/system | `Notification`, `NotificationOutbox`, `Attachment`, `AuditEvent` | In-app delivery, durable intent, quarantined files/metadata and trace |
| AI | `AiSettings`, `AiInteraction` | Default-disabled configuration and bounded interaction metadata |
| Import/export | `ImportBatch`, `ImportValidation`, `ImportRow`, `ReportExportJob` | Validated durable imports and asynchronous exports |

### Simplified ER diagram

```mermaid
erDiagram
  PROJECT ||--o{ SITE : contains
  PROJECT ||--o{ USER_PROJECT : access
  USER ||--o{ USER_PROJECT : assigned
  SITE ||--o{ USER_SITE : access
  USER ||--o{ USER_SITE : assigned
  EQUIPMENT_CATEGORY ||--o{ EQUIPMENT : classifies
  EQUIPMENT ||--o{ HOUR_READING : measured_by
  EQUIPMENT ||--o{ WORK_ORDER : serviced_by
  EQUIPMENT ||--o{ ALLOCATION : reserved_by
  PROJECT ||--o{ REQUIREMENT : requests
  SITE ||--o{ REQUIREMENT : located_at
  REQUIREMENT ||--o{ ALLOCATION : fulfilled_by
  EQUIPMENT ||--o{ MOVEMENT : moved_through
  USER ||--o{ SESSION : owns
  USER ||--o{ AUDIT_EVENT : acts
  USER ||--o{ NOTIFICATION : receives
```

### Relationship and constraint examples

- `Project`→`Site`: one-to-many; `Site` has unique project/code and a unique `(id, projectId)` pair, enabling composite references that ensure site-project consistency.
- `User`↔`Project` and `User`↔`Site`: many-to-many junction models with composite primary keys.
- `Equipment`→`HourReading`/`WorkOrder`/`Movement`: one-to-many; delete restrictions protect history.
- `Requirement`→`Allocation`: requirement can be fulfilled by multiple allocation records over state; inspect schema relations for exact optionality.
- `HourReading` uniqueness on `(equipmentId, source, idempotencyKey)` prevents replay of a submitted source key.
- Indexes support equipment status/location and time/status history queries.

### Full model guide, field sampling and safe fictional rows

Precise fields live in `backend/prisma/schema.prisma`; do not reproduce secrets or real identifiers. All examples below are fictional, illustrative only.

| Model | Purpose / key relationships | Fictional example |
|---|---|---|
| User | Account, role/status, auth mode; ID PK/email unique | `manager@example.invalid`, PROJECT_MANAGER |
| ExternalIdentity | Issuer/subject mapped to User; issuer+subject unique | `issuer=corp.example`, `subject=demo-77` |
| Invitation | Token hash, scope JSON, expiry/accept/revoke | one pending invitation, hashed token only |
| UserProject | User-project access; composite PK | manager assigned to PRJ-DEMO |
| UserSite | User-site access; composite PK | supervisor assigned to SITE-A |
| UserPermissionGrant | Per-user permission override; composite key | grant `reports.read` |
| Project | Code/name/status/date | PRJ-DEMO, ACTIVE |
| Site | Project-scoped code/name/status | SITE-A under PRJ-DEMO |
| Equipment | Code, identity/specs, status/location, verified hours and maintenance baseline | EQ-EXC-001, EXCAVATOR, AVAILABLE |
| EquipmentCategory | Unique code/name/active | EARTHMOVING |
| MaintenanceSchedule | Effective date, interval/upcoming window, configuring user | 250 verified-hour interval |
| Session | Hashed session/CSRF IDs, idle and absolute expiry/revoke | synthetic test session hashes |
| HourReading | Source, submitted/previous/delta, project/site, actors, status, idempotency/correction link | 1,250.0 hours, SUBMITTED |
| WorkOrder | Type/reason/status, actor, schedule, hour threshold, verification and downtime | PREVENTIVE, OPEN |
| WorkOrderTask | Work order task description/state/finding | “Inspect hydraulic hoses”, PENDING |
| WorkOrderPart | Part name, quantity/unit linked to order | filter, 1 each |
| AuditEvent | Actor/action/resource, before/after, request ID, outcome | EQUIPMENT_UPDATED, SYSTEM/USER |
| AiSettings | Organization default and provider alias/limits/feature flags | disabled, no provider |
| AiInteraction | Task/status/source refs/normalized output/expiry; no transcript field | status `UNAVAILABLE` |
| Requirement | Project/site requester, quantity, specifications and status | 1 excavator, SUBMITTED |
| Allocation | Equipment/requirement/project/site, actors, status and date window | APPROVED |
| Movement | Requested/approved/dispatch/receive/cancel lifecycle and version | RECEIVED |
| Attachment | Private metadata, owner, resource, quarantine/scan/deletion lifecycle | quarantined PDF metadata |
| NotificationOutbox | Idempotency key, recipient, attempts/next attempt/processed | pending maintenance alert |
| Notification | Recipient-facing materialized in-app notice, unique outbox relation | maintenance due |
| MeterEvent | Reset/replacement event and actor | hour meter replaced |
| Breakdown | Equipment incident, reporter/severity/status and work-order link | HIGH severity hydraulic leak |
| ImportBatch | Importer/type/status and processing summary | equipment batch |
| ImportValidation | Expiring digest-bound validation preview | VALID CSV preview |
| ImportRow | Source row, status/errors and resulting reference | row 4 imported |
| ReportExportJob | Owner, query/format/status/expiry/output key | queued CSV report |

The schema also has 15 enums. Core visible values include `HumanRole`, account/project/site status, reading status/source, requirement status, priority, maintenance/work-order/task status, audit actor, meter event, repair status and severity; enumerate remaining enum declarations from the schema when a question calls for them.

## 8. Database concepts demonstrated

- **Normalization:** category, equipment, project/site, users and workflow records are stored as related entities rather than repeating all values in a single sheet. JSON is used for selected flexible specifications/configuration, not as a replacement for relational ownership.
- **Referential integrity:** foreign keys with `Restrict` preserve evidence; invalid project/site or missing asset references cannot be silently linked.
- **Transactions/ACID:** allocation state changes, audit and notification outbox events can be committed together. On an exception the database rolls back, avoiding half-applied state.
- **Concurrency:** use row locks/optimistic versions where the implementation does; the outbox worker claims rows using `FOR UPDATE SKIP LOCKED`. Allocation availability is time-range/business logic and should be explained with exact `allocations/routes.ts` behavior and contention tests, not assumed to be an exclusion constraint.
- **Migrations:** additive SQL is versioned under `backend/prisma/migrations`; apply only to the intended branch. Never run demos/tests against production.
- **Isolation and pooling:** distinct DATABASE_URL/DIRECT_URL and database branches separate dev/review/test/prod. Vercel instances need bounded pooled DB connections; exact pool config is environment-specific.
- **Recovery:** a hosted report mentions a development branch and six-hour PITR at that time. This is plan/environment evidence, not a universal guarantee or recovery drill.

## 9. Data population

Seed scripts include `backend/prisma/seed.ts`, `backend/scripts/seed-demo.mjs`, workflow and phase-9 data scripts. Seeded relational fixtures are persistent records and differ from in-memory UI mock arrays. The Dec 10 completion report says 10 synthetic-prefixed equipment names, 6 projects and 6 sites were cleaned to realistic fictional demo values; it reports workflow examples across requirement states and movement rows. Those are dated report claims, not current live counts. Use only isolated demo/test targets and synthetic data. Never include database URLs, credentials or personal records in the presentation.

## 10. Database walkthrough checklist

When asked to draw: show User—access junctions—Project—Site; Equipment→Reading→WorkOrder; Requirement→Allocation→Movement; transaction→outbox→notification. Explain a foreign key, uniqueness/idempotency key, transaction, index and scope check using one of those examples.
