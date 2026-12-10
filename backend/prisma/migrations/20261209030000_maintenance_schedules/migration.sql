CREATE TABLE "maintenance_schedules" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "interval_hours" DECIMAL(65,30) NOT NULL CHECK ("interval_hours" > 0),
    "upcoming_hours" DECIMAL(65,30) NOT NULL CHECK ("upcoming_hours" >= 0),
    "effective_from" DATE NOT NULL,
    "configured_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maintenance_schedules_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "maintenance_schedules_configured_by_id_fkey" FOREIGN KEY ("configured_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "maintenance_schedules_equipment_id_effective_from_created_at_idx" ON "maintenance_schedules"("equipment_id", "effective_from", "created_at");
