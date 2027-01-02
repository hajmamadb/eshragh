-- Database: eshragh_evaluations
CREATE TABLE IF NOT EXISTS skill_evaluations (
  id                TEXT PRIMARY KEY,
  case_id           TEXT NOT NULL,
  activity_card_id  TEXT NOT NULL,
  user_id           TEXT NOT NULL,
  content_score     NUMERIC(5,2) NOT NULL,
  medium_score      NUMERIC(5,2) NOT NULL,
  quality_score     NUMERIC(5,2) NOT NULL,
  impact_score      NUMERIC(5,2) NOT NULL,
  weights_json      JSONB NOT NULL,
  final_score       NUMERIC(5,2) NOT NULL,
  grade             CHAR(1) NOT NULL,
  evaluator_id      TEXT NOT NULL,
  evaluator_note    TEXT NOT NULL DEFAULT '',
  evaluated_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_skill_eval_case ON skill_evaluations (case_id);
CREATE INDEX IF NOT EXISTS ix_skill_eval_user ON skill_evaluations (user_id);

CREATE TABLE IF NOT EXISTS amin_verified_history (
  id                           TEXT PRIMARY KEY,
  case_id                      TEXT NOT NULL,
  user_id                      TEXT NOT NULL,
  start_date_verified_by_human BOOLEAN NOT NULL DEFAULT FALSE,
  declared_months              INT NOT NULL DEFAULT 0,
  verified_months              INT NOT NULL DEFAULT 0,
  policy_version               INT NOT NULL DEFAULT 1,
  calculated_at_utc            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_amin_history_user ON amin_verified_history (user_id);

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
