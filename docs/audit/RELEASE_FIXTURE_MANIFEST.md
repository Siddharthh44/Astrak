# Review release fixture manifest

These entries summarize disposable fixtures from the 15 December staged acceptance run. Final states were verified through the review API or recorded in the run evidence. Audit history was retained. No fixture was created in the closure follow-up because the local database target guard rejected its configured `astrak` database before browser launch.

| Fixture | ID | Type | Final state | Evidence |
| --- | --- | --- | --- | --- |
| RELEASE-PM-0a00e0e4 | 435c5d46-9b6a-452a-b986-84b5c012fa02 | Equipment | DECOMMISSIONED | `backend/tmp/release-schedule.txt` |
| REL-EQ-EB8DD90F | 14872ce5-8647-444a-81d8-2f5e1076b39a | Equipment | DECOMMISSIONED | `backend/tmp/release-equipment.txt` |
| REL-EQ-0FB335E7 | adc4ac87-e2f5-41c2-8c98-9a867823b79c | Equipment category | DISABLED | `backend/tmp/release-category.txt` |
| REL-READ-0c55e779 | efa5d9c4-8013-44be-9ee1-3bca3f9366c6 | Equipment | DECOMMISSIONED | `backend/tmp/release-readings.txt` |
| REL-READ-0c55e779 | 211794dc-c563-4f7a-94ea-55cc29fd7eb9 | Hour reading | REJECTED | `backend/tmp/release-readings.txt` |
| 00-REL-CAND-1e243765 | 2aa4089f-2f36-4b46-9e4f-7aef067ef28e | Equipment | DECOMMISSIONED | `backend/tmp/release-candidates-last.json` |
| 00-REL-CAND-63d7bac7 | 45264364-7c5d-4cb3-80c4-e09b643b8b59 | Equipment | DECOMMISSIONED | `backend/tmp/release-candidates-last.json` |
| 00-REL-CAND-a9fbee05 | ae48e8e9-f139-4cdc-a9c5-e23e130a78cb | Equipment | DECOMMISSIONED | `backend/tmp/release-candidates-final.json` |
| 00-REL-CAND-0d62a48a | d800a419-e131-41ee-b1d2-52779b6ee7b3 | Equipment | DECOMMISSIONED | `backend/tmp/release-candidates-final.json` |
| Disposable Management identity | 147bc007-b149-4e39-9729-5b6068fbe469 | User | SUSPENDED | `docs/deployment/FINAL_ACCEPTANCE_REPORT.md` |

The ignored machine-readable copy is `backend/tmp/release-fixture-manifest.json`. Neither manifest authorizes further mutations. New tests must verify the staged deployment is connected to project `sparkling-grass-96353908`, branch `br-wispy-sunset-b3dp9jzg`, database `astrak_review` before creating fixtures.
