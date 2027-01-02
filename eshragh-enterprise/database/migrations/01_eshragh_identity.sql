-- Database: eshragh_identity
CREATE TABLE IF NOT EXISTS users (
  user_id            TEXT PRIMARY KEY,
  phone              TEXT UNIQUE,
  full_name          TEXT NOT NULL DEFAULT '',
  username           TEXT NOT NULL DEFAULT '',
  province           TEXT NOT NULL DEFAULT '',
  role_label         TEXT NOT NULL DEFAULT '',
  access_role        TEXT NOT NULL DEFAULT 'user',
  shahkar_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  profile_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_login_at_utc  TIMESTAMPTZ,
  created_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_users_phone ON users (phone);

CREATE TABLE IF NOT EXISTS bale_chat_links (
  phone          TEXT PRIMARY KEY,
  chat_id        TEXT NOT NULL UNIQUE,
  linked_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bale_callback_intents (
  intent_id       TEXT PRIMARY KEY,
  phone           TEXT NOT NULL,
  chat_id         TEXT NOT NULL,
  target_path     TEXT NOT NULL DEFAULT '/notifications',
  purpose         TEXT NOT NULL DEFAULT 'notification',
  expires_at_utc  TIMESTAMPTZ NOT NULL,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_bale_intents_chat ON bale_callback_intents (chat_id, expires_at_utc);

CREATE TABLE IF NOT EXISTS bale_magic_links (
  code            TEXT PRIMARY KEY,
  phone           TEXT NOT NULL,
  chat_id         TEXT NOT NULL,
  target_path     TEXT NOT NULL DEFAULT '/notifications',
  purpose         TEXT NOT NULL DEFAULT 'notification',
  used_count      INT NOT NULL DEFAULT 0,
  max_uses        INT NOT NULL DEFAULT 1,
  expires_at_utc  TIMESTAMPTZ NOT NULL,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_bale_magic_expires ON bale_magic_links (expires_at_utc);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash      TEXT PRIMARY KEY,
  phone           TEXT NOT NULL,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at_utc  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_auth_sessions_expiry ON auth_sessions (expires_at_utc);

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
