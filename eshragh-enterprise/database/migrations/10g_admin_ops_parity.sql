-- Database: eshragh_admin_ops
-- Stage 11 parity: AI model configs, integration configs (NO secrets stored), integration delivery logs.

CREATE TABLE IF NOT EXISTS ai_model_configs (
  id                 TEXT PRIMARY KEY,
  provider           TEXT NOT NULL,
  model_name         TEXT NOT NULL,
  display_name       TEXT NOT NULL DEFAULT '',
  endpoint_url       TEXT NOT NULL DEFAULT '',
  enabled            BOOLEAN NOT NULL DEFAULT FALSE,
  is_default         BOOLEAN NOT NULL DEFAULT FALSE,
  api_key_env_name   TEXT NOT NULL DEFAULT 'AI_API_KEY',
  max_tokens         INT NOT NULL DEFAULT 2048,
  temperature        NUMERIC(4,2) NOT NULL DEFAULT 0.20,
  updated_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_configs (
  provider           TEXT PRIMARY KEY,
  enabled            BOOLEAN NOT NULL DEFAULT FALSE,
  settings_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by         TEXT NOT NULL DEFAULT 'system',
  updated_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_delivery_logs (
  id                 TEXT PRIMARY KEY,
  provider           TEXT NOT NULL,
  operation          TEXT NOT NULL,
  target_masked      TEXT NOT NULL DEFAULT '',
  success            BOOLEAN NOT NULL DEFAULT FALSE,
  summary            TEXT NOT NULL DEFAULT '',
  created_at_utc     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_integ_logs_created ON integration_delivery_logs (created_at_utc DESC);
