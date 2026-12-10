-- Additive notification storage. Existing records and tables are untouched.
CREATE TABLE "notification_outbox" (
  "id" UUID NOT NULL PRIMARY KEY,
  "idempotency_key" VARCHAR(240) NOT NULL UNIQUE,
  "recipient_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "kind" VARCHAR(100) NOT NULL, "severity" VARCHAR(16) NOT NULL,
  "title" VARCHAR(200) NOT NULL, "message" TEXT NOT NULL,
  "resource_type" VARCHAR(80) NOT NULL, "resource_id" UUID NOT NULL,
  "relevant_at" TIMESTAMPTZ(3), "suggested_action" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0, "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMPTZ(3), "last_error" VARCHAR(500), "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_outbox_severity_check" CHECK ("severity" IN ('LOW','MEDIUM','HIGH','CRITICAL'))
);
CREATE INDEX "notification_outbox_processed_at_next_attempt_at_idx" ON "notification_outbox"("processed_at","next_attempt_at");
CREATE TABLE "notifications" (
  "id" UUID NOT NULL PRIMARY KEY,
  "outbox_id" UUID NOT NULL UNIQUE REFERENCES "notification_outbox"("id") ON DELETE RESTRICT,
  "recipient_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "kind" VARCHAR(100) NOT NULL, "severity" VARCHAR(16) NOT NULL,
  "title" VARCHAR(200) NOT NULL, "message" TEXT NOT NULL,
  "resource_type" VARCHAR(80) NOT NULL, "resource_id" UUID NOT NULL,
  "relevant_at" TIMESTAMPTZ(3), "suggested_action" TEXT,
  "status" VARCHAR(16) NOT NULL DEFAULT 'UNREAD', "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "read_at" TIMESTAMPTZ(3),
  CONSTRAINT "notifications_status_check" CHECK ("status" IN ('UNREAD','READ','DISMISSED')),
  CONSTRAINT "notifications_severity_check" CHECK ("severity" IN ('LOW','MEDIUM','HIGH','CRITICAL'))
);
CREATE INDEX "notifications_recipient_id_status_created_at_idx" ON "notifications"("recipient_id","status","created_at");
