# Astrak Backend Architecture and API Contract

**Status:** Planning proposal for review  
**Contract version:** 0.1.0-draft  
**API base path:** `/api/v1`  
**Source of truth:** `docs/Project_Specification.docx`

This document defines the backend boundary for Antigravity's independently generated frontend. The frontend can implement against the schemas and examples here using isolated mock data; its mock records should use the same enums, identifiers, pagination, and response envelopes. Hosting platform and reporting policy are selected in §14; service-specific processing locations and Cemindia Projects Limited's residency requirements still require production verification.

## 1. Workspace and scope

The workspace currently has `docs/Project_Specification.docx`, `docs/official_project_letter.pdf`, and `docs/official_project_letter.md`. `backend/` and `frontend/` exist but contain no files. The repository has no commits yet; no Git operations, frontend edits, or application implementation are part of this planning stage.

The specification requires a secure multi-project equipment lifecycle system: equipment registry; projects and sites; requirements; allocation, deployment, transfer, release and redeployment; movement history; verified operating-hour readings and utilization; preventive maintenance; breakdown and repair; notifications; dashboards, reporting and exports; audit history; attachments; and AI-assisted planning and summaries. Backend enforcement of permissions and deterministic operational rules is mandatory. AI output is advisory, grounded in authorized records, auditable where consequential, and must not replace approvals or safety checks.

## 2. Proposed backend architecture

### Stack

| Concern | Proposal | Reason |
|---|---|---|
| Runtime / language | Node.js, TypeScript | Aligns with the specification's Node.js/Express recommendation while adding compile-time contract safety. |
| HTTP API | Express, modular routers/services | Matches the recommended stack and keeps domain modules separable without premature microservices. |
| Database | PostgreSQL | Equipment, users, allocations, readings, work orders, and audit records have strong relationships and transaction-sensitive rules. SQL constraints and transactions help prevent double booking and preserve lifecycle consistency. This is a deliberate adjustment from the specification's suggested MongoDB, which it explicitly permits changing for a clear reason. |
| Data access / migrations | Prisma ORM plus SQL migrations where exclusion/partial constraints are needed | Typed access and repeatable migrations; PostgreSQL-native constraints remain available for booking conflicts and invariants. |
| Authentication | Server-side session cookie, Secure/HttpOnly/SameSite; CSRF token for state-changing browser requests | Required browser contract. The frontend sends cookies with requests and the CSRF header; it does not use JWT storage, bearer interceptors, or refresh flows. |
| Validation / API schema | Zod schemas; publish an OpenAPI 3.1 document from the approved contract | Runtime validation and a shared frontend integration artifact. |
| Background work | Separate worker process using a durable job queue backed by PostgreSQL or Redis | Scheduled maintenance alerts, escalations, exports, and AI workloads should not block API requests; jobs need idempotency. Queue choice is a deployment decision. |
| File storage | Storage adapter: local private storage in development; private object storage in deployment | Keeps storage provider replaceable and file access authorization-controlled. Store metadata and object keys in PostgreSQL, never public file URLs. |
| AI | Central orchestration service plus provider adapters and ordered configured fallbacks | One policy, authorization, grounding, validation, timeout/retry/circuit-breaker path for every provider; credentials remain server-side. |
| Observability | Structured logs, request/correlation IDs, metrics, health/readiness endpoints | Supports audit correlation, provider failure review, and operational health. Do not log secrets or unnecessary personal/operational payloads. |

### Hosting and processing-location policy

Vercel is the selected hosting platform. Use Mumbai (`bom1`) for eligible compute services where the runtime, plan, and workload support it, and verify the deployed configuration and observed execution region. This preference is not an India-only residency guarantee. Vercel documents a globally distributed CDN and notes that it may transfer data to the United States and other countries where it or service providers operate. Static assets and requests may be served or processed globally; Vercel Functions default to `iad1` unless configured. Database, private object storage, backups, logs, and AI providers are separate services whose locations must be selected and verified independently.

| Component | Current/planned location | Location status and production constraint |
|---|---|---|
| Frontend hosting and delivery | Vercel; deployment origin/region not a residency boundary. Static assets use Vercel's global CDN/PoPs. | Platform selected; global delivery means cross-border delivery/processing can occur. Do not cache authenticated or sensitive responses publicly. Verify deployment/build processing and Vercel terms against Cemindia requirements. Vercel's CDN documentation describes 126+ PoPs across 51 countries; the exact PoP for a request is traffic-dependent. |
| API runtime | Vercel Functions, prefer Mumbai `bom1` for compatible Node.js functions. | Planned only. Region must be explicitly configured and verified per function; Vercel documents `iad1` as the default. Verify failover, middleware/edge use, and any unsupported or out-of-region compute. |
| Database | PostgreSQL; provider and region not selected. | Unresolved. Select a provider/region, including replicas and support access, and verify primary, replica, and control-plane processing locations. |
| Private file storage | Private object storage; provider and region not selected. | Unresolved. Verify object, metadata, temporary upload/scan, delivery/cache, and deletion locations; private access is mandatory. |
| Backups | Provider, region, replication, and retention not selected. | Unresolved. Record primary and replica locations, restore copies, encryption/key custody, retention, and cross-border support access before production data. |
| Logs and observability | Vercel runtime/build/platform logs plus any separately selected sink; sink not selected. | Exact storage, processing, and retention regions are not established by this contract. Minimize/redact payloads and verify Vercel log processing and every sink destination/replica. |
| AI providers | Provider/model allowlist and regions not selected in this policy register. | Provider/model-specific. Confirm inference, abuse-monitoring, support, and retention locations and no-training/retention terms before sending production data; cross-border requests remain possible unless provider terms/configuration establish otherwise. |

These are architecture decisions and verification requirements, not deployment evidence. Before production use, Cemindia Projects Limited must confirm whether global CDN processing, Vercel's documented international transfers, selected database/storage/backup/log locations, and AI provider processing satisfy its contractual, legal, and internal residency requirements. If strict India-only processing is required, the selected platform and/or supporting services may need a different configuration or provider after legal/vendor review.

### Module boundaries

`auth`; `users/access`; `projects/sites`; `equipment/master-data`; `requirements`; `allocations/releases`; `movements`; `operating-hours`; `maintenance/repairs`; `notifications`; `dashboards/analytics`; `reports/exports`; `attachments`; `audit`; `ai/orchestration/providers`; `system-settings`.

Use a modular monolith initially. Each module exposes application services; routes do not contain business rules or issue unrestricted database queries. Authorization is checked at both service and query scope. Mutations affecting more than one entity run in a database transaction and append an audit event. Domain events can enqueue notifications after commit. AI receives only purpose-built, permission-scoped DTOs, never a database connection or generated SQL execution path.

### Key deterministic rules

- Only verified operating-hour readings update official hours and maintenance calculations. Readings are append-only; correction and meter-reset/replacement are explicit records retaining originals and reasons.
- Standard preventive maintenance is every 250 verified operating hours, with equipment-specific interval overrides and configurable alert bands. Current cycle is `latestVerifiedReading - lastCompletedMaintenanceReading`; next threshold is based on the last completed cycle, not lifetime hours. UPCOMING defaults to <=50 hours remaining, DUE at zero, and OVERDUE below zero. Due/overdue status alone does not hold equipment; open maintenance, repair, or safety holds block allocation until authorized verification clears them. Alert generation is idempotent per equipment, threshold, and cycle.
- Equipment under repair, preventive maintenance, safety hold, or decommissioned cannot be operationally allocated. Availability is checked again in the approval transaction. PostgreSQL transaction/constraint protects overlapping commitments.
- AI may rank only backend-eligible candidates. Recommendations never create approvals, assignments, meter readings, safety clearance, or work-order closure.
- Utilization for a reporting period is `100 × verifiedOperatingHours / scheduledServiceableHours`. The numerator is the sum of non-negative deltas between sequential VERIFIED meter readings, attributed to the equipment's operational period. The denominator is the configured project/site shift calendar in the period, excluding recorded maintenance, repair, and safety-hold intervals. Unallocated but serviceable equipment remains in the denominator; it contributes verified operation only when readings bracket the period. If the calendar or adequate verified meter evidence is missing, return null with `unavailableReason`, never zero. Under-maintenance equipment is excluded from the serviceable denominator and reported separately as unavailable due to maintenance.
- An equipment unit is idle only when it is AVAILABLE, has no active allocation/deployment, has no open movement, maintenance/repair work order, or safety hold, and verified readings demonstrate no operating-hour increase during the idle interval. Idle duration starts at the later of its return-to-AVAILABLE event and last verified operating activity. Unallocated equipment may be idle under this definition. Under-maintenance, otherwise unavailable, or insufficiently evidenced equipment is not counted as idle; return its state/reason separately.

## 3. Conventions and common types

### Identifiers, dates, and values

- IDs are opaque UUID strings. Human-readable equipment codes may also be present but are not authorization tokens.
- Timestamps are RFC 3339 UTC strings, e.g. `2026-10-11T08:30:00Z`. Date-only values use ISO `YYYY-MM-DD` and do not imply a timezone.
- Durations and meter hours are non-negative decimal numbers; monetary values use decimal strings and an explicit ISO currency when implemented.
- Enum values below are stable `SCREAMING_SNAKE_CASE` wire values. Display labels belong to the frontend.
- Missing, unknown, or unconfigured metrics are `null` plus an explanatory field; do not substitute zero or fabricate a utilization denominator.
- API version changes are additive where possible. Breaking changes require a new major API version.

### Common response envelopes

Single result:

```json
{"data":{"id":"uuid","name":"example"},"meta":{"requestId":"req_01J..."}}
```

Collection:

```json
{"data":[{"id":"uuid"}],"meta":{"requestId":"req_01J...","page":1,"pageSize":25,"total":120,"totalPages":5}}
```

Error:

```json
{"error":{"code":"VALIDATION_ERROR","message":"The request is invalid.","requestId":"req_01J...","details":[{"field":"expectedReleaseDate","code":"BEFORE_DEPLOYMENT","message":"Must be on or after the planned deployment date."}]}}
```

### Common list parameters

All list endpoints accept `page` (default 1), `pageSize` (default 25, max 100), `sort` (allowlisted field), and `order=asc|desc` (default desc where chronological). Domain filters are listed per route. Search must be scoped to authorized records before applying text matching. Invalid sort fields and page sizes return `400 VALIDATION_ERROR`. The only collection envelope is `{data: T[], meta: {requestId, page, pageSize, total, totalPages}}`; do not use `limit`, top-level totals, cursor pagination, or endpoint-specific variants.

### Core enums

```text
HumanRole = ADMINISTRATOR | PROJECT_DIRECTOR | PROJECT_MANAGER | SITE_SUPERVISOR | MAINTENANCE_ENGINEER | MANAGEMENT
AccountStatus = INVITED | ACTIVE | SUSPENDED | DEACTIVATED
ProjectStatus = PLANNED | ACTIVE | ON_HOLD | COMPLETED | CANCELLED
EquipmentStatus = AVAILABLE | ALLOCATED | IN_USE | IDLE | UNDER_INSPECTION | UNDER_REPAIR | UNDER_PREVENTIVE_MAINTENANCE | AWAITING_DEPLOYMENT | DECOMMISSIONED | IN_TRANSPORT
OwnershipType = OWNED | LEASED | HIRED
RequirementStatus = DRAFT | SUBMITTED | UNDER_REVIEW | APPROVED | PARTIALLY_FULFILLED | REJECTED | FULFILLED | CANCELLED
AllocationStatus = DRAFT | SUBMITTED | UNDER_REVIEW | APPROVED | REJECTED | SCHEDULED | DISPATCHED | DEPLOYED | RELEASE_REQUESTED | RELEASED | CANCELLED
MovementStatus = REQUESTED | APPROVED | IN_TRANSIT | RECEIVED | CANCELLED
ReadingStatus = SUBMITTED | VERIFIED | REJECTED | CORRECTION_REQUESTED | SUPERSEDED
ReadingSource = MANUAL | IMPORTED | TELEMETRY
MaintenanceType = PREVENTIVE | INSPECTION | CORRECTIVE | REPAIR
WorkOrderStatus = DRAFT | OPEN | SCHEDULED | IN_PROGRESS | AWAITING_PARTS | AWAITING_VERIFICATION | COMPLETED | CANCELLED
RepairStatus = REPORTED | AWAITING_INSPECTION | DIAGNOSIS_IN_PROGRESS | AWAITING_PARTS | UNDER_REPAIR | AWAITING_VERIFICATION | COMPLETED | RETURNED_TO_SERVICE | CANCELLED
Priority = LOW | NORMAL | HIGH | URGENT
Severity = LOW | MEDIUM | HIGH | CRITICAL
NotificationStatus = UNREAD | READ | DISMISSED
MaintenanceAlertLevel = NORMAL | UPCOMING | DUE | OVERDUE | IN_PROGRESS | COMPLETED
AIStatus = COMPLETED | INSUFFICIENT_DATA | PROVIDERS_UNAVAILABLE | REJECTED_BY_VALIDATION
WorkOrderTaskStatus = PENDING | IN_PROGRESS | COMPLETED | BLOCKED
```

`WorkOrderStatus` is the eight-value lifecycle enum shown above. `VERIFY` and `REJECT` are decisions submitted to `POST /work-orders/{workOrderId}/verify`; they are not work-order states. The presence of `DRAFT`, `AWAITING_PARTS`, and `CANCELLED` in the enum does not make their workflows available: draft creation, transitions into or out of awaiting-parts, and cancellation workflows are not currently supported by the implemented API.

Canonical role values exposed by the API are exactly **`ADMINISTRATOR`, `PROJECT_DIRECTOR`, `PROJECT_MANAGER`, `SITE_SUPERVISOR`, `MAINTENANCE_ENGINEER`, `MANAGEMENT`**. Friendly labels may be rendered as Administrator, Project Director, Project Manager, Site Supervisor, Maintenance Engineer, and Management; UI code must map labels to these values and submit only canonical values. `PROJECT_DIRECTOR` is the canonical director role. Administrator maps the specification's Super Administrator; Site Supervisor maps Site Engineer/Site Supervisor; Management maps Senior Management/Read-Only Analyst. The AI assistant/service is a capability, not a human login role. There is no Auditor role.

## 4. Authentication, authorization, and permissions

### Authentication contract

- All API operations use the `/api/v1` base path. `POST /api/v1/auth/login` is rate limited by account and source IP; exact thresholds are deployment configuration. Password forgot/reset paths are reserved but currently unavailable: both return the standard `404 NOT_FOUND` response until a secure recovery and delivery policy is approved. They do not modify account credentials or send recovery messages. Public registration is disabled.
- Browser session cookie is `Secure`, `HttpOnly`, and `SameSite=Lax`; session ID rotates at login and privilege change. Mutating requests require CSRF protection. Sessions expire after 30 minutes idle and 12 hours absolute. MFA is deployment-dependent.
- `POST /auth/logout` revokes the session. `GET /auth/session` returns the active user, role, effective permissions, project/site scope, and CSRF token; 401 if unauthenticated.
- Passwords set or changed through available local-account flows require at least 12 characters and a breached-password check. Password recovery remains unavailable until an approved out-of-band delivery policy exists.
- Inactive/suspended/deactivated accounts cannot authenticate; sessions are revoked on suspension, deactivation, password change, or role change.
- MFA enablement follows deployment policy. No JWT access/refresh token flow is part of this contract.

### Effective permissions

Permissions are capability keys. The server computes effective permissions from role, explicit grants, and project/site assignments. Explicit grants may narrow/extend access only when Administrator-configured; no frontend-supplied role or scope is trusted. All resource queries include the actor's effective scope. Unauthorized resource IDs return `404 NOT_FOUND` to avoid confirming records outside scope; authenticated callers without an allowed action receive `403 FORBIDDEN`.

| Capability | Administrator | Project Director | Project Manager | Site Supervisor | Maintenance Engineer | Management |
|---|---|---|---|---|---|---|
| Manage accounts, roles, assignments, system settings, master data | Yes | No | No | No | No | No |
| View/edit equipment master | Yes | Yes | Scoped read; edits only if explicitly granted | No master edits | Maintenance fields only | Read only, authorized scope |
| Fleet-wide equipment visibility | Yes | Yes | No, assigned projects only | No, assigned sites only | Maintenance-relevant assigned scope | No, assigned scope only |
| Create requirements | Yes | Yes | Assigned projects | Assigned sites, by explicit grant | No | No |
| Submit allocation/transfer/release requests | No | No | Assigned projects (allocations) | Assigned sites (other requests by grant) | Maintenance transfer only | No |
| Approve/reject allocation | No | Yes; cannot approve own request | No | No | No | No |
| Site arrival/departure and operational observations | Yes | Yes | Assigned project | Assigned site | Maintenance events | No |
| Submit / verify hour readings | Submit only by grant | Submit only by grant | Submit scoped | Submit assigned site | Submit and verify assigned scope; cannot verify own submission | No |
| Create/manage maintenance and repairs | Configurable | Oversight/read | Read assigned project | Report issues | Yes in scope | Read only |
| Export reports | Yes | Yes | Assigned projects | Limited assigned-site reports | Maintenance scope | Authorized scope |
| View audit events | Yes | Yes (fleet business events) | Limited own/project events if granted | No by default | Maintenance events | Limited by grant |
| Use AI | Yes | Yes | Assigned project | Assigned site | Maintenance scope | Authorized analytics scope |

Project Manager and Site Supervisor access is restricted to assignments. Site scope is nested under its project. Administrators manage assignments and grants; all data access is backend-enforced. Allocation requests are made by Project Managers and approved/rejected by Project Directors. Only Maintenance Engineers verify operating-hour readings, and submitters cannot verify their own readings.

### Canonical permission keys

The following exact, case-sensitive permission strings are used by both API policy checks and frontend display gating (display gating is not security enforcement):

```text
users.manage
settings.manage
equipment.read, equipment.create, equipment.update, equipment.decommission
projects.read, projects.manage
sites.read, sites.manage
requirements.read, requirements.create, requirements.submit, requirements.review
allocations.read, allocations.request, allocations.approve, allocations.dispatch, allocations.deploy, allocations.release
movements.read, movements.request, movements.approve, movements.dispatch, movements.receive
readings.read, readings.submit, readings.verify, readings.correct
maintenance.read, maintenance.create, maintenance.update, maintenance.complete, maintenance.verify, maintenance.configure
repairs.read, repairs.report, repairs.update, repairs.return_to_service
notifications.read, notifications.manage
reports.read, reports.export
audit.read
attachments.read, attachments.upload
ai.use, ai.configure
```

These strings are canonical. Do not substitute aliases such as `equipment.view`, `allocation.create`, `ai.view`, or hyphenated role slugs. `/auth/session` returns the effective permission array for the current user.

Sensitive fields (serial number, asset tag, user contact data, administrative data) require field-level policy in addition to record-level scope.

## 5. Resource schemas

The following are canonical API shapes; response shapes may add `createdAt`, `updatedAt`, derived summary fields, and permitted links. Write endpoints reject unknown fields by default.

```ts
type User = { id: UUID; fullName: string; email: string; role: HumanRole; status: AccountStatus; projectIds: UUID[]; siteIds: UUID[]; permissions: PermissionKey[]; lastLoginAt: Timestamp|null; createdAt: Timestamp; updatedAt: Timestamp };
type Project = { id: UUID; code: string; name: string; description: string|null; location: string|null; startDate: Date|null; expectedEndDate: Date|null; managerIds: UUID[]; status: ProjectStatus; remarks: string|null; createdAt: Timestamp; updatedAt: Timestamp };
type Site = { id: UUID; projectId: UUID; code: string; name: string; location: string|null; supervisorIds: UUID[]; status: "ACTIVE"|"INACTIVE"|"CLOSED"; createdAt: Timestamp; updatedAt: Timestamp };
type Equipment = { id: UUID; equipmentCode: string; name: string; categoryId: UUID; type: string; manufacturer: string|null; make: string|null; model: string|null; serialNumber: string|null; assetTag: string|null; ownershipType: OwnershipType; capacity: { value: number; unit: string }|null; specifications: Record<string, string|number|boolean|null>; acquiredOn: Date|null; currentStatus: EquipmentStatus; currentLocation: LocationRef; currentProjectId: UUID|null; currentSiteId: UUID|null; latestVerifiedHours: number|null; lastMaintenanceAt: Timestamp|null; lastMaintenanceHours: number|null; nextMaintenanceThreshold: number|null; maintenanceIntervalHours: number; responsibleDepartment: string|null; remarks: string|null; createdAt: Timestamp; updatedAt: Timestamp };
type LocationRef = { kind: "SITE"|"POOL"|"STORAGE"|"REPAIR_FACILITY"|"OTHER"; projectId: UUID|null; siteId: UUID|null; label: string|null };
type Requirement = { id: UUID; projectId: UUID; siteId: UUID|null; categoryId: UUID|null; equipmentType: string; specifications: Record<string,string|number|boolean|null>; quantity: number; requiredFrom: Date; requiredThrough: Date|null; expectedDurationDays: number|null; priority: Priority; requestedById: UUID; justification: string; status: RequirementStatus; availableQuantity: number|null; shortfallQuantity: number|null; createdAt: Timestamp; updatedAt: Timestamp };
type Allocation = { id: UUID; equipmentId: UUID; requirementId: UUID|null; projectId: UUID; siteId: UUID|null; requestedById: UUID; approvedById: UUID|null; responsibleUserIds: UUID[]; allocationDate: Date|null; plannedDeploymentDate: Date; expectedReleaseDate: Date|null; actualReleaseDate: Date|null; status: AllocationStatus; reason: string; remarks: string|null; createdAt: Timestamp; updatedAt: Timestamp };
type Movement = { id: UUID; equipmentId: UUID; from: LocationRef; to: LocationRef; requestedAt: Timestamp; movementAt: Timestamp|null; reason: string; requestedById: UUID; approvedById: UUID|null; dispatchedAt: Timestamp|null; receivedAt: Timestamp|null; status: MovementStatus; notes: string|null; createdAt: Timestamp };
type HourReading = { id: UUID; equipmentId: UUID; readAt: Timestamp; previousAcceptedHours: number|null; submittedHours: number; deltaHours: number|null; projectId: UUID|null; siteId: UUID|null; submittedById: UUID; verifiedById: UUID|null; status: ReadingStatus; source: ReadingSource; remarks: string|null; supersedesReadingId: UUID|null; correctionReason: string|null; createdAt: Timestamp };
type WorkOrder = { id: UUID; equipmentId: UUID; type: MaintenanceType; reason: string; status: WorkOrderStatus; createdById: UUID; scheduledAt: Timestamp|null; startedAt: Timestamp|null; completedAt: Timestamp|null; maintenanceHours: number|null; workPerformed: string|null; parts: {name:string;quantity:number;unit:string|null}[]; technician: string|null; downtimeHours: number|null; nextMaintenanceThreshold: number|null; safetyHold: boolean; verifiedById: UUID|null; verifiedAt: Timestamp|null; remarks: string|null; createdAt: Timestamp; updatedAt: Timestamp };
type WorkOrderTask = { id: UUID; description: string; status: WorkOrderTaskStatus; finding: string|null };
type WorkOrderDetail = WorkOrder & { tasks: WorkOrderTask[]; hourReadings: HourReading[]; attachments: Attachment[] };
type RequirementDetail = Requirement & { availability: { confirmedAvailability: number; expectedAvailability: number; blockingReasons: string[]; calculatedAt: Timestamp }; allocations: Allocation[] };
type MeterEvent = { id: UUID; equipmentId: UUID; kind: "RESET"|"REPLACEMENT"; occurredAt: Timestamp; oldMeterValue: number; newMeterValue: number; reason: string; evidenceAttachmentIds: UUID[]; recordedById: UUID; createdAt: Timestamp };
type MaintenanceSchedule = { equipmentId: UUID; intervalHours: number; alertBands: { upcomingAtOrBelowHours: number }; effectiveFrom: Date; nextThreshold: number|null };
type MaintenanceSummary = { currentVerifiedHours: number|null; lastMaintenanceHours: number|null; intervalHours: number; hoursSinceMaintenance: number|null; hoursUntilNextMaintenance: number|null; nextThreshold: number|null; alertLevel: MaintenanceAlertLevel|null; maintenanceInProgress: boolean };
type UtilizationAnalytics = { unit: "hours"; period: { from: Date; through: Date }; denominatorHours: number|null; utilizationPercent: number|null; unavailableReason: string|null; underMaintenanceCount: number; unallocatedCount: number; unavailableCount: number; series: { label: string; operatingHours: number; scheduledHours: number|null; utilizationPercent: number|null }[] };
type IdleEquipmentState = { equipment: Equipment; idlePeriod: { startedAt: Timestamp; durationDays: number; verified: true }|null; availabilityClass: "IDLE_UNALLOCATED"|"IDLE_POST_ALLOCATION"|"UNDER_MAINTENANCE"|"UNAVAILABLE"|"DATA_UNAVAILABLE"; dataFreshAt: Timestamp };
type AvailabilityAnalytics = { period: { from: Date; through: Date }; totalEquipment: number; availableCount: number; committedCount: number; unavailableCount: number; calculatedAt: Timestamp };
type DemandAnalytics = { requirements: number; confirmedSupply: number; expectedSupply: number; shortfalls: { requirementId: UUID; projectId: UUID; equipmentType: string; requiredQuantity: number; confirmedQuantity: number; expectedQuantity: number; shortfallQuantity: number }[] };
type AISettings = { enabled: boolean; primaryProvider: string|null; fallbackOrder: string[]; timeoutMs: number; maxRetries: number; circuitBreaker: { failureThreshold?: number; openSeconds?: number }; features: Record<string, boolean> };
type NotificationSettings = { thresholds: Record<string, number>; templates: { kind: string; title: string; body: string }[] };
type Breakdown = { id: UUID; equipmentId: UUID; reportedById: UUID; reportedAt: Timestamp; projectId: UUID|null; siteId: UUID|null; description: string; severity: Severity; reportedHours: number|null; safetyImplications: string|null; immediateAction: string|null; status: RepairStatus; workOrderId: UUID|null; returnedToServiceAt: Timestamp|null; createdAt: Timestamp; updatedAt: Timestamp };
type Notification = { id: UUID; recipientId: UUID; kind: string; severity: Severity; title: string; message: string; resourceType: string; resourceId: UUID; relevantAt: Timestamp|null; suggestedAction: string|null; status: NotificationStatus; createdAt: Timestamp; readAt: Timestamp|null };
type Attachment = { id: UUID; ownerType: string; ownerId: UUID; fileName: string; mediaType: "application/pdf"|"image/jpeg"|"image/png"|"text/csv"; sizeBytes: number; scanStatus: "QUARANTINED"|"CLEAN"|"REJECTED"; retentionUntil: Timestamp|null; uploadedById: UUID; createdAt: Timestamp };
type AuditEvent = { id: UUID; actorId: UUID|null; actorType: "USER"|"SYSTEM"; action: string; resourceType: string; resourceId: UUID|null; occurredAt: Timestamp; before: object|null; after: object|null; reason: string|null; outcome: string|null; requestId: string; metadata: object|null };
type AIVisualization = { kind: "TABLE"; title: string; columns: {key:string;label:string;unit:string|null}[]; rows: Record<string,string|number|boolean|null>[] } | { kind: "CHART"; title: string; chartType: "BAR"|"LINE"|"DONUT"; xKey: string; series: {key:string;label:string;unit:string|null;points:{x:string|number;y:number}[]}[] };
type AIAnswer = { interactionId: UUID; status: AIStatus; answer: string|null; recommendations: object[]; visualizations: AIVisualization[]; dataFreshAt: Timestamp|null; missingInformation: string[]; uncertainty: string|null; provider: {alias:string|null;fallbackUsed:boolean} };
type AIProviderHealth = { alias:string; status:"HEALTHY"|"DEGRADED"|"CIRCUIT_OPEN"|"DISABLED"|"UNCONFIGURED"|"UNKNOWN"; isPrimary:boolean; fallbackOrder:number|null; latencyMs:number|null; lastSuccessAt:Timestamp|null; lastErrorCode:string|null };
type AIInteraction = { id: UUID; requestedById: UUID; task: string; status: AIStatus; providerAlias: string|null; fallbackUsed: boolean; startedAt: Timestamp; completedAt: Timestamp|null; latencyMs: number|null; inputRecordRefs: {type:string;id:UUID}[]; output: object|null; uncertainty: string|null; validationIssues: string[]; createdAt: Timestamp };
```

The work-order `technician` field is descriptive text supplied with completion details; it does not identify or assign a user account and does not grant permissions.

`LocationRef` is embedded as a historical snapshot in a movement so later project/site edits cannot rewrite movement history. `Equipment.currentLocation` is a current projection maintained transactionally from lifecycle events. Derived current state must not replace historical records.

## 6. Endpoint contract

All routes below are under `/api/v1`. Every protected endpoint requires an authenticated session plus the named permission and data scope. `204` responses have no body. For concise route tables, **scope** means server filters by project/site scope before lookup or aggregation. Unsupported status transitions return `409 INVALID_TRANSITION`; domain constraint violations return `409 CONFLICT` or the specific code noted.

### Authentication and profile

| Method and path | Purpose / permission | Request | Success |
|---|---|---|---|
| `POST /auth/login` | Login; unauthenticated, rate limited | `{email,password}` | `200 {data:{user,csrfToken,expiresAt},meta}` + session cookie |
| `POST /auth/logout` | Revoke current session | CSRF token | `204` and expire cookie |
| `GET /auth/session` | Current actor and CSRF bootstrap | None | `200 {data:{user,permissions,scope:{projectIds,siteIds},csrfToken,expiresAt}}` |
| `POST /auth/password/forgot` | Reserved; currently unavailable pending an approved recovery policy | `{email}` | `404 NOT_FOUND`; no account mutation or recovery delivery |
| `POST /auth/password/reset` | Reserved; currently unavailable pending an approved recovery policy | `{token,newPassword}` | `404 NOT_FOUND`; no credential or session mutation |
| `POST /auth/password/change` | Change own authenticated password; CSRF required | `{currentPassword,newPassword}` | `204`, revoke other sessions |
| `POST /auth/invitations` | Create invitation; `users.manage` | `{email,fullName,role,projectIds,siteIds,permissionGrants?}` | `201 User` |
| `GET /me` | Profile | None | `200 {data:User,meta}` |
| `PATCH /me` | Update permitted profile fields | `{fullName?}` | `200 {data:User,meta}` |

### User and access administration

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /users` | `users.manage`; filters `q,role,status,projectId,siteId` | List | `200 Page<User>` |
| `POST /users` | `users.manage` | `{email,fullName,role,projectIds,siteIds,permissionGrants?}`; creates invited account, not password | `201 User` |
| `GET /users/{userId}` | `users.manage` or self | — | `200 User` |
| `PATCH /users/{userId}` | `users.manage` | Mutable profile/assignment fields; role/status transitions separately audited | `200 User` |
| `POST /users/{userId}/role` | `users.manage` | `{role,reason}` | `200 User` |
| `POST /users/{userId}/status` | `users.manage` | `{status,reason}` | `200 User` |
| `GET /roles` | Authenticated | — | `200 {data:[{name,permissions}]}` with the six contract roles |
| `GET /permissions` | `users.manage` | — | `200 {data:[{key,description}]}` |

No endpoint creates another Administrator unless an explicit bootstrap/system policy permits it. Ordinary users cannot erase audit events.

### Projects, sites, categories, equipment

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /projects` | `projects.read`; filters `q,status,managerId` | — | `200 Page<Project>` |
| `POST /projects` | `projects.manage` | Project fields; unique code | `201 Project` |
| `GET /projects/{projectId}` | `projects.read`; scope | — | `200 Project` |
| `PATCH /projects/{projectId}` | `projects.manage`; scope | Mutable project fields | `200 Project` |
| `GET /projects/{projectId}/sites` | `sites.read`; scope | `status,q` | `200 Page<Site>` |
| `POST /projects/{projectId}/sites` | `sites.manage` | `{code,name,location?,supervisorIds?,status?}` | `201 Site` |
| `GET /sites` | `sites.read`; filters `projectId,status,q`; scope | — | `200 Page<Site>` |
| `GET /sites/{siteId}` | `sites.read`; scope | — | `200 Site` |
| `PATCH /sites/{siteId}` | `sites.manage`; scope | Mutable site fields | `200 Site` |
| `GET /equipment-categories` | `equipment.read` | `active?` | `200 Page<{id,name,code,active}>` |
| `POST /equipment-categories` | `settings.manage` | `{name,code,description?}` | `201 category` |
| `PATCH /equipment-categories/{categoryId}` | `settings.manage` | `{name?,description?,active?}` | `200 category` |
| `POST /imports/validate` | `settings.manage`; Administrator | Multipart `{entityType,file}` CSV | `200 ImportValidationReport`; validation only, no writes |
| `POST /imports/{validationId}/commit` | `settings.manage`; Administrator | `{sourceDigest,idempotencyKey}` | `202 ImportJob`; explicit commit after validation |
| `GET /imports/jobs/{jobId}` | `settings.manage`; Administrator | — | `200 ImportJob`; status and counts |
| `GET /equipment` | `equipment.read`; filters `q,categoryId,type,status,ownershipType,projectId,siteId,maintenanceLevel,availableFrom,availableThrough,locationKind` | — | `200 Page<EquipmentListItem>` |
| `POST /equipment` | `equipment.create` | Create fields excluding derived/current history fields | `201 Equipment` |
| `GET /equipment/{equipmentId}` | `equipment.read`; scope | — | `200 Equipment` (record plus current summary; child histories are separate calls) |
| `PATCH /equipment/{equipmentId}` | `equipment.update`; scope | Editable master fields only | `200 Equipment` |
| `POST /equipment/{equipmentId}/status-transitions` | `equipment.update`; scope | `{toStatus,reason,expectedVersion}` | `200 Equipment`; stale version `409` |
| `POST /equipment/{equipmentId}/decommission` | `equipment.decommission` | `{effectiveAt,reason,confirmationCode}` | `200 Equipment` |
| `GET /equipment/{equipmentId}/timeline` | `equipment.read`; scope; filters `from,to,eventType` | — | `200 Page<LifecycleEvent>` |
| `GET /equipment/{equipmentId}/availability` | `equipment.read`; scope; required `from,through` | — | `200 {data:{eligible,confirmedAvailability,expectedAvailability,blockingReasons,commitments[]}}` |

Equipment list items may include permitted summary values but must not expose restricted serial/asset identifiers. Equipment detail returns the equipment record plus current summary; allocation, movement, hour reading, work order, lifecycle, attachment, AI and audit records are separate resource requests, each scoped and paginated where listed. Equipment `PATCH` cannot directly set current project/site, maintenance hours, or verified readings; those values change only through their lifecycle workflows.

### Requirements and allocation

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /requirements` | `requirements.read`; filters `projectId,siteId,status,priority,from,to` | scope | `200 Page<Requirement>` |
| `POST /requirements` | `requirements.create`; project/site scope | Requirement fields except calculated availability/approval | `201 Requirement` |
| `GET /requirements/{requirementId}` | `requirements.read`; scope | — | `200 {data:RequirementDetail,meta}` including availability snapshot and allocations |
| `PATCH /requirements/{requirementId}` | `requirements.create`; requester or scoped manager; draft only | Editable fields | `200 Requirement` |
| `POST /requirements/{requirementId}/submit` | `requirements.submit` | `{expectedVersion}` | `200 Requirement` |
| `POST /requirements/{requirementId}/review` | `requirements.review`; cannot self-approve if configured | `{decision:"APPROVE"|"PARTIALLY_FULFILL"|"REJECT"|"ESCALATE",reason,allocationIds?}` | `200 Requirement` |
| `GET /requirements/{requirementId}/availability` | `requirements.read`; scope | optional `asOf` | `200 AvailabilityResponse` |
| `POST /requirements/{requirementId}/allocation-recommendations` | `ai.use`, `requirements.read`, `equipment.read`, `allocations.read`, `maintenance.read`; scope | `{candidateLimit?,preferences?}` | `200 AIAnswer`; never an allocation approval |
| `GET /allocations` | `allocations.read`; filters `equipmentId,projectId,siteId,requirementId,status,from,through` | scope | `200 Page<Allocation>` |
| `POST /allocations` | `allocations.request`; Project Manager; assigned scope | `AllocationCreate` | `201 Allocation` always `DRAFT`; draft does not reserve equipment |
| `PATCH /allocations/{allocationId}/draft` | `allocations.request`; requesting Project Manager; draft only | `AllocationDraftPatch` | `200 Allocation` |
| `POST /allocations/{allocationId}/submit` | `allocations.request`; requesting Project Manager; draft only | `{expectedVersion}` | `200 Allocation` in `SUBMITTED`; does not reserve equipment |
| `GET /allocations/{allocationId}` | `allocations.read`; scope | — | `200 Allocation` |
| `POST /allocations/{allocationId}/review` | `allocations.approve`; Project Director; requester cannot approve own request | `{decision:"APPROVE"|"REJECT",reason,expectedVersion}` | `200 Allocation`; approval and equipment commitment/status projection, audit event, and notification outbox are committed atomically |
| `POST /allocations/{allocationId}/schedule` | `allocations.dispatch` | `{allocationDate,plannedDeploymentDate,expectedReleaseDate?}` | `200 Allocation` |
| `POST /allocations/{allocationId}/dispatch` | `allocations.dispatch` | `{dispatchedAt?,movementId?}` | `200 Allocation` |
| `POST /allocations/{allocationId}/deploy` | `allocations.deploy`; site scope | `{arrivedAt?,siteId,remarks?}` | `200 Allocation` |
| `POST /allocations/{allocationId}/request-release` | `allocations.release`; assigned scope | `{requestedReleaseDate?,reason}` | `200 Allocation` `RELEASE_REQUESTED` |
| `POST /allocations/{allocationId}/release` | `allocations.release`; approval policy | `{releasedAt,location,reason,expectedVersion}` | `200 Allocation` `RELEASED` |
| `POST /allocations/{allocationId}/cancel` | requester or authorized manager | `{reason}` | `200 Allocation` |

Approved allocation date semantics (§14.2): start and expected release are inclusive service dates; a null expected release is open-ended. Draft and submitted records do not reserve; approval rechecks availability and atomically creates a reservation. Inclusive intervals overlap when any service date is shared.

### Movements

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /movements` | `movements.read`; filters `equipmentId,fromSiteId,toSiteId,status,from,to` | scope | `200 Page<Movement>` |
| `POST /movements` | `movements.request` | `{equipmentId,from,to,movementAt?,reason,notes?}` | `201 Movement` `REQUESTED` |
| `GET /movements/{movementId}` | `movements.read`; scope | — | `200 Movement` |
| `POST /movements/{movementId}/approve` | `movements.approve` | `{approvedAt?,reason?}` | `200 Movement` |
| `POST /movements/{movementId}/dispatch` | `movements.dispatch` | `{dispatchedAt?,notes?}` | `200 Movement` `IN_TRANSIT`; equipment status becomes `IN_TRANSPORT` transactionally |
| `POST /movements/{movementId}/receive` | `movements.receive`; destination site scope | `{receivedAt?,condition?,remarks?}` | `200 Movement` `RECEIVED`; update current location transactionally |
| `POST /movements/{movementId}/cancel` | requester/approver per state | `{reason}` | `200 Movement` |

Movement history is append-only; correcting a movement creates a compensating/correction event with reason and audit linkage.

### Operating hours

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /equipment/{equipmentId}/hour-readings` | `readings.read`; scope; filters `status,from,to` | — | `200 Page<HourReading>` |
| `POST /equipment/{equipmentId}/hour-readings` | `readings.submit`; scope | `{readAt,submittedHours,projectId?,siteId?,source,remarks?,idempotencyKey}` | `201 HourReading` `SUBMITTED` |
| `POST /hour-readings/{readingId}/verify` | `readings.verify`; Maintenance Engineer in assigned scope; verifier must differ from submitter | `{decision:"VERIFY"|"REJECT",reason?}` | `200 HourReading`; verifying recalculates official maintenance state transactionally |
| `POST /hour-readings/{readingId}/corrections` | `readings.correct`; authorized correction permission | `{correctedHours,reason,readAt?}` | `201 HourReading` linked to original; original preserved |
| `POST /equipment/{equipmentId}/meter-events` | `readings.correct` | `{kind:"RESET"|"REPLACEMENT",occurredAt,oldMeterValue,newMeterValue,reason,evidenceAttachmentIds?}` | `201 {data:MeterEvent,meta}` |

Validation: finite non-negative values; reading timestamp cannot precede the last accepted reading without correction; no duplicate `(equipmentId, source, idempotencyKey)`; submitted reading below current accepted value is rejected unless represented by a correction/meter event; `deltaHours` is server-calculated; only verified readings count toward maintenance. Only a Maintenance Engineer may verify, only within assigned scope, and never their own submission. Imported readings remain SUBMITTED until this verification succeeds.

### Maintenance and breakdown/repair

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /maintenance/overview` | `maintenance.read`; filters `projectId,siteId,level,dueFrom,dueThrough` | scope | `200 {data:{counts:{normal,upcoming,due,overdue,inProgress,completed},items:[{equipment,maintenanceSummary,activeWorkOrder}]},meta}` |
| `GET /equipment/{equipmentId}/maintenance` | `maintenance.read`; scope | `page,pageSize` | `200 {data:{items:WorkOrder[],maintenanceSummary},meta:PageMeta}` |
| `POST /work-orders` | `maintenance.create` | `{equipmentId,type,reason,scheduledAt?,safetyHold?,remarks?}` | `201 WorkOrder` |
| `GET /work-orders` | `maintenance.read`; filters `equipmentId,status,type,projectId,siteId,from,to` | scope | `200 Page<WorkOrder>` |
| `GET /work-orders/{workOrderId}` | `maintenance.read`; scope | — | `200 {data:WorkOrderDetail,meta}` |
| `PATCH /work-orders/{workOrderId}` | `maintenance.update`; allowed non-final fields | Work order fields | `200 WorkOrder` |
| `POST /work-orders/{workOrderId}/tasks` | `maintenance.update`; editable work order | `{description,status?}` | `201 WorkOrderTask` |
| `PATCH /work-orders/{workOrderId}/tasks/{taskId}` | `maintenance.update`; editable work order | `{description?,status?,finding?}` | `200 WorkOrderTask` |
| `POST /work-orders/{workOrderId}/start` | `maintenance.update` | `{startedAt?}` | `200 WorkOrder` |
| `POST /work-orders/{workOrderId}/complete` | `maintenance.complete` | `{completedAt?,maintenanceHours,workPerformed,parts?,technician?,downtimeHours?,nextMaintenanceThreshold?,remarks?}` | `200 WorkOrder` `AWAITING_VERIFICATION` |
| `POST /work-orders/{workOrderId}/verify` | `maintenance.verify` | `{decision:"VERIFY"}` or `{decision:"REJECT",reason:string}`; the rejection reason must be non-empty | `200 WorkOrder`; `VERIFY` completes the work order; `REJECT` returns it to `IN_PROGRESS` |
| `PATCH /equipment/{equipmentId}/maintenance-schedule` | `maintenance.configure` or `settings.manage` | `{intervalHours,alertBands:{upcomingAtOrBelowHours},effectiveFrom,reason}` | `200 {intervalHours,nextThreshold}` |
| `GET /breakdowns` | `repairs.read`; filters `status,severity,equipmentId,projectId,siteId,from,to` | scope | `200 Page<Breakdown>` |
| `POST /breakdowns` | `repairs.report` | `{equipmentId,reportedAt?,projectId?,siteId?,description,severity,reportedHours?,safetyImplications?,immediateAction?,attachmentIds?}` | `201 Breakdown` |
| `GET /breakdowns/{breakdownId}` | `repairs.read`; scope | — | `200 Breakdown` |
| `POST /breakdowns/{breakdownId}/status` | `repairs.update` | `{status,reason,expectedVersion}` | `200 Breakdown` |
| `POST /breakdowns/{breakdownId}/return-to-service` | `repairs.return_to_service`; safety holds must be verified clear | `{returnedAt,verifiedById?,condition,reason}` | `200 Breakdown` |
| `GET /equipment/{equipmentId}/maintenance-risk` | `ai.use`; `maintenance.read`; scope | — | `200 AIRecommendation` or `INSUFFICIENT_DATA` |

For `GET /work-orders`, `from` and `to` are optional RFC 3339 timestamps with an explicit offset. They are inclusive lower and upper bounds on `createdAt` (`createdAt >= from`, `createdAt <= to`). When a caller expresses whole business dates, midnight at the start of the first date and the final instant of the last date are interpreted in `Asia/Kolkata` (UTC+05:30); for example, an inclusive 1–31 March range uses `2026-03-01T00:00:00+05:30` through `2026-03-31T23:59:59.999+05:30`. `projectId` and `siteId` further filter results within the caller's backend-enforced scope.

Work-order creation produces `OPEN` when `scheduledAt` is absent and `SCHEDULED` when it is present. While in either state, editing `scheduledAt` can move the order between `OPEN` and `SCHEDULED`. `POST /start` moves either state to `IN_PROGRESS`; `POST /complete` moves `IN_PROGRESS` to `AWAITING_VERIFICATION` after validation; `POST /verify` with `VERIFY` moves it to `COMPLETED`, while `REJECT` returns it to `IN_PROGRESS`. Rejection requires a non-empty reason, stores that reason in `remarks`, and creates an audit event with the state change. Draft creation, awaiting-parts transitions, and cancellation workflows are not currently supported. Other transitions are not implied by the enum.

At completion validation, `maintenanceHours` must exactly match the equipment's latest verified operating-hours reading; a verified reading must exist. Work-order verification may advance maintenance-cycle fields but must never create, verify, or otherwise change official operating hours. Verification decisions are distinct from the work-order status enum. The `technician` value is descriptive text, not an account assignment. Operating-hour submissions remain governed by their separate verification workflow. UPCOMING defaults to <=50 hours remaining, DUE at zero, and OVERDUE below zero; alert thresholds remain configurable. Open maintenance, repair, and safety holds block allocation until verified clearance; DUE/OVERDUE alone does not create a hold.

### Dashboards, analytics, search, and reports

| Method and path | Permission | Query | Success |
|---|---|---|---|
| `GET /dashboard` | Authenticated | `from?,through?` | `200 {data:RoleDashboard,meta}`; server selects permitted role view and scopes metrics |
| `GET /analytics/utilization` | `reports.read`; filters `projectId,siteId,categoryId,from,through,granularity` | scope | `200 {data:{unit:"hours",period,denominatorHours,utilizationPercent,unavailableReason,series[]},meta}` |
| `GET /analytics/availability` | `reports.read`; `from,through,projectId?` | scope | `200 {data:AvailabilityAnalytics,meta}` |
| `GET /analytics/demand` | `reports.read`; `from,through,projectId?` | scope | `200 {data:DemandAnalytics,meta}` |
| `GET /analytics/idle` | `reports.read`; filters `projectId,siteId,minIdleDays,asOf` | scope | `200 {data:{items:IdleEquipmentState[],asOf},meta:PageMeta}`; idle totals include only verified idle periods; other equipment classifications are returned separately with null idle periods |
| `GET /search` | Authenticated | `q,types?,projectId?,page,pageSize` | `200 Page<SearchResult>`; scope before match |
| `GET /reports` | `reports.read` | `type,filters?,from?,through?` | `200 {data:ReportData,meta}`; date bounds inclusive in Asia/Kolkata business timezone |
| `GET /reports/{type}` | `reports.read`; `type` is a ReportType enum | `from?,through?,projectId?,siteId?,format=JSON` | `200 {data:ReportData,meta}`; canonical report selector; date bounds inclusive in Asia/Kolkata business timezone |
| `POST /report-exports` | `reports.export` | `{type,format:"CSV"|"XLSX"|"PDF",filters,columns?,maxRows?}` | `200` synchronous file stream when result has <=25,000 rows; `202 {data:ExportJob,meta}` when it exceeds 25,000 rows |
| `GET /report-exports/{exportId}` | `reports.export`; owner/scope | — | `200 ExportJob` |
| `GET /report-exports/{exportId}/download` | `reports.export`; owner/scope | — | `200` file stream, short-lived private download |

Report `type` enum: `EQUIPMENT_INVENTORY`, `ALLOCATIONS`, `MOVEMENTS`, `OPERATING_HOURS`, `UTILIZATION`, `MAINTENANCE_DUE`, `REPAIRS`, `REQUIREMENTS`, `IDLE_EQUIPMENT`, `AUDIT_ACTIVITY`. Reporting timezone is `Asia/Kolkata`; currency is `INR`. Report start and end dates are inclusive and interpreted in this business timezone. Exports apply the same access scope and filters as screens and are audit logged. Results of up to and including 25,000 rows are generated synchronously as a private file stream; larger results return an asynchronous job for status polling and private download. The request's `maxRows`, if supplied, is an optional caller-requested cap and cannot exceed 25,000; it does not make a larger matching result synchronous. No maximum file-byte size is set by this policy.

Role dashboard blocks: Administrator (user/account and system health/data-quality counts); Project Director (fleet, availability, allocation approvals, releases, requirements, maintenance, idle and insights); Project Manager (assigned deployment, project utilization, maintenance, requirements, releases, breakdowns); Site Supervisor (site equipment, readings due, inspection, breakdown, alerts and movement confirmations); Maintenance Engineer (due/overdue, open orders, repairs, inspection/verification and risk); Management (fleet availability, utilization, distribution, downtime, backlog, demand vs. supply and summary). Every metric includes its period, scope, unit, and definition where relevant.

The dedicated Maintenance Dashboard at `/maintenance/dashboard` uses `GET /maintenance/overview` with the same scope and optional filters; the response includes all gauge rows as well as counts so the frontend does not recompute maintenance state. Utilization/idle metrics follow the formulas in §2; under-maintenance, unavailable, unallocated, and data-unavailable equipment are explicitly classified. The overview shape is `{data:{counts:{normal,upcoming,due,overdue,inProgress,completed},items:[{equipment,maintenanceSummary,activeWorkOrder}]},meta}`. `maintenanceSummary` is computed from verified readings and the active schedule only.

### Notifications, audit, attachments, and settings

| Method and path | Permission | Request / filters | Success |
|---|---|---|---|
| `GET /notifications` | `notifications.read`; own recipient; filters `status,kind,severity,from,to` | — | `200 Page<Notification>` |
| `POST /notifications/{notificationId}/read` | Recipient only | — | `200 Notification` |
| `POST /notifications/read-all` | Recipient only | `{before?}` | `200 {data:{updatedCount}}` |
| `GET /notifications/count` | `notifications.read`; own recipient | — | `200 {data:{unreadCount:number},meta}`; client polling is the initial in-app mechanism; interval configurable |
| `GET /audit-events` | `audit.read`; filters `actorId,action,resourceType,resourceId,from,to` | scoped | `200 Page<AuditEvent>` |
| `GET /audit-events/{eventId}` | `audit.read`; scope | — | `200 AuditEvent` |
| `POST /attachments` | `attachments.upload`; multipart, authorized owner scope | `file,ownerType,ownerId` | `201 Attachment` |
| `GET /attachments/{attachmentId}` | `attachments.read`; owner scope | — | `200 Attachment` |
| `GET /attachments/{attachmentId}/download` | `attachments.read`; owner scope | — | `200` authorized file stream |
| `DELETE /attachments/{attachmentId}` | `attachments.upload`; owner policy, auditable soft-delete only | `{reason}` | `204` |
| `GET /settings/ai` | `ai.configure` | — | `200 {data:AISettings,meta}` with provider aliases only, never secrets |
| `PATCH /settings/ai` | `ai.configure` | `AISettings` fields | `200 {data:AISettings,meta}` |
| `GET /settings/notifications` | `settings.manage` | — | `200 {data:NotificationSettings,meta}`; in-app templates/thresholds only |
| `PATCH /settings/notifications` | `settings.manage` | `NotificationSettings` fields | `200 {data:NotificationSettings,meta}`; no external channel settings |
| `GET /health/live` | Public/internal per deployment | — | `200 {status:"ok"}` |
| `GET /health/ready` | Internal/Administrator | — | `200` or `503` dependency readiness; no secrets |

Upload rules: allowlisted PDF/JPEG/PNG/CSV only, maximum 25 MiB per file, inspected media type, quarantine until malware scan passes, random storage key, private storage, metadata audit, no executable serving, and authorized download. Quarantined/rejected files cannot be downloaded or sent to AI. Retain for 365 days after owner-record closure; legal hold overrides deletion. Soft deletion is audited.

### AI operations

| Method and path | Permission | Request | Success |
|---|---|---|---|
| `POST /ai/operations-assistant` | `ai.use`; scoped query service | `{question,projectId?,siteId?,conversationId?}` | `200 AIAnswer` |
| `GET /equipment/{equipmentId}/ai-insights` | `ai.use`; `equipment.read`; equipment scope | `task?=EQUIPMENT_SUMMARY` | `200 AIAnswer`; contextual equipment-detail panel |
| `GET /equipment/{equipmentId}/maintenance-risk` | `ai.use`; `maintenance.read`; equipment scope | — | `200 AIAnswer`; verified-hour and deterministic maintenance summary |
| `POST /ai/idle-redeployment` | `ai.use`; scoped | `{projectId?,siteId?,asOf?,minIdleDays?}` | `200 AIAnswer` |
| `POST /ai/management-summaries` | `ai.use`; authorized dashboard scope | `{period:{from,through},projectIds?,siteIds?}` | `200 AIAnswer` |
| `POST /ai/maintenance-summaries` | `ai.use`; `maintenance.read`; authorized work-order scope | `{workOrderId?,attachmentIds?,question?}` | `200 AIAnswer` draft with workOrderId; `422` without a source; `501` for attachment IDs |
| `POST /ai/data-quality-insights` | `ai.use`; scoped | `{projectId?,siteId?,equipmentId?}` | `200 AIAnswer` |
| `GET /ai/provider-status` | `ai.configure` | — | `200 AIProviderHealthResponse`; sanitized status only, no secrets |
| `GET /ai/interactions` | `ai.use`; own records, or Administrator with `audit.read` oversight | `task,status,from,to,page,pageSize,sort,order` | `200 Page<AIInteraction>` |
| `GET /ai/interactions/{interactionId}` | `ai.use`; owner/scope | — | `200 AIInteraction` |

`PATCH /settings/ai` and `GET /settings/ai` require `ai.configure`; provider status uses the same permission. Configuration changes cannot provide endpoints, credentials, model names, tools, or business policies. Aliases must match the server allowlist. AI is disabled unless the deployment flag, saved setting, and an installed approved adapter all agree. Settings and interaction history are persisted; interactions retain normalized output and scoped record references for 30 days, capped at 100 per owner, without the question or conversation transcript.

Every AI response has a normalized schema including `visualizations` (empty when none). Tables and charts use typed `AIVisualizationTable`/`AIVisualizationChart`; every cell and point must equal a scalar fact returned by an authorized tool. Recommendation facts require source references and exact source values. Confidence remains null because calibration is not implemented. The frontend renders these without inferring operational decisions. Provider status exposes aliases and sanitized health metadata only. Requests and contexts are bounded; tool calls and iterations have server limits, and provider output must cite records returned by authorized read-only tools. Allocation recommendations require `ai.use`, `requirements.read`, `equipment.read`, `allocations.read`, and `maintenance.read`. Candidate equipment must match recorded type/specifications and pass deterministic date availability and safety checks. The current equipment schema has no category field, so candidates for categorized requirements are withheld. Raw attachment summarization is unsupported; any supplied attachment IDs receive `501 UNSUPPORTED_FEATURE`. Movement/deployment evidence is unavailable, so idle redeployment returns `INSUFFICIENT_DATA` without candidates. No conversation transcript storage or continuity is implemented; `conversationId` is accepted for compatibility but is not persisted or sent as conversation context.

```json
{"data":{"interactionId":"uuid","status":"COMPLETED","answer":"Three eligible excavators match the requested dates.","recommendations":[{"recordRef":{"type":"EQUIPMENT","id":"uuid"},"rank":1,"reason":"Available for the full requested period and at the closest known site.","supportingFacts":[{"label":"Availability","value":"2026-11-01 to 2026-11-14","sourceRef":{"type":"ALLOCATION","id":"uuid"}}],"constraints":[],"confidence":null}],"dataFreshAt":"2026-10-11T08:30:00Z","missingInformation":[],"uncertainty":"Transport cost data is not recorded.","visualizations":[],"provider":{"alias":"primary","fallbackUsed":false}}}
```

`confidence` is null unless calibrated and meaningful. Providers receive the same centralized rules, structured output schema, data minimization, and validation. Fallback order, transient failure classification, backoff, timeouts, retry limits, and circuit breakers are central settings. Provider adapters cannot change permissions or business rules. Prompt injection defenses treat retrieved documents/records as data. No generated SQL or direct provider write access. Provider call metadata and validation result are logged; sensitive prompt content and credentials are not indiscriminately logged. If all providers are unavailable, return `503 AI_PROVIDERS_UNAVAILABLE`; if output fails safety/grounding validation, return `422 AI_OUTPUT_REJECTED`; core workflows remain available. AI request rate and in-flight limits currently apply per API process, so distributed enforcement remains a deployment requirement for multi-instance hosting.

## 7. Validation, transitions, and error codes

### Cross-field validation

- Unique `equipmentCode`, project `code`, site `code` within its project, user email (case-insensitive), category code; conflicts `409 DUPLICATE_RESOURCE`.
- `expectedEndDate >= startDate`; requirement `requiredThrough >= requiredFrom`; allocation release date is not before deployment; site must belong to submitted project; assigned users must be active and permitted for the relevant scope.
- Quantities are positive integers. Numeric readings, intervals, capacity, durations, and sizes must be finite and within configured bounds.
- State changes use action endpoints with allowed transitions, actor checks, reason fields where consequential, optimistic `expectedVersion`/ETag protection, and immutable audit events.
- Unknown JSON properties rejected. Strings trimmed and length-limited; IDs validated; upload content verified; query filters allowlisted.
- Idempotency keys supported for retry-prone creates (hour readings, workflow action requests, exports); duplicate key returns the original outcome.

### Major transitions (initial proposal)

| Aggregate | Allowed path (subject to configured approval) |
|---|---|
| Requirement | `DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED/PARTIALLY_FULFILLED/REJECTED/ESCALATED → FULFILLED`; cancel while not fulfilled |
| Allocation | `DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED → SCHEDULED → DISPATCHED → DEPLOYED → RELEASE_REQUESTED → RELEASED`; reject/cancel only before deployed, with explicit release/cancel actions |
| Movement | `REQUESTED → APPROVED → IN_TRANSIT → RECEIVED`; cancellation before dispatch; snapshot from/to location retained |
| Reading | `SUBMITTED → VERIFIED|REJECTED`; correction creates linked record and never overwrites original |
| Work order | Implemented: create as `OPEN` or `SCHEDULED`; edit between `OPEN` and `SCHEDULED`; `OPEN`/`SCHEDULED → IN_PROGRESS → AWAITING_VERIFICATION → COMPLETED`; rejection from `AWAITING_VERIFICATION → IN_PROGRESS`. Not supported: draft creation, transitions to/from `AWAITING_PARTS`, and cancellation workflows. `VERIFY`/`REJECT` are action decisions, not states. |
| Breakdown | `REPORTED → AWAITING_INSPECTION → DIAGNOSIS_IN_PROGRESS → AWAITING_PARTS/UNDER_REPAIR → AWAITING_VERIFICATION → COMPLETED → RETURNED_TO_SERVICE`; safety hold cleared only by authorized verification |
| Equipment | Status is projected from valid lifecycle actions and holds; direct status patch is prohibited except controlled transition endpoint. Decommissioned is terminal absent an explicit administrative reversal policy. |

### HTTP status and error code map

`400 VALIDATION_ERROR`; `401 UNAUTHENTICATED`; `403 FORBIDDEN`; `404 NOT_FOUND`; `409 DUPLICATE_RESOURCE`, `CONFLICT`, `INVALID_TRANSITION`, `VERSION_CONFLICT`, `ALLOCATION_OVERLAP`, `EQUIPMENT_INELIGIBLE`, `SAFETY_HOLD_ACTIVE`; `413 FILE_TOO_LARGE`; `415 UNSUPPORTED_MEDIA_TYPE`; `422 DOMAIN_RULE_VIOLATION`; `429 RATE_LIMITED` (include `Retry-After`); `500 INTERNAL_ERROR`; `503 SERVICE_UNAVAILABLE` / `AI_PROVIDERS_UNAVAILABLE`.

Error responses never include stack traces, secrets, provider credentials, or unauthorized record details. Every response includes a request ID; internal logs correlate it. Validation `details` are safe field-level messages. `429` includes retry guidance where available.

## 8. Representative API exchanges

### Create a requirement (Project Manager)

```http
POST /api/v1/requirements
Cookie: astrak_session=...
X-CSRF-Token: ...
Content-Type: application/json
```

```json
{"projectId":"2fe7b545-0e45-4d40-bdc1-78ff72fa6c10","siteId":"07cd7051-801a-4733-947e-72bf846ae4fb","equipmentType":"EXCAVATOR","specifications":{"bucketCapacityM3":1.2},"quantity":2,"requiredFrom":"2026-11-01","requiredThrough":"2026-11-14","expectedDurationDays":14,"priority":"HIGH","justification":"Earthworks package starts in November."}
```

```json
{"data":{"id":"0b4beac2-9d88-48a2-81dd-4417ecf83348","projectId":"2fe7b545-0e45-4d40-bdc1-78ff72fa6c10","siteId":"07cd7051-801a-4733-947e-72bf846ae4fb","equipmentType":"EXCAVATOR","quantity":2,"requiredFrom":"2026-11-01","requiredThrough":"2026-11-14","priority":"HIGH","requestedById":"b3852aab-15fa-4dba-8eaf-0f299cc53c6d","status":"DRAFT","availableQuantity":null,"shortfallQuantity":null,"createdAt":"2026-10-11T08:30:00Z","updatedAt":"2026-10-11T08:30:00Z"},"meta":{"requestId":"req_01J..."}}
```

Availability is computed separately or on submit and records a freshness timestamp; it is not frozen into an unreviewed draft.

### Submit and verify operating hours

```json
{"readAt":"2026-10-11T07:00:00Z","submittedHours":1250.5,"projectId":"2fe7b545-0e45-4d40-bdc1-78ff72fa6c10","siteId":"07cd7051-801a-4733-947e-72bf846ae4fb","source":"MANUAL","remarks":"Morning meter photo attached.","idempotencyKey":"hour-asset-0081-2026-10-11T07:00Z"}
```

Submission response is `201` with `status:"SUBMITTED"`, `previousAcceptedHours` and `deltaHours` server-calculated, and does not affect official cycle until verified. Verification is a separate action and can trigger one idempotent maintenance notification.

### Allocation overlap error

```json
{"error":{"code":"ALLOCATION_OVERLAP","message":"The equipment is already committed during part of the requested period.","requestId":"req_01J...","details":[{"field":"equipmentId","code":"CONFLICTING_COMMITMENT","message":"A conflicting commitment exists from 2026-11-08 through 2026-11-10."}]}}
```

The detail is returned only when the caller is permitted to see the conflicting commitment; otherwise message is generalized.

## 9. Database schema and relationships

Recommended PostgreSQL schema. UUID primary keys; `created_at`, `updated_at` on mutable entities; `timestamptz` for instants; `date` for date-only planning; foreign keys and check constraints. Append-only history tables are not updated/deleted through ordinary services.

| Table | Important columns / constraints | Relationships |
|---|---|---|
| `users` | email unique case-insensitive; password hash nullable until invitation accepted; role FK; status; last_login_at | belongs to one role |
| `roles` | stable enum/code; name unique | has permissions |
| `permissions` | key unique, description | role many-to-many |
| `role_permissions` | role_id, permission_id composite PK | join |
| `user_permission_grants` | user_id, permission_id, effect, grantor, reason, expires_at | scoped optional explicit grants |
| `projects` | unique code; dates/status | has sites, requirements, allocations |
| `sites` | project_id, code unique per project; status | belongs to project |
| `user_project_assignments` | user_id, project_id, assigned_by, active dates | users ↔ projects |
| `user_site_assignments` | user_id, site_id, assigned_by, active dates | users ↔ sites |
| `equipment_categories` | unique code, active | categories equipment |
| `equipment` | unique equipment_code; category_id; type/specifications JSONB; ownership/status; current location refs; current project/site; version | category; optional project/site; has lifecycle records |
| `equipment_location_snapshots` | equipment_id, location kind, project/site refs, label, valid_from/to | optional current/history projection |
| `requirements` | project/site, type/specification, positive quantity, required date range, priority/status, requester/reviewer | project/site; has allocations |
| `allocations` | equipment_id, requirement_id nullable, project/site, status, dates, requester/approver, version | equipment, requirement, project/site, users |
| `movements` | equipment_id; from/to snapshot JSONB or normalized location IDs; timestamps/status; requester/approver | equipment; users |
| `hour_readings` | equipment_id, read_at, submitted_hours, accepted delta, source/status; idempotency unique; supersedes_id | equipment; project/site; submitter/verifier; self correction link |
| `meter_events` | equipment_id, kind, old/new meter, time, reason | equipment; user; attachments |
| `maintenance_schedules` | equipment_id nullable for defaults; interval_hours; alert bands JSONB; effective range; configured_by | equipment override / system default |
| `work_orders` | equipment_id, type/status, cycle baseline, final reading, timestamps, safety_hold, verification fields | equipment; created/verified users; attachments |
| `work_order_tasks` | work_order_id, task, finding, status | work order |
| `work_order_parts` | work_order_id, part, quantity/unit, cost/currency nullable | work order |
| `breakdowns` | equipment, report fields, severity/status, safety data, work_order_id nullable | equipment; project/site; reporter; work order |
| `downtime_periods` | equipment, start/end, reason/source_record | equipment; work order/breakdown/movement references |
| `idle_periods` | equipment, start/end, reason, source, verified flag | equipment; project/site; user |
| `notifications` | recipient, kind/severity, resource ref, status, idempotency key | user; polymorphic resource reference |
| `attachments` | owner type/id, private object key, filename/type/size/hash, scan status, retention_until, legal_hold, uploader, deleted_at | user; polymorphic owner with service validation |
| `audit_events` | actor, action, resource, before/after JSONB, reason, outcome, request_id, occurred_at | actor nullable for system; immutable append-only |
| `sessions` | hashed session ID, user, CSRF hash, created/idle_expires/absolute_expires/revoked, metadata | user |
| `password_reset_tokens` | token hash unique, user, expires/used | user |
| `invitations` | token hash, email, role, scope, expires/accepted | inviter/user optional |
| `ai_provider_configs` | alias, provider_type, model, enabled, order, timeout/retry/circuit settings; secret reference only | configuration; never store raw API key here |
| `ai_interactions` | requester, task, status, provider alias, fallback/latency, input refs, validated output JSONB, timestamps | user; record refs; no raw sensitive payload by default |
| `export_jobs` | requester, type, format, filters JSONB, status, private object key, expiry, output size/row count | user |
| `import_batches` | entity type, source digest, status, validation report, idempotency key, imported_by, committed_at | Administrator; audit events |
| `import_rows` | batch_id, source_row_number, source values/digest, target_id, outcome/error | import batch; optional imported domain record |
| `system_settings` | key unique, typed value JSONB, updated_by | admin actor |

### Important constraints and indexes

- Unique indexes: equipment code; category code; project code; `(project_id, site_code)`; normalized user email; idempotency keys; `(equipment_id, maintenance_cycle, alert_kind)` for maintenance-alert deduplication; `(import_batch_id, source_row_number)` and `(import_entity_type, source_digest, idempotency_key)` for import repeatability.
- Foreign keys prevent deleting referenced projects/sites/equipment/users; use inactive/archived status instead. Never cascade-delete audit/history.
- Overlapping approved allocation reservations use an inclusive date range. Enforce non-overlap with a PostgreSQL exclusion constraint where feasible, or a transaction-serialized availability check; recheck inside the Project Director approval transaction.
- `CHECK` constraints enforce non-negative interval/readings/quantity and valid date order where possible; cross-record workflow invariants remain in services plus transactions.
- Index common filters: equipment `(status, category_id, current_project_id, current_site_id)`; allocations `(equipment_id,status,planned_deployment_date,expected_release_date)` and `(project_id,status)`; readings `(equipment_id,read_at,status)`; work orders `(status,type,equipment_id)`; requirements `(project_id,status,required_from)`; notifications `(recipient_id,status,created_at)`; audit `(resource_type,resource_id,occurred_at)` and `(actor_id,occurred_at)`.
- Audit event access is read-only to application roles. A privileged database operator remains outside ordinary application controls; application-level audit access is read-only and audited.
- Current location/status and current maintenance summary are projections. The authoritative history remains movement, allocation, work-order, repair, and verified-reading rows. Projections are updated in the same transaction or rebuilt from history.

## 10. Screen-to-endpoint map for Antigravity

Every path is relative to OpenAPI server `/api/v1`; prepend that base exactly once. Operations below are defined in §6 and `docs/openapi.yaml`. Use operation schemas for exact fields, request bodies, enums, status codes, envelopes, and errors.

| Frontend screen or action | Endpoint operations |
|---|---|
| Login, logout, session bootstrap | `POST /auth/login`, `POST /auth/logout`, `GET /auth/session` |
| Password recovery and change | Forgot/reset paths are reserved and return `404` pending approved policy; `POST /auth/password/change` is available |
| Own profile view/edit | `GET /me`, `PATCH /me` |
| Six role dashboards | `GET /dashboard`; supporting `/analytics/utilization`, `/analytics/idle`, `/analytics/availability`, `/analytics/demand`, `/maintenance/overview`, `/notifications/count` |
| Administrator dashboard widgets | `/audit-events`, `/settings/ai`, `/ai/provider-status`, `/health/ready`, `/ai/data-quality-insights` subject to endpoint permissions and deployment policy |
| Equipment inventory/add/edit, category management and imports | `GET/POST /equipment`, `PATCH /equipment/{equipmentId}`, `GET/POST /equipment-categories`, `PATCH /equipment-categories/{categoryId}`, `POST /imports/validate`, `POST /imports/{validationId}/commit`, `GET /imports/jobs/{jobId}`, `GET /equipment/{equipmentId}/availability` |
| Equipment detail and lifecycle tabs | `GET /equipment/{equipmentId}`, `/timeline`, `/hour-readings`, `/maintenance`; filtered list reads for `/allocations`, `/movements`, `/breakdowns`; scoped `/attachments` operations |
| Equipment status/decommission | `POST /equipment/{equipmentId}/status-transitions`, `/equipment/{equipmentId}/decommission` |
| Equipment contextual AI | `GET /equipment/{equipmentId}/ai-insights`, `/equipment/{equipmentId}/maintenance-risk`; interaction detail at `/ai/interactions/{interactionId}` |
| Project list/detail/create/edit | `GET/POST /projects`, `GET/PATCH /projects/{projectId}` |
| Site list/detail/create/edit | `GET /sites`, `GET/PATCH /sites/{siteId}`, `GET/POST /projects/{projectId}/sites` |
| Requirement list/detail/create/edit/submit/review | `GET/POST /requirements`, `GET/PATCH /requirements/{requirementId}`, `POST /requirements/{requirementId}/submit`, `/review`, `GET /requirements/{requirementId}/availability` |
| Requirement AI candidates | `POST /requirements/{requirementId}/allocation-recommendations` |
| Allocation list/detail/request/draft/submit/approval/deploy/release | `GET/POST /allocations`, `GET /allocations/{allocationId}`, `PATCH /allocations/{allocationId}/draft`, `POST /allocations/{allocationId}/submit`, and action `POST`s `/review`, `/schedule`, `/dispatch`, `/deploy`, `/request-release`, `/release`, `/cancel` under `/allocations/{allocationId}` |
| Movement list/detail/request/approval/dispatch/receipt | `GET/POST /movements`, `GET /movements/{movementId}`, and action `POST`s `/approve`, `/dispatch`, `/receive`, `/cancel` under `/movements/{movementId}` |
| Operating-hour list/submit/verify/correct/meter events | `GET/POST /equipment/{equipmentId}/hour-readings`, `POST /hour-readings/{readingId}/verify`, `/hour-readings/{readingId}/corrections`, `POST /equipment/{equipmentId}/meter-events` |
| Maintenance list/dashboard/gauges | `GET /maintenance/overview`, `GET /work-orders`, `GET /equipment/{equipmentId}/maintenance` |
| Work-order detail/create/edit/start/complete/verify and task edits | `GET/POST /work-orders`, `GET/PATCH /work-orders/{workOrderId}`, `POST /work-orders/{workOrderId}/tasks`, `PATCH /work-orders/{workOrderId}/tasks/{taskId}`, action `POST`s `/start`, `/complete`, `/verify`; schedule via `PATCH /equipment/{equipmentId}/maintenance-schedule` |
| Repair list/detail/report/status/return to service | `GET/POST /breakdowns`, `GET /breakdowns/{breakdownId}`, `POST /breakdowns/{breakdownId}/status`, `/return-to-service` |
| Notifications page and count badge | `GET /notifications`, `/notifications/count`, `POST /notifications/{notificationId}/read`, `/notifications/read-all` |
| Reports preview and exports | `GET /reports`, `GET /reports/{type}`, `POST /report-exports`, `GET /report-exports/{exportId}`, `/report-exports/{exportId}/download` |
| Analytics and demand forecasting | `GET /analytics/utilization`, `/analytics/idle`, `/analytics/availability`, `/analytics/demand` |
| Full-page AI assistant | `POST /ai/operations-assistant`, `GET /ai/interactions`, `GET /ai/interactions/{interactionId}` |
| Director dashboard contextual AI / management summary | `POST /ai/management-summaries`, `/ai/idle-redeployment` |
| Requirement planning contextual AI | `POST /requirements/{requirementId}/allocation-recommendations` |
| Maintenance contextual AI | `POST /ai/maintenance-summaries`, `GET /equipment/{equipmentId}/maintenance-risk` |
| User management/form/activation/suspension and historical imports | `GET/POST /users`, `GET/PATCH /users/{userId}`, `POST /users/{userId}/role`, `/status`, `POST /auth/invitations`, `POST /imports/validate`, `POST /imports/{validationId}/commit`, `GET /imports/jobs/{jobId}` |
| Role/permission administration | `GET /roles`, `GET /permissions` |
| Audit log | `GET /audit-events`, `GET /audit-events/{eventId}` |
| AI/notification configuration | `GET/PATCH /settings/ai`, `GET/PATCH /settings/notifications`; AI provider fields contain approved aliases only, notification settings are in-app only |
| Attachment upload/view/download/delete | `POST /attachments`, `GET /attachments/{attachmentId}`, `/download`, `DELETE /attachments/{attachmentId}` |
| Global search and selectors | `GET /search` |

**Screen coverage audit:** the API has operations for the core workflows in Antigravity plan §§4–5, including profile/password, role dashboards, maintenance dashboard and verification, notification counts, report preview/export, administration, audit, equipment lifecycle, and contextual AI requests. Equipment bulk export uses `/report-exports`; notification delivery is in-app count polling plus paginated reads. Dashboards use role-aware `GET /dashboard` plus supporting analytics. Equipment/repair documents use `/attachments`. The earlier four coverage gaps are closed at the contract level by `AIAnswer.visualizations`, `GET /ai/provider-status`, allocation draft create/edit/submit operations, and work-order task add/edit operations. They remain unimplemented. Endpoints are contextual services, not standalone pages.

Frontend mock data must honor §3 envelopes, §3 enums, §4 effective permissions, each §6 operation schema, and representative exchanges in §8. Mocks must model validation, authorization, conflicts, and workflow transitions rather than skipping state changes. The session cookie/CSRF rules in §4 apply to all state-changing authenticated operations.

## 11. AI provider independence and data boundaries

Central `AIOrchestrator` takes a typed task, already-scoped context, and centralized policy; provider adapters only translate the internal request/result format. The orchestrator owns provider order, timeouts, retries with bounded exponential backoff/Retry-After, circuit breakers, telemetry, structured response schema validation, safety/business-rule validation, and graceful final failure. At least two provider adapters must be supportable; only provider aliases on the deployment-approved allowlist may be selected. Data sharing follows §14.8.

Before provider invocation, the application authenticates the caller, applies record and field scope, chooses only necessary facts, strips unrelated sensitive fields, and records input record references/data freshness. Provider outputs cannot be persisted as operational facts without a user-confirmed normal workflow. Allocation candidate eligibility and maintenance calculations are deterministic backend services, performed before AI ranking/explanation. Natural-language requests map to pre-approved query functions and validated filters; no model-generated SQL execution. Uploaded documents are excluded from external providers unless policy explicitly permits it. All AI responses label recommendations and uncertainty; insufficient data returns `INSUFFICIENT_DATA`.

## 12. Implementation sequence after contract approval

1. Confirm open decisions in §14; freeze role/permission and workflow policy; publish OpenAPI 3.1 and shared TypeScript types from this contract.
2. Set up backend module structure, PostgreSQL migrations, seed-safe synthetic dataset, config/secrets handling, logging, request IDs, and health checks.
3. Implement authentication, sessions, account administration, audit events, permission scope helpers, and access-control checks.
4. Implement projects/sites/equipment/master data and lifecycle read models.
5. Implement requirements, allocation review/conflict protection, movement, release/redeployment, and notification events.
6. Implement verified hour readings/corrections, deterministic 250-hour maintenance cycle, work orders, breakdown/repair, and idempotent alerts.
7. Implement dashboards, analytics, scoped search, reports/exports, and private attachments.
8. Implement AI orchestration and provider adapters behind feature/config flags; synthetic data only until approved data-sharing arrangements exist.
9. Integrate the supplied Antigravity frontend against this contract with minimal changes after it is provided; frontend remains Antigravity-owned.
10. Verify authentication/scope, workflow transitions, allocation concurrency, maintenance cycles/alert idempotency, exports, attachment access, AI provider failover and grounding, and end-to-end journeys before declaring features complete.

## 13. Assumptions used to make this review contract concrete

These assumptions are provisional, not approved policy:

1. Role mapping: `Administrator` means the specification's Super Administrator; `Site Supervisor` covers its “Site Engineer / Site Supervisor”; `Management` covers “Senior Management / Read-Only Analyst.” Preserve the six role names in §3 and do not create a human AI or Auditor role.
2. API uses REST/JSON and UUID identifiers, UTC timestamps, server-side cookie sessions, and `/api/v1`.
3. PostgreSQL is preferred over the suggested MongoDB due to relational history and booking constraints. A modular monolith is the prototype baseline.
4. The 250-hour schedule is the default; per-equipment override and alert bands are configurable. A completed maintenance cycle requires authorized verification.
5. List routes scope records on the server; out-of-scope IDs return 404. The API may return a metric as unavailable when its input data is absent.
6. Release and transfer are explicit workflows and never mutate historical allocation/movement records in place.
7. Antigravity builds to the contract and uses mock data in its frontend only; backend implementation and integration remain this project's backend responsibility.

## 14. Decision register

Approved decisions below are contract policy. Vercel is selected as the platform and reporting policy is approved; actual service locations and Cemindia Projects Limited's residency requirements remain production verification items. Contract additions describe required behavior and are not implementation evidence.

| # | Topic | Status | Recorded decision | Implementation/schema effect |
|---|---|---|---|---|
| 1 | Operating-hour verification | **APPROVED** | Maintenance Engineers verify only in assigned scope; self-verification is prohibited. Imported readings remain SUBMITTED until verified. | Enforce role and submitter separation in `/hour-readings/{readingId}/verify`; OpenAPI `x-roles` and no-self-verification constraint. |
| 2 | Allocation workflow | **APPROVED** | Project Managers request; Project Directors approve/reject; requester cannot approve own request. Prevent conflicting reservations transactionally. Allocation dates are inclusive; null release is open-ended. | Role constraints in allocation operations; approval transaction plus PostgreSQL exclusion/serialized check over inclusive service dates. Draft/SUBMITTED do not reserve; approval reserves. |
| 3 | Administrator/data scope | **APPROVED** | Administrators manage roles/grants and assignments; authorization and project/site scope are enforced server-side. Director/Admin fleet scope; PM/Supervisor/Engineer assigned scope; Management read-only assigned scope. | §4 effective permissions and all scoped queries; `Scope`/User permission schemas and audit grants. |
| 4 | Attachments | **APPROVED** | PDF/JPEG/PNG/CSV; 25 MiB maximum; scan/quarantine before access; private owner-scoped storage; 365-day retention after owner closure, soft-delete, legal-hold override; no executable serving or unapproved AI transfer. | OpenAPI multipart content-type/size constraints, scan status and retention metadata; download blocked until CLEAN. |
| 5 | Authentication | **APPROVED; MFA DEPLOYMENT-DEPENDENT** | Server session cookie, CSRF, login/reset rate limits, minimum 12-character password with breached-password check, 30-minute idle and 12-hour absolute expiry. Rate thresholds are environment-configured. MFA depends on deployment policy. | Auth descriptions/schemas, 429 responses, session expiry fields; no JWT or refresh flow. |
| 6 | Utilization/idle | **APPROVED** | Utilization = verified operating-hour deltas / scheduled serviceable hours; denominator excludes recorded maintenance/repair/safety-hold intervals. Unallocated serviceable equipment stays in denominator. Missing schedule or verified evidence yields null/unavailable. Idle requires AVAILABLE, no active allocation/deployment, movement, work order, or safety hold, and verified zero increase; unallocated units can be idle. Under-maintenance/unavailable/insufficient-evidence states are excluded and reported separately. | §§2, 6 and OpenAPI analytics schemas define formulas and explicit state/reason fields. |
| 7 | Maintenance | **APPROVED** | 250 verified operating-hour cycle; configurable alert thresholds (default upcoming <=50h, due at zero, overdue below zero). Due/overdue alone is not a hold; open maintenance/repair/safety holds block allocations until verified clearance. | OpenAPI maintenance summary and transition descriptions; enforce allocation eligibility and cycle calculations in backend. |
| 8 | AI and data sharing | **APPROVED** | Provider allowlist; provider-independent orchestration; centralized deterministic rules, grounding, output validation and configured fallback order. Send only permission-scoped, minimized/redacted data to approved providers under documented retention/training terms; raw attachments and unrelated PII are excluded unless specifically approved. | AI settings/provider schemas; `GET /ai/provider-status` exposes sanitized health; provider credentials remain server-side. No provider names were supplied in this register. |
| 9 | Hosting/residency | **PLATFORM SELECTED; SERVICE LOCATIONS AND RESIDENCY UNVERIFIED** | Vercel selected. Prefer Mumbai (`bom1`) for compatible compute services, subject to explicit configuration and verification. Vercel's global CDN/PoPs and documented international data transfers mean this does not guarantee India-only residency. DB, private file storage, backups, logs, and AI providers need independently selected and verified regions. | Apply the location matrix in §2 and verify each production service, replica/failover, support access, build/log processing and provider terms against Cemindia Projects Limited requirements. Do not represent documentation as deployment evidence or India-only residency. |
| 10 | Notifications | **APPROVED: INITIAL CHANNEL ONLY** | In-app notifications with client polling are the initial mechanism. External delivery channels are not approved. No push, WebSocket, email, or SMS contract. | `GET /notifications/count` and paged reads; polling cadence is client configuration. No external delivery schema. |
| 11 | Reporting | **APPROVED** | Business timezone `Asia/Kolkata`; currency `INR`; report start/end dates inclusive in business timezone; exports up to 25,000 rows synchronous, above that asynchronous. No file-byte cap is approved. | Report filters and OpenAPI use inclusive date descriptions and `INR`; export schema caps caller `maxRows` at 25,000 and documents 200 synchronous file vs. 202 async job. |
| 12 | Equipment reference data/imports | **APPROVED** | Administrator-managed categories/specifications; immutable generated equipment codes; validated, idempotent, provenance-preserving historical imports. Imported hour readings are SUBMITTED and never auto-verified. | Category administration and import validation/commit schemas; import provenance preserved and audited. No new frontend screen is implied. |

### API coverage additions (documented, not implemented)

- AI visualizations: `AIAnswer.visualizations` table/chart schemas and examples.
- AI provider health: `GET /api/v1/ai/provider-status`, permission `ai.configure`, sanitized status only.
- Allocation drafts: create DRAFT, edit, submit as SUBMITTED; no reservation until Director approval.
- Work-order tasks: add and edit operations.
- Historical imports: validate CSV, return row errors/warnings and provenance digest, then explicitly commit an idempotent import job and poll status; imported hour readings remain SUBMITTED.
- Notifications: in-app polling and paged reads only; external channels are not approved.

These are contracts only. No backend endpoint or workflow is implemented by this document update.

## 15. Review gate

Approved policy is recorded in §14. Production readiness remains gated on verifying each service's location and confirming Cemindia Projects Limited's residency requirements under §14.9, plus explicit implementation authorization. This update changes documentation only; it does not implement any endpoint or workflow.

### Approved notification configuration MVP deferral — 2026-12-08

GET/PATCH /settings/notifications remain broader contract requirements but are not implemented in Phase 6. Product approval defers persisted notification configuration to the Phase 9 backend completion backlog for review before frontend integration. Do not return placeholder configuration. Existing server-side recipient rules, maintenance thresholds and essential maintenance/safety notifications remain active for eligible recipients.
