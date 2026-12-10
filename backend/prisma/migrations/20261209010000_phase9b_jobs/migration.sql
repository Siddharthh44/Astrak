BEGIN;
CREATE TABLE import_batches (
 id UUID PRIMARY KEY, validation_id UUID NOT NULL UNIQUE, entity_type VARCHAR(40) NOT NULL,
 source_digest CHAR(64) NOT NULL, idempotency_key VARCHAR(128) NOT NULL UNIQUE,
 status VARCHAR(20) NOT NULL DEFAULT 'QUEUED', validation_report JSONB NOT NULL,
 imported_by_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 committed_at TIMESTAMPTZ(3), completed_at TIMESTAMPTZ(3),
 imported_rows INTEGER NOT NULL DEFAULT 0, rejected_rows INTEGER NOT NULL DEFAULT 0,
 CONSTRAINT import_batches_status_check CHECK (status IN ('QUEUED','RUNNING','COMPLETED','FAILED')),
 CONSTRAINT import_batches_count_check CHECK (imported_rows >= 0 AND rejected_rows >= 0),
 CONSTRAINT import_batches_digest_check CHECK (source_digest ~ '^[0-9a-f]{64}$')
);
CREATE INDEX import_batches_imported_by_created_idx ON import_batches(imported_by_id,created_at DESC);
CREATE TABLE import_rows (
 id UUID PRIMARY KEY, batch_id UUID NOT NULL REFERENCES import_batches(id) ON DELETE RESTRICT,
 source_row_number INTEGER NOT NULL CHECK (source_row_number > 0),
 source_values JSONB NOT NULL, source_digest CHAR(64) NOT NULL,
 target_id UUID, outcome VARCHAR(20) NOT NULL, error TEXT,
 CONSTRAINT import_rows_batch_source_row_key UNIQUE (batch_id,source_row_number),
 CONSTRAINT import_rows_digest_check CHECK (source_digest ~ '^[0-9a-f]{64}$'),
 CONSTRAINT import_rows_outcome_check CHECK (outcome IN ('IMPORTED','REJECTED','SKIPPED'))
);
CREATE TABLE report_export_jobs (
 id UUID PRIMARY KEY, owner_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 type VARCHAR(40) NOT NULL, format VARCHAR(8) NOT NULL,
 status VARCHAR(20) NOT NULL DEFAULT 'QUEUED', filters JSONB NOT NULL, columns JSONB,
 max_rows INTEGER, storage_key UUID UNIQUE, size_bytes INTEGER, error_code VARCHAR(80),
 created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 completed_at TIMESTAMPTZ(3), expires_at TIMESTAMPTZ(3),
 CONSTRAINT report_export_jobs_status_check CHECK (status IN ('QUEUED','RUNNING','COMPLETED','FAILED','EXPIRED')),
 CONSTRAINT report_export_jobs_format_check CHECK (format IN ('CSV','XLSX','PDF')),
 CONSTRAINT report_export_jobs_max_rows_check CHECK (max_rows IS NULL OR max_rows BETWEEN 1 AND 25000),
 CONSTRAINT report_export_jobs_size_check CHECK (size_bytes IS NULL OR size_bytes >= 0)
);
CREATE INDEX report_export_jobs_owner_created_idx ON report_export_jobs(owner_id,created_at DESC);
CREATE INDEX report_export_jobs_status_created_idx ON report_export_jobs(status,created_at);
COMMIT;
