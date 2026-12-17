# Astrak review scenario guide

All projects, assets, users, and meter ledgers introduced by this setup are fictional. Open the [Astrak review app](https://astrak-review.vercel.app). The generated credentials are in the ignored local `backend/tmp/astrak-review-credentials.local.json` file. The application stores Argon2id password hashes and issues its normal database-backed sessions.

| Role | Demonstration sign-in | Starting scope |
| --- | --- | --- |
| Administrator | `review-admin@astrak.example.test` | Fleet and access administration |
| Project director | `review-director@astrak.example.test` | Bengaluru, Mumbai and Chennai approval workflows |
| Project manager | `review-manager@astrak.example.test` | Bengaluru project |
| Site supervisor | `review-supervisor@astrak.example.test` | Hebbal Viaduct and Yelahanka Station Box |
| Maintenance engineer | `review-engineer@astrak.example.test` | Bengaluru, Mumbai and Chennai maintenance |
| Management | `review-management@astrak.example.test` | Reporting across the six fictional projects |

The second maintenance engineer assigned to all six projects signs in as `review-engineer-3@astrak.example.test` for independent service verification. Use the permissions of each account for its side of a workflow. Management can generate report previews. Export operations use an account with `reports.export`.

| Workflow | Where to look |
| --- | --- |
| Approval and dispatch | Open Requirements and Allocations in Bengaluru (`PRJ-BLM-RV`). The `ALLOC` review markers link each requirement to its fleet assignments, including scheduled, in-transit, deployed and cancelled examples. |
| Release and movement | The released Bengaluru assignments link to received deployment movements. Movement Logs also show plant-yard handovers and later transfers. |
| Operating hours | Open an asset's verified readings. `review-v1-ledger` identifies imported historical samples. `review-v1-current-meter` identifies live submitted or reviewed readings. |
| Preventive maintenance | The equipment schedule is 250 hours with a 50-hour upcoming band. Maintenance and Notifications use the same resolver and verified meter totals. Filter Notifications by Overdue Maintenance while signed in as an assigned engineer or director. |
| Repair and service | Open Breakdowns & Repairs, then the linked work order. Completed repairs have an independent verification and a return-to-service action. Open repairs retain their equipment hold. |
| Reporting | View Inventory, Utilization and Maintenance Due in Reports & Export. Use a date window covering the last 45 days for the utilization examples. |
| AI | Ask the AI Operations Assistant to identify overdue assets and report their recorded verified hours within the selected project. The history shows retained provider-backed interactions and their record references. |

## Run the review workflow

Run commands from `backend`. Load separate local review credentials into the process through the ignored environment file. The review guard checks the Neon project, branch, endpoint, database, and database role before running SQL.

```powershell
npm run db:seed:full
node --env-file=tmp/.env.review --import tsx scripts/verify-review-target.ts
node --env-file=tmp/.env.review --import tsx scripts/seed-review.ts --execute
node --env-file=tmp/.env.review --import tsx scripts/populate-review-artifacts.ts --files
node --env-file=tmp/.env.review --import tsx scripts/populate-review-artifacts.ts --jobs
node --env-file=tmp/.env.review --import tsx scripts/populate-review-artifacts.ts --meters
node --env-file=tmp/.env.review --import tsx scripts/populate-review-artifacts.ts --refinements
node --env-file=tmp/.env.review --import tsx scripts/populate-review-artifacts.ts --ai
node --env-file=tmp/.env.review --import tsx scripts/test-hosted-review.ts --workflows
node --env-file=tmp/.env.review --import tsx scripts/review-integrity.ts --strict
```

Prepare a recovery branch before enabling `--execute` and record its ID in `ASTRAK_REVIEW_RECOVERY_BRANCH`. The seed reserves review-specific codes, uses an atomic foundation transaction, and resumes its terminal workflow states using stored review markers. Keep the original ignored credential file because it also pins the dataset date. `backend/tmp/astrak-review-scenario-manifest.json` lists actual linked IDs for the finished run. Artifacts are generated through the hosted APIs, so the hosted app must already point to the verified review target.

Uploads enter quarantine. For these demonstration files, `backend/scripts/scan-review-attachments.ts` reconstructs the bytes from the trusted fixture generator and requires an exact SHA-256 match against the digest calculated during upload. ClamAV scans the matching bytes before the script records a result and verifies the private stored file through the authorized download API. Supply `ASTRAK_CLAMSCAN` and `ASTRAK_CLAM_DATABASE_DIR`. General uploads require an approved continuous scanning worker.

Export files expire under Astrak's existing 24-hour retention. AI history keeps interaction artifacts under the existing 30-day and per-user limits. The schema stores `ai_interactions` rather than a conversation transcript.
