-- Database: eshragh_hub_services
CREATE TABLE IF NOT EXISTS hub_services (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  category        TEXT NOT NULL,
  cost_baha       INT NOT NULL DEFAULT 0,
  capacity_label  TEXT,
  summary         TEXT NOT NULL DEFAULT '',
  tags_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
  status          TEXT NOT NULL DEFAULT 'active',
  sort_order      INT NOT NULL DEFAULT 100,
  updated_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_hub_services_category ON hub_services (category, sort_order);

CREATE TABLE IF NOT EXISTS hub_service_requests (
  id              TEXT PRIMARY KEY,
  service_id      TEXT NOT NULL REFERENCES hub_services(id) ON DELETE CASCADE,
  service_title   TEXT NOT NULL,
  user_phone      TEXT NOT NULL,
  note            TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_hub_requests_phone ON hub_service_requests (user_phone);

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
