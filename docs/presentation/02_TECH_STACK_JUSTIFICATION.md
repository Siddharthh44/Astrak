# 02 — Technology stack justification

## Verified stack at a glance

Versions below come from the checked-in package manifests unless described as runtime/platform evidence. A manifest range is not proof of the exact installed runtime.

| Technology | Category / version | Astrak use | Why suitable / benefit | Limitation and alternatives |
|---|---|---|---|---|
| React / React DOM | UI; 18.3.1 | Component UI and pages | Reusable interactive operational views | State discipline needed; Angular/Vue alternatives |
| React Router | UI routing; 6.28.0 | Protected page navigation | Nested browser routes | Client routing needs server fallback configuration |
| TanStack Query | Data fetching; ^5.62.7 | Queries, mutation cache and polling | Server state caching/invalidation | Not a replacement for all local UI state |
| TypeScript | Backend compiler; ^5.9.3 | Express/API/database code | Static checks and explicit contracts | Types do not validate untrusted runtime input; Zod does |
| JavaScript/JSX | Frontend source | `frontend/src/main.jsx`, pages, API clients | Directly supported by Vite/React | Less compile-time checking than TS; frontend currently predominantly JS |
| Vite | Frontend build; ^6.0.3 | Dev server/build | Fast dev feedback and production bundling | Hosted path/proxy setup still matters |
| Tailwind CSS | Claimed project stack, but absent from frontend manifest | Styling may use CSS classes; verify current CSS/config before claiming Tailwind | Utility composition can support consistent responsive UI | Do not claim dependency until actual config/package evidence confirms it; alternatives: CSS Modules, Bootstrap |
| Recharts | Charts; ^2.15.0 | Analytics/dashboard charts | React-native chart components | Bundle and rendering costs; Chart.js/ECharts alternatives |
| Node.js | Runtime, exact version not pinned in supplied evidence | Backend execution, scripts/workers | Async I/O and shared JS/TS ecosystem | Event-loop work must remain bounded; JVM/Python alternatives |
| Express | API; ^5.3.0 | REST routing/middleware | Lightweight composable HTTP layer | Security/validation/architecture must be assembled by team; NestJS/Fastify alternatives |
| PostgreSQL | DB engine; schema provider is `postgresql`; local acceptance reports PostgreSQL 19 | Operational relational data | Constraints, transactions, indexes, row locks | Requires connection and migration operations; MySQL/SQL Server alternatives |
| Prisma Client / CLI | ORM/migrations; 6.12.0 | Typed database access | Schema-driven client and migrations | Generated abstraction can hide SQL costs; raw SQL/Drizzle/TypeORM alternatives |
| Neon | Hosted PostgreSQL platform in deployment reports | Hosted/review DB and branch separation | Managed Postgres and isolated branches | Exact plan/retention varies; do not generalize plan capabilities |
| Vercel | Hosting/deploy config | Frontend and Node API function | Git-driven preview/review deployment | Long-lived workers/local disk do not fit function lifecycle |
| Git/GitHub | VCS/remote | History, collaboration, recovery tag and deployment integration | Reviewable change history and rollback points | Requires commit discipline; not a backup strategy alone |
| Zod | Validation; backend ^4.6.5, frontend ^3.24.1 | Runtime request parsing and some UI schemas | Rejects invalid input at runtime | Duplicate schema ecosystems/versions need care |
| Axios | HTTP; ^1.7.9 | Frontend API client | Cookie credentials, interceptors, CSRF token | Must handle retry/error policy carefully |
| React Hook Form | Form state; ^7.54.1 | Form handling where used | Reduces boilerplate for complex forms | Verify page adoption before universal claim |
| Helmet / CORS / cookie-parser | API security middleware; versions in package.json | Headers, origin policy, cookie parsing | Standard middleware controls | Correct configuration remains application responsibility |
| Argon2 | Password hashing; ^0.44.0 | Password storage/verification | Memory-hard modern password hash interface | Runtime native package/build requirements |
| Pino / pino-http | Logging; ^9.14.0 / ^10.5.0 | Structured API logs | Queryable structured output | Redaction/retention and deployment sink must be configured |
| Vitest / Supertest | Tests; 5.0.3 / ^7.3.1 | Backend unit/HTTP/Postgres test suites | Fast TS-compatible testing and API exercise | Passing tests do not prove all operational conditions |
| CSV Parse / fflate / PDFKit | Import/export utilities | CSV import; XLSX/PDF report paths (verify format implementation) | Practical file handling | Resource budgets and scanning are essential |
| date-fns / jsPDF / xlsx / lucide-react / react-hot-toast | Frontend utilities | Dates, client-side document/export utilities, icons, notices | Reusable focused packages | Avoid assuming every dependency is used in all pages |

## Selection answers

### React and TypeScript

**Simple:** React builds the screen from reusable pieces; TypeScript catches many shape and call mistakes before runtime.

**Technical:** React's component tree renders role-aware routes and operational views. TypeScript is used by backend code and Prisma types. The frontend currently uses JS/JSX (`frontend/src/main.jsx`, `frontend/src/App.jsx` and `.jsx` pages); it is incorrect to say the whole product is TypeScript. Runtime request data is validated with Zod because compile-time types disappear at runtime.

**Why/alternatives:** React fits a dashboard with repeated tables, forms, status elements and charts. Angular offers a more opinionated integrated framework; Vue is another component framework. The repo does not document the historical decision rationale, so this is an engineering justification, not a claimed team quote.

**Panel answer:** “React gave us reusable dashboard and workflow components, while TypeScript is strongest on the backend where route and database contracts benefit from static checking. The browser UI is still JavaScript/JSX, which is a known consistency opportunity.”

### Vite and styling

Vite provides local development serving, HMR and a production build. `frontend/package.json` specifies Vite 6 and `vite.config.js` exists. The project includes CSS in `frontend/src/index.css`; check package/config before saying Tailwind is installed—the manifest supplied has no Tailwind dependency. Tailwind is useful for responsive utility styling; Bootstrap supplies ready-made components; conventional CSS offers explicit stylesheets. Do not overstate the installed approach.

### Recharts

Recharts turns structured API/query data into React chart components. Charts help reveal maintenance status and utilization patterns, but a chart is only as valid as its underlying evidence. Idle duration may be intentionally null when movement/schedule intervals do not prove it. Alternatives include Chart.js and ECharts.

### Node.js and Express

Node runs JavaScript outside the browser, and its asynchronous I/O suits HTTP/database workloads. Express 5 supplies routes and middleware. Astrak composes authentication, permission checks, CSRF, validation, rate limits, business routers and a common error handler. Compared with Spring Boot or Django, Express is less prescriptive and lightweight, but the team must build more conventions, validation and operations deliberately. Fastify/NestJS are alternatives.

### PostgreSQL, Neon and Prisma

Astrak data is naturally relational: project→site, equipment→readings/work orders, user↔project/site through junction records, and requirements→allocations. PostgreSQL foreign keys and transactions preserve relationships; row locks and `SKIP LOCKED` support contention-safe workers. MongoDB can model relational links but would require more application-level integrity for this domain; MySQL is a viable relational alternative. Neon provides hosted PostgreSQL and branch isolation in the documented deployment. Plan features must be checked against actual configuration. Prisma schema and generated client improve type-aware access, with `$transaction` for atomic mutations; raw SQL is used for selected locking patterns. Alternatives include SQL directly, Sequelize, TypeORM and Drizzle.

**Panel answer:** “We chose a relational database because allocations, assets, projects and maintenance records depend on consistent references and atomic state changes. Prisma gives typed access, while PostgreSQL remains the system of record.”

### Vercel

Vercel config files and reports show a frontend plus serverless Node API entry point (`backend/api/index.ts`). The handler exports the Express app and does not call `listen`. Vercel functions are not a durable worker host: a separate worker/scheduler arrangement and shared rate-limit infrastructure are needed. Local quarantine storage is not suitable as persistent cross-invocation file storage. Render, Railway or AWS can host long-running processes; these are alternatives, not documented historical decisions.

### Git/GitHub

Git commits record changes, tags such as `astrak-working-deployment-baseline` record a recovery point, and remotes support collaboration/preview builds. A Git tag is useful recovery metadata but is not a substitute for database backup. The December history shows CommonJS bundle and rate-limit fixes. GitHub deployment behavior depends on repository/provider settings.

### AI components

The orchestrator is a backend boundary, not a model baked into the frontend. It uses bounded task-specific tools backed by existing scoped services, strict output validation and interaction audit. No provider adapter/credential is configured and `AI_ENABLED` defaults false. Do not say AI prediction or live chat works. Enabling requires an approved provider, key handling, data-processing/retention decisions, configuration and hosted rate/concurrency safeguards.

## Memorize this matrix

| Technology | Short reason | Alternative |
|---|---|---|
| React | Reusable dynamic dashboard UI | Vue / Angular |
| TypeScript | Backend type checking | JavaScript |
| Vite | Fast dev/build workflow | Webpack |
| Express | Composable REST middleware | Fastify / NestJS |
| PostgreSQL | Relational integrity and transactions | MySQL |
| Prisma | Typed schema/client and migration flow | SQL / Drizzle |
| Neon | Managed hosted PostgreSQL/branching | Managed RDS |
| Vercel | Git-based preview hosting and Node functions | Render / Railway |
| Recharts | React-integrated operational charts | Chart.js |
| Zod | Runtime input validation | Joi |
| Argon2 | Memory-hard password hashing | scrypt |
| Git | Reviewable history and recovery points | Other VCS |
