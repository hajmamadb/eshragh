-- Database: eshragh_gamification
CREATE TABLE IF NOT EXISTS point_ledger (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL,
  event_type       TEXT NOT NULL,
  point_type       TEXT NOT NULL DEFAULT 'xp',
  amount           INT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active',
  reason           TEXT NOT NULL DEFAULT '',
  source_id        TEXT,
  idempotency_key  TEXT,
  payload_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_point_ledger_user ON point_ledger (user_id, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS ix_point_ledger_status ON point_ledger (status);
CREATE UNIQUE INDEX IF NOT EXISTS ux_point_ledger_idempotency
  ON point_ledger (idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS processed_idempotency_keys (
  idempotency_key   TEXT PRIMARY KEY,
  processed_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
