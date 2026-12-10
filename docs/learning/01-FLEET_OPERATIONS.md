# Fleet operations implementation

## Screens and source

The existing React router in `frontend/src/App.jsx` uses the fleet pages and the shared authenticated Axios client. `auth/AuthContext.jsx` obtains effective permissions and scope from the session; `api/client.js` attaches the in-memory CSRF token to mutations. The backend remains authoritative for permissions and scope.

- Projects and sites: `pages/projects/ProjectListPage.jsx`, `pages/sites/SiteListPage.jsx`, and `components/ui/RegistryManagement.jsx` list scoped records and create or edit basic code, name, location and status through `/projects`, `/projects/{id}/sites`, and `/sites/{id}`.
- Inventory: `pages/equipment/EquipmentListPage.jsx` registers and edits equipment, including type and scalar JSON specifications. `EquipmentOperations.jsx` filters by category, creates categories, assigns a category, reads details, timeline and inclusive-date availability through `/equipment`, `/equipment-categories`, `/equipment/{id}`, `/timeline`, and `/availability`.
- Requirements: `pages/requirements/RequirementListPage.jsx` creates and edits drafts, category and scalar specifications, submits, and reviews with versions. Candidate recommendations use `POST /requirements/{id}/allocation-recommendations`; this is an AI endpoint and may return unavailable. It does not reserve equipment. Links open the allocation screen with the requirement selected.
- Allocations: `pages/allocations/LiveAllocationPage.jsx` creates and submits requests, including an approved or partially fulfilled requirement link, and provides review, scheduling, dispatch, deployment, release and cancellation where the lifecycle and permissions allow. The server validates requirement scope, category, type and specifications, holds and overlapping dates. Dispatch creates an allocation-owned movement and deployment receives it; do not repeat those actions in the movement screen.
- Independent movements: `pages/movements/MovementListPage.jsx` requests, approves, dispatches, receives and cancels unlinked movements via `/movements`. Linked records are visible but their transitions are deliberately disabled here. Movement actions send `expectedVersion`.

Business date inputs stay as `YYYY-MM-DD` strings. The backend uses inclusive ranges and determines next-day eligibility after release; the frontend does not adjust end dates or calculate eligibility locally. Requirements and movement actions and allocation review/submit/release pass the versions accepted by their API. Other allocation action schemas do not accept a client version; server lifecycle checks still apply. A 409 is presented as a conflict requiring refresh.

## Data relationships

In `backend/prisma/schema.prisma`, each site belongs to a project. Equipment and requirements may reference an equipment category. Requirements belong to a project, may belong to a site and hold type/specifications and business dates. An allocation identifies equipment, project and optional site and requirement; its linked movements refer to that allocation. A movement references equipment and stores source and destination location snapshots. Scope and relationship validation is enforced in the corresponding backend routes.

## Demonstration workflow

With a configured backend, sign in as users with the required effective grants and scope. Create a project and site, then create a category and register equipment with matching type and specifications. Create and submit a requirement as its requester; a different authorized reviewer approves it. Open its linked allocation, select matching equipment and submit it. A director reviews the allocation; authorized users schedule, dispatch, deploy, request release and release it. Check availability on the release date and the following date. For a separate unallocated unit, request an independent movement and perform its permitted transitions. The backend may reject an operation because of scope, a hold, overlapping commitment, lifecycle state or stale version; refresh and inspect its message.

## Remaining gaps and verification

The registry editors expose basic fields, not project manager or site supervisor assignment, project dates, descriptions or remarks. Equipment details are read-only for several extended fields, and category editing/deactivation is not exposed. Inventory and selection lists have page limits in several controls; timeline displays the first 100 events. Candidate matching depends on the AI recommendation service and permissions and the response is displayed as returned; there is no separate deterministic matching UI. The allocation form submits immediately after draft creation; if submission fails, the existing draft must be submitted from the allocation list. Schedule, dispatch, deploy, request-release and cancellation do not expose client-supplied version fields because their backend schemas do not accept them. The project/site forms do not include detail screens beyond the list and basic editor. These are remaining implementation gaps, not confirmed backend blockers.

Frontend unit tests and production build provide static verification only. No authenticated end-to-end API or browser workflow was run for this change; backend availability and actual data-dependent behavior have not been established by these checks.
