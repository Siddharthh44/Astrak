# Phase 2.4 data-source inventory

The routes in `frontend/src/App.jsx` select the live pages below. Legacy files remain in the workspace to preserve existing uncommitted work; they are not imported by the active router.

| Legacy data or implementation | Active replacement | Source and limitations |
| --- | --- | --- |
| `mocks/users.mock.js`, `pages/admin/UserManagementPage.jsx` | `pages/admin/LiveUsersPage.jsx` | `/users`, `/users/:userId`, role and status endpoints; invitation and permission-override workflows remain unavailable. |
| `pages/admin/AuditLogPage.jsx` | `pages/admin/LiveAuditPage.jsx` | `/audit-events`; scoped records and filtering. |
| `mocks/equipment.mock.js`, `pages/analytics/AnalyticsPage.jsx` | `pages/analytics/LiveAnalyticsPage.jsx` | Live dashboard APIs; no invented utilization percentages. |
| `mocks/dashboard.mock.js` | `pages/dashboard/DashboardPage.jsx` | Dashboard APIs and persisted fleet data. |
| `mocks/projects.mock.js`, `mocks/sites.mock.js` | project and site pages | Project and site APIs. |
| `mocks/notifications.mock.js` | `pages/notifications/LiveNotificationsPage.jsx` | Notification APIs and outbox-backed records. |
| Mock branches in auth, dashboard, equipment, maintenance, projects and readings API modules | Those same API modules | Live HTTP requests only; errors are surfaced rather than replaced with fabricated results. |
| Static report examples | `pages/reports/LiveReportsPage.jsx` | `/reports` and `/report-exports`: equipment inventory, allocations and operating-hour readings; other report types and non-CSV exports remain unavailable. |

`frontend/src/api/client.js` retains `USE_MOCK = false` for legacy unrouted components. The legacy `mocks` directory and legacy pages still contain sample data and should be removed once their pre-existing local edits can be reconciled. Their presence must not be interpreted as a production data source. `maintenanceCalc.js` and `AuthContext.jsx` have stale comments mentioning mocks; those comments are not executable fallback paths.

The inventory does not assert that all requested features exist: requirements, repairs, some reports, invitations and permission overrides remain incomplete. No database reset, truncation, reseed, or schema migration was performed for this phase.
