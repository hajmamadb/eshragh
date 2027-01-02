-- Database: eshragh_evaluations
-- Stage 8 parity: evaluation policy, distributor evaluation, renewals, expiry reminders, Amin payments, entity roles.

CREATE TABLE IF NOT EXISTS evaluation_policies (
  policy_key       TEXT PRIMARY KEY,
  version          INT NOT NULL DEFAULT 1,
  payload_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by       TEXT NOT NULL DEFAULT 'system',
  updated_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS distributor_evaluations (
  id                  TEXT PRIMARY KEY,
  activity_card_id    TEXT NOT NULL,
  user_id             TEXT NOT NULL,
  user_phone          TEXT NOT NULL DEFAULT '',
  environment_url     TEXT NOT NULL DEFAULT '',
  evaluator_id        TEXT NOT NULL,
  reach_score         NUMERIC(5,2) NOT NULL DEFAULT 0,
  regularity_score    NUMERIC(5,2) NOT NULL DEFAULT 0,
  impact_score        NUMERIC(5,2) NOT NULL DEFAULT 0,
  final_score         NUMERIC(5,2) NOT NULL DEFAULT 0,
  grade               TEXT NOT NULL DEFAULT 'C',
  human_verified      BOOLEAN NOT NULL DEFAULT TRUE,
  note                TEXT NOT NULL DEFAULT '',
  created_at_utc      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_dist_eval_card ON distributor_evaluations (activity_card_id);

CREATE TABLE IF NOT EXISTS renewal_submissions (
  id                  TEXT PRIMARY KEY,
  activity_card_id    TEXT NOT NULL,
  user_id             TEXT NOT NULL,
  user_phone          TEXT NOT NULL DEFAULT '',
  evidence_note       TEXT NOT NULL DEFAULT '',
  status              TEXT NOT NULL DEFAULT 'pending',
  reviewer_id         TEXT,
  reviewer_note       TEXT,
  reviewed_at_utc     TIMESTAMPTZ,
  created_at_utc      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_renewals_status ON renewal_submissions (status, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS ix_renewals_user ON renewal_submissions (user_phone);

CREATE TABLE IF NOT EXISTS expiry_reminder_runs (
  id                  TEXT PRIMARY KEY,
  triggered_by        TEXT NOT NULL,
  scanned_count       INT NOT NULL DEFAULT 0,
  reminders_sent      INT NOT NULL DEFAULT 0,
  lead_days           INT NOT NULL DEFAULT 30,
  created_at_utc      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS amin_payments (
  id                  TEXT PRIMARY KEY,
  amin_record_id      TEXT NOT NULL UNIQUE,
  user_id             TEXT NOT NULL,
  amount_rials        BIGINT NOT NULL DEFAULT 0,
  payment_status      TEXT NOT NULL DEFAULT 'pending',
  reference_code      TEXT NOT NULL DEFAULT '',
  updated_by          TEXT NOT NULL DEFAULT '',
  updated_at_utc      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS entity_roles (
  phone               TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL DEFAULT '',
  access_role         TEXT NOT NULL DEFAULT 'user',
  label_fa            TEXT NOT NULL DEFAULT '',
  assigned_by         TEXT NOT NULL DEFAULT '',
  updated_at_utc      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
