BEGIN;

CREATE TABLE "equipment_categories" (
  "id" UUID NOT NULL,
  "code" VARCHAR(80) NOT NULL,
  "name" VARCHAR(200) NOT NULL,
  "description" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "equipment_categories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "equipment_categories_code_key" ON "equipment_categories"("code");
ALTER TABLE "equipment" ADD COLUMN "category_id" UUID;
CREATE INDEX "equipment_category_id_idx" ON "equipment"("category_id");
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "equipment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "requirements" ADD CONSTRAINT "requirements_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "equipment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "movements" (
  "id" UUID NOT NULL,
  "equipment_id" UUID NOT NULL,
  "allocation_id" UUID,
  "from_location" JSONB NOT NULL,
  "to_location" JSONB NOT NULL,
  "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "movement_at" TIMESTAMPTZ(3),
  "reason" TEXT NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "dispatched_at" TIMESTAMPTZ(3),
  "received_at" TIMESTAMPTZ(3),
  "status" VARCHAR(24) NOT NULL DEFAULT 'REQUESTED',
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "movements_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "movements_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "movements_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "movements_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "movements_status_check" CHECK ("status" IN ('REQUESTED','APPROVED','IN_TRANSIT','RECEIVED','CANCELLED')),
  CONSTRAINT "movements_version_check" CHECK ("version" > 0),
  CONSTRAINT "movements_received_order_check" CHECK ("received_at" IS NULL OR "dispatched_at" IS NOT NULL AND "received_at" >= "dispatched_at")
);
CREATE INDEX "movements_equipment_created_idx" ON "movements"("equipment_id", "created_at" DESC);
CREATE INDEX "movements_status_created_idx" ON "movements"("status", "created_at" DESC);
CREATE INDEX "movements_allocation_id_idx" ON "movements"("allocation_id");
CREATE UNIQUE INDEX "movements_one_active_per_equipment_idx" ON "movements"("equipment_id") WHERE "status" IN ('REQUESTED','APPROVED','IN_TRANSIT');

CREATE TABLE "attachments" (
  "id" UUID NOT NULL,
  "owner_type" VARCHAR(40) NOT NULL,
  "owner_id" UUID NOT NULL,
  "storage_key" UUID NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "media_type" VARCHAR(80) NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "scan_status" VARCHAR(24) NOT NULL DEFAULT 'QUARANTINED',
  "retention_until" TIMESTAMPTZ(3),
  "legal_hold" BOOLEAN NOT NULL DEFAULT false,
  "uploaded_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(3),
  CONSTRAINT "attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attachments_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "attachments_owner_type_check" CHECK ("owner_type" IN ('EQUIPMENT','WORK_ORDER','BREAKDOWN','MOVEMENT','REQUIREMENT')),
  CONSTRAINT "attachments_media_type_check" CHECK ("media_type" IN ('application/pdf','image/jpeg','image/png','text/csv')),
  CONSTRAINT "attachments_size_check" CHECK ("size_bytes" BETWEEN 1 AND 26214400),
  CONSTRAINT "attachments_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "attachments_scan_status_check" CHECK ("scan_status" IN ('QUARANTINED','CLEAN','REJECTED'))
);
CREATE UNIQUE INDEX "attachments_storage_key_key" ON "attachments"("storage_key");
CREATE INDEX "attachments_owner_idx" ON "attachments"("owner_type", "owner_id");
CREATE INDEX "attachments_uploader_idx" ON "attachments"("uploaded_by_id");
CREATE INDEX "attachments_scan_status_idx" ON "attachments"("scan_status");

COMMIT;
