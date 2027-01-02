-- Database: eshragh_admin_ops
CREATE TABLE IF NOT EXISTS policy_versions (
  version                     INT PRIMARY KEY,
  require_human_final_approve BOOLEAN NOT NULL DEFAULT TRUE,
  official_catalog_target     INT NOT NULL DEFAULT 301,
  content_weight              INT NOT NULL DEFAULT 30,
  medium_weight               INT NOT NULL DEFAULT 20,
  quality_weight              INT NOT NULL DEFAULT 30,
  impact_weight               INT NOT NULL DEFAULT 20,
  otp_length                  INT NOT NULL DEFAULT 4,
  bale_two_step_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  bale_magic_link_ttl_seconds INT NOT NULL DEFAULT 60,
  registration_points         INT NOT NULL DEFAULT 5,
  profile_completed_points    INT NOT NULL DEFAULT 10,
  first_activity_points       INT NOT NULL DEFAULT 20,
  updated_by                  TEXT NOT NULL DEFAULT 'system',
  updated_at_utc              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_weights_sum_100 CHECK (
    content_weight + medium_weight + quality_weight + impact_weight = 100
  )
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id              TEXT PRIMARY KEY,
  entity_type     TEXT NOT NULL DEFAULT 'system',
  entity_id       TEXT NOT NULL DEFAULT '',
  event_type      TEXT NOT NULL,
  actor           TEXT NOT NULL DEFAULT 'system',
  summary         TEXT NOT NULL DEFAULT '',
  metadata_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_audit_logs_created ON audit_logs (created_at_utc DESC);

CREATE TABLE IF NOT EXISTS outbox_messages (
  id                VARCHAR(64) PRIMARY KEY,
  event_type        VARCHAR(120) NOT NULL,
  correlation_id    VARCHAR(120) NOT NULL,
  idempotency_key   VARCHAR(240) NOT NULL,
  payload_json      JSONB NOT NULL,
  status            VARCHAR(32) NOT NULL DEFAULT 'pending',
  occurred_at_utc   TIMESTAMPTZ NOT NULL,
  processed_at_utc  TIMESTAMPTZ,
  attempt_count     INT NOT NULL DEFAULT 0,
  last_error        TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_outbox_idempotency_key ON outbox_messages (idempotency_key);
CREATE INDEX IF NOT EXISTS ix_outbox_pending ON outbox_messages (processed_at_utc, occurred_at_utc);

CREATE TABLE IF NOT EXISTS inbox_messages (
  consumer_name     VARCHAR(120) NOT NULL,
  idempotency_key   VARCHAR(240) NOT NULL,
  event_type        VARCHAR(120) NOT NULL,
  received_at_utc   TIMESTAMPTZ NOT NULL,
  processed_at_utc  TIMESTAMPTZ,
  PRIMARY KEY (consumer_name, idempotency_key)
);
