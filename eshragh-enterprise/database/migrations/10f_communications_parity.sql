-- Database: eshragh_communications
-- Stage 7 parity: direct_threads extensions and persistent user_notifications.

ALTER TABLE direct_threads
  ADD COLUMN IF NOT EXISTS subject TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS archived_by_one BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archived_by_two BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS user_notifications (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL DEFAULT '',
  user_phone         TEXT NOT NULL DEFAULT '',
  category           TEXT NOT NULL DEFAULT 'system',
  title              TEXT NOT NULL,
  body               TEXT NOT NULL,
  severity           TEXT NOT NULL DEFAULT 'info',
  action_url         TEXT,
  related_entity_id  TEXT,
  read_at_utc        TIMESTAMPTZ,
  dismissed_at_utc   TIMESTAMPTZ,
  created_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_user_notif_phone ON user_notifications (user_phone, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS ix_user_notif_user ON user_notifications (user_id, created_at_utc DESC);
