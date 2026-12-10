-- Additive: existing application tables and rows are unchanged.
CREATE TABLE "allocations" (
  "id" UUID NOT NULL,
  "equipment_id" UUID NOT NULL REFERENCES "equipment"("id") ON DELETE RESTRICT,
  "requirement_id" UUID,
  "project_id" UUID NOT NULL REFERENCES "projects"("id") ON DELETE RESTRICT,
  "site_id" UUID,
  "requested_by_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "approved_by_id" UUID REFERENCES "users"("id") ON DELETE RESTRICT,
  "decided_by_id" UUID REFERENCES "users"("id") ON DELETE RESTRICT,
  "decided_at" TIMESTAMPTZ(3),
  "decision_reason" TEXT,
  "responsible_user_ids" UUID[] NOT NULL,
  "allocation_date" DATE,
  "planned_deployment_date" DATE NOT NULL,
  "expected_release_date" DATE,
  "actual_release_date" DATE,
  "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  "reason" TEXT NOT NULL,
  "remarks" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "allocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "allocations_site_project_fkey" FOREIGN KEY ("site_id", "project_id") REFERENCES "sites"("id", "project_id") ON DELETE RESTRICT,
  CONSTRAINT "allocations_date_range_check" CHECK ("expected_release_date" IS NULL OR "expected_release_date" >= "planned_deployment_date"),
  CONSTRAINT "allocations_status_check" CHECK ("status" IN ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','SCHEDULED','DISPATCHED','DEPLOYED','RELEASE_REQUESTED','RELEASED','CANCELLED')),
  CONSTRAINT "allocations_no_self_decision_check" CHECK ("decided_by_id" IS NULL OR "decided_by_id" <> "requested_by_id")
);
CREATE INDEX "allocations_equipment_status_dates_idx" ON "allocations"("equipment_id", "status", "planned_deployment_date", "expected_release_date");
CREATE INDEX "allocations_project_site_status_idx" ON "allocations"("project_id", "site_id", "status");
