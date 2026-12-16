# Role-based functional test report

A local Playwright run used six separate browser contexts against a PostgreSQL 19 scratch database. It signed in as each canonical role, checked the server-returned role and visited every protected route using sidebar links or direct URLs. Anonymous equipment access redirected to login. The public invitation form rendered.

| Role | Protected routes inspected | Expected denials | Browser exceptions | Unexpected API errors |
| --- | ---: | ---: | ---: | ---: |
| Administrator | 19 | 0 | 0 | 0 |
| Project Director | 19 | 2 | 0 | 0 |
| Project Manager | 19 | 3 | 0 | 0 |
| Site Supervisor | 19 | 3 | 0 | 0 |
| Maintenance Engineer | 19 | 3 | 0 | 0 |
| Management | 19 | 3 | 0 | 0 |
| Total | 114 | 14 | 0 | 0 |

Director could reach audit history but not user administration or imports. Manager, Supervisor, Engineer and Management could reach their shared operational pages and were denied all three administration routes. The browser run verifies route rendering and response status. The PostgreSQL regression separately tests out-of-scope entity reads, write permissions, session revocation, and independent verification requirements.

To reproduce, install Chromium with `npx playwright install chromium` from `frontend`, or set `ASTRAK_CHROME_CHANNEL=chrome` for an existing Chrome installation. Set `ASTRAK_BROWSER_ORIGIN`, `ASTRAK_BROWSER_CREDENTIALS` pointing to an ignored JSON fixture, and `ASTRAK_BROWSER_EVIDENCE` pointing to an ignored output file. Run `npm --prefix frontend run test:browser`. The local fixture uses the six `@example.test` seed accounts.


## Hosted route and session evidence

| Role | Protected route sweep | Candidate |
| --- | ---: | --- |
| Administrator | 19 | First stage |
| Project Director | 19 | First stage |
| Project Manager | 19 | First stage |
| Site Supervisor | 19 | First stage |
| Maintenance Engineer | 19 | Latest stage after unread-count fix |
| Management | 19 | Latest stage after unread-count fix |

The first stage exposed a notification count HTTP 500 during the Engineer and Management sweeps. Both full sweeps passed on the latest candidate. A final hosted API run authenticated all six roles, checked scoped resource denial and verified CSRF enforcement. Each full sweep that completed reported zero uncaught browser exceptions.

### 15 December exact-candidate role sweep

| Role | Routes checked | Expected denials | Uncaught page exceptions |
| --- | ---: | ---: | ---: |
| Administrator | 19 | 0 | 0 |
| Project Director | 19 | 2 | 0 |
| Project Manager | 19 | 3 | 0 |
| Site Supervisor | 19 | 3 | 0 |
| Maintenance Engineer | 19 | 3 | 0 |
| Management | 19 | 3 | 0 |
| Total | 114 | 14 | 0 |

The runner checked the authenticated server role and observed linked and direct route behavior. The Director reached audit and was denied Users and Imports. Manager, Supervisor, Engineer and Management were denied all three administrative routes. The Management Return to Dashboard action was independently clicked successfully. Role sweeps cover route access and navigation. Mutation and control acceptance are logged in the [interaction matrix](FRONTEND_INTERACTION_MATRIX.md).

Run the frontend test:browser script with ASTRAK_BROWSER_ORIGIN set to the exact candidate, ASTRAK_BROWSER_CREDENTIALS pointing to approved local review credentials, and ASTRAK_BROWSER_EVIDENCE to capture sanitized JSON. [Exact candidate](https://astrak-review-dg3ycski4-siddharth-mugadur-s-projects.vercel.app)

## Remaining-control candidate

All six roles completed the full route sweep against dpl_6dxuY32iEwEnDcKNszhjgfiFbV4V. The first Supervisor attempt timed out at sign-in during parallel acceptance testing. A focused rerun completed all 19 Supervisor routes against the same deployment. The combined result was 114 route checks, 14 expected denials and zero uncaught browser exceptions. A separate disposable Management account reauthenticated after a permission override and was denied access through both the equipment route and its API. Removing the override restored normal access.
