# Astrak

Astrak is an equipment deployment, utilization, and maintenance management system. The repository contains a React + Vite frontend owned by Antigravity and a TypeScript + Express backend backed by PostgreSQL and Prisma.

## Repository layout

- `frontend/` — React + Vite application
- `backend/` — Express API, Prisma schema, migrations, tests, and security operations guide
- `docs/api-contract.md` and `docs/openapi.yaml` — API contract and machine-readable OpenAPI source of truth
- `docs/implementation_plan.md` — implementation plan
- `docs/Project_Specification.docx` and `docs/spec_content.txt` — approved project requirements

See [TEAM_SETUP.md](./TEAM_SETUP.md) for local setup, environment configuration, migrations, testing, and collaboration workflow. Review [backend/SECURITY-OPERATIONS.md](./backend/SECURITY-OPERATIONS.md) before configuring a deployment.

## Current implementation status

The backend currently implements the foundation and selected authentication, project/site scope, operating-hour verification, maintenance summary, and maintenance work-order flows. The OpenAPI document describes the broader planned API; an operation in OpenAPI is not necessarily implemented yet. See [backend/README.md](./backend/README.md) for current slice limits.

Use synthetic data in development. Do not put credentials, production data, or provider keys in the repository.

## Academic demonstration

The compact dataset uses three fictional construction projects in the approved review database. The records are synthetic and do not represent confidential Cemindia operations. Administrator and director views follow the application's existing wider read permissions. Use the project filters for the `DEMO-` projects when presenting those views.

Each account uses the domain `astrak.example.test`. Passwords are in the ignored file `backend/tmp/astrak-demo-credentials.local.json`.

| Account | Role and scope | Demonstration |
| --- | --- | --- |
| `demo-admin` | Administrator, review-wide | User management, audit and attachments |
| `demo-director` | Project director, assigned to all three demo projects | Review requirements and deployment decisions |
| `demo-manager` | Project manager, all three demo projects | Requirements, allocations and AI recommendations |
| `demo-supervisor` | Site supervisor, the six demo sites | Site readings and breakdown reporting |
| `demo-engineer` | Maintenance engineer, all three demo projects | Verify readings, complete work orders and handle repairs |
| `demo-engineer-3` | Maintenance engineer, all three demo projects | Independent maintenance verification and return to service |
| `demo-management` | Management, all three demo projects, with a report-export override | Utilization charts and report exports |

The compact fixture reuses Astrak's workflow services. Preview the fixture with `node --import tsx scripts/seed-review.ts --compact` from `backend`. For an authorized reseed, set `ASTRAK_REVIEW_RECOVERY_BRANCH` to a verified Neon recovery branch for the approved review target, then run `node --env-file=tmp/.env.review --import tsx scripts/seed-review.ts --compact --execute`. The credentials file and scenario manifest must stay local.

With `ASTRAK_REVIEW_ORIGIN` set to the staged review URL, run `node --env-file=tmp/.env.review --import tsx scripts/populate-review-artifacts.ts --compact --jobs --files` to prepare real report jobs, historical imports, and quarantined inspection files. Scan the uploaded files using the approved ClamAV executable and signature directory before demonstrating downloads.

For a local fallback using the same review dataset, run these commands in separate PowerShell terminals after installing the package lockfiles:

```powershell
cd backend
node --env-file=tmp/.env.review --import tsx scripts/verify-review-target.ts
$env:PORT = '4100'
$env:APP_ORIGINS = 'http://localhost:5173'
$env:SESSION_COOKIE_SECURE = 'false'
$env:OUTBOX_WORKER_ENABLED = 'false'
$env:OUTBOX_SCHEDULER_ENABLED = 'false'
node --env-file=tmp/.env.review --import tsx src/server.ts
```

```powershell
cd frontend
$env:VITE_BACKEND_URL = 'http://localhost:4100'
npm run dev -- --host localhost --strictPort
```

Open [the local login page](http://localhost:5173/login) and use a demo account. Local actions persist to the same review dataset.
