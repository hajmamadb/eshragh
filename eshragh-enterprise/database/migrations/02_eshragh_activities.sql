-- Database: eshragh_activities
CREATE TABLE IF NOT EXISTS activity_cards (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL,
  owner_phone      TEXT NOT NULL DEFAULT '',
  title            TEXT NOT NULL DEFAULT '',
  summary          TEXT NOT NULL DEFAULT '',
  primary_role     TEXT NOT NULL DEFAULT '',
  specialty        TEXT NOT NULL DEFAULT '',
  publish_status   TEXT NOT NULL DEFAULT 'pending_human_review',
  cards_count      INT NOT NULL DEFAULT 1,
  skills_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
  archived_at_utc  TIMESTAMPTZ,
  created_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_activity_cards_user ON activity_cards (user_id);
CREATE INDEX IF NOT EXISTS ix_activity_cards_public ON activity_cards (archived_at_utc, created_at_utc DESC);

CREATE TABLE IF NOT EXISTS activity_environments (
  id              TEXT PRIMARY KEY,
  card_id         TEXT NOT NULL REFERENCES activity_cards(id) ON DELETE CASCADE,
  platform        TEXT NOT NULL,
  title           TEXT NOT NULL DEFAULT '',
  url             TEXT NOT NULL DEFAULT '',
  handle          TEXT NOT NULL DEFAULT '',
  members_count   TEXT NOT NULL DEFAULT '',
  verified        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_activity_envs_card ON activity_environments (card_id);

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
