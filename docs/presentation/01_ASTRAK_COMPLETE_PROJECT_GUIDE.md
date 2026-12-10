# 01 — Astrak complete project guide

## 1. What Astrak is

Astrak is a web application for construction-fleet operations: it brings equipment inventory, project/site context, requirements, allocation, movement, verified operating-hour readings, maintenance work orders, notifications, imports and reports into one role- and scope-aware system. It is a specialized operational asset platform rather than a simple stock-counting tool: equipment is a working resource with a location, assignment, safety/maintenance state, hour-meter history and lifecycle.

**Client and academic context:** Cemindia Projects Limited; Entrepreneurship Project, BCS586, VTU 2022 Scheme, fifth-semester CSE, as supplied in the project request and supporting specification. The repository contains approved project specification files, but do not attribute a specific undocumented pain-point quote to the client.

**Intended users:** Administrator, Project Director, Project Manager, Site Supervisor, Maintenance Engineer and Management. Permissions and assigned project/site scope govern actions; role names alone do not tell the whole access story.

**Business aims:** central visibility, controlled allocation and movement, accountability for hour readings, planned maintenance, and decision support. These are design objectives, not measured savings claims.

## 2. Introductions to memorize

### 30 seconds

“Astrak is an equipment operations and maintenance platform designed around construction projects and sites. It connects the equipment register with requirements, allocations, movements, verified hour-meter readings, maintenance work orders and operational reporting. The goal is to help authorized teams see where equipment is, how it is being used, and what needs attention, while keeping a traceable record of important actions. It is a functional MVP with clear external-service and production-readiness limits.”

### One minute

“Construction projects depend on equipment being available at the right site and in a safe working condition. When equipment details, requests, movements and maintenance records are separated, managers have to reconcile information before acting. Astrak provides one role-aware web application for those connected workflows. A project manager can record a requirement; authorized users can review allocation and movement; site staff submit meter readings; maintenance staff verify them and manage work orders. Verified hours drive a 250-hour preventive-maintenance cycle by default. The frontend is React and Vite, the API is Express and TypeScript, and relational data is handled through Prisma and PostgreSQL. Security uses server-side sessions, permissions, project/site scope, CSRF checks and audit events. The current repository reports local MVP acceptance, while AI provider setup, persistent hosted attachment storage and several production operations remain dependencies.”

### Three minutes

“Astrak is an equipment deployment, utilization and maintenance management system for construction operations. Its problem space is broader than asking whether an item is in stock. A machine can be available, requested, allocated, moved between sites, accumulating operating hours, approaching service, under repair or awaiting release. Those events need to remain connected to project and site context.

The application provides equipment and category records, project and site management, requirement and allocation workflows, movement history, operating-hour submissions and verification, maintenance schedules and work orders, breakdown/repair tracking, notifications, attachments, imports, reports and analytics. The main users include administrators and project, site, maintenance and management roles. Server-side authorization combines a permission set with assigned project/site access.

Architecturally, a React/Vite browser application calls a versioned Express REST API. The API validates requests, resolves the session and effective permissions, checks resource scope, applies business rules, and uses Prisma to persist relational records in PostgreSQL. Transactions protect multi-record actions. Notifications use a transactional outbox so the business event and delivery request are recorded together, then processed separately. The optional AI layer is read-only, tool-limited and grounded in authorized data; it remains disabled until an approved provider is configured.

The technology choices support a typed API and relational domain: TypeScript, Express, Prisma, PostgreSQL, and a Vite-hosted React UI. The repo includes migrations, OpenAPI, security controls, seeded fictional demo data, backend integration evidence and deployment configuration. The latest local backend acceptance report records 531 passing tests across 53 files plus build and migration checks. A report also records a Vercel review deployment checkpoint, but that does not establish current service health or production readiness. The application still has limits such as no configured live AI provider and no approved persistent attachment storage for the hosted serverless environment. We present it as a functional MVP and explain those boundaries honestly.”

## 3. Problem, evidence and scope

### Documented versus inferred

The repository's specification and traceability artifacts establish the domain and intended workflows. The exact client problem wording should be quoted only from those files after reviewing the relevant passage. Fragmented registers, spreadsheet reconciliation, allocation conflicts, idle assets and poor visibility are plausible industry problems inferred from Astrak's feature design; unless a client requirement explicitly states them, call them **motivating industry problems**, not client quotations or measured client findings.

### Existing approaches and proposed system

| Dimension | Registers/spreadsheets/disconnected records | Astrak design response | Verified caveat |
|---|---|---|---|
| Equipment visibility | Depends on update discipline and file circulation | Searchable equipment and scoped dashboards | No claim of replacing a production system |
| Consistency | Duplicate copies can diverge | PostgreSQL relations, constraints and transactions | Data quality still depends on accurate inputs |
| Allocation | Manual cross-checking can miss conflicts | Requirement/allocation state machine and availability checks | See allocation concurrency implementation/tests |
| Maintenance | Separate hour logs and service notes | Verified readings, schedules, work orders and alerts | Only verified readings drive the maintenance calculation |
| Access | File-level sharing | Server-side role permissions and project/site scope | Hosted identity/SSO not established |
| Auditability | Changes may lack a durable trail | Audit events on important actions | Retention policy requires organizational approval |
| Reporting | Manual aggregation | Scoped reports and exports | Operational evidence may be insufficient for utilization/idle values |
| Scale | Manual coordination degrades with assets/sites | API/database architecture | Production load benchmarks not supplied |
| Notifications | Human reminders | Outbox-backed in-app notifications | External email/SMS not configured |
| Decision support | Manual review | KPIs, analytics and optional bounded AI | AI provider disabled; no predictive ML claim |

### Objectives and scope

Primary objective: make core equipment operations traceable across inventory, project/site placement, allocation, utilization evidence and preventive maintenance. Secondary objectives: enforce least privilege, preserve audit history, provide reporting, and establish an extensible architecture.

MVP scope is defined by actual routes, source and accepted tests—not every operation in the broader OpenAPI document. The current implementation includes equipment/category, projects/sites, requirements, allocations, movements, readings, maintenance/work orders, breakdowns/repairs, notifications/outbox, attachments metadata, imports, reports/exports, analytics, administration and AI orchestration. Exact UI coverage and hosted functionality vary by module; see document 11.

**Academic demo vs functional MVP vs production:** the academic demo explains flows with synthetic records; a functional MVP has persisted, validated workflows with tested backend behavior; production operation additionally needs approved identity, persistent file storage/scanning, worker topology, alerting, recovery, performance/security review and operational policies. Passing local acceptance does not equal production certification.

## 4. Development journey and methodology

Repository history shows a large gap between the October collaboration checkpoint and the December 2026 intensive implementation/review work. Current top history includes `40e499d` (2026-10-12 team setup), `3488d3b` (2026-12-10 MVP integration/deployment prep), `2295e91` (review merge), `3660444` (isolated review data/rate limits), a sequence of Vercel CommonJS/bundling fixes, `1a1fb41` (rate-limit changes), and `ccf856e` (demo seed, attachments listing, analytics auto-load). This is a snapshot, not a complete phase-by-phase reconstruction; `git log --all` and dated reports provide more detail.

Evidence-backed phases from `docs/implementation/` and `docs/deployment/`:

| Phase | Outcome/evidence | Important limitation |
|---|---|---|
| Requirements and plan | `docs/Project_Specification.docx`, traceability and implementation plans | Do not infer formal Scrum ceremonies |
| Backend phases 1–4 | Foundation, auth/security, operations and hour/maintenance work flows; phase reports and tests | Scope evolved through acceptance findings |
| Phase 5–6 | Lifecycle/admin controls, authorization, audit and event atomicity test files | Verify each route before claiming a UI flow |
| Phase 7B | PostgreSQL integrity/contention/rehearsal evidence | Historical counts are superseded by final acceptance |
| Phase 8 | AI orchestration implementation | Provider is disabled/unconfigured |
| Phase 9/9C | Reports, exports, imports, movement, categories, attachments, analytics and local acceptance | Does not certify hosted production infrastructure |
| Frontend Phase 10.1 | API integration report; focused tests/build recorded | report says acceptance depended on demo auth/browser; later changes may supersede some UI status |
| Vercel review prep | baseline tag, CommonJS bundle entry point, shared rate-limit caveat handling and review-data prep | hosted reports and current source must be reconciled; remote state can change |
| Dec 10 completion checkpoint | seed cleanup, attachments listing, analytics auto-load, AI blocker recorded | persistent attachment object store and provider setup remain external |

Methodology is evidence of iterative/incremental engineering: requirements and API contracts, small implementation phases, migrations, tests, review/audit, corrections, recovery tags, deployment troubleshooting and UI refinement. There is no evidence here sufficient to claim formal Scrum, fixed-length sprints or named ceremonies.

## 5. Technology, architecture, security and feature study

See [02 technology](02_TECH_STACK_JUSTIFICATION.md), [03 architecture/database](03_ARCHITECTURE_AND_DATABASE.md), [04 feature guide](04_FEATURE_IMPLEMENTATION_GUIDE.md), and [05 security](05_SECURITY_AND_CYBERSECURITY.md). Key technologies are React 18, React Router 6, TanStack Query 5, Vite 6, Tailwind CSS (verify actual setup; not listed as a package dependency), Recharts 2, Node.js (runtime version not pinned in supplied evidence), Express 5, TypeScript 5.9, Prisma 6.12, PostgreSQL (acceptance target reports PostgreSQL 19), Neon (documented hosted environment), Vercel, Git/GitHub, Vitest 5, Zod 4 backend/3 frontend, Axios, React Hook Form, Helmet, Argon2, Pino.

## 6. Testing and deployment snapshot

Latest `BACKEND_FINAL_ACCEPTANCE.md`: guarded PostgreSQL regression 531 passed / 0 failed / 0 skipped across 53 files; Prisma validation/client generation and backend build passed; all 14 then-current migration checksums matched the named local regression DB. Repository now contains 15 migration directories, indicating a newer migration directory after that report; do not silently claim that the 14-checksum evidence covered all 15. The report labels acceptance as local MVP only. Separate frontend Phase 10.1 report records 2 tests and build pass with a large-bundle advisory; later current UI edits are uncommitted and not included in those measurements.

Deployment reports document a Vercel review URL, isolated development branch, bundle-to-CommonJS workarounds, and hosted readiness guards. Treat those as historical evidence. `backend/api/index.ts` exports an app without opening a listener and fails closed unless hosted infrastructure is suitable; serverless instances require the notification worker disabled. Hosted attachments need durable object storage. AI requires explicit approved provider setup. No credentials belong in this guide.

## 7. Known limitations and lessons

- AI architecture exists, but no production provider adapter/credentials are enabled.
- Attachments have metadata/quarantine controls; hosted durable storage and approved scanning are external dependencies.
- Password recovery is intentionally unavailable pending an approved recovery/delivery policy.
- Notification settings are deferred; mandatory server-side notifications exist.
- Utilization/idle values can be null with reasons when supporting evidence is insufficient.
- Hosted worker deployment, shared rate limiting, corporate SSO, backup/PITR/recovery, production observability and current remote health require separate verification.
- Do not call Astrak production-ready or claim quantified cost/time savings without evidence.

Lessons include designing relational models around real workflows; enforcing authorization at the API and resource level; using transactions/outbox for consistency; representing unknown values rather than inventing metrics; protecting operational data; testing actual PostgreSQL concurrency; and treating cloud deployment constraints as architectural inputs.

## 8. Entrepreneurship perspective

The value proposition is a single operational record and controlled workflow for equipment across projects/sites. Potential buyers/stakeholders could include construction contractors, fleet managers, project directors, site supervisors and maintenance teams; this is a target-market hypothesis, not market research. Potential benefit areas include reduced reconciliation, clearer accountability and better maintenance visibility; measured savings, client feedback, revenue and commitments are not established in this evidence set. Adoption depends on data migration, connectivity at sites, training, integrations, security review and service costs.

## 9. Future scope

Potential extensions (not current claims): IoT/GPS/hour-meter ingestion; offline-first mobile operations; corporate SSO/MFA; ERP/procurement integration; approved email/SMS delivery; persistent scanned file storage; predictive maintenance; warehouse/BI; distributed workers and observability; explicit disaster recovery exercises. The existing API, scoped data model, audit trail and provider boundary offer extension points, but each requires design and operational approval.

## 10. Presentation team division

- Speaker 1: business context, problem, objectives. Transition: “Now that the operational problem is clear, I’ll hand over to explain how the application is structured.”
- Speaker 2: frontend, API and architecture. Transition: “The API and database preserve the workflow; next we will trace the equipment lifecycle.”
- Speaker 3: requirements/allocation/movement and maintenance. Transition: “Those actions are controlled by role and site scope, which leads to our security design.”
- Speaker 4: database, security and testing. Transition: “Finally, we’ll cover deployment evidence, present limits and future work.”
- Speaker 5 (optional): deployment, AI, limitations and conclusion.

Use names only after team members confirm their actual contributions. Each member should add a short, truthful personal contribution statement.

## 11. Study path

Memorize the 30-second pitch, six roles, architecture diagram, a requirement-to-maintenance story, security controls, exact acceptance boundary, and three limitations. Then rehearse the script and demo guide. Related documents are linked from [README](README.md).
