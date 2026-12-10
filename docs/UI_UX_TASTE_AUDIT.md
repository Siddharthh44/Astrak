# Astrak Enterprise UI/UX Design & Taste Audit

**Audit Date:** November 20, 2026  
**Target Application:** Astrak Enterprise Equipment & Fleet Operations Management Platform (Cemindia Projects Limited)  
**Tech Stack:** React 18 + Vite, TypeScript, Recharts, Node.js/Express, PostgreSQL (Neon)  
**Design System Baseline:** Phase 6.2 Industrial UI Overhaul (Warm limestone, porcelain, oxblood, graphite, copper palette; Plus Jakarta Sans + Inter)  
**Auditor Methodology:** `taste-skill` Anti-Slop & Professional Enterprise UI/UX Evaluation Framework  

---

## Executive Summary

Astrak has established a solid architectural foundation and a purposeful brand direction (Phase 6.2 industrial palette: oxblood red `#991b1b`, warm amber `#d97706`, graphite `#0f172a`, porcelain `#ffffff`, limestone `#f8fafc`). However, as an enterprise platform serving heavy machinery operators, site supervisors, maintenance engineers, and project directors aged 30–60, the interface currently suffers from template-driven generic dashboard cards, underutilized data visualization, insufficient information density for operational workflows, rigid light/dark mode contrast boundaries, and incomplete micro-interactions.

This comprehensive audit critically evaluates the existing implementation across six core dimensions and provides 15 high-impact, actionable improvements, role-specific dashboard prescriptions, design system enhancements, and a phased implementation roadmap.

---

## A. Overall UI/UX Score & Dimension Breakdown

**Overall Score: 7.2 / 10** *(Solid enterprise foundation with strong brand identity, but requires refinement in data density, chart sophistication, interaction feedback, and role-tailored workflow ergonomics).*

| Dimension | Score / 10 | Justification & Verified Observations |
|---|---|---|
| **Visual Identity** | **8.2 / 10** | Strong industrial brand identity established via oxblood primary (`#991b1b`), warm amber accents, and Plus Jakarta Sans typography. However, card styling feels conventional and boxy; borders and shadow contrast can be harsh in dark mode (`[data-theme="dark"]`). |
| **Usability & Ergonomics** | **7.0 / 10** | Good typography sizing (`16px` base, professional readability for ages 30–60). Navigation sidebar is clear, but deep operational workflows (e.g., 250h PM verification, hour reading submission, equipment movement logs) require excessive clicks and lack inline quick actions. |
| **Dashboard Quality** | **6.8 / 10** | KPI cards are generic metric boxes. Role-based dashboards (`DashboardPage.jsx`) render similar stat grids regardless of whether the persona is a Site Supervisor tracking daily hours or a Project Director monitoring multi-site financial allocations. |
| **Data Visualization** | **6.5 / 10** | Recharts usage is sparse or basic. Existing charts lack contextual tooltips, comparative benchmarks, utilization thresholds (e.g., operating hours vs. 250h maintenance cycle), and clear categorical color coding. |
| **Accessibility (a11y)** | **7.2 / 10** | Clean heading hierarchy, explicit form labels, and focus rings present in CSS. However, color-only status indicators (e.g., maintenance alerts, equipment states) need stronger iconographic reinforcement for high-glare outdoor site environments. |
| **Design Consistency** | **7.5 / 10** | Design tokens (`:root` variables in `index.css`) are well-structured. Minor inconsistencies exist between custom buttons/badges across secondary pages and the main AppShell layouts. |

---

## B. Top 15 Specific UI/UX Improvements

### 1. Transform KPI Cards into Actionable Sparkline/Trend Tiles
- **Current Problem:** KPI cards (`DashboardPage.jsx`) display static numbers with generic percentages.
- **Why it hurts:** Operators cannot discern velocity, trend direction, or anomalies at a glance.
- **Proposed Improvement:** Embed mini sparklines and threshold status indicators directly into KPI cards.
- **Expected Impact:** Immediate operational awareness of utilization spikes or maintenance backlogs.
- **Priority:** High | **Complexity:** Medium
- **Files/Components:** `frontend/src/pages/dashboard/DashboardPage.jsx`, `frontend/src/components/ui/`

### 2. Context-Aware Role Dashboards (Replace Uniform Stat Grids)
- **Current Problem:** All six roles render broadly similar top-level metric cards.
- **Why it hurts:** A Site Supervisor needs immediate access to daily operating hours and breakdown logging, while a Project Director needs financial allocation and fleet utilization rates.
- **Proposed Improvement:** Tailor layout composition, metric hierarchy, and primary call-to-actions per role (`ROLE_LABELS`).
- **Expected Impact:** Reduced cognitive load and zero unnecessary navigation clicks for field professionals.
- **Priority:** Critical | **Complexity:** High
- **Files/Components:** `frontend/src/pages/dashboard/DashboardPage.jsx`, `frontend/src/utils/constants.js`

### 3. Equipment Utilization & 250h Maintenance Matrix Chart
- **Current Problem:** Maintenance tracking is displayed as a simple list of alerts without visual progression toward the 250-hour preventive maintenance (PM) threshold.
- **Why it hurts:** Engineers cannot easily forecast when multiple machines will hit PM simultaneously, risking site bottlenecks.
- **Proposed Improvement:** Implement a dual-axis Recharts scatter/bar chart mapping operating hours vs. remaining hours to the 250h threshold with color-coded risk bands.
- **Expected Impact:** Proactive maintenance scheduling, preventing unexpected equipment downtime.
- **Priority:** Critical | **Complexity:** High
- **Files/Components:** `frontend/src/pages/maintenance/MaintenanceListPage.jsx`, `frontend/src/pages/analytics/AnalyticsPage.jsx`

### 4. Inline Quick-Actions on Data Tables
- **Current Problem:** Tables across Equipment, Projects, and Maintenance require opening detail modals or navigating to separate pages just to update status or record hours.
- **Why it hurts:** Unnecessary page transitions slow down site supervisors entering operational data in the field.
- **Proposed Improvement:** Add hover-reveal inline action bars (e.g., Quick Log Hours, Assign Project, Schedule PM) directly within table rows.
- **Expected Impact:** 50% reduction in interaction friction for high-frequency data tasks.
- **Priority:** High | **Complexity:** Medium
- **Files/Components:** `frontend/src/pages/equipment/EquipmentListPage.jsx`, `frontend/src/pages/operating-hours/OperatingHourListPage.jsx`

### 5. Outdoor High-Contrast Mode & Glare Reduction
- **Current Problem:** Default dark mode uses deep navy `#0b1120` with subtle gray borders that can wash out in bright outdoor sunlight on mobile/tablet devices at project sites.
- **Why it hurts:** Site supervisors and maintenance engineers working outdoors struggle with screen legibility.
- **Proposed Improvement:** Add an explicit High-Contrast Field toggle or refine dark theme background tokens to pure matte dark slate with high-luminance text and crisp borders.
- **Expected Impact:** Flawless readability in extreme outdoor lighting conditions.
- **Priority:** Medium | **Complexity:** Low
- **Files/Components:** `frontend/src/index.css`, `frontend/src/components/layout/Topbar.jsx`

### 6. Rich Interactive Tooltips & Legend Filtering in Recharts
- **Current Problem:** Charts lack interactive legends and custom tooltips showing contextual asset metadata (e.g., serial number, site name, last operator).
- **Why it hurts:** Users see aggregated numbers without being able to drill down into underlying equipment units.
- **Proposed Improvement:** Build custom HTML tooltips for Recharts components supporting click-to-filter and drill-down navigation.
- **Expected Impact:** Seamless transition from macro analytics to micro asset inspection.
- **Priority:** Medium | **Complexity:** Medium
- **Files/Components:** `frontend/src/pages/analytics/AnalyticsPage.jsx`, `frontend/src/pages/reports/ReportsPage.jsx`

### 7. Streamlined Hour-Reading Verification Flow
- **Current Problem:** Operating hour verification by Maintenance Engineers is buried behind multiple menu layers.
- **Why it hurts:** Delays official hour sign-offs, blocking downstream billing and maintenance schedules.
- **Proposed Improvement:** Create a dedicated "Verification Queue" widget on the Maintenance Engineer and Site Supervisor dashboards with one-click approve/reject actions and inline reason capture for rejections.
- **Expected Impact:** Faster verification turnaround and strict adherence to the 250h PM baseline.
- **Priority:** High | **Complexity:** Medium
- **Files/Components:** `frontend/src/pages/operating-hours/OperatingHourListPage.jsx`, `frontend/src/pages/dashboard/DashboardPage.jsx`

### 8. Enhanced Skeleton Loaders & Optimistic UI Feedback
- **Current Problem:** Standard fallback text (`"Loading role dashboard metrics..."`) creates perceived latency and layout jank during async API requests.
- **Why it hurts:** Makes the application feel sluggish, especially over cellular site connections.
- **Proposed Improvement:** Implement shimmering skeleton card components matching exact dashboard and table layouts.
- **Expected Impact:** Perceived performance boost and elimination of layout shift.
- **Priority:** Medium | **Complexity:** Low
- **Files/Components:** `frontend/src/components/ui/`, `frontend/src/pages/dashboard/DashboardPage.jsx`

### 9. Interactive Fleet Geographic & Site Allocation Matrix
- **Current Problem:** Project allocation and site distribution are presented purely as text tables or static lists.
- **Why it hurts:** Difficult to visualize heavy equipment deployment across geographically dispersed infrastructure sites (e.g., Dam sites, Highway projects, Tunneling sites).
- **Proposed Improvement:** Introduce a structured Site-Equip Matrix card view grouping assets by Project Site with capacity utilization meters.
- **Expected Impact:** Clear visual understanding of fleet deployment bottlenecks and surplus units.
- **Priority:** High | **Complexity:** High
- **Files/Components:** `frontend/src/pages/projects/ProjectListPage.jsx`, `frontend/src/pages/sites/SiteListPage.jsx`

### 10. Empty States with Direct Call-to-Action
- **Current Problem:** Empty states (e.g., zero notifications, filtered equipment list returning no results) show generic placeholder text.
- **Why it hurts:** Dead ends leave users unsure of how to proceed.
- **Proposed Improvement:** Design structured empty states featuring illustrative icons, clear explanatory text, and a direct primary action button (e.g., "Register New Equipment" or "Clear Filters").
- **Expected Impact:** Better user guidance and recovery from search/filter dead ends.
- **Priority:** Low | **Complexity:** Low
- **Files/Components:** All list and notification pages.

### 11. Refined Breadcrumb Navigation & Page Headers
- **Current Problem:** Deep pages lack consistent breadcrumb trails, making it easy to lose context within multi-level management hierarchies.
- **Why it hurts:** Users must rely entirely on the sidebar, causing disorientation when jumping between equipment details, maintenance logs, and project sites.
- **Proposed Improvement:** Standardize a breadcrumb header component across all secondary and detail views (`Dashboard > Equipment > EQ-HYD-882 > Maintenance`).
- **Expected Impact:** Instant spatial awareness and 1-click hierarchy traversal.
- **Priority:** Medium | **Complexity:** Low
- **Files/Components:** `frontend/src/components/layout/Topbar.jsx`, `frontend/src/components/layout/AppShell.jsx`

### 12. Notification Center with Severity Grouping & Quick Resolution
- **Current Problem:** Notifications are rendered in a flat list without clear prioritization between critical maintenance overdues and routine system updates.
- **Why it hurts:** Urgent alerts (e.g., 250h PM overdue) can be missed among low-priority informational logs.
- **Proposed Improvement:** Group notifications by Severity (Critical, Warning, Info) with unread count badges and direct action buttons (e.g., "View Work Order", "Acknowledge").
- **Expected Impact:** Zero missed critical equipment alerts.
- **Priority:** High | **Complexity:** Medium
- **Files/Components:** `frontend/src/pages/notifications/NotificationsPage.jsx`

### 13. Form Input Validation & Error State Polish
- **Current Problem:** Forms (such as login, equipment registration, hour submission) lack inline field-level validation feedback and clear error summary banners.
- **Why it hurts:** Users only discover validation errors upon submission, causing frustration.
- **Proposed Improvement:** Implement real-time Zod-aligned inline validation, clear red error border states, and helper text directly beneath input fields.
- **Expected Impact:** Elimination of form submission errors and smoother data entry.
- **Priority:** Medium | **Complexity:** Medium
- **Files/Components:** `frontend/src/pages/auth/LoginPage.jsx`, form components across pages.

### 14. Responsive Layout & Mobile/Tablet Ergonomics
- **Current Problem:** While desktop views (`1440px`) are spacious, complex data tables and multi-column grid layouts on tablets (`768px`) or mobile devices (`390px`) can cause horizontal scrolling or cramped button groups.
- **Why it hurts:** Site engineers using tablets in the field face awkward touch targets and clipped data columns.
- **Proposed Improvement:** Implement responsive card-stack views for data tables on viewports below `768px`, ensuring minimum touch target heights of `44px`.
- **Expected Impact:** Flawless mobile and tablet usability for field staff.
- **Priority:** High | **Complexity:** Medium
- **Files/Components:** `frontend/src/index.css`, `frontend/src/components/layout/AppShell.jsx`

### 15. Standardized Micro-Interactions & Hover Feedback
- **Current Problem:** Buttons and cards have basic CSS transitions but lack tactile press feedback and subtle elevation changes on hover.
- **Why it hurts:** The interface feels slightly static and disconnected from modern enterprise SaaS standards.
- **Proposed Improvement:** Apply precise micro-interactions (card elevation lift on hover, button press-down scale, smooth focus rings) conforming to `tasteskill` motion principles.
- **Expected Impact:** Enhanced tactile feel and polished application responsiveness.
- **Priority:** Low | **Complexity:** Low
- **Files/Components:** `frontend/src/index.css`

---

## C. Dashboard-Specific Recommendations

### 1. Project Director (`PROJECT_DIRECTOR`)
- **Focus:** Multi-site financial allocation, fleet deployment efficiency, major capital equipment status, and high-severity risk items.
- **Recommendations:**
  - Replace generic stat cards with a **Fleet ROI & Utilization Summary Bar** and a **Site Deployment Heatmap**.
  - Add a dedicated **Capital Expenditure vs. Maintenance Cost** trend chart.
  - Provide 1-click export for executive board reports.

### 2. Project Manager (`PROJECT_MANAGER`)
- **Focus:** Operational project schedules, equipment availability requests, site-to-site movements, and allocation approvals.
- **Recommendations:**
  - Feature an **Allocation Request Queue** with pending approval badges and conflict-detection warnings.
  - Display a **Project Equipment Timeline Gantt / Allocation Grid**.
  - Quick action to request additional excavators, cranes, or dump trucks for active project sites.

### 3. Site Supervisor (`SITE_SUPERVISOR`)
- **Focus:** Daily operating hour logging, fuel/idle monitoring, equipment readiness, and immediate field issues.
- **Recommendations:**
  - Emphasize a prominent **Daily Operating Hour Quick-Entry Panel** with barcode/equipment ID scanner shortcut.
  - Clear visual indicators for equipment status (`AVAILABLE`, `IN_USE`, `IDLE`, `REPAIR`).
  - Streamlined button to report breakdowns or request emergency maintenance.

### 4. Maintenance Engineer (`MAINTENANCE_ENGINEER`)
- **Focus:** 250h preventive maintenance schedules, work order lifecycles, spare parts availability, and hour reading verification.
- **Recommendations:**
  - Prominent **250h PM Countdown Meter** for every active machine in the fleet.
  - **Hour Reading Verification Inbox** with side-by-side comparison of prior readings and submitted values.
  - Work order kanban board (`DRAFT`, `SCHEDULED`, `IN_PROGRESS`, `AWAITING_PARTS`, `AWAITING_VERIFICATION`, `COMPLETED`).

### 5. Management (`MANAGEMENT`)
- **Focus:** High-level operational analytics, fleet health overview, strategic asset deployment, and compliance audit summaries.
- **Recommendations:**
  - Executive summary dashboard featuring **Fleet Availability Percentage**, **Total Operating Hours YTD**, and **Maintenance Cost per Machine**.
  - High-contrast visual charts with clear export options for stakeholder reviews.

### 6. Administrator (`ADMINISTRATOR`)
- **Focus:** System health, role-based access control (RBAC) integrity, audit logs, and security compliance.
- **Recommendations:**
  - Real-time **System Invariant & API Health Monitor** (`/api/v1/health/live`, database connection pool, CSRF/session security).
  - Searchable **Audit Log Stream** with filter by actor, action type, and timestamp.
  - User and permission management matrix adhering strictly to the 6 canonical roles and 48 permission keys.

---

## D. Design System Recommendations

1. **Typography Hierarchy:**
   - Retain `Plus Jakarta Sans` for headings and `Inter` for body text.
   - Introduce strict type scale tokens: Display (`2.25rem`), H1 (`1.75rem`), H2 (`1.375rem`), H3 (`1.125rem`), Body (`1rem`), Caption (`0.8125rem`), Micro (`0.75rem`).
   - Enforce minimum font contrast ratios exceeding WCAG AA standards in both light and dark modes.

2. **Color Token Refinement:**
   - Strengthen the brand oxblood primary (`#991b1b` light / `#ef4444` dark) with refined hover states.
   - Eliminate any unintentional purples or discordant hues; ensure neutral slate and cool gray scales harmonize with the warm limestone base (`#f8fafc`) and porcelain surfaces (`#ffffff`).
   - Add explicit high-contrast tokens for outdoor readability.

3. **Component Architecture:**
   - Standardize card components into three distinct variants: `.card` (standard container), `.card-interactive` (elevates on hover with a 2px upward shift), and `.kpi-card` (features embedded trend indicators and sparklines).
   - Ensure all buttons adhere to unified padding, radius (`--radius-md`), and clear verb-object copywriting rules.

4. **Chart Styling (Recharts):**
   - Adopt a unified brand palette for charts: Oxblood (`#991b1b`), Warm Amber (`#d97706`), Forest Green (`#059669`), Slate Blue (`#2563eb`), and Neutral Gray (`#64748b`).
   - Ensure all charts include responsive containers, accessible tooltips, and clear axis labels without truncated numbers.

5. **Layout & Spacing Grid:**
   - Maintain a strict 8px base spacing grid (`--space-1` through `--space-12`).
   - Ensure equal left and right content margins across all viewports (`1440px`, `1024px`, `768px`, `390px`).

---

## E. Implementation Roadmap

### Phase 1: High-Impact Operational Ergonomics (Weeks 1–2)
- Implement inline quick-actions on data tables (Equipment, Operating Hours).
- Streamline the Maintenance Engineer hour verification queue.
- Redesign KPI cards with sparkline trends and threshold indicators.

### Phase 2: Role-Tailored Dashboard Differentiation (Weeks 3–4)
- Customize dashboard composition per role (`PROJECT_DIRECTOR`, `PROJECT_MANAGER`, `SITE_SUPERVISOR`, `MAINTENANCE_ENGINEER`, `MANAGEMENT`, `ADMINISTRATOR`).
- Implement the 250h PM countdown matrix and risk-banded maintenance charts.

### Phase 3: Data Visualization & Analytics Polish (Weeks 5–6)
- Upgrade Recharts implementations with branded color palettes and interactive tooltips.
- Add Site-Equipment allocation matrices and geographic deployment summaries.
- Enhance notification center with severity grouping and direct resolution actions.

### Phase 4: Mobile Ergonomics & Micro-Interactions (Weeks 7–8)
- Optimize mobile/tablet viewports (`768px`, `390px`) with card-stack layouts and 44px touch targets.
- Apply tactile hover micro-animations and polished skeleton loaders.
- Conduct final accessibility and contrast audits.
