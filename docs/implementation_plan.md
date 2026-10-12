# Astrak — Frontend Implementation Plan

> **Status: CONTRACT REVIEW — awaiting owner approval before frontend implementation.**  
> Architecture, screen inventory, component structure, and phased build plan are locked for review.  
> Implementation begins only after the API contract is formally approved.  
> The endpoint map and mock guidance below are aligned to `docs/api-contract.md` and `docs/openapi.yaml`; owner approval is still required before implementation.

---

## 1. Overview

Astrak is a professional enterprise operations platform for construction equipment management. The frontend will be a **React (Vite) single-page application** with a responsive sidebar layout. It will use **mock data** that is contract-aligned and trivially swappable for real API calls once the backend contract is finalized.

---

## 2. Technology Stack

| Concern | Choice | Rationale |
|---|---|---|
| Framework | **React 18 + Vite** | Fast dev server, HMR, lightweight bundle |
| Language | **JavaScript (ES2022+)** | Pragmatic for prototype speed |
| Routing | **React Router v6** | Nested routes, role-based guard wrappers |
| State management | **React Context + useReducer** | Sufficient for prototype scope; easy to swap for Zustand |
| Async data | **TanStack Query (React Query)** | Loading/error/empty states, cache, easy mock→real swap |
| Styling | **Vanilla CSS with CSS custom properties** | Per project guidelines; no Tailwind |
| Charts | **Recharts** | Lightweight, composable, no D3 boilerplate |
| Icons | **Lucide React** | Consistent, tree-shaken SVG icons |
| Date handling | **date-fns** | Lightweight, no locale baggage |
| Forms | **React Hook Form + Zod** | Validation, error messages, uncontrolled perf |
| Notifications | **react-hot-toast** | Non-modal toast messages |
| Export | **xlsx + jsPDF** | Excel and PDF export as per spec |
| Fonts | **Inter (Google Fonts)** | Professional, highly legible |

---

## 3. Project Structure

```
frontend/
├── public/
│   └── favicon.svg
├── src/
│   ├── main.jsx                   # App entry
│   ├── App.jsx                    # Router root, auth provider
│   ├── index.css                  # Design tokens, global styles
│   │
│   ├── api/                       # API layer (mock → real swap point)
│   │   ├── client.js              # Axios instance, cookie credentials, CSRF header
│   │   ├── auth.api.js
│   │   ├── equipment.api.js
│   │   ├── projects.api.js
│   │   ├── sites.api.js
│   │   ├── allocations.api.js
│   │   ├── movements.api.js
│   │   ├── operatingHours.api.js
│   │   ├── maintenance.api.js
│   │   ├── repairs.api.js
│   │   ├── requirements.api.js
│   │   ├── notifications.api.js
│   │   ├── reports.api.js
│   │   ├── audit.api.js
│   │   ├── analytics.api.js
│   │   ├── ai.api.js
│   │   └── users.api.js
│   │
│   ├── mocks/                     # Contract-aligned mock data (isolated)
│   │   ├── equipment.mock.js
│   │   ├── projects.mock.js
│   │   ├── allocations.mock.js
│   │   ├── maintenance.mock.js
│   │   ├── users.mock.js
│   │   └── ...
│   │
│   ├── auth/
│   │   ├── AuthContext.jsx        # Current user, role, permissions
│   │   ├── useAuth.js
│   │   ├── ProtectedRoute.jsx     # Role-gated route wrapper
│   │   └── permissions.js        # Client-side permission map (mirrors backend)
│   │
│   ├── hooks/                     # Shared custom hooks
│   │   ├── useEquipment.js
│   │   ├── usePagination.js
│   │   ├── useDebounce.js
│   │   └── useNotifications.js
│   │
│   ├── components/                # Reusable UI primitives
│   │   ├── layout/
│   │   │   ├── AppShell.jsx       # Sidebar + topbar + content area
│   │   │   ├── Sidebar.jsx
│   │   │   ├── Topbar.jsx
│   │   │   └── MobileNav.jsx
│   │   ├── ui/
│   │   │   ├── Button.jsx
│   │   │   ├── Badge.jsx          # Status badges with color coding
│   │   │   ├── Card.jsx
│   │   │   ├── Modal.jsx
│   │   │   ├── Drawer.jsx
│   │   │   ├── Table.jsx          # Sortable, paginated data table
│   │   │   ├── DataGrid.jsx       # Dense grid variant
│   │   │   ├── Pagination.jsx
│   │   │   ├── SearchBar.jsx
│   │   │   ├── FilterPanel.jsx
│   │   │   ├── EmptyState.jsx
│   │   │   ├── LoadingSpinner.jsx
│   │   │   ├── ErrorBoundary.jsx
│   │   │   ├── ConfirmDialog.jsx
│   │   │   ├── Tooltip.jsx
│   │   │   ├── Alert.jsx
│   │   │   └── Tabs.jsx
│   │   ├── forms/
│   │   │   ├── FormField.jsx
│   │   │   ├── Select.jsx
│   │   │   ├── DatePicker.jsx
│   │   │   ├── FileUpload.jsx
│   │   │   └── NumberInput.jsx
│   │   ├── charts/
│   │   │   ├── FleetStatusChart.jsx     # Donut chart – status breakdown
│   │   │   ├── UtilizationBar.jsx       # Bar chart – hours by project
│   │   │   ├── MaintenanceGauge.jsx     # 250-hr progress ring
│   │   │   ├── TimelineChart.jsx        # Equipment lifecycle timeline
│   │   │   └── TrendLine.jsx            # Operating hours over time
│   │   ├── equipment/
│   │   │   ├── EquipmentCard.jsx
│   │   │   ├── StatusBadge.jsx          # Color-coded operational status
│   │   │   ├── MaintenanceAlert.jsx     # 250-hr threshold indicator
│   │   │   └── LifecycleTimeline.jsx
│   │   ├── ai/
│   │   │   ├── AIAssistantPanel.jsx     # Floating/inline NL assistant
│   │   │   ├── AIRecommendationCard.jsx
│   │   │   ├── AIInsightBadge.jsx       # "AI Insight" label on cards
│   │   │   └── AISummaryBlock.jsx
│   │   └── notifications/
│   │       ├── NotificationBell.jsx
│   │       └── NotificationDrawer.jsx
│   │
│   ├── pages/                     # Route-level page components
│   │   ├── auth/
│   │   │   ├── LoginPage.jsx
│   │   │   └── ForgotPasswordPage.jsx
│   │   ├── dashboard/
│   │   │   ├── AdminDashboard.jsx
│   │   │   ├── DirectorDashboard.jsx
│   │   │   ├── ManagerDashboard.jsx
│   │   │   ├── SiteSupervisorDashboard.jsx
│   │   │   ├── MaintenanceDashboard.jsx
│   │   │   └── ManagementDashboard.jsx
│   │   ├── equipment/
│   │   │   ├── EquipmentListPage.jsx
│   │   │   ├── EquipmentDetailPage.jsx
│   │   │   └── EquipmentFormPage.jsx    # Add / Edit
│   │   ├── projects/
│   │   │   ├── ProjectListPage.jsx
│   │   │   ├── ProjectDetailPage.jsx
│   │   │   └── ProjectFormPage.jsx
│   │   ├── sites/
│   │   │   ├── SiteListPage.jsx
│   │   │   ├── SiteDetailPage.jsx
│   │   │   └── SiteFormPage.jsx
│   │   ├── allocations/
│   │   │   ├── AllocationListPage.jsx
│   │   │   ├── AllocationDetailPage.jsx
│   │   │   └── AllocationFormPage.jsx
│   │   ├── movements/
│   │   │   ├── MovementListPage.jsx
│   │   │   └── MovementDetailPage.jsx
│   │   ├── operating-hours/
│   │   │   ├── OperatingHourListPage.jsx
│   │   │   └── OperatingHourFormPage.jsx
│   │   ├── maintenance/
│   │   │   ├── MaintenanceListPage.jsx
│   │   │   ├── MaintenanceWorkOrderPage.jsx
│   │   │   └── MaintenanceFormPage.jsx
│   │   ├── repairs/
│   │   │   ├── RepairListPage.jsx
│   │   │   └── RepairDetailPage.jsx
│   │   ├── requirements/
│   │   │   ├── RequirementListPage.jsx
│   │   │   ├── RequirementDetailPage.jsx
│   │   │   └── RequirementFormPage.jsx
│   │   ├── notifications/
│   │   │   └── NotificationsPage.jsx
│   │   ├── reports/
│   │   │   └── ReportsPage.jsx
│   │   ├── analytics/
│   │   │   └── AnalyticsPage.jsx
│   │   ├── ai/
│   │   │   └── AIAssistantPage.jsx
│   │   ├── admin/
│   │   │   ├── UserManagementPage.jsx
│   │   │   ├── UserFormPage.jsx
│   │   │   └── AuditLogPage.jsx
│   │   └── profile/
│   │       └── ProfilePage.jsx
│   │
│   └── utils/
│       ├── maintenanceCalc.js     # 250-hr calculation logic (deterministic)
│       ├── formatters.js          # dates, hours, status labels
│       ├── exportHelpers.js       # xlsx / PDF wrappers
│       └── constants.js           # Status enums, role names
```

---

## 4. All Required Screens

### 4.1 Authentication

| Screen | Path | Roles |
|---|---|---|
| Login | `/login` | All |
| Forgot Password | `/forgot-password` | All |

### 4.2 Role-Specific Dashboards

Each dashboard is rendered at `/dashboard` with content determined by the authenticated user's role.

| Dashboard | Roles | Key Widgets |
|---|---|---|
| **Administrator** | Administrator | User counts, system health, recent audit events, data-quality flags, AI configuration/interaction status (live provider health is not exposed by the API) |
| **Project Director** | Project Director | Fleet overview KPIs, maintenance alert ring, idle equipment list, pending approvals, allocation queue, AI recommendations |
| **Project Manager** | Project Manager | Project-scoped equipment list, pending requirements, utilization chart, upcoming maintenance by site |
| **Site Supervisor** | Site Supervisor | Site equipment list, operating-hour entry due, maintenance alerts, breakdown reports |
| **Maintenance Engineer** | Maintenance Engineer | Due/overdue work orders, 250-hr gauge list, repair queue, AI risk indicators |
| **Management** | Management | Fleet utilization donut, project comparison bar chart, AI-generated summary, exportable KPI cards |

### 4.3 Equipment Module

| Screen | Path | Description |
|---|---|---|
| Equipment Inventory | `/equipment` | Filterable, sortable, paginated table with status badges and search; export uses the reports/export workflow |
| Equipment Detail | `/equipment/:id` | Full lifecycle view: specs, status, hours, maintenance progress, allocation history, movement timeline, work orders, AI insights |
| Add Equipment | `/equipment/new` | Multi-step form: identification → specs → ownership → assignment |
| Edit Equipment | `/equipment/:id/edit` | Same form, pre-filled |

### 4.4 Projects & Sites

| Screen | Path | Description |
|---|---|---|
| Project List | `/projects` | Cards/table, status filter, manager filter |
| Project Detail | `/projects/:id` | Sites list, assigned equipment, requirement summary, utilization chart |
| Add/Edit Project | `/projects/new`, `/projects/:id/edit` | Form |
| Site List | `/sites` | Per-project scoped or global |
| Site Detail | `/sites/:id` | Equipment present, supervisor, pending requirements |
| Add/Edit Site | `/sites/new`, `/sites/:id/edit` | Form |

### 4.5 Allocations

| Screen | Path | Description |
|---|---|---|
| Allocation List | `/allocations` | Status filter (Draft → Deployed → Released), sortable |
| Allocation Detail | `/allocations/:id` | Full record, approval action buttons (Director), status timeline |
| New Allocation | `/allocations/new` | Equipment selector with AI recommendations panel, project/site picker, date range |

### 4.6 Movements

| Screen | Path | Description |
|---|---|---|
| Movement List | `/movements` | Chronological, filterable by equipment/project/status |
| Movement Detail | `/movements/:id` | From/to locations, dispatch/arrival confirmation |

### 4.7 Operating Hours

| Screen | Path | Description |
|---|---|---|
| Operating Hours List | `/operating-hours` | By equipment, date range filter |
| Submit Reading | `/operating-hours/new` | Equipment picker, previous/new reading, validation |

### 4.8 Maintenance

| Screen | Path | Description |
|---|---|---|
| Maintenance List | `/maintenance` | Filter by status/alert level (Normal/Upcoming/Due/Overdue) |
| Work Order Detail | `/maintenance/:id` | Tasks, readings, parts, technician, AI summarization |
| New/Edit Work Order | `/maintenance/new`, `/maintenance/:id/edit` | Form |
| Maintenance Dashboard | `/maintenance/dashboard` | Gauge grid of all equipment's 250-hr progress |

### 4.9 Repairs & Breakdowns

| Screen | Path | Description |
|---|---|---|
| Repair List | `/repairs` | Status filter, severity indicator |
| Repair Detail | `/repairs/:id` | Timeline of repair statuses, attached documents |
| Report Breakdown | `/repairs/new` | Equipment picker, problem description, severity, images |

### 4.10 Requirement Planning

| Screen | Path | Description |
|---|---|---|
| Requirement List | `/requirements` | By project, priority, status |
| Requirement Detail | `/requirements/:id` | Demand vs. availability view, AI candidate list |
| New Requirement | `/requirements/new` | Equipment type, quantity, dates, priority |

### 4.11 Notifications

| Screen | Path | Description |
|---|---|---|
| Notifications | `/notifications` | Filterable list: maintenance alerts, allocation updates, system notices |

### 4.12 Reports & Analytics

| Screen | Path | Description |
|---|---|---|
| Reports | `/reports` | Report type selector, filters, preview, Excel/PDF export |
| Analytics | `/analytics` | Utilization trends, fleet health, idle analysis, demand forecasting |

### 4.13 AI Assistant

| Screen | Path | Description |
|---|---|---|
| AI Assistant | `/ai-assistant` | Full-page NL chat interface with data-grounded text answers and recommendations; structured table/chart output is not currently defined by the API schema |

> Contextual AI panels also appear inline on: Equipment Detail, Maintenance Work Order, Requirement Planning, and Director Dashboard.

### 4.14 Administration (`ADMINISTRATOR` role)

| Screen | Path | Description |
|---|---|---|
| User Management | `/admin/users` | Create, activate, suspend, assign roles |
| User Form | `/admin/users/new`, `/admin/users/:id/edit` | Form |
| Audit Logs | `/admin/audit` | Searchable, filterable, read-only audit trail |

### 4.15 Profile

| Screen | Path | Description |
|---|---|---|
| User Profile | `/profile` | View/update own profile, password change |

---

## 5. Navigation Structure

```
Sidebar (desktop) / Bottom nav (mobile)

[All roles]
  ├── Dashboard          /dashboard
  ├── Equipment          /equipment
  ├── Notifications      /notifications
  └── Profile            /profile

[Project Director + Admin]
  ├── Projects           /projects
  ├── Sites              /sites
  ├── Allocations        /allocations
  ├── Movements          /movements
  ├── Requirements       /requirements
  ├── Operating Hours    /operating-hours
  ├── Maintenance        /maintenance
  ├── Repairs            /repairs
  ├── Reports            /reports
  ├── Analytics          /analytics
  └── AI Assistant       /ai-assistant

[Project Manager]
  ├── Projects (scoped)
  ├── Requirements
  ├── Allocations (scoped)
  ├── Operating Hours (scoped)
  ├── Maintenance (view)
  └── AI Assistant (project scope)

[Site Supervisor]
  ├── Sites (scoped)
  ├── Operating Hours (entry)
  ├── Repairs (report)
  └── Maintenance (view)

[Maintenance Engineer]
  ├── Maintenance
  ├── Repairs
  ├── Operating Hours (verify)
  └── AI Assistant (maintenance scope)

[Management]
  ├── Reports
  ├── Analytics
  └── AI Assistant (read-only)

[Admin only]
  ├── Admin → User Management
  └── Admin → Audit Logs
```

---

## 6. Key UI Components & Design System

### 6.1 Status Badge System
Every equipment status maps to a distinct color token:

| Status | Color |
|---|---|
| Available | `--color-status-available` (green) |
| Allocated | `--color-status-allocated` (blue) |
| In Use | `--color-status-inuse` (indigo) |
| Idle | `--color-status-idle` (amber) |
| Under Inspection | `--color-status-inspection` (yellow) |
| Under Repair | `--color-status-repair` (red) |
| Under Preventive Maintenance | `--color-status-pm` (orange) |
| Awaiting Deployment | `--color-status-awaiting` (purple) |
| In-Transport | `--color-status-transport` (cyan) |
| Decommissioned | `--color-status-decommissioned` (slate) |

### 6.2 Maintenance Alert Levels
| Level | Color |
|---|---|
| Normal (>50 hrs remaining) | green |
| Upcoming (≤50 hrs) | amber |
| Due (threshold reached) | orange |
| Overdue (threshold exceeded) | red |
| Maintenance in Progress | blue |
| Completed | green check |

### 6.3 Design Tokens (CSS custom properties)
```css
:root {
  /* Brand */
  --color-primary: hsl(220, 70%, 50%);
  --color-primary-hover: hsl(220, 70%, 42%);

  /* Surface */
  --color-bg: hsl(220, 15%, 98%);
  --color-surface: hsl(0, 0%, 100%);
  --color-surface-raised: hsl(220, 15%, 97%);
  --color-border: hsl(220, 15%, 88%);

  /* Typography */
  --color-text-primary: hsl(220, 20%, 12%);
  --color-text-secondary: hsl(220, 15%, 45%);
  --color-text-muted: hsl(220, 10%, 65%);

  /* Status tokens (as above) */
  /* Spacing scale, border-radius scale, shadow scale */
}
```

Dark mode support via `[data-theme="dark"]` attribute.

---

## 7. Contract-Aligned Screen-to-Endpoint Map

`docs/api-contract.md` and its approved `docs/openapi.yaml` are authoritative. OpenAPI `servers[0].url` is `/api/v1`; every path below is relative to that base and the client must call the resulting `/api/v1/...` URL. Request and response models, required fields, enums, errors, and query parameters must be taken from the corresponding operation in OpenAPI, not redefined in frontend code. Resource JSON responses use the contract `data`/`meta` envelope; health checks return `HealthResponse` and authorized file downloads return streams. List results use `meta.page`, `meta.pageSize`, `meta.total`, and `meta.totalPages`.

| Planned screen or action | Contract operations (append to `/api/v1`) |
|---|---|
| Login / logout / session bootstrap | `POST /auth/login`, `POST /auth/logout`, `GET /auth/session` |
| Forgot/reset/change password | `POST /auth/password/forgot`, `POST /auth/password/reset`, `POST /auth/password/change` |
| Profile view/edit | `GET /me`, `PATCH /me` |
| All six role dashboards; dashboard cards and alerts | `GET /dashboard`; supporting `GET /analytics/utilization`, `GET /analytics/idle`, `GET /analytics/availability`, `GET /analytics/demand`, `GET /maintenance/overview`, `GET /notifications/count`; Administrator widgets also use `GET /audit-events`, `GET /settings/ai`, `GET /ai/provider-status`, `GET /health/ready` where deployment access permits |
| Equipment inventory / add / edit and admin reference data/import actions | `GET /equipment`, `POST /equipment`, `PATCH /equipment/{equipmentId}`, `GET/POST /equipment-categories`, `PATCH /equipment-categories/{categoryId}`, `POST /imports/validate`, `POST /imports/{validationId}/commit`, `GET /imports/jobs/{jobId}`, `GET /equipment/{equipmentId}/availability`, `POST /equipment/{equipmentId}/status-transitions`, `POST /equipment/{equipmentId}/decommission`; export via `POST /report-exports` and job status/download routes |
| Equipment detail, maintenance history, lifecycle timeline, attachments | `GET /equipment/{equipmentId}`, `GET /equipment/{equipmentId}/timeline`, `GET /equipment/{equipmentId}/hour-readings`, `GET /equipment/{equipmentId}/maintenance`, `GET /equipment/{equipmentId}/maintenance-risk`; `GET /allocations`, `/movements`, `/breakdowns` with equipment filters; attachment operations under `/attachments` |
| Equipment contextual AI insight | `GET /equipment/{equipmentId}/ai-insights`; optionally `GET /ai/interactions/{interactionId}` for a saved interaction |
| Project list/detail/create/edit | `GET /projects`, `POST /projects`, `GET /projects/{projectId}`, `PATCH /projects/{projectId}` |
| Site list/detail/create/edit | `GET /sites`, `GET /sites/{siteId}`, `PATCH /sites/{siteId}`, `GET /projects/{projectId}/sites`, `POST /projects/{projectId}/sites` |
| Requirement list/detail/create/edit/submit/review | `GET /requirements`, `POST /requirements`, `GET/PATCH /requirements/{requirementId}`, `POST /requirements/{requirementId}/submit`, `POST /requirements/{requirementId}/review`, `GET /requirements/{requirementId}/availability` |
| Requirement AI candidates | `POST /requirements/{requirementId}/allocation-recommendations` |
| Allocation list/detail/request/draft/submit/approval/deployment/release | `GET/POST /allocations`, `GET /allocations/{allocationId}`, `PATCH /allocations/{allocationId}/draft`, `POST /allocations/{allocationId}/submit`, and `POST /allocations/{allocationId}/review`, `POST /allocations/{allocationId}/schedule`, `POST /allocations/{allocationId}/dispatch`, `POST /allocations/{allocationId}/deploy`, `POST /allocations/{allocationId}/request-release`, `POST /allocations/{allocationId}/release`, `POST /allocations/{allocationId}/cancel` |
| Movement list/detail/request/approval/dispatch/receipt | `GET/POST /movements`, `GET /movements/{movementId}`, and `POST /movements/{movementId}/approve`, `POST /movements/{movementId}/dispatch`, `POST /movements/{movementId}/receive`, `POST /movements/{movementId}/cancel` |
| Operating-hour list, submission, verification, correction, meter reset/replacement | `GET/POST /equipment/{equipmentId}/hour-readings`, `POST /hour-readings/{readingId}/verify`, `POST /hour-readings/{readingId}/corrections`, `POST /equipment/{equipmentId}/meter-events` |
| Maintenance list and 250-hour dashboard | `GET /maintenance/overview`, `GET /work-orders`, `GET /equipment/{equipmentId}/maintenance` |
| Work order create/edit/detail/start/complete/verify and task edits | `POST /work-orders`, `GET /work-orders/{workOrderId}`, `PATCH /work-orders/{workOrderId}`, `POST /work-orders/{workOrderId}/tasks`, `PATCH /work-orders/{workOrderId}/tasks/{taskId}`, `POST /work-orders/{workOrderId}/start`, `POST /work-orders/{workOrderId}/complete`, `POST /work-orders/{workOrderId}/verify`; schedule changes use `PATCH /equipment/{equipmentId}/maintenance-schedule` |
| Repair list/detail/report/status/return to service | `GET/POST /breakdowns`, `GET /breakdowns/{breakdownId}`, `POST /breakdowns/{breakdownId}/status`, `POST /breakdowns/{breakdownId}/return-to-service` |
| Notifications page and unread badge | `GET /notifications`, `GET /notifications/count`, `POST /notifications/{notificationId}/read`, `POST /notifications/read-all` |
| Reports preview and exports | `GET /reports`, `GET /reports/{type}`, `POST /report-exports`, `GET /report-exports/{exportId}`, `GET /report-exports/{exportId}/download` |
| Analytics page and demand forecasting | `GET /analytics/utilization`, `/analytics/idle`, `/analytics/availability`, `/analytics/demand` |
| Full-page AI assistant | `POST /ai/operations-assistant`, `GET /ai/interactions`, `GET /ai/interactions/{interactionId}` |
| Contextual AI: Director dashboard, idle redeployment, management summary, data quality | `POST /ai/management-summaries`, `POST /ai/idle-redeployment`, `POST /ai/data-quality-insights` |
| Contextual AI: maintenance work-order summary/risk | `POST /ai/maintenance-summaries`, `GET /equipment/{equipmentId}/maintenance-risk` |
| User administration, roles, permissions and AI provider health | `GET/POST /users`, `GET/PATCH /users/{userId}`, `POST /users/{userId}/role`, `POST /users/{userId}/status`, `POST /auth/invitations`, `GET /roles`, `GET /permissions`; `GET /ai/provider-status` (`ai.configure`) |
| Audit log | `GET /audit-events`, `GET /audit-events/{eventId}` |
| Administration: AI/notification configuration, categories, health | `GET/PATCH /settings/ai`, `GET/PATCH /settings/notifications`, category endpoints, `GET /health/ready` (administrator/internal policy) |
| Attachment upload/view/download/delete | `POST /attachments`, `GET /attachments/{attachmentId}`, `GET /attachments/{attachmentId}/download`, `DELETE /attachments/{attachmentId}` |
| Global search used by navigation and selector screens | `GET /search` |
| Liveness/readiness probes (internal; no frontend screen) | `GET /health/live`, `GET /health/ready` |

### Session and CSRF integration

Use the browser's secure server-side session cookie. The API client sends credentials (`credentials: 'include'` or Axios `withCredentials: true`); it must not add bearer/JWT interceptors, store session IDs in JavaScript, or implement token refresh. Read the in-memory CSRF value from the login response or `GET /api/v1/auth/session`; send it in `X-CSRF-Token` for every state-changing authenticated request (including logout), as specified by OpenAPI security. A `401` returns the user to login; do not retry mutations automatically. CSRF is not needed for the public login, forgot-password, or reset-password operations unless the API contract says otherwise. Follow the exact response codes and error schema in OpenAPI.

### Mapping gaps to resolve in frontend planning

All operations listed in this mapping are relative to the `/api/v1` server base in `docs/openapi.yaml`. Screen-level actions include equipment decommission/status change, allocation and movement decisions, reading verification, work-order verification, repair return-to-service, allocation draft editing/submission, and task mutations. AI tables/charts use `AIAnswer.visualizations`; provider health uses `GET /ai/provider-status` (sanitized status); allocation drafts use POST/PATCH/submit; work-order tasks use POST/PATCH. These schemas and endpoints are documented, not implemented. Notifications use in-app count polling and paginated reads; push/email/SMS/escalation are not part of the committed transport contract. Do not mock fields beyond OpenAPI schemas.

## 8. Mock Data Strategy

Mock records in `src/mocks/` must be valid examples of the OpenAPI schemas. Use the same UUID-shaped identifiers, canonical enum values, exact field names, common envelopes, pagination metadata, request bodies, and error shape as the backend. Keep mocks behind the API client so Antigravity can build and review the frontend independently.

Example list response (the record must satisfy `Equipment` in `docs/openapi.yaml`):

```json
{
  "data": [{
    "id": "2fe7b545-0e45-4d40-bdc1-78ff72fa6c10",
    "equipmentCode": "EQ-001",
    "name": "Crawler Crane CC-01",
    "categoryId": "9f719f93-4c6c-4ab7-aef5-cd5d6bad01a0",
    "type": "CRAWLER_CRANE",
    "manufacturer": "Liebherr",
    "make": "Liebherr",
    "model": "LTR 1100",
    "serialNumber": null,
    "assetTag": null,
    "ownershipType": "OWNED",
    "capacity": {"value": 100, "unit": "TONNE"},
    "specifications": {"boomLengthM": 52},
    "acquiredOn": "2021-04-12",
    "currentStatus": "IN_USE",
    "currentLocation": {"kind": "SITE", "projectId": "2a47ee69-7c11-4fda-bdc7-d83c305a1520", "siteId": "07cd7051-801a-4733-947e-72bf846ae4fb", "label": "North Site"},
    "currentProjectId": "2a47ee69-7c11-4fda-bdc7-d83c305a1520",
    "currentSiteId": "07cd7051-801a-4733-947e-72bf846ae4fb",
    "latestVerifiedHours": 1847,
    "lastMaintenanceAt": "2026-08-15T09:30:00Z",
    "lastMaintenanceHours": 1650,
    "nextMaintenanceThreshold": 1900,
    "maintenanceIntervalHours": 250,
    "responsibleDepartment": "Plant",
    "remarks": null,
    "createdAt": "2026-03-01T10:00:00Z",
    "updatedAt": "2026-10-11T08:30:00Z"
  }],
  "meta": {"requestId":"req_01JEXAMPLE","page":1,"pageSize":25,"total":1,"totalPages":1}
}
```

This is the complete OpenAPI `PagedEquipmentResponse` example. `equipmentCode` is a human-readable code; `id`, category, project and site references are UUIDs. Do not use legacy values such as `owned`, `In Use`, `currentOperatingHours`, `lastMaintenanceDate`, or `maintenanceAlertLevel`. Use only the fields and enums defined in the relevant OpenAPI schema. Mock errors use `{ "error": { "code", "message", "requestId", "details?" } }`; lists always use `data` plus `meta.page/pageSize/total/totalPages`.

Notification counts come from `GET /notifications/count`. Export mocks model a synchronous private file response (`200`) for up to 25,000 result rows, or an asynchronous `202` `QUEUED` job with status polling and private download for larger results. Reporting uses Asia/Kolkata, INR, and inclusive business-date bounds. AI mocks use `AIAnswer` and must include status, recommendation evidence, freshness, missing information, uncertainty, and provider fallback metadata as defined in OpenAPI. Mock workflow actions must reflect allowed status transitions and conflict/validation errors.

The API client uses the secure session-cookie and CSRF behavior in §7. No token-refresh behavior is part of the mock or integration contract.

## 9. Role-Based Access Control (Frontend)

Frontend visibility is a convenience only; backend authorization is authoritative. Use exactly these wire values from `HumanRole`: `ADMINISTRATOR`, `PROJECT_DIRECTOR`, `PROJECT_MANAGER`, `SITE_SUPERVISOR`, `MAINTENANCE_ENGINEER`, `MANAGEMENT`. UI labels may be friendly display text, but map them to these canonical values. The six role names in the approved specification are preserved; there is no `AUDITOR` role.

Use the exact case-sensitive permission keys from `PermissionKey` in OpenAPI (48 keys). Do not define aliases such as `equipment.view`, `allocation.create`, `ai.view`, or old kebab-case role slugs. Load the effective permission array from `/api/v1/auth/session` and gate actions by permission, scope, and valid workflow state. The frontend must not infer permission by role alone or send role/scope claims as authorization evidence.

## 10. 250-Hour Maintenance Calculation (Frontend Display)

The deterministic calculation lives in `src/utils/maintenanceCalc.js` for display-only purposes. The backend remains authoritative.

```js
export function getMaintenanceDisplay(summary) {
  // summary is the API MaintenanceSummary; missing verified hours remain unavailable.
  if (!summary || summary.currentVerifiedHours == null || summary.hoursUntilNextMaintenance == null) {
    return { alertLevel: summary?.alertLevel ?? null, progressPercent: null };
  }
  const progressPercent = summary.intervalHours > 0 && summary.hoursSinceMaintenance != null
    ? Math.min(100, Math.max(0, (summary.hoursSinceMaintenance / summary.intervalHours) * 100))
    : null;
  return { alertLevel: summary.alertLevel, progressPercent };
}
```

---

## 11. Phased Build Plan

### Phase F1 — Foundation *(~2–3 days)*
- [ ] Initialize the planned React + Vite project in `frontend/` (Antigravity-owned).
- [ ] Install dependencies
- [ ] Set up `index.css` with full design token system
- [ ] Build `AppShell`, `Sidebar`, `Topbar`, `MobileNav`
- [ ] Implement `AuthContext`, login page, `ProtectedRoute`
- [ ] Set up React Router with all route definitions
- [ ] Implement mock API layer with `USE_MOCK` flag

### Phase F2 — Core UI Primitives *(~2 days)*
- [ ] `Table`, `Pagination`, `SearchBar`, `FilterPanel`
- [ ] `Badge`, `StatusBadge`, `Button`, `Card`
- [ ] `Modal`, `Drawer`, `ConfirmDialog`
- [ ] `FormField`, `Select`, `DatePicker`, `FileUpload`
- [ ] `EmptyState`, `LoadingSpinner`, `ErrorBoundary`

### Phase F3 — Role-Specific Dashboards *(~2 days)*
- [ ] 6 dashboard variants with mock KPI data
- [ ] `FleetStatusChart` (donut)
- [ ] `MaintenanceGauge` (250-hr ring)
- [ ] KPI cards with trend arrows

### Phase F4 — Equipment Module *(~2 days)*
- [ ] Equipment Inventory list page with all filters
- [ ] Equipment Detail page (all tabs: specs, history, maintenance, AI)
- [ ] Equipment Add/Edit form (multi-step)
- [ ] `LifecycleTimeline` component

### Phase F5 — Projects, Sites, Allocations *(~2 days)*
- [ ] Project & Site CRUD pages
- [ ] Allocation list, detail, new allocation with AI recommendations panel
- [ ] Movement list and detail with dispatch/arrival confirmation

### Phase F6 — Operations *(~2 days)*
- [ ] Operating-hour submission and verification
- [ ] Maintenance work order list, detail, form
- [ ] Maintenance dashboard (gauge grid)
- [ ] Breakdown reporting and repair tracking

### Phase F7 — Requirements, Notifications, Reports *(~2 days)*
- [ ] Requirement planning forms and AI candidate display
- [ ] Notifications page and bell drawer
- [ ] Reports page with type selector, filters, export (xlsx/PDF)
- [ ] Analytics page with charts

### Phase F8 — AI Assistant *(~1–2 days)*
- [ ] Full-page AI chat interface
- [ ] Inline AI panels on equipment detail, requirements, maintenance
- [ ] AI recommendation cards

### Phase F9 — Admin & Polish *(~1–2 days)*
- [ ] User management CRUD
- [ ] Audit log page
- [ ] Profile page
- [ ] Dark mode toggle
- [ ] Mobile responsiveness pass
- [ ] Loading/empty/error states everywhere

### Phase F10 — API Integration *(after backend contract delivery and approval)*
- [ ] Replace `USE_MOCK = true` with real API calls
- [ ] Implement the approved secure server-side cookie session and CSRF contract; no JWT or refresh-token flow.
- [ ] Send cookies with requests, keep CSRF token in memory, and handle 401/403 using the documented contract; never persist session credentials in frontend storage.
- [ ] Align all mock data fields, enums, pagination, and envelope shapes with the approved `openapi.yaml`
- [ ] End-to-end workflow verification against running backend

---

## 12. Contract Decisions and Remaining Approvals

The API contract and OpenAPI 3.1 document are authoritative. Vercel is selected as hosting platform; prefer bom1 for eligible compute subject to configuration and verification. The frontend uses Vercel's global CDN, so this does not establish India-only residency. API runtime, database, private storage, backups, logs, and AI provider locations must be verified separately under API contract §§2 and 14.9. Reporting is approved as Asia/Kolkata, INR, inclusive business dates, and a 25,000-row synchronous export threshold. Frontend code and mocks must follow the approved schemas.

| Earlier question | Contract answer |
|---|---|
| Authentication, login response, token refresh | `docs/api-contract.md` §4 and §6 Authentication and profile; OpenAPI `SessionCookie`, `CsrfHeader`, and `SessionResponse`. Secure server-side cookie session plus CSRF; no JWT, bearer interceptor, or refresh flow. |
| Pagination | Contract §3 Common response envelopes/list parameters; OpenAPI `PageMeta`. `data` array and `meta:{requestId,page,pageSize,total,totalPages}`. |
| Equipment detail nesting | Contract §6 equipment routes. Equipment detail is a record/current summary; timeline, readings, maintenance, allocations, movements and breakdowns are separate scoped calls. |
| Allocation approval side effects | Contract §6 allocation review and §7 transitions; API contract §14.2 is APPROVED. Project Managers request, Project Directors approve/reject, no self-approval; conflicting reservations are checked transactionally on inclusive service dates. Draft/submitted records do not reserve. |
| Operating-hour verification | Contract §6 Operating hours; API contract §14.1 is APPROVED. Maintenance Engineers verify within assigned scope and cannot verify their own submissions. Imported readings remain SUBMITTED until verified. |
| Maintenance calculation | Contract §§2, 7. API supplies verified hours and `maintenanceSummary`; backend computes 250-hour cycle/alerts. Frontend may display but not establish official values. |
| AI response streaming | Contract §6 AI operations. Batch JSON response; no SSE/streaming contract. Provider fallback and centralized business rules are in §11. |
| Notification delivery/count | Contract §6 notifications. Poll `GET /notifications/count` and read `/notifications`; API contract §14.10 approves in-app polling as initial mechanism; external channels are not approved. |
| File upload shape | Contract §6 attachments and OpenAPI multipart `AttachmentUpload`; private authorized owner-scoped storage/download. API contract §14.4 approves PDF/JPEG/PNG/CSV, 25 MiB, scan quarantine, private owner-scoped access, and retention/deletion policy. |
| Reports/exports | Contract §6 reports. JSON preview; CSV/XLSX/PDF exports return a synchronous private file stream up to 25,000 rows, or an asynchronous job above that threshold; date bounds are inclusive in Asia/Kolkata and currency is INR. No byte-size cap is set. |
| Enums | Contract §3 and OpenAPI schemas. Canonical enum values are uppercase; use schema values verbatim. |
| Scoped access | Contract §4 and §6. Server filters/authorizes every query by effective project/site scope; frontend filters are for UX and do not grant access. API contract §14.3 approves backend-enforced project/site scope and Administrator grants. |

### Policy status and implementation gate

The authoritative status register is in `docs/api-contract.md` §14: reporting is approved and Vercel is selected, while production service locations and Cemindia Projects Limited's residency requirements remain to be verified. The API additions for AI visualizations, provider health, allocation drafts, work-order tasks, and historical imports are documented contracts only; they are not implemented. Notification delivery is in-app polling only; external channels are not approved.

Production deployment remains gated on verification of component-specific regions and confirmation that cross-border processing satisfies Cemindia Projects Limited's requirements. Explicit implementation authorization is also required. Reporting policy is decided; its corresponding schemas are documentation only and are not implemented.

## 13. What Will NOT Be Implemented (Frontend Scope)

- No backend API servers, database, or ORM
- No backend-owned API or session service; authentication/session state is owned by the backend contract
- No server-side rendering
- No backend business rule enforcement
- No AI provider integration (only UI for displaying AI responses)
- No Git operations
- No deployment pipeline

---

## User Review Required

> [!IMPORTANT]
> **Approval needed before implementation starts.**
> 
> Please confirm or request changes to:
> 1. The technology stack choices (React + Vite, React Query, Recharts, etc.)
> 2. The screen inventory — are any screens missing or out of scope for the prototype?
> 3. The API contract/OpenAPI package; reporting policy is approved, while production service locations and residency requirements remain to be verified
> 4. The phased build sequence — any phases to reprioritize?
> 5. The visual direction — dark mode by default, or light mode default with dark mode toggle?

> [!NOTE]
> **Current holding instructions (from user, 2026-10-11):**
> - Preserve React + Vite architecture and existing screen inventory.
> - Treat `docs/api-contract.md` and `docs/openapi.yaml` as the current contract package; review/approval remains required before frontend implementation.
> - Use secure server-side session cookies and CSRF protection; no JWT/token-refresh assumption.
> - Align endpoint paths, role identifiers, mock-data fields, enums, pagination, and response envelopes with the approved contract.
> - Keep mock data isolated and API calls behind the API client.
> - Do not modify backend files, redesign unrelated parts of the project, or perform Git operations.
