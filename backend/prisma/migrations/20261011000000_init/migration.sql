-- CreateEnum
CREATE TYPE "HumanRole" AS ENUM ('ADMINISTRATOR', 'PROJECT_DIRECTOR', 'PROJECT_MANAGER', 'SITE_SUPERVISOR', 'MAINTENANCE_ENGINEER', 'MANAGEMENT');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SiteStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "ReadingStatus" AS ENUM ('SUBMITTED', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUESTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ReadingSource" AS ENUM ('MANUAL', 'IMPORTED', 'TELEMETRY');

-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('USER', 'SYSTEM');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "HumanRole" NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'INVITED',
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_projects" (
    "user_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,

    CONSTRAINT "user_projects_pkey" PRIMARY KEY ("user_id","project_id")
);

-- CreateTable
CREATE TABLE "user_sites" (
    "user_id" UUID NOT NULL,
    "site_id" UUID NOT NULL,

    CONSTRAINT "user_sites_pkey" PRIMARY KEY ("user_id","site_id")
);

-- CreateTable
CREATE TABLE "user_permission_grants" (
    "user_id" UUID NOT NULL,
    "permission" VARCHAR(80) NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "user_permission_grants_pkey" PRIMARY KEY ("user_id","permission")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "location" TEXT,
    "start_date" DATE,
    "expected_end_date" DATE,
    "status" "ProjectStatus" NOT NULL DEFAULT 'PLANNED',
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sites" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "location" TEXT,
    "status" "SiteStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" UUID NOT NULL,
    "equipment_code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "current_status" VARCHAR(50) NOT NULL DEFAULT 'AVAILABLE',
    "current_project_id" UUID,
    "current_site_id" UUID,
    "latest_verified_hours" DECIMAL(65,30),
    "last_maintenance_hours" DECIMAL(65,30),
    "maintenance_interval_hours" DECIMAL(65,30) NOT NULL DEFAULT 250,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id_hash" CHAR(64) NOT NULL,
    "csrf_hash" CHAR(64) NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idle_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id_hash")
);

-- CreateTable
CREATE TABLE "hour_readings" (
    "id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL,
    "previous_accepted_hours" DECIMAL(65,30),
    "submitted_hours" DECIMAL(65,30) NOT NULL,
    "delta_hours" DECIMAL(65,30),
    "project_id" UUID,
    "site_id" UUID,
    "submitted_by_id" UUID NOT NULL,
    "verified_by_id" UUID,
    "status" "ReadingStatus" NOT NULL DEFAULT 'SUBMITTED',
    "source" "ReadingSource" NOT NULL,
    "remarks" TEXT,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hour_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_type" "AuditActorType" NOT NULL,
    "action" VARCHAR(120) NOT NULL,
    "resource_type" VARCHAR(80) NOT NULL,
    "resource_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "outcome" VARCHAR(80),
    "request_id" VARCHAR(100) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sites_project_id_code_key" ON "sites"("project_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "sites_id_project_id_key" ON "sites"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_equipment_code_key" ON "equipment"("equipment_code");

-- CreateIndex
CREATE INDEX "equipment_current_project_id_current_site_id_idx" ON "equipment"("current_project_id", "current_site_id");

-- CreateIndex
CREATE INDEX "sessions_user_id_revoked_at_idx" ON "sessions"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "sessions_idle_expires_at_absolute_expires_at_idx" ON "sessions"("idle_expires_at", "absolute_expires_at");

-- CreateIndex
CREATE INDEX "hour_readings_equipment_id_read_at_status_idx" ON "hour_readings"("equipment_id", "read_at", "status");

-- CreateIndex
CREATE INDEX "hour_readings_project_id_site_id_read_at_idx" ON "hour_readings"("project_id", "site_id", "read_at");

-- CreateIndex
CREATE UNIQUE INDEX "hour_readings_equipment_id_source_idempotency_key_key" ON "hour_readings"("equipment_id", "source", "idempotency_key");

-- CreateIndex
CREATE INDEX "audit_events_resource_type_resource_id_occurred_at_idx" ON "audit_events"("resource_type", "resource_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_events_actor_id_occurred_at_idx" ON "audit_events"("actor_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "user_projects" ADD CONSTRAINT "user_projects_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_projects" ADD CONSTRAINT "user_projects_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sites" ADD CONSTRAINT "user_sites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sites" ADD CONSTRAINT "user_sites_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permission_grants" ADD CONSTRAINT "user_permission_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sites" ADD CONSTRAINT "sites_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_site_id_project_id_fkey" FOREIGN KEY ("site_id", "project_id") REFERENCES "sites"("id", "project_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Defend workflow invariants at the database boundary as well as in services.
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_no_self_verification_check"
  CHECK ("verified_by_id" IS NULL OR "verified_by_id" <> "submitted_by_id");
ALTER TABLE "hour_readings" ADD CONSTRAINT "hour_readings_nonnegative_values_check"
  CHECK ("submitted_hours" >= 0 AND ("previous_accepted_hours" IS NULL OR "previous_accepted_hours" >= 0) AND ("delta_hours" IS NULL OR "delta_hours" >= 0));
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_maintenance_interval_positive_check"
  CHECK ("maintenance_interval_hours" > 0);
ALTER TABLE "users" ADD CONSTRAINT "users_normalized_email_check"
  CHECK ("email" = lower("email"));

