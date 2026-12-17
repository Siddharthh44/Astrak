<div align="center">
  <img src="docs/assets/astrak-logo.svg" width="220" alt="Astrak logo">
  <h1>ASTRAK</h1>
  <p><strong>Equipment Deployment, Utilization &amp; Maintenance Management System</strong></p>
  <p>Plan equipment deployments, track verified operating hours, and coordinate maintenance across construction projects and sites.</p>
  <p>
    <img alt="React" src="https://img.shields.io/badge/React-20232A?style=flat-square&amp;logo=react&amp;logoColor=61DAFB">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white">
    <img alt="Vite" src="https://img.shields.io/badge/Vite-5D43CF?style=flat-square&amp;logo=vite&amp;logoColor=white">
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-2D6334?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white">
    <img alt="Express" src="https://img.shields.io/badge/Express-292929?style=flat-square&amp;logo=express&amp;logoColor=white">
    <br>
    <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&amp;logo=postgresql&amp;logoColor=white">
    <img alt="Prisma" src="https://img.shields.io/badge/Prisma-2D3748?style=flat-square&amp;logo=prisma&amp;logoColor=white">
    <img alt="Neon" src="https://img.shields.io/badge/Neon-12594C?style=flat-square&amp;logo=neon&amp;logoColor=white">
    <img alt="Groq" src="https://img.shields.io/badge/Groq-B53A22?style=flat-square">
    <img alt="Vercel" src="https://img.shields.io/badge/Vercel-24292F?style=flat-square&amp;logo=vercel&amp;logoColor=white">
  </p>
  <p><a href="https://astrak-review.vercel.app"><strong>Open the live review application</strong></a></p>
  <p>
    <a href="#overview">Overview</a> ·
    <a href="#product-gallery">Product gallery</a> ·
    <a href="#features">Features</a> ·
    <a href="#system-architecture">Architecture</a> ·
    <a href="#security-and-access">Security</a> ·
    <a href="#ai-operations-assistant">AI assistant</a> ·
    <a href="#local-installation">Local setup</a>
  </p>
</div>

<a href="docs/assets/screenshots/dashboard.webp"><img src="docs/assets/screenshots/dashboard.webp" width="100%" alt="Astrak administrator dashboard showing fleet availability, deployment, and preventive maintenance indicators"></a>

## Overview

Construction teams have to match equipment demand to fleet availability across changing work fronts. When requirements, yard transfers, meter readings, and service records sit in separate files, teams can reserve the same asset twice, lose track of its location, or schedule work for equipment that is due for service.

Astrak brings those decisions into one system. Project directors and managers can review demand and coordinate deployments. Site supervisors can record arrivals, meter readings, and breakdowns. Maintenance engineers can verify readings and plan service. Fleet administrators manage equipment and access, and management can review utilization and maintenance indicators. The resulting records connect a site's original request to the asset assignment, movement, operating hours, and maintenance history.

The review application uses fictional demonstration projects, sites, assets, users, and activity records. [Demonstration scenario guide](docs/database/DEMO_SCENARIO_GUIDE.md)

## Product gallery

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/equipment.webp"><img src="docs/assets/screenshots/equipment.webp" width="100%" alt="Equipment master"></a><br>
      <strong>Equipment master</strong><br>
      Search the fleet by project, category, and operational status, and see service alerts alongside each asset.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/equipment-details.webp"><img src="docs/assets/screenshots/equipment-details.webp" width="100%" alt="Equipment details"></a><br>
      <strong>Equipment details</strong><br>
      Open an asset record to review its state, availability, and related timeline.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/allocations.webp"><img src="docs/assets/screenshots/allocations.webp" width="100%" alt="Allocation management"></a><br>
      <strong>Allocation management</strong><br>
      Follow approved assignments through dispatch, deployment, and release.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/utilization.webp"><img src="docs/assets/screenshots/utilization.webp" width="100%" alt="Utilization analytics"></a><br>
      <strong>Utilization analytics</strong><br>
      Compare equipment allocated by project, demand versus confirmed supply, and verified hours across reporting filters.
    </td>
  </tr>
</table>

<details>
<summary>Sign-in, projects, site operations, maintenance, and administration</summary>

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/login.webp"><img src="docs/assets/screenshots/login.webp" width="100%" alt="Sign-in"></a><br>
      <strong>Sign-in</strong><br>
      Open the Astrak sign-in page for a role-scoped session.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/projects.webp"><img src="docs/assets/screenshots/projects.webp" width="100%" alt="Projects"></a><br>
      <strong>Projects</strong><br>
      Review infrastructure packages and their linked operational registers.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/projects-sites.webp"><img src="docs/assets/screenshots/projects-sites.webp" width="100%" alt="Sites and yards"></a><br>
      <strong>Sites and yards</strong><br>
      See site and yard records alongside their parent projects and locations.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/requirements.webp"><img src="docs/assets/screenshots/requirements.webp" width="100%" alt="Equipment requirements"></a><br>
      <strong>Equipment requirements</strong><br>
      Review site demand, quantities, priority, and fulfilment status.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/movements.webp"><img src="docs/assets/screenshots/movements.webp" width="100%" alt="Movement logs"></a><br>
      <strong>Movement logs</strong><br>
      Trace equipment transfers between yards and project sites, with receipt status.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/operating-hours.webp"><img src="docs/assets/screenshots/operating-hours.webp" width="100%" alt="Operating-hour readings"></a><br>
      <strong>Operating-hour readings</strong><br>
      Inspect meter submissions, verified readings, and adjustment history.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/maintenance.webp"><img src="docs/assets/screenshots/maintenance.webp" width="100%" alt="Preventive maintenance"></a><br>
      <strong>Preventive maintenance</strong><br>
      Review verified hours against upcoming, due, and overdue service thresholds.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/work-orders.webp"><img src="docs/assets/screenshots/work-orders.webp" width="100%" alt="Maintenance work orders"></a><br>
      <strong>Maintenance work orders</strong><br>
      Track preventive tasks and repair work through their recorded states.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/notifications.webp"><img src="docs/assets/screenshots/notifications.webp" width="100%" alt="Notification centre"></a><br>
      <strong>Notification centre</strong><br>
      Review maintenance and workflow alerts with read-state and category filters.
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/user-management.webp"><img src="docs/assets/screenshots/user-management.webp" width="100%" alt="User management"></a><br>
      <strong>User management</strong><br>
      Inspect role assignments and account status. Names and email addresses are masked.
    </td>
  </tr>
</table>

</details>

[See the AI Operations Assistant](#ai-operations-assistant). Select any screenshot to open it at full resolution.

## Features

| Area | Implemented workflows |
| --- | --- |
| **Fleet, projects, and sites** | Maintain a categorized equipment register with asset details, current location, availability and lifecycle status. Organize work under projects, sites, and yards. |
| **Requirements and allocations** | Submit and review site demand. Request, approve, schedule, dispatch, deploy, and release allocations. Availability and safety checks apply during scheduling and deployment. |
| **Equipment movements** | Track requests, dispatch, and receipt between locations. Allocation dispatch creates a linked movement, and deployment records its receipt. |
| **Operating hours and utilization** | Submit equipment meter readings, route them to a different authorized reviewer, and correct verified entries through a documented workflow. Use verified data in utilization reports and maintenance calculations. |
| **Preventive maintenance** | Resolve effective-dated schedules against verified meter hours and the service baseline. The demonstration fleet uses a 250-hour cycle and a 50-hour upcoming window. |
| **Work orders, breakdowns, and repairs** | Record breakdowns and safety holds, assign maintenance tasks, submit completion, and obtain independent verification. Authorized staff can record return to service when the repair workflow permits it. |
| **Notifications** | Show eligible users maintenance alerts and workflow events in an in-app notification centre. A transactional outbox supports retries and deduplication. |
| **Reporting and attachments** | Preview operational reports and queue CSV, XLSX, or PDF exports for authorized download. Supported attachments enter quarantine and require configured storage and scanning before clean files can be downloaded. |
| **AI-assisted decisions** | Ask scoped operational questions and review recommendations with source records. Provider availability and access depend on deployment configuration and user permissions. |
| **User administration and audit** | Manage accounts, invitations, roles, scope assignments, and permission overrides. Inspect audit history for recorded actions and outcomes. |

The utilization dashboard shows verified operating hours when scheduled serviceable-hour baselines are absent. Those baselines are required to calculate utilization percentages.

The [API contract](docs/api-contract.md) and [OpenAPI specification](docs/openapi.yaml) describe the integration surface, including planned operations. See the [backend guide](backend/README.md) for implementation details and limits.

## System architecture

The browser uses the Express REST API for application data. API routes enforce identity, permissions, and project or site scope before invoking business services. Prisma persists operational records and outbox events in PostgreSQL. The notification worker delivers eligible in-app alerts. Hosted scheduled jobs process bounded batches.

```mermaid
flowchart LR
    Web["React frontend"] --> API["Express REST API"]
    API --> Auth["Authentication and authorization"]
    Auth --> Services["Business services"]
    Services --> ORM["Prisma ORM"]
    ORM --> DB[("Neon PostgreSQL")]
    Services --> Outbox["Notification outbox"]
    Outbox --> ORM
    Worker["Worker or scheduled job"] --> Outbox
    Worker --> ORM
    Auth --> AI["AI orchestrator"]
    AI <--> Groq["Groq"]
    AI --> Tools["Scoped read-only tools"]
    Tools --> Services
```

[Architecture diagram as SVG](docs/assets/architecture.svg) · [Implementation plan](docs/implementation_plan.md)

### Equipment deployment lifecycle

After demand is approved, an authorized user can request an asset allocation. Approval and scheduling precede dispatch. Deployment receives the linked movement at the site. Release records the destination and makes the equipment available again.

```mermaid
flowchart LR
    Demand["Approved requirement"] --> Draft["Draft allocation"]
    Draft --> Submitted["Submitted"]
    Submitted --> Review["Under review"]
    Review --> Approved["Approved"]
    Review --> Rejected["Rejected"]
    Approved --> Scheduled["Scheduled"]
    Scheduled --> Dispatched["Dispatched"]
    Dispatched --> Deployed["Deployed"]
    Deployed --> Request["Release requested"]
    Request --> Released["Released"]
```

### Preventive maintenance workflow

```mermaid
flowchart TD
    Reading["Submit operating-hour reading"] --> Verify{"Independent reading review"}
    Verify -->|Verified| Threshold["Calculate hours since service against the effective schedule"]
    Verify -->|Rejected| Rejected["Record rejection"]
    Threshold -->|Upcoming, due, or overdue| Alert["Enqueue maintenance alert for eligible recipients"]
    Threshold -->|Normal| Monitor["Continue monitoring verified readings"]
    Alert -.-> Order["Authorized user opens a work order"]
    Order --> Work["Execute maintenance and complete work-order tasks"]
    Work --> Submit["Submit completion for verification"]
    Submit --> Check{"Independent maintenance review"}
    Check -->|Verified| Close["Close work order and update the preventive service baseline"]
    Check -->|Rejected| Work
```

## Technology stack

| Layer | Technology and purpose |
| --- | --- |
| Frontend | **React, Vite, React Router, TanStack Query, Recharts, and custom CSS** for component-based screens, API caching, navigation, and charts. |
| Backend | **Node.js, TypeScript, Express, and Zod** for typed business services, REST middleware, and request validation. |
| Database | **PostgreSQL on Neon** for relational constraints, transactions, and an isolated hosted review database. |
| ORM | **Prisma** for typed queries and versioned schema migrations. |
| AI provider | **Groq** for tool-capable language model inference through a server-side adapter. |
| Authentication | **Argon2id and PostgreSQL-backed sessions** for local credentials and server-side session control. |
| Security | **Helmet, exact-origin CORS, CSRF checks, and rate limiting** alongside application-level scope policies. |
| Testing | **Vitest and Supertest** for backend tests, **Node.js test runner** for frontend unit tests, and **Playwright** for browser checks. |
| Deployment | **Vercel** hosts the review frontend and API, with scheduled processing for background work. |

## Security and access

| Control | How Astrak applies it |
| --- | --- |
| **Credentials and sessions** | Argon2id password hashes, server-side sessions, and an HttpOnly cookie. Hosted deployments require secure cookies. |
| **Request protection** | CSRF checks on authenticated writes, exact-origin CORS allowlisting, rate limits on protected surfaces, and schema validation. |
| **Authorization** | The server checks role permissions and project/site assignments on protected operations. Explicit grants and revocations can adjust role defaults. |
| **Database and audit** | The hosted review runtime uses restricted PostgreSQL grants. Migration credentials are separate from runtime access. Audited operations record actor, action, target, and outcome. |
| **AI data access** | Allowlisted read-only tools retrieve minimized records in the caller's scope. The orchestrator validates returned source references before presenting results. |

| Role | Typical responsibilities under the default policy |
| --- | --- |
| **Administrator** | Manage user and permission assignments, configure the application, and oversee fleet operations and audit history. |
| **Project Director** | Oversee assigned projects and sites, review requirements, approve allocations, and monitor deployments. |
| **Project Manager** | Submit requirements, request allocations, coordinate deployments and releases, and report breakdowns. |
| **Site Supervisor** | Request and receive movements, submit meter readings, and report site breakdowns. |
| **Maintenance Engineer** | Verify meter readings, configure maintenance schedules, manage work orders, and verify another user's completed work. |
| **Management** | Review scoped operational records, analytics, reports, and AI insights. |

[Security operations guide](backend/SECURITY-OPERATIONS.md) · [Role and permission policy](backend/src/auth/policy.ts)

## AI Operations Assistant

The API passes a natural-language question to the Groq adapter through Astrak's orchestrator. Groq can request allowlisted tools for equipment, maintenance, verified readings, or other supported operational records. The backend enforces the caller's scope at execution time and validates the response against the records retrieved. Results can include source references and advisory recommendations. Tool calls are read-only and the assistant cannot change an allocation, a reading, or a work order.

Example questions:

- Which assets are overdue for preventive maintenance, and what are their latest verified meter readings?
- Which work orders are open for an equipment asset I can access?
- Is a specific equipment asset available for a planned date range?

Recommendations depend on available evidence, current safety and availability checks, and the user's project or site access. [AI architecture](docs/architecture/AI_ORCHESTRATION.md) · [Hosted review data and AI evidence](docs/database/RELATIONAL_DATA_POPULATION_REPORT.md)

<a href="docs/assets/screenshots/ai-assistant.webp"><img src="docs/assets/screenshots/ai-assistant.webp" width="100%" alt="AI Operations Assistant showing the question form and active Groq provider"></a>

*AI Operations Assistant with its question form and the configured Groq provider.*

## Local installation

Use **Node.js 24 LTS** and **PostgreSQL 15+**. Create an isolated local PostgreSQL database and a local role with permission to apply its migrations. The commands below use PowerShell.

```powershell
git clone https://github.com/Siddharthh44/Astrak.git
cd Astrak
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Set local values in `backend/.env`. Replace the placeholder username and password with your own local database values.

```dotenv
DATABASE_URL=postgresql://<user>:<password>@localhost:5432/astrak_dev?schema=public
DIRECT_URL=postgresql://<user>:<password>@localhost:5432/astrak_dev?schema=public
AI_ENABLED=false
```

The frontend example uses `VITE_API_BASE_URL=/api/v1`. Vite proxies it to the local API on port 4000. [Backend environment example](backend/.env.example) · [Frontend environment example](frontend/.env.example)

**Terminal 1** · From the repository root, install the API dependencies, generate Prisma Client, apply committed migrations, and start Express.

```powershell
cd backend
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

**Terminal 2** · From the repository root, install the frontend dependencies and start Vite.

```powershell
cd frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). To sign in with local synthetic data, set a throwaway `ASTRAK_SEED_PASSWORD` of at least 12 characters in your local backend environment and run `npm run db:seed` from `backend/` against the disposable development database. The seed defines the local account identifiers. [Local seed](backend/prisma/seed.ts)

Run `npm test` in each application directory. The backend's PostgreSQL integration suite is opt-in and uses a separate local test database. [Team setup and testing](TEAM_SETUP.md) · [Security and deployment operations](backend/SECURITY-OPERATIONS.md)

## Repository structure

```text
Astrak/
├── frontend/        React application, Vite configuration, and browser tests
├── backend/
│   ├── api/         Hosted Express entry point
│   ├── prisma/      Data model, migrations, and local seed
│   ├── src/         API routes, domain services, and background processing
│   └── test/        Backend unit and integration tests
├── docs/
│   ├── architecture/
│   ├── assets/
│   ├── api-contract.md
│   └── openapi.yaml
└── TEAM_SETUP.md
```

- **API and integration** · [API contract](docs/api-contract.md) · [OpenAPI](docs/openapi.yaml) · [Backend guide](backend/README.md) · [Frontend guide](frontend/README.md)
- **Architecture and project requirements** · [Architecture documents](docs/architecture/) · [Implementation plan](docs/implementation_plan.md) · [Project specification](docs/Project_Specification.docx) · [Specification text](docs/spec_content.txt)

## Project information

Astrak was developed as a fifth-semester computer science Entrepreneurship Project (BCS586, VTU 2022 Scheme). It applies a shared equipment lifecycle to a construction operations problem and uses an end-to-end demonstration to show how the same records support site coordination, maintenance planning, and management review. [Project presentation guide](docs/presentation/)

**Contributor** · [Siddharth Mugadur](https://github.com/Siddharthh44) is credited in the repository history. The existing frontend handoff credits Antigravity for the React and Vite frontend. [Repository contributors](https://github.com/Siddharthh44/Astrak/graphs/contributors)
