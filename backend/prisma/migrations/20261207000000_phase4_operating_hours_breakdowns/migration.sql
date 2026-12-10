-- Additive Phase 4 migration: hour-reading corrections, meter events, and breakdowns.
CREATE TYPE "MeterEventKind" AS ENUM ('RESET', 'REPLACEMENT');
CREATE TYPE "RepairStatus" AS ENUM ('REPORTED', 'AWAITING_INSPECTION', 'DIAGNOSIS_IN_PROGRESS', 'AWAITING_PARTS', 'UNDER_REPAIR', 'AWAITING_VERIFICATION', 'COMPLETED', 'RETURNED_TO_SERVICE', 'CANCELLED');
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

ALTER TABLE "hour_readings"
  ADD COLUMN "supersedes_reading_id" UUID,
  ADD COLUMN "correction_reason" TEXT;

ALTER TABLE "hour_readings"
  ADD CONSTRAINT "hour_readings_supersedes_reading_id_fkey"
  FOREIGN KEY ("supersedes_reading_id") REFERENCES "hour_readings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "hour_readings_supersedes_reading_id_idx" ON "hour_readings"("supersedes_reading_id");

CREATE TABLE "meter_events" (
  "id" UUID NOT NULL,
  "equipment_id" UUID NOT NULL,
  "kind" "MeterEventKind" NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "old_meter_value" DECIMAL(65,30) NOT NULL,
  "new_meter_value" DECIMAL(65,30) NOT NULL,
  "reason" TEXT NOT NULL,
  "evidence_attachment_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "recorded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "meter_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "meter_events_nonnegative_values_check" CHECK ("old_meter_value" >= 0 AND "new_meter_value" >= 0),
  CONSTRAINT "meter_events_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "meter_events_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "meter_events_equipment_id_occurred_at_idx" ON "meter_events"("equipment_id", "occurred_at");

CREATE TABLE "breakdowns" (
  "id" UUID NOT NULL,
  "equipment_id" UUID NOT NULL,
  "reported_by_id" UUID NOT NULL,
  "reported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "project_id" UUID,
  "site_id" UUID,
  "description" TEXT NOT NULL,
  "severity" "Severity" NOT NULL,
  "reported_hours" DECIMAL(65,30),
  "safety_implications" TEXT,
  "immediate_action" TEXT,
  "status" "RepairStatus" NOT NULL DEFAULT 'REPORTED',
  "work_order_id" UUID,
  "returned_to_service_at" TIMESTAMPTZ(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "breakdowns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "breakdowns_reported_hours_nonnegative_check" CHECK ("reported_hours" IS NULL OR "reported_hours" >= 0),
  CONSTRAINT "breakdowns_version_positive_check" CHECK ("version" > 0),
  CONSTRAINT "breakdowns_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "breakdowns_reported_by_id_fkey" FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "breakdowns_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "breakdowns_equipment_id_status_reported_at_idx" ON "breakdowns"("equipment_id", "status", "reported_at");
CREATE INDEX "breakdowns_project_id_site_id_status_idx" ON "breakdowns"("project_id", "site_id", "status");
