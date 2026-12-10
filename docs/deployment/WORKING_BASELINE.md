# Astrak — Working Deployment Baseline (Phase 0)

**Date:** 2026-12-10  
**Branch:** `main` (`origin/main`)  
**Commit SHA:** `df0259f` (`fix(vercel): compile backend src and api to CommonJS via tsconfig.build.json`)  
**Recovery Tag:** `astrak-working-deployment-baseline` (pushed to `origin`)  
**Vercel Deployment URL:** `https://astrak-review-cwk05flz5-siddharth-mugadur-s-projects.vercel.app` (Status: `Ready`, Production)  

## Git & Security Verification
- `git status -sb`: Clean working tree on `main...origin/main`.
- No credentials, database connection strings, API keys, or sensitive `.env` files are staged or committed.

## Neon Review Database Backup & Recovery
- **Neon Project:** `Astrak` (`sparkling-grass-96353908`, `aws-ap-southeast-1`, Postgres 18)
- **Approved Review Branch:** `development` (`br-wispy-sunset-b3dp9jzg`)
- **Production Branch (Untouched):** `production` (`br-super-field-b3kh305b`)
- **Recovery Capability:** Neon Point-in-Time Restore (PITR) is active with `history_retention_seconds: 21600` (6 hours), and instant branching from `development` is available via `neon branches create --project-id sparkling-grass-96353908 --parent br-wispy-sunset-b3dp9jzg`.

## Current Working Functionality
- Application is deployed on Vercel and serving the frontend + backend API.
- Dashboard is populated with initial database records.
- Authentication, RBAC, and core equipment/dashboard views are operational.
- Seven modules are currently empty or incomplete and will be audited in Phase 1: Notifications, Attachments, Requirements, Movement Logs, Operating Hours, Utilization Hours, and AI Operations.
