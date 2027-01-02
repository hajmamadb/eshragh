-- Database: eshragh_dossiers
CREATE TABLE IF NOT EXISTS smart_skill_catalog (
  id              TEXT PRIMARY KEY,
  role            TEXT NOT NULL,
  domain          TEXT NOT NULL DEFAULT '',
  specialty       TEXT NOT NULL DEFAULT '',
  tendency        TEXT NOT NULL DEFAULT '',
  skill_title     TEXT NOT NULL DEFAULT '',
  required_docs   TEXT NOT NULL DEFAULT '',
  updated_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_skill_catalog_role ON smart_skill_catalog (role);

CREATE TABLE IF NOT EXISTS dossier_cases (
  id                TEXT PRIMARY KEY,
  activity_card_id  TEXT NOT NULL UNIQUE,
  user_id           TEXT NOT NULL DEFAULT '',
  user_phone        TEXT NOT NULL DEFAULT '',
  activity_title    TEXT NOT NULL DEFAULT '',
  case_status       TEXT NOT NULL DEFAULT 'ready_for_human_review',
  policy_version    INT NOT NULL DEFAULT 1,
  created_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_dossier_cases_phone ON dossier_cases (user_phone);
CREATE INDEX IF NOT EXISTS ix_dossier_cases_status ON dossier_cases (case_status);

CREATE TABLE IF NOT EXISTS verification_queue_items (
  field_item_id     TEXT PRIMARY KEY,
  case_id           TEXT NOT NULL REFERENCES dossier_cases(id) ON DELETE CASCADE,
  activity_card_id  TEXT NOT NULL,
  field_key         TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'ai_inferred',
  confidence_pct    NUMERIC(5,2) NOT NULL DEFAULT 0,
  reviewer_id       TEXT,
  reviewer_note     TEXT,
  reviewed_at_utc   TIMESTAMPTZ,
  updated_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_verif_queue_status ON verification_queue_items (status);
CREATE INDEX IF NOT EXISTS ix_verif_queue_card ON verification_queue_items (activity_card_id);

CREATE TABLE IF NOT EXISTS evidence_records (
  evidence_id           TEXT PRIMARY KEY,
  case_id               TEXT NOT NULL REFERENCES dossier_cases(id) ON DELETE CASCADE,
  field_key             TEXT NOT NULL,
  source_type           TEXT NOT NULL,
  source_reference      TEXT NOT NULL DEFAULT '',
  claim                 TEXT NOT NULL DEFAULT '',
  reliability_score     NUMERIC(5,2) NOT NULL DEFAULT 0,
  directness_score      NUMERIC(5,2) NOT NULL DEFAULT 0,
  freshness_score       NUMERIC(5,2) NOT NULL DEFAULT 0,
  contradiction_status  TEXT NOT NULL DEFAULT 'none',
  privacy_status        TEXT NOT NULL DEFAULT 'sanitized',
  created_at_utc        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_evidence_case_field ON evidence_records (case_id, field_key);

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
