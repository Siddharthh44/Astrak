CREATE TABLE api_rate_limits (
  bucket VARCHAR(32) NOT NULL,
  key_hash CHAR(64) NOT NULL,
  hits INTEGER NOT NULL,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  PRIMARY KEY (bucket, key_hash)
);
CREATE INDEX api_rate_limits_expires_at_idx ON api_rate_limits(expires_at);
