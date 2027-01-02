-- Database: eshragh_identity
-- Stage 6 parity: password login, profile completion, Shahkar, session revocation, passkeys.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS password_salt TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cover_preset TEXT NOT NULL DEFAULT 'classic-navy',
  ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS national_id_hash TEXT,
  ADD COLUMN IF NOT EXISTS passkeys_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS shahkar_verified_at_utc TIMESTAMPTZ;

ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS session_id TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ip_address TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS revoked_at_utc TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_seen_at_utc TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS ix_auth_sessions_phone_active ON auth_sessions (phone, expires_at_utc) WHERE revoked_at_utc IS NULL;
