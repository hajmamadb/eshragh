-- Idempotent upgrade migration: add explicit Outbox lifecycle status column (pending|processing|processed|failed|dead_letter)
-- Run against EACH of the 8 PostgreSQL databases:
--   eshragh_identity, eshragh_activities, eshragh_dossiers, eshragh_evaluations,
--   eshragh_gamification, eshragh_communications, eshragh_hub_services, eshragh_admin_ops

ALTER TABLE outbox_messages
  ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'pending';

UPDATE outbox_messages
  SET status = 'processed'
  WHERE processed_at_utc IS NOT NULL AND status = 'pending';

UPDATE outbox_messages
  SET status = 'dead_letter'
  WHERE processed_at_utc IS NULL AND attempt_count >= 5 AND status = 'pending';

CREATE INDEX IF NOT EXISTS ix_outbox_status_occurred
  ON outbox_messages (status, occurred_at_utc);
