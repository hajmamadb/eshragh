-- Database: eshragh_gamification
-- Stage 9 parity: config collections, user badges, approvals, fraud alerts, audit logs.

CREATE TABLE IF NOT EXISTS gamification_configs (
  collection_name   TEXT NOT NULL,
  item_id           TEXT NOT NULL,
  payload_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order        INT NOT NULL DEFAULT 0,
  updated_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection_name, item_id)
);
CREATE INDEX IF NOT EXISTS ix_gam_cfg_coll ON gamification_configs (collection_name, sort_order);

CREATE TABLE IF NOT EXISTS gamification_user_badges (
  grant_id          TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL,
  badge_id          TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active',
  reason            TEXT NOT NULL DEFAULT '',
  source_event_id   TEXT,
  granted_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at_utc    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_gam_user_badges_user ON gamification_user_badges (user_id);

CREATE TABLE IF NOT EXISTS gamification_approvals (
  id                TEXT PRIMARY KEY,
  approval_type     TEXT NOT NULL,
  user_id           TEXT NOT NULL,
  target_id         TEXT NOT NULL,
  points_reward     INT NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'pending',
  reviewer_id       TEXT,
  reviewer_note     TEXT,
  created_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at_utc    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_gam_approvals_status ON gamification_approvals (status);

CREATE TABLE IF NOT EXISTS gamification_fraud_alerts (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL,
  severity          TEXT NOT NULL DEFAULT 'medium',
  reason            TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'open',
  resolution_note   TEXT,
  resolved_by       TEXT,
  created_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at_utc   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS gamification_audit_logs (
  id                TEXT PRIMARY KEY,
  action            TEXT NOT NULL,
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  actor_id          TEXT NOT NULL DEFAULT '',
  details_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_gam_audit_created ON gamification_audit_logs (created_at_utc DESC);
