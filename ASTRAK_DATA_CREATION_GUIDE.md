# Astrak Database Data Creation Guide

This guide is based on live catalog metadata and aggregate counts from the isolated Neon review database on 2026-12-16. Examples below use synthetic placeholders only. Do not load the examples directly without generating UUIDs, dates, parent IDs, and workflow events through the app.

## Safe creation principles

1. Preserve UUID primary keys; use human-readable unique business codes in fields such as equipment code, project code, site code, and category code.
2. Create parent/scope records first, then equipment and operational records. Use API workflows for transitions that generate audit events, notifications, session state, exports, or AI interactions.
3. Keep each equipment site within its project's scope. Link allocations and movements to the same equipment and project; link readings, schedules, breakdowns, and work orders to the appropriate equipment and actor.
4. Use idempotency keys only where the live table/schema requires them. Honor unique indexes and check constraints.
5. Do not insert credentials, session tokens, password hashes, outbox records, audit rows, export jobs, notification rows, or AI interactions as demonstration fixtures. Use application operations.
6. Prepare and validate a synthetic plan first. No writes, cleanup, reseed, or delete is authorized by this guide.

## Recommended dependency order

### Identity and access

`_prisma_migrations` → `users` → `sessions` → `invitations` → `external_identities` → `user_permission_grants` → `user_projects` → `user_sites`

### Project and fleet

`projects` → `sites` → `equipment_categories` → `equipment`

### Demand and dispatch

`requirements` → `allocations` → `movements`

### Metering and maintenance

`hour_readings` → `meter_events` → `maintenance_schedules` → `breakdowns` → `work_orders` → `work_order_tasks` → `work_order_parts`

### Notifications and files

`notification_outbox` → `notifications` → `attachments`

### Reports and imports

`report_export_jobs` → `import_batches` → `import_rows` → `import_validations`

### AI and audit

`ai_settings` → `ai_interactions` → `audit_events` → `api_rate_limits`

The live FK graph may contain optional edges and self-references; consult the ERD and FK rules before bulk loading. Treat any cycles as staged transactions or create parent shells through application workflows.

## Per-table field checklist and synthetic record shapes

For every table, required means NOT NULL with no database default/identity. FK parents are listed from live constraints. The shapes use placeholders and intentionally omit generated/defaulted fields.

### `_prisma_migrations`

- Rows now: **15**. Required fields: `id`, `checksum`, `migration_name`.
- Automatically supplied: `started_at = now()`, `applied_steps_count = 0`.
- Parent references: none.
- Shape: ` {"id":"<synthetic id>","checksum":"<synthetic checksum>","migration_name":"<synthetic migration_name>"} `

### `ai_interactions`

- Rows now: **156**. Required fields: `id`, `requested_by_id`, `task`, `status`, `started_at`, `request_id`, `expires_at`.
- Automatically supplied: `fallback_used = false`, `input_record_refs = '[]'::jsonb`, `validation_issues = ARRAY[]::text[]`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: ai_interactions_requested_by_id_fkey: FK (requested_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","requested_by_id":"<synthetic requested_by_id>","task":"<synthetic task>","status":"<synthetic status>","started_at":"<synthetic started_at>","request_id":"<synthetic request_id>","expires_at":"<synthetic expires_at>"} `

### `ai_settings`

- Rows now: **1**. Required fields: none beyond defaults.
- Automatically supplied: `id = 'default'::character varying`, `enabled = false`, `fallback_order = '[]'::jsonb`, `timeout_ms = 10000`, `max_retries = 0`, `circuit_breaker = '{"openSeconds": 30, "failureThreshold": 3}'::jsonb`, `features = '{}'::jsonb`, `updated_at = CURRENT_TIMESTAMP`.
- Parent references: ai_settings_updated_by_id_fkey: FK (updated_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {} `

### `allocations`

- Rows now: **83**. Required fields: `id`, `equipment_id`, `project_id`, `requested_by_id`, `responsible_user_ids`, `planned_deployment_date`, `reason`, `updated_at`.
- Automatically supplied: `status = 'DRAFT'::character varying`, `version = 1`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: allocations_approved_by_id_fkey: FK (approved_by_id) REFERENCES users(id) ON DELETE RESTRICT; allocations_decided_by_id_fkey: FK (decided_by_id) REFERENCES users(id) ON DELETE RESTRICT; allocations_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON DELETE RESTRICT; allocations_project_id_fkey: FK (project_id) REFERENCES projects(id) ON DELETE RESTRICT; allocations_requested_by_id_fkey: FK (requested_by_id) REFERENCES users(id) ON DELETE RESTRICT; allocations_requirement_id_fkey: FK (requirement_id) REFERENCES requirements(id) ON UPDATE CASCADE ON DELETE RESTRICT; allocations_site_project_fkey: FK (site_id, project_id) REFERENCES sites(id, project_id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","project_id":"<synthetic project_id>","requested_by_id":"<synthetic requested_by_id>","responsible_user_ids":"<synthetic responsible_user_ids>","planned_deployment_date":"<synthetic planned_deployment_date>","reason":"<synthetic reason>","updated_at":"<synthetic updated_at>"} `

### `api_rate_limits`

- Rows now: **11**. Required fields: `bucket`, `key_hash`, `hits`, `expires_at`.
- Automatically supplied: none reported.
- Parent references: none.
- Shape: ` {"bucket":"<synthetic bucket>","key_hash":"<synthetic key_hash>","hits":"<synthetic hits>","expires_at":"<synthetic expires_at>"} `

### `attachments`

- Rows now: **34**. Required fields: `id`, `owner_type`, `owner_id`, `storage_key`, `file_name`, `media_type`, `size_bytes`, `sha256`, `uploaded_by_id`.
- Automatically supplied: `scan_status = 'QUARANTINED'::character varying`, `legal_hold = false`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: attachments_uploaded_by_id_fkey: FK (uploaded_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","owner_type":"<synthetic owner_type>","owner_id":"<synthetic owner_id>","storage_key":"<synthetic storage_key>","file_name":"<synthetic file_name>","media_type":"<synthetic media_type>","size_bytes":"<synthetic size_bytes>","sha256":"<synthetic sha256>","uploaded_by_id":"<synthetic uploaded_by_id>"} `

### `audit_events`

- Rows now: **2145**. Required fields: `id`, `actor_type`, `action`, `resource_type`, `request_id`.
- Automatically supplied: `occurred_at = CURRENT_TIMESTAMP`.
- Parent references: audit_events_actor_id_fkey: FK (actor_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","actor_type":"<synthetic actor_type>","action":"<synthetic action>","resource_type":"<synthetic resource_type>","request_id":"<synthetic request_id>"} `

### `breakdowns`

- Rows now: **32**. Required fields: `id`, `equipment_id`, `reported_by_id`, `description`, `severity`, `updated_at`.
- Automatically supplied: `reported_at = CURRENT_TIMESTAMP`, `status = 'REPORTED'::"RepairStatus"`, `version = 1`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: breakdowns_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON UPDATE CASCADE ON DELETE RESTRICT; breakdowns_reported_by_id_fkey: FK (reported_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; breakdowns_work_order_id_fkey: FK (work_order_id) REFERENCES work_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","reported_by_id":"<synthetic reported_by_id>","description":"<synthetic description>","severity":"<synthetic severity>","updated_at":"<synthetic updated_at>"} `

### `equipment`

- Rows now: **129**. Required fields: `id`, `equipment_code`, `name`, `updated_at`.
- Automatically supplied: `current_status = 'AVAILABLE'::character varying`, `maintenance_interval_hours = 250`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: equipment_category_id_fkey: FK (category_id) REFERENCES equipment_categories(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_code":"<synthetic equipment_code>","name":"<synthetic name>","updated_at":"<synthetic updated_at>"} `

### `equipment_categories`

- Rows now: **22**. Required fields: `id`, `code`, `name`.
- Automatically supplied: `active = true`, `created_at = CURRENT_TIMESTAMP`, `updated_at = CURRENT_TIMESTAMP`.
- Parent references: none.
- Shape: ` {"id":"<synthetic id>","code":"<synthetic code>","name":"<synthetic name>"} `

### `external_identities`

- Rows now: **0**. Required fields: `id`, `user_id`, `issuer`, `subject`, `verified_email`.
- Automatically supplied: `created_at = CURRENT_TIMESTAMP`.
- Parent references: external_identities_user_id_fkey: FK (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","user_id":"<synthetic user_id>","issuer":"<synthetic issuer>","subject":"<synthetic subject>","verified_email":"<synthetic verified_email>"} `

### `hour_readings`

- Rows now: **767**. Required fields: `id`, `equipment_id`, `read_at`, `submitted_hours`, `submitted_by_id`, `source`, `idempotency_key`.
- Automatically supplied: `status = 'SUBMITTED'::"ReadingStatus"`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: hour_readings_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON UPDATE CASCADE ON DELETE RESTRICT; hour_readings_project_id_fkey: FK (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT; hour_readings_site_id_project_id_fkey: FK (site_id, project_id) REFERENCES sites(id, project_id) ON UPDATE CASCADE ON DELETE RESTRICT; hour_readings_submitted_by_id_fkey: FK (submitted_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; hour_readings_supersedes_reading_id_fkey: FK (supersedes_reading_id) REFERENCES hour_readings(id) ON UPDATE CASCADE ON DELETE RESTRICT; hour_readings_verified_by_id_fkey: FK (verified_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","read_at":"<synthetic read_at>","submitted_hours":"<synthetic submitted_hours>","submitted_by_id":"<synthetic submitted_by_id>","source":"<synthetic source>","idempotency_key":"<synthetic idempotency_key>"} `

### `import_batches`

- Rows now: **10**. Required fields: `id`, `validation_id`, `entity_type`, `source_digest`, `idempotency_key`, `validation_report`, `imported_by_id`.
- Automatically supplied: `status = 'QUEUED'::character varying`, `created_at = CURRENT_TIMESTAMP`, `imported_rows = 0`, `rejected_rows = 0`.
- Parent references: import_batches_imported_by_id_fkey: FK (imported_by_id) REFERENCES users(id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","validation_id":"<synthetic validation_id>","entity_type":"<synthetic entity_type>","source_digest":"<synthetic source_digest>","idempotency_key":"<synthetic idempotency_key>","validation_report":"<synthetic validation_report>","imported_by_id":"<synthetic imported_by_id>"} `

### `import_rows`

- Rows now: **10**. Required fields: `id`, `batch_id`, `source_row_number`, `source_values`, `source_digest`, `outcome`.
- Automatically supplied: none reported.
- Parent references: import_rows_batch_id_fkey: FK (batch_id) REFERENCES import_batches(id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","batch_id":"<synthetic batch_id>","source_row_number":"<synthetic source_row_number>","source_values":"<synthetic source_values>","source_digest":"<synthetic source_digest>","outcome":"<synthetic outcome>"} `

### `import_validations`

- Rows now: **3**. Required fields: `id`, `owner_id`, `payload`, `expires_at`.
- Automatically supplied: `created_at = CURRENT_TIMESTAMP`.
- Parent references: import_validations_owner_id_fkey: FK (owner_id) REFERENCES users(id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","owner_id":"<synthetic owner_id>","payload":"<synthetic payload>","expires_at":"<synthetic expires_at>"} `

### `invitations`

- Rows now: **7**. Required fields: `id`, `user_id`, `token_hash`, `scope`, `expires_at`.
- Automatically supplied: `created_at = CURRENT_TIMESTAMP`.
- Parent references: invitations_user_id_fkey: FK (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","user_id":"<synthetic user_id>","token_hash":"<synthetic token_hash>","scope":"<synthetic scope>","expires_at":"<synthetic expires_at>"} `

### `maintenance_schedules`

- Rows now: **97**. Required fields: `id`, `equipment_id`, `interval_hours`, `upcoming_hours`, `effective_from`, `configured_by_id`.
- Automatically supplied: `created_at = CURRENT_TIMESTAMP`.
- Parent references: maintenance_schedules_configured_by_id_fkey: FK (configured_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; maintenance_schedules_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","interval_hours":"<synthetic interval_hours>","upcoming_hours":"<synthetic upcoming_hours>","effective_from":"<synthetic effective_from>","configured_by_id":"<synthetic configured_by_id>"} `

### `meter_events`

- Rows now: **2**. Required fields: `id`, `equipment_id`, `kind`, `occurred_at`, `old_meter_value`, `new_meter_value`, `reason`, `recorded_by_id`.
- Automatically supplied: `evidence_attachment_ids = ARRAY[]::uuid[]`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: meter_events_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON UPDATE CASCADE ON DELETE RESTRICT; meter_events_recorded_by_id_fkey: FK (recorded_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","kind":"<synthetic kind>","occurred_at":"<synthetic occurred_at>","old_meter_value":"<synthetic old_meter_value>","new_meter_value":"<synthetic new_meter_value>","reason":"<synthetic reason>","recorded_by_id":"<synthetic recorded_by_id>"} `

### `movements`

- Rows now: **137**. Required fields: `id`, `equipment_id`, `from_location`, `to_location`, `reason`, `requested_by_id`.
- Automatically supplied: `requested_at = CURRENT_TIMESTAMP`, `status = 'REQUESTED'::character varying`, `version = 1`, `created_at = CURRENT_TIMESTAMP`, `updated_at = CURRENT_TIMESTAMP`.
- Parent references: movements_allocation_id_fkey: FK (allocation_id) REFERENCES allocations(id) ON UPDATE CASCADE ON DELETE RESTRICT; movements_approved_by_id_fkey: FK (approved_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; movements_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON UPDATE CASCADE ON DELETE RESTRICT; movements_requested_by_id_fkey: FK (requested_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","from_location":"<synthetic from_location>","to_location":"<synthetic to_location>","reason":"<synthetic reason>","requested_by_id":"<synthetic requested_by_id>"} `

### `notification_outbox`

- Rows now: **1221**. Required fields: `id`, `idempotency_key`, `recipient_id`, `kind`, `severity`, `title`, `message`, `resource_type`, `resource_id`.
- Automatically supplied: `attempts = 0`, `next_attempt_at = CURRENT_TIMESTAMP`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: notification_outbox_recipient_id_fkey: FK (recipient_id) REFERENCES users(id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","idempotency_key":"<synthetic idempotency_key>","recipient_id":"<synthetic recipient_id>","kind":"<synthetic kind>","severity":"<synthetic severity>","title":"<synthetic title>","message":"<synthetic message>","resource_type":"<synthetic resource_type>","resource_id":"<synthetic resource_id>"} `

### `notifications`

- Rows now: **1217**. Required fields: `id`, `outbox_id`, `recipient_id`, `kind`, `severity`, `title`, `message`, `resource_type`, `resource_id`.
- Automatically supplied: `status = 'UNREAD'::character varying`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: notifications_outbox_id_fkey: FK (outbox_id) REFERENCES notification_outbox(id) ON DELETE RESTRICT; notifications_recipient_id_fkey: FK (recipient_id) REFERENCES users(id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","outbox_id":"<synthetic outbox_id>","recipient_id":"<synthetic recipient_id>","kind":"<synthetic kind>","severity":"<synthetic severity>","title":"<synthetic title>","message":"<synthetic message>","resource_type":"<synthetic resource_type>","resource_id":"<synthetic resource_id>"} `

### `projects`

- Rows now: **19**. Required fields: `id`, `code`, `name`, `updated_at`.
- Automatically supplied: `status = 'PLANNED'::"ProjectStatus"`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: none.
- Shape: ` {"id":"<synthetic id>","code":"<synthetic code>","name":"<synthetic name>","updated_at":"<synthetic updated_at>"} `

### `report_export_jobs`

- Rows now: **19**. Required fields: `id`, `owner_id`, `type`, `format`, `filters`.
- Automatically supplied: `status = 'QUEUED'::character varying`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: report_export_jobs_owner_id_fkey: FK (owner_id) REFERENCES users(id) ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","owner_id":"<synthetic owner_id>","type":"<synthetic type>","format":"<synthetic format>","filters":"<synthetic filters>"} `

### `requirements`

- Rows now: **78**. Required fields: `id`, `project_id`, `equipment_type`, `specifications`, `quantity`, `required_from`, `priority`, `requested_by_id`, `justification`, `updated_at`.
- Automatically supplied: `status = 'DRAFT'::"RequirementStatus"`, `version = 1`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: requirements_category_id_fkey: FK (category_id) REFERENCES equipment_categories(id) ON UPDATE CASCADE ON DELETE RESTRICT; requirements_project_id_fkey: FK (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT; requirements_requested_by_id_fkey: FK (requested_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; requirements_site_id_project_id_fkey: FK (site_id, project_id) REFERENCES sites(id, project_id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","project_id":"<synthetic project_id>","equipment_type":"<synthetic equipment_type>","specifications":"<synthetic specifications>","quantity":"<synthetic quantity>","required_from":"<synthetic required_from>","priority":"<synthetic priority>","requested_by_id":"<synthetic requested_by_id>","justification":"<synthetic justification>","updated_at":"<synthetic updated_at>"} `

### `sessions`

- Rows now: **723**. Required fields: `id_hash`, `csrf_hash`, `user_id`, `idle_expires_at`, `absolute_expires_at`.
- Automatically supplied: `created_at = CURRENT_TIMESTAMP`, `last_seen_at = CURRENT_TIMESTAMP`.
- Parent references: sessions_user_id_fkey: FK (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id_hash":"<synthetic id_hash>","csrf_hash":"<synthetic csrf_hash>","user_id":"<synthetic user_id>","idle_expires_at":"<synthetic idle_expires_at>","absolute_expires_at":"<synthetic absolute_expires_at>"} `

### `sites`

- Rows now: **26**. Required fields: `id`, `project_id`, `code`, `name`, `updated_at`.
- Automatically supplied: `status = 'ACTIVE'::"SiteStatus"`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: sites_project_id_fkey: FK (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","project_id":"<synthetic project_id>","code":"<synthetic code>","name":"<synthetic name>","updated_at":"<synthetic updated_at>"} `

### `user_permission_grants`

- Rows now: **2**. Required fields: `user_id`, `permission`.
- Automatically supplied: `granted = true`.
- Parent references: user_permission_grants_user_id_fkey: FK (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"user_id":"<synthetic user_id>","permission":"<synthetic permission>"} `

### `user_projects`

- Rows now: **70**. Required fields: `user_id`, `project_id`.
- Automatically supplied: none reported.
- Parent references: user_projects_project_id_fkey: FK (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT; user_projects_user_id_fkey: FK (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"user_id":"<synthetic user_id>","project_id":"<synthetic project_id>"} `

### `user_sites`

- Rows now: **23**. Required fields: `user_id`, `site_id`.
- Automatically supplied: none reported.
- Parent references: user_sites_site_id_fkey: FK (site_id) REFERENCES sites(id) ON UPDATE CASCADE ON DELETE RESTRICT; user_sites_user_id_fkey: FK (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"user_id":"<synthetic user_id>","site_id":"<synthetic site_id>"} `

### `users`

- Rows now: **40**. Required fields: `id`, `full_name`, `email`, `role`, `updated_at`.
- Automatically supplied: `status = 'INVITED'::"AccountStatus"`, `created_at = CURRENT_TIMESTAMP`, `auth_mode = 'LOCAL'::character varying`.
- Parent references: none.
- Shape: ` {"id":"<synthetic id>","full_name":"<synthetic full_name>","email":"<synthetic email>","role":"<synthetic role>","updated_at":"<synthetic updated_at>"} `

### `work_order_parts`

- Rows now: **29**. Required fields: `id`, `work_order_id`, `name`, `quantity`.
- Automatically supplied: none reported.
- Parent references: work_order_parts_work_order_id_fkey: FK (work_order_id) REFERENCES work_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","work_order_id":"<synthetic work_order_id>","name":"<synthetic name>","quantity":"<synthetic quantity>"} `

### `work_order_tasks`

- Rows now: **183**. Required fields: `id`, `work_order_id`, `description`, `updated_at`.
- Automatically supplied: `status = 'PENDING'::"WorkOrderTaskStatus"`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: work_order_tasks_work_order_id_fkey: FK (work_order_id) REFERENCES work_orders(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","work_order_id":"<synthetic work_order_id>","description":"<synthetic description>","updated_at":"<synthetic updated_at>"} `

### `work_orders`

- Rows now: **75**. Required fields: `id`, `equipment_id`, `type`, `reason`, `created_by_id`, `updated_at`.
- Automatically supplied: `status = 'OPEN'::"WorkOrderStatus"`, `safety_hold = false`, `created_at = CURRENT_TIMESTAMP`.
- Parent references: work_orders_created_by_id_fkey: FK (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; work_orders_equipment_id_fkey: FK (equipment_id) REFERENCES equipment(id) ON UPDATE CASCADE ON DELETE RESTRICT; work_orders_project_id_fkey: FK (project_id) REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT; work_orders_site_id_project_id_fkey: FK (site_id, project_id) REFERENCES sites(id, project_id) ON UPDATE CASCADE ON DELETE RESTRICT; work_orders_verified_by_id_fkey: FK (verified_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT.
- Shape: ` {"id":"<synthetic id>","equipment_id":"<synthetic equipment_id>","type":"<synthetic type>","reason":"<synthetic reason>","created_by_id":"<synthetic created_by_id>","updated_at":"<synthetic updated_at>"} `

## Workflow recipes

### Registration and assignment

Create category → project → site → equipment. Give each equipment unit a unique equipment code, serial number, and asset tag where applicable. Keep category and project/site references valid. Use application endpoints for edits and assignment so audit history stays correct.

### Requirement, allocation and movement

Create a requirement under an authorized project/site, submit it, and have a director/authorized reviewer approve it. Then create an allocation referencing the requirement, equipment, project, site, responsible users and dates. Use dispatch/release and movement endpoints for shipment, receipt, transfer, and cancellation. Do not directly set terminal statuses.

### Hours and 250-hour maintenance

Create submitted hour readings through the API; a separate authorized verifier reviews them. Verified readings are the maintenance basis. Create the 250-hour schedule through the schedule workflow; plan distinct units with current hours below the upcoming threshold, inside the upcoming band, due at interval, and beyond interval. Use maintenance endpoints to open, schedule, start, complete, and independently verify work orders.

### Breakdown and repair

Report a breakdown against equipment/project/site and meter context. Create linked repair work orders through the app. Keep safety holds aligned with open repair state. Complete tasks, record parts, require independent verification, and return equipment to service through the supported transition.

### Notifications, attachments and reporting

Cause notifications through business events and let the outbox deliver them. Upload attachments through authorized routes and scanner workflows; do not write storage keys or scan outcomes directly. Build report previews from actual records and export through the report export API. Use date windows covering the example activity.

### AI operations

Use the assistant with an authorized user and scoped project/site. It writes an AI interaction record; invoke the provider through the app. Avoid direct fabrication of AI history or record references.

## Proposed demonstration fleet

The database has 22 equipment-category rows, of which 21 are active. Plan two equipment units per active category row (42 units); use category codes to distinguish same-name category variants. The live inventory includes category variants with `FLEET-`, `DEMO-`, `ADV1-`, and a release-test-looking code. These labels alone are not evidence for deletion. First review category `active` flags and ownership with the data owner.

Suggested realistic synthetic models to adapt by category: tracked excavator — Caterpillar 320 / Komatsu PC210; wheel loader — Volvo L120 / CAT 950; dozer — CAT D6 / Komatsu D65; motor grader — CAT 140 / John Deere 670; mobile crane — Tadano GR-1000 / Grove GMK; tower crane — Liebherr 280 EC-H / Potain MDT; forklift — Toyota 8FG / Hyster H3.5; concrete pump — Putzmeister M36 / Schwing S 36; compactor — Hamm H 13 / Bomag BW 213. Validate capacities and regional availability before presenting as factual specs.

A balanced 44-unit scenario should include ready/available units, active deployments, in-transit movements, serviceable idle units, work orders at scheduled/in-progress/verification stages, and a small number of equipment holds. Keep category representation at two units per active category and reuse those units across linked workflows rather than creating isolated fixtures.
