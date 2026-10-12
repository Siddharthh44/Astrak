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
