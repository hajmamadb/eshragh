-- Database: eshragh_communications
CREATE TABLE IF NOT EXISTS announcements (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  send_via_bale   BOOLEAN NOT NULL DEFAULT FALSE,
  created_by      TEXT NOT NULL DEFAULT 'مدیر سامانه',
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_announcements_created ON announcements (created_at_utc DESC);

CREATE TABLE IF NOT EXISTS support_tickets (
  id              TEXT PRIMARY KEY,
  tracking_code   TEXT NOT NULL UNIQUE,
  reporter_phone  TEXT NOT NULL DEFAULT '',
  reporter_name   TEXT NOT NULL DEFAULT '',
  subject         TEXT NOT NULL,
  description     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'new',
  admin_note      TEXT,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_support_status ON support_tickets (status, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS ix_support_phone ON support_tickets (reporter_phone);

CREATE TABLE IF NOT EXISTS direct_threads (
  id                     TEXT PRIMARY KEY,
  participant_one_phone  TEXT NOT NULL,
  participant_two_phone  TEXT NOT NULL,
  updated_at_utc         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (participant_one_phone, participant_two_phone)
);

CREATE TABLE IF NOT EXISTS direct_messages (
  id               TEXT PRIMARY KEY,
  thread_id        TEXT NOT NULL REFERENCES direct_threads(id) ON DELETE CASCADE,
  sender_phone     TEXT NOT NULL,
  recipient_phone  TEXT NOT NULL,
  body_text        TEXT NOT NULL DEFAULT '',
  sent_at_utc      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at_utc      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_direct_messages_thread ON direct_messages (thread_id, sent_at_utc);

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
