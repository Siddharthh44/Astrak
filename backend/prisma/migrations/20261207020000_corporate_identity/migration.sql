ALTER TABLE "users" ADD COLUMN "auth_mode" VARCHAR(20) NOT NULL DEFAULT 'LOCAL';
ALTER TABLE "users" ADD CONSTRAINT "users_auth_mode_check" CHECK ("auth_mode" IN ('LOCAL','CORPORATE_SSO'));
CREATE TABLE "external_identities" (
 "id" UUID NOT NULL PRIMARY KEY,
 "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "issuer" VARCHAR(500) NOT NULL,
 "subject" VARCHAR(500) NOT NULL,
 "verified_email" VARCHAR(320) NOT NULL,
 "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "external_identities_issuer_subject_key" ON "external_identities"("issuer","subject");
CREATE INDEX "external_identities_user_id_idx" ON "external_identities"("user_id");
