# Astrak — Enterprise UI/UX Redesign Report

**Date:** 2026-12-10  
**Branch:** `feat/enterprise-ui-redesign` (merged to `main` after verification)  
**Pre-Redesign Recovery Tag:** `astrak-pre-ui-redesign` (`ccf856e`)  

## 1. Design Direction & System
- **Visual Identity:** Retained Astrak's crimson primary (`#991b1b`), slate-900/50 surfaces (`#0f172a` text, `#f8fafc` canvas, `#ffffff` cards, `#e2e8f0` borders), and `Plus Jakarta Sans` / `Inter` typography with tabular numerals for metrics.
- **Centralized Design System:** Extended `frontend/src/index.css` with reusable enterprise component classes (`page-header`, `kpi-grid`, `kpi-card`, `filter-bar`, `table-wrapper`, `data-table`, `status-badge--*`, `tabs-bar`, `state-box`, `drawer-panel`, `modal-card`, `env-pill`).

## 2. Reusable Component Inventory (`frontend/src/components/ui/`)
- `PageHeader.jsx` — Standardized page title, description, badge, and right-aligned actions.
- `KpiCard.jsx` — Metric cards with tabular numbers, semantic icons, and optional navigation links.
- `DataTable.jsx` — Sticky-header responsive table with sorting, pagination, skeleton loading, empty state, and error state.
- `Drawer.jsx` & `ConfirmDialog.jsx` — Accessible slide-over detail drawers and confirmation dialogs with Escape-key support.
- `Tabs.jsx` — Accessible tablist with optional item counts.
- `StateBoxes.jsx` (`EmptyState`, `ErrorState`) — Consistent empty and error states with retry actions.
- `StatusBadge.jsx` (`formatEnumLabel`) — Centralized mapping converting raw backend enums (`UNDER_PREVENTIVE_MAINTENANCE`, `IN_USE`, `SUBMITTED`, `AWAITING_VERIFICATION`, etc.) into readable labels with semantic colors and dot indicators.

## 3. Application Shell & Redesigned Pages
- **Shell** (`AppShell.jsx`, `Sidebar.jsx`, `Topbar.jsx`): Added collapsible sidebar groups, sidebar collapse toggle, dynamic route breadcrumbs, `Demo Environment` indicator pill, live notification bell badge, and user initials avatar.
- **Equipment Master** (`EquipmentOperations.jsx`): Replaced raw text lists and `<pre>` JSON dumps with `DataTable`, `StatusBadge`, and a tabbed `Drawer` (Overview, Availability, Timeline).
- **Movement Logs** (`MovementListPage.jsx`): Replaced unstyled cards and raw UUIDs with `PageHeader`, `DataTable`, human-readable equipment/project names, `Drawer` for movement requests, and `ConfirmDialog` for cancellations.
- **Utilization Analytics** (`LiveAnalyticsPage.jsx`): Added `PageHeader`, `KpiCard` metrics, Recharts `BarChart` of verified operating hours by equipment, and structured `DataTable` views for idle/demand analysis while preserving truthful `unavailableReason` notices.
- **Notification Centre** (`LiveNotificationsPage.jsx`): Added `PageHeader`, `Tabs` (All / Unread / Read), category icons, `StatusBadge`, and deep-links to related records.
- **Attachments** (`AttachmentPanel.jsx`): Added table view via `GET /attachments` with download actions and quarantine scan status.
- **AI Operations** (`AIAssistantPage.jsx`): Added `PageHeader`, provider configuration status banner, suggested operational prompts, and `DataTable` for interaction history.
- **Repairs, Reports & User Admin** (`RepairListPage.jsx`, `LiveReportsPage.jsx`, `LiveUsersPage.jsx`): Upgraded to `PageHeader`, `DataTable`, `StatusBadge`, and `Drawer` workflows.

## 4. Verification
- `npm run build` (`vite build`) and `npm test` in `frontend` executed on the redesigned codebase.
- All six canonical roles, RBAC restrictions, CSRF protection, and PostgreSQL-backed APIs remain intact with zero runtime mock data.
