# 07 — Presentation speaking guide

## Recommended 22-slide / 20-minute outline

| Section | Display | Say / keywords | Follow-up to prepare |
|---|---|---|---|
| 1. Introduction | Title, client/course | Astrak is a construction equipment operations platform. | What does the name mean? Do not invent acronym. |
| 2. Context | Construction site/equipment image | Equipment availability, location, serviceability | Which requirements are documented? |
| 3. Problem | Fragmented workflow sketch | Industry problem inference; label it accurately | Did client explicitly say this? |
| 4. Existing approach | Register/spreadsheet vs system table | Consistency, access, audit and reporting | Why not Excel? |
| 5. Objectives | Scope bullets | MVP, traceable lifecycle, maintenance | What is excluded? |
| 6. Proposed system | Module map | Equipment, demand, allocation, meter, service | Who uses each module? |
| 7. Stack | Stack table | React/Vite, Express/TS, PostgreSQL/Prisma | Why relational? |
| 8. Architecture | Mermaid overview | Browser→API→authorization→service→DB | Monolith or microservices? |
| 9. Data model | ER simplified | Project/site, equipment/reading/work order | Explain FK/transaction |
| 10. Roles | Six roles | Permissions plus scope | Why not frontend-only? |
| 11. Equipment | Live equipment page | Canonical asset register | What is equipment status? |
| 12. Requirement/allocation | Workflow page/diagram | Demand distinct from supply; availability | Concurrent requests? |
| 13. Movement | Movement lifecycle | Request, approval, dispatch, receipt | What is chain-of-custody? |
| 14. Operating hours | Reading UI | Submission then verification | Why separate verifier? |
| 15. Maintenance | Formula visual | B+I threshold; verified readings | What if baseline absent? |
| 16. Notifications | Outbox diagram | Atomic intent, retry, recipient recheck | What if delivery fails? |
| 17. Security | Control table | Session, RBAC, scope, CSRF, Argon2id | JWT? CSRF? |
| 18. AI | Conditional diagram | Read-only, bounded, currently disabled | Is predictive maintenance live? |
| 19. Testing | Dated report excerpt | 531 local backend tests, bounded scope | Does that mean prod-ready? |
| 20. Deployment | Vercel/Neon diagram | Review deployment evidence, serverless constraints | Worker/files? |
| 21. Limits/future | Two-column table | State limits honestly and future options | What would you do next? |
| 22. Conclusion | One-sentence value | Traceability across asset lifecycle | Real-world benefit? |

## Version A — five-minute script

“Good morning. Our project is Astrak, an equipment operations and maintenance management system designed for construction project environments, in the context of Cemindia Projects Limited and our BCS586 Entrepreneurship Project.

Construction work depends on equipment being available at the right site and in an appropriate working condition. Tracking a machine involves more than a stock entry: teams need to know its project and site, whether it is requested or allocated, when it moves, how many verified operating hours it has accumulated, and whether service is due. Astrak brings these related records and workflows into one role-aware application. We describe fragmented records as a common industry challenge; we do not claim a measured client savings figure.

The application covers equipment and categories, projects and sites, equipment requirements, allocations, movements, operating-hour readings, preventive and corrective work orders, notifications, reports and administration. Six roles are represented: Administrator, Project Director, Project Manager, Site Supervisor, Maintenance Engineer and Management. Their access is based on permissions and assigned project/site scope.

The browser is built with React and Vite. It calls an Express API written in TypeScript, which validates requests and uses Prisma to work with PostgreSQL. A relational database suits this domain because equipment, projects, sites, allocations, readings and work orders depend on consistent references. For security we use Argon2id password hashing, server-side sessions, CSRF protection for mutations, permission checks, scope checks, rate limiting and audit events.

One key workflow is preventive maintenance. The system uses verified hours, a service baseline and a maintenance interval, defaulting to 250 hours. If evidence is missing, it can show an unknown value rather than pretending the machine has zero usage. Notifications are recorded through an outbox so business events can be delivered and retried safely.

The repository's latest local backend acceptance report records 531 passing tests across 53 files, plus Prisma and build checks. That is evidence for the tested local MVP, not a production certification. Live AI provider setup and persistent hosted attachment storage are still external dependencies, and production worker, recovery and monitoring arrangements need verification. Astrak demonstrates how asset data and operational workflows can be connected while preserving accountability. Thank you.”

## Version B — ten-minute script

Use the five-minute script, then add:

“Our architecture is a modular monolith. The React UI is the presentation layer; a versioned REST API is the boundary; Express middleware handles request IDs, security headers, cookies, CORS, rate limiting and common errors. Route middleware resolves the session, checks permission and validates CSRF for state changes. Zod validates request shapes at runtime. Domain services apply lifecycle rules, and Prisma handles database access. PostgreSQL transactions keep related changes together.

The database models include User, Project, Site, Equipment, Requirement, Allocation, Movement, HourReading, WorkOrder, NotificationOutbox and AuditEvent among 31 current models. UserProject and UserSite junction models support assignments. Foreign keys prevent orphaned operational records. A unique idempotency key prevents some duplicate submissions. For concurrency-sensitive jobs, the code uses row locking; the notification worker claims rows with `FOR UPDATE SKIP LOCKED`.

A requirement captures demand; an allocation associates an equipment resource with that demand; a movement records physical transfer. These are separate concepts because a request, a reservation and a movement are not the same event. Operating-hour readings also separate submission from verification. Verified readings drive the maintenance formula: threshold equals last service hours plus interval. Current verified hours are compared to that threshold; a configurable upcoming window determines the warning state.

Security is server-side. A random session token is placed in an HttpOnly cookie, while only its hash is stored. Middleware checks revocation, active account and expiry. Effective permissions combine role defaults and grants, then project/site scope limits resource access. Browser permissions only hide or reveal UI; the API remains authoritative.

The notification outbox addresses a common transaction problem: a workflow could be saved while an attempted notification is lost. Astrak records notification intent with the business change, then a worker claims it, rechecks eligibility and materializes an in-app notification with bounded retries.

For deployment, the local backend listens as a normal Node server. The Vercel API entry exports an Express application without opening a listener. That serverless model cannot safely host a persistent worker or local durable file store. A separate worker/scheduler and persistent storage are required. The AI layer is similarly conditional: it offers bounded read-only tools, but no live provider is configured. Our most important engineering lesson is to make these limits explicit rather than implying that a diagram means a deployed feature.”

## Version C — twenty-minute detailed script

Use Version B with the following expansions in the corresponding slides:

**Requirements and methodology:** “We followed an iterative, incremental approach visible in implementation phases and dated reports. The repository does not establish formal Scrum ceremonies, so we do not claim them. Work moved from requirements/architecture to database and backend foundations, security, operations, integrations, testing, deployment fixes, and UI refinement.”

**Demo workflow:** “A project manager captures need at a site. The API checks the actor and project/site assignment, validates the requirement, and saves it. Authorized users review supply and availability. A selected asset is allocated under lifecycle and conflict rules. Dispatch and receipt are represented as movement events. This gives us a traceable story from demand through physical placement.”

**Database:** “The schema has 31 models and 15 enums. It uses foreign keys, unique constraints and indexes. A site references its project, and composite relationships keep a site from being attached to a different project in readings/work orders. Junction tables assign users to projects and sites. Transactions preserve multi-record changes. Migrations are versioned and must be applied to the intended isolated database.”

**Testing:** “The 531-test report is specifically for the guarded local PostgreSQL 19 regression target and 14 migration checksums at that time. The current repository has 15 migration directories, and the report does not establish that the fifteenth was included. The frontend report is older and only has two focused tests plus a build. We treat test evidence by date and scope.”

**Challenges:** “The deployment path exposed differences between a normal Express listener and serverless function execution, including module format and bundling. Another issue was that in-memory rate-limit state is not shared across function instances. Attachment metadata and listing could be implemented, but persistent object storage and scanning need configuration. Analytics needed a useful default date interval. The AI route needed to report provider availability honestly.”

**Limits and future:** “We do not claim quantified savings, client production adoption or production readiness. Future work could include IoT meter ingestion, GPS, offline mobile use, corporate SSO, ERP integration, scanned object storage, predictive maintenance, shared distributed rate limiting, monitoring and tested recovery procedures.”

**Conclusion:** “Astrak's contribution is a connected and permission-aware operational model for equipment through request, assignment, movement, usage and service. Our next step is to validate hosted dependencies and operational policy, then conduct a supervised pilot before any production claim.”

## Speaker handoffs

- Business→architecture: “We have described the operational problem; now we’ll show how the system is organized to address it.”
- Architecture→workflow: “With the layers clear, let’s trace one asset through the actual business process.”
- Workflow→security: “Because those actions affect operational assets, we enforce access on the server using roles and project/site scope.”
- Security→deployment: “The code has local verification evidence; the final section explains what is deployed and what still needs operational setup.”
