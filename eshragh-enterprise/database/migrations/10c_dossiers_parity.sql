-- Database: eshragh_dossiers
-- Stages 4, 5, 10 parity: 301 catalog extended fields, dossier policy versions, notifications, audit logs, feedback, role documents, role-QA sessions.

ALTER TABLE smart_skill_catalog
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verification_rules_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS legacy_id TEXT,
  ADD COLUMN IF NOT EXISTS metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS dossier_policy_versions (
  version          INT PRIMARY KEY,
  policy_json      JSONB NOT NULL,
  changed_by       TEXT NOT NULL DEFAULT 'system',
  reason           TEXT NOT NULL DEFAULT '',
  is_active        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dossier_notifications (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL DEFAULT '',
  user_phone         TEXT NOT NULL DEFAULT '',
  card_id            TEXT NOT NULL DEFAULT '',
  case_id            TEXT NOT NULL DEFAULT '',
  field_key          TEXT NOT NULL DEFAULT '',
  title              TEXT NOT NULL,
  message            TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'info',
  action_url         TEXT,
  read_at_utc        TIMESTAMPTZ,
  dismissed_at_utc   TIMESTAMPTZ,
  created_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_dossier_notif_user ON dossier_notifications (user_phone, created_at_utc DESC);

CREATE TABLE IF NOT EXISTS dossier_audit_logs (
  id               TEXT PRIMARY KEY,
  case_id          TEXT NOT NULL DEFAULT '',
  field_key        TEXT NOT NULL DEFAULT '',
  action           TEXT NOT NULL,
  actor_id         TEXT NOT NULL DEFAULT '',
  actor_type       TEXT NOT NULL DEFAULT 'human',
  correlation_id   TEXT NOT NULL DEFAULT '',
  reason           TEXT NOT NULL DEFAULT '',
  details_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_dossier_audit_case ON dossier_audit_logs (case_id, created_at_utc DESC);

CREATE TABLE IF NOT EXISTS dossier_feedback (
  id               TEXT PRIMARY KEY,
  case_id          TEXT NOT NULL DEFAULT '',
  user_phone       TEXT NOT NULL DEFAULT '',
  rating           INT NOT NULL DEFAULT 0,
  comment          TEXT NOT NULL DEFAULT '',
  created_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS role_documents (
  id               TEXT PRIMARY KEY,
  owner_user_id    TEXT NOT NULL DEFAULT '',
  owner_phone      TEXT NOT NULL DEFAULT '',
  card_id          TEXT NOT NULL DEFAULT '',
  case_id          TEXT NOT NULL DEFAULT '',
  field_key        TEXT NOT NULL DEFAULT '',
  file_name        TEXT NOT NULL,
  storage_key      TEXT NOT NULL UNIQUE,
  mime_type        TEXT NOT NULL,
  byte_size        BIGINT NOT NULL DEFAULT 0,
  sha256_hash      TEXT NOT NULL DEFAULT '',
  created_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_role_docs_owner ON role_documents (owner_phone, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS ix_role_docs_card ON role_documents (card_id);

CREATE TABLE IF NOT EXISTS role_qa_sessions (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL DEFAULT '',
  user_phone             TEXT NOT NULL DEFAULT '',
  initial_description    TEXT NOT NULL DEFAULT '',
  status                 TEXT NOT NULL DEFAULT 'in_progress',
  activity_card_id       TEXT,
  questions_json         JSONB NOT NULL DEFAULT '[]'::jsonb,
  answers_json           JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
  saved_selection_json   JSONB,
  created_at_utc         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_role_qa_owner ON role_qa_sessions (user_phone, updated_at_utc DESC);
