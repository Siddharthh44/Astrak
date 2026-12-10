-- Additive: requirements are new; existing allocation rows remain unlinked.
CREATE TYPE "RequirementStatus" AS ENUM ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','PARTIALLY_FULFILLED','REJECTED','FULFILLED','CANCELLED');
CREATE TYPE "Priority" AS ENUM ('LOW','NORMAL','HIGH','URGENT');

CREATE TABLE "requirements" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "site_id" UUID,
  "category_id" UUID,
  "equipment_type" TEXT NOT NULL,
  "specifications" JSONB NOT NULL,
  "quantity" INTEGER NOT NULL,
  "required_from" DATE NOT NULL,
  "required_through" DATE,
  "expected_duration_days" INTEGER,
  "priority" "Priority" NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "justification" TEXT NOT NULL,
  "status" "RequirementStatus" NOT NULL DEFAULT 'DRAFT',
  "available_quantity" INTEGER,
  "shortfall_quantity" INTEGER,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "requirements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "requirements_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "requirements_site_id_project_id_fkey" FOREIGN KEY ("site_id", "project_id") REFERENCES "sites"("id", "project_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "requirements_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "requirements_quantity_positive_check" CHECK ("quantity" > 0),
  CONSTRAINT "requirements_duration_positive_check" CHECK ("expected_duration_days" IS NULL OR "expected_duration_days" > 0),
  CONSTRAINT "requirements_date_range_check" CHECK ("required_through" IS NULL OR "required_through" >= "required_from")
);

CREATE INDEX "requirements_project_id_status_required_from_idx" ON "requirements"("project_id", "status", "required_from");
CREATE INDEX "requirements_site_id_status_required_from_idx" ON "requirements"("site_id", "status", "required_from");
CREATE INDEX "allocations_requirement_id_idx" ON "allocations"("requirement_id");

ALTER TABLE "allocations" ADD CONSTRAINT "allocations_requirement_id_fkey"
  FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
