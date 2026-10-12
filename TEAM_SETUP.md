# Astrak team setup

## Prerequisites and project structure

Use Node.js 20 or newer and PostgreSQL 15 or newer. Astrak has a React + Vite frontend in `frontend/`, a TypeScript + Express backend in `backend/`, and shared API/schema documentation in `docs/`. Install dependencies from the respective app directories with `npm ci`.

## Local environment

Create `backend/.env` from `backend/.env.example`. Keep `.env` files local and use a secrets manager for hosted environments. Required configuration names are listed in the example; do not paste secret values into issues, pull requests, or source files.

For the backend:

- `DATABASE_URL` is the PostgreSQL application connection URL. In Neon-based development, configure the pooled endpoint here.
- `DIRECT_URL` is the direct, non-pooled PostgreSQL endpoint Prisma CLI uses for migrations. For Neon, use the direct endpoint here.
- Both Neon URLs must require SSL. Obtain each developer's credentials through the approved private channel or their own Neon development branch; never commit them.
- Use local PostgreSQL for ordinary development where possible. Do not point integration tests at shared Neon.
- Keep `AI_ENABLED=false` unless approved provider configuration is available. Use synthetic records only.

The frontend currently reads its API base from `VITE_API_BASE_URL` and otherwise uses the local API default configured in `frontend/src/api/client.js`. For local development, start the API at `http://localhost:4000` and the Vite app at `http://localhost:5173`. Configure the Vite variable only when the API runs at a different local address; do not put secrets in `VITE_*` variables because frontend environment values are public in the built bundle.

## Install, migrate, and run

In two terminals from the repository root:

```powershell
cd backend
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

```powershell
cd frontend
npm ci
npm run dev
```

`npm run db:migrate` runs `prisma migrate deploy` and applies committed migrations. For an isolated local development database when deliberately creating a new schema migration, use the established Prisma migration workflow (`npm run db:migrate:dev`) and commit the resulting migration with the schema change. Never use `prisma db push` or a database reset as a replacement for the migration history. Review the generated SQL and coordinate migration changes with the team before merging.

The backend's synthetic seed requires a throwaway `ASTRAK_SEED_PASSWORD` (12 or more characters) and uses `example.test` users. Run `npm run db:seed` only against a disposable local development database.

## Tests

From `backend/`:

```powershell
npm test
npm run build
npx prisma validate
```

Database integration tests are opt-in and must use a dedicated local loopback PostgreSQL test database whose name contains `test` or `smoke`. They reject non-loopback hosts and production mode. Apply the committed migrations to that local test database and provide its URL only in the local process environment, then run:

```powershell
$env:ASTRAK_DB_INTEGRATION = "true"
$env:DATABASE_URL = "postgresql://astrak:astrak@127.0.0.1:5432/astrak_test?schema=public"
npm run test:db
```

Never set the test `DATABASE_URL` to Neon or another shared/production database. Do not seed or run integration tests against the shared Neon database.

## Schema and migration coordination

The committed `docs/openapi.yaml` is the API integration source of truth. Discuss schema changes before implementation, make changes on a feature branch, and include a forward migration with each Prisma schema change. Do not rewrite applied migrations. Coordinate migration creation so only one developer generates a migration at a time; review migration SQL and verify it on a disposable local database before merging. Developers should update their branch from the reviewed shared history before creating subsequent migrations.

## GitHub collaboration

Use a feature branch and pull request for each coherent change; avoid direct pushes to `main`:

```powershell
git switch -c feature/short-description
git add <intended-files>
git commit -m "Describe the change"
git push -u origin feature/short-description
```

Open a pull request against `main`, review the API/migration impact together, and merge only after checks pass. Invite collaborators in GitHub repository **Settings → Collaborators and teams**; repository access must be granted by an owner.

## Clone and start on another laptop

```powershell
git clone https://github.com/Siddharthh44/Astrak.git
cd Astrak
Copy-Item backend/.env.example backend/.env
```

Set local-only values in `backend/.env` (including local or individually provisioned development database URLs), then install and run each application using the commands above. Keep `.env` private and verify that integration tests target the local loopback test database before running them.
