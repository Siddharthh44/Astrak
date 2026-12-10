# Astrak — Prioritized Remaining Implementation Roadmap (`ASTRAK_REMAINING_ROADMAP.md`)

**Audit Date:** 2026-12-06  
**Auditor:** Technical Project Manager & Architect  

---

## 1. Prioritized Implementation Roadmap

Tasks are ordered by dependency and priority to achieve MVP readiness and client demonstration capability.

### P0 — Critical Blockers
| Task ID | Task Description | Affected Files / Modules | Dependencies | Complexity | Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-01** | Mount allocation and requirement routers in Express app factory. | `backend/src/app.ts`, `backend/src/allocations/routes.ts`, `backend/src/requirements/routes.ts` | None | Low | Endpoints reachable under `/api/v1/allocations` and `/api/v1/requirements`. |
| **P0-02** | Connect frontend requirements approval page to real backend API endpoints. | `frontend/src/pages/requirements/RequirementListPage.jsx`, `frontend/src/api/requirements.api.js` | P0-01 | Medium | Approving a requirement persists status change to PostgreSQL database. |

### P1 — Mandatory MVP Features
| Task ID | Task Description | Affected Files / Modules | Dependencies | Complexity | Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P1-01** | Disable mock mode fallback by default in production client configuration. | `frontend/src/api/client.js` | None | Low | Unimplemented endpoints correctly return API errors instead of static fallback data. |
| **P1-02** | Connect User Administration and Audit Log pages to live backend endpoints. | `frontend/src/pages/admin/LiveUsersPage.jsx`, `frontend/src/pages/admin/LiveAuditPage.jsx` | None | Medium | Users and audit events populate directly from database records. |
| **P1-03** | Consolidate redundant `/repairs` route into `/maintenance` workflow. | `frontend/src/App.jsx`, `frontend/src/pages/maintenance/MaintenanceListPage.jsx` | None | Low | Single unified maintenance & repair management interface. |

### P2 — Functional Improvements
| Task ID | Task Description | Affected Files / Modules | Dependencies | Complexity | Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P2-01** | Implement background polling interval for notification outbox dispatching. | `backend/src/notifications/outbox.ts`, `backend/src/server.ts` | P0-01 | Medium | Pending notifications automatically processed and delivered. |
| **P2-02** | Add automated CI database integration test runner using isolated test container. | `.github/workflows/`, `backend/test/database.integration.test.ts` | P1-01 | High | Integration tests execute against real PostgreSQL database in CI environment. |

### P3 — Technical Debt & Optimization
| Task ID | Task Description | Affected Files / Modules | Dependencies | Complexity | Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P3-01** | Stream large report CSV exports to prevent memory exhaustion. | `backend/src/reports/routes.ts` | P1-02 | Medium | Reports export streaming response using node streams. |

### P4 — UI/UX Refinement
| Task ID | Task Description | Affected Files / Modules | Dependencies | Complexity | Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **P4-01** | Polish responsive mobile breakpoints across dashboard and equipment tables. | `frontend/src/components/layout/`, `frontend/src/pages/` | P1-02 | Low | Usable on tablet and mobile viewports. |
---
*Generated with [Claude Code](https://claude.com/claude-code)*
