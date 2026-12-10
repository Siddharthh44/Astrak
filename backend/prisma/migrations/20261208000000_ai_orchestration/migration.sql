BEGIN;

CREATE TABLE "ai_interactions" (
  "id" UUID NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "task" VARCHAR(80) NOT NULL,
  "status" VARCHAR(40) NOT NULL,
  "provider_alias" VARCHAR(120),
  "fallback_used" BOOLEAN NOT NULL DEFAULT false,
  "started_at" TIMESTAMPTZ(3) NOT NULL,
  "completed_at" TIMESTAMPTZ(3),
  "latency_ms" INTEGER,
  "input_record_refs" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "output" JSONB,
  "uncertainty" VARCHAR(2000),
  "validation_issues" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "request_id" VARCHAR(80) NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_interactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_interactions_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ai_interactions_task_check" CHECK ("task" IN ('operations-assistant','management-summary','maintenance-risk','idle-redeployment','data-quality','allocation-recommendation','maintenance-summary','equipment-insights')),
  CONSTRAINT "ai_interactions_status_check" CHECK ("status" IN ('COMPLETED','INSUFFICIENT_DATA','PROVIDERS_UNAVAILABLE','REJECTED_BY_VALIDATION')),
  CONSTRAINT "ai_interactions_latency_check" CHECK ("latency_ms" IS NULL OR "latency_ms" >= 0)
);
CREATE INDEX "ai_interactions_owner_created_idx" ON "ai_interactions"("requested_by_id","created_at" DESC);
CREATE INDEX "ai_interactions_expires_idx" ON "ai_interactions"("expires_at");
CREATE INDEX "ai_interactions_task_created_idx" ON "ai_interactions"("task","created_at" DESC);

CREATE TABLE "ai_settings" (
  "id" VARCHAR(20) NOT NULL DEFAULT 'default',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "primary_provider" VARCHAR(120),
  "fallback_order" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "timeout_ms" INTEGER NOT NULL DEFAULT 10000,
  "max_retries" INTEGER NOT NULL DEFAULT 0,
  "circuit_breaker" JSONB NOT NULL DEFAULT '{"failureThreshold":3,"openSeconds":30}'::jsonb,
  "features" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "updated_by_id" UUID,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_settings_id_check" CHECK ("id" = 'default'),
  CONSTRAINT "ai_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ai_settings_timeout_check" CHECK ("timeout_ms" BETWEEN 100 AND 60000),
  CONSTRAINT "ai_settings_retries_check" CHECK ("max_retries" BETWEEN 0 AND 2)
);
INSERT INTO "ai_settings"("id") VALUES ('default');

COMMIT;
