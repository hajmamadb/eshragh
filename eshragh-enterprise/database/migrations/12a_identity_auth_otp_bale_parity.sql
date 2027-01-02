-- 12a_identity_auth_otp_bale_parity.sql
-- Idempotent PostgreSQL migration for eshragh_identity:
-- Adds hashed OTP challenges, SMS delivery tracking, Bale login approvals,
-- Bale phone-share requests, auth audit logs, and hashed magic-link metadata.

CREATE TABLE IF NOT EXISTS otp_challenges (
    phone TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'both',
    attempt_count INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    resend_count INT NOT NULL DEFAULT 0,
    locked_until_utc TIMESTAMPTZ NULL,
    last_sent_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at_utc TIMESTAMPTZ NOT NULL,
    consumed_at_utc TIMESTAMPTZ NULL,
    client_ip_hash TEXT NULL,
    device_hash TEXT NULL,
    correlation_id TEXT NULL,
    created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_challenges_expires ON otp_challenges (expires_at_utc);

CREATE TABLE IF NOT EXISTS sms_deliveries (
    id TEXT PRIMARY KEY,
    user_id TEXT NULL,
    phone TEXT NOT NULL,
    template_code TEXT NOT NULL DEFAULT 'auth.otp.sms.fa',
    provider TEXT NOT NULL DEFAULT 'tsms',
    provider_message_id TEXT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    failure_code TEXT NULL,
    failure_message TEXT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    sent_at_utc TIMESTAMPTZ NULL,
    delivered_at_utc TIMESTAMPTZ NULL,
    created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sms_deliveries_phone ON sms_deliveries (phone, created_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_sms_deliveries_status ON sms_deliveries (status);

CREATE TABLE IF NOT EXISTS bale_login_approvals (
    token_hash TEXT PRIMARY KEY,
    phone TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    trace_id TEXT NULL,
    expires_at_utc TIMESTAMPTZ NOT NULL,
    approved_at_utc TIMESTAMPTZ NULL,
    consumed_at_utc TIMESTAMPTZ NULL,
    created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bale_login_approvals_phone ON bale_login_approvals (phone, status);
CREATE INDEX IF NOT EXISTS idx_bale_login_approvals_expires ON bale_login_approvals (expires_at_utc);

CREATE TABLE IF NOT EXISTS bale_phone_share_requests (
    chat_id TEXT PRIMARY KEY,
    expires_at_utc TIMESTAMPTZ NOT NULL,
    created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_audit_logs (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    user_id TEXT NULL,
    phone TEXT NULL,
    actor_ip_hash TEXT NULL,
    correlation_id TEXT NULL,
    outcome TEXT NOT NULL,
    details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_created ON auth_audit_logs (created_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_logs_event ON auth_audit_logs (event_type);

ALTER TABLE bale_magic_links
    ADD COLUMN IF NOT EXISTS code_hash TEXT,
    ADD COLUMN IF NOT EXISTS consumed_at_utc TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS revoked_at_utc TIMESTAMPTZ NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bale_magic_links_code_hash
    ON bale_magic_links (code_hash) WHERE code_hash IS NOT NULL;

ALTER TABLE bale_callback_intents
    ADD COLUMN IF NOT EXISTS revoked_at_utc TIMESTAMPTZ NULL;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS nationality TEXT NOT NULL DEFAULT 'iranian',
    ADD COLUMN IF NOT EXISTS is_new_user_pending_onboarding BOOLEAN NOT NULL DEFAULT FALSE;
