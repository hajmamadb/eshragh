-- Database: eshragh_activities
-- Stage 10 parity: groups, group_members, group_media, collaboration_requests.

CREATE TABLE IF NOT EXISTS groups (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  category          TEXT NOT NULL DEFAULT '',
  province          TEXT NOT NULL DEFAULT '',
  cover_preset      TEXT NOT NULL DEFAULT 'classic-navy',
  owner_user_id     TEXT NOT NULL,
  owner_phone       TEXT NOT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_groups_slug ON groups (slug);
CREATE INDEX IF NOT EXISTS ix_groups_owner ON groups (owner_phone);

CREATE TABLE IF NOT EXISTS group_members (
  id              TEXT PRIMARY KEY,
  group_id        TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL,
  user_phone      TEXT NOT NULL DEFAULT '',
  full_name       TEXT NOT NULL DEFAULT '',
  member_role     TEXT NOT NULL DEFAULT 'member',
  joined_at_utc   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, user_id)
);
CREATE INDEX IF NOT EXISTS ix_group_members_group ON group_members (group_id);

CREATE TABLE IF NOT EXISTS group_media (
  id              TEXT PRIMARY KEY,
  group_id        TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  media_type      TEXT NOT NULL DEFAULT 'image',
  url             TEXT NOT NULL,
  uploaded_by     TEXT NOT NULL,
  created_at_utc  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_group_media_group ON group_media (group_id);

CREATE TABLE IF NOT EXISTS collaboration_requests (
  id                   TEXT PRIMARY KEY,
  sender_user_id       TEXT NOT NULL,
  sender_phone         TEXT NOT NULL,
  sender_name          TEXT NOT NULL DEFAULT '',
  target_user_id       TEXT NOT NULL DEFAULT '',
  target_phone         TEXT NOT NULL DEFAULT '',
  target_card_id       TEXT NOT NULL DEFAULT '',
  message              TEXT NOT NULL DEFAULT '',
  status               TEXT NOT NULL DEFAULT 'pending',
  created_at_utc       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_collab_req_sender ON collaboration_requests (sender_phone);
CREATE INDEX IF NOT EXISTS ix_collab_req_target ON collaboration_requests (target_phone);
