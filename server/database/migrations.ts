import type { DatabaseSync } from 'node:sqlite';

export interface Migration {
  id: string;
  description?: string;
  up: (db: DatabaseSync) => void;
}

function tableExists(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName);
  return Boolean(row);
}

function columnExists(db: DatabaseSync, tableName: string, columnName: string): boolean {
  if (!tableExists(db, tableName)) return false;
  const cols = db.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{ name?: string }>;
  return cols.some((c) => c.name === columnName);
}

/**
 * Versioned, non-destructive, idempotent schema migrations executed inside
 * individual IMMEDIATE transactions. A failed migration rolls back cleanly
 * and is never recorded in `schema_migrations`.
 */
export const CORE_MIGRATIONS: readonly Migration[] = [
  {
    id: '0001_core_indexes_and_short_links',
    description: 'Create short_links table and core query indexes',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS short_links (
          code TEXT PRIMARY KEY,
          target_url TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_short_links_target
          ON short_links (target_url);
      `);
      if (tableExists(db, 'account_history')) {
        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_account_history_scope_domain
            ON account_history (account_scope_key, domain, revision DESC);
        `);
      }
      if (tableExists(db, 'admin_reviews_store')) {
        db.exec(`
          CREATE INDEX IF NOT EXISTS idx_admin_reviews_status
            ON admin_reviews_store (status, updated_at DESC);
        `);
      }
    },
  },
  {
    id: '0002_peer_review_audit_and_entity_roles',
    description: 'Ensure veto_mode, evaluator_entity_role, and user_entity_roles schema',
    up: (db) => {
      if (tableExists(db, 'explore_card_reviews')) {
        if (!columnExists(db, 'explore_card_reviews', 'veto_mode')) {
          db.exec("ALTER TABLE explore_card_reviews ADD COLUMN veto_mode TEXT NOT NULL DEFAULT ''");
        }
        if (!columnExists(db, 'explore_card_reviews', 'evaluator_entity_role')) {
          db.exec(
            "ALTER TABLE explore_card_reviews ADD COLUMN evaluator_entity_role TEXT NOT NULL DEFAULT 'activist'"
          );
        }
      }
      db.exec(`
        CREATE TABLE IF NOT EXISTS user_entity_roles (
          phone TEXT PRIMARY KEY,
          full_name TEXT NOT NULL DEFAULT '',
          entity_role TEXT NOT NULL DEFAULT 'activist',
          note TEXT NOT NULL DEFAULT '',
          updated_by TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    id: '0003_account_concurrency_revision',
    description: 'Add monotonic account_revision column to user_accounts_state for optimistic concurrency',
    up: (db) => {
      if (tableExists(db, 'user_accounts_state') && !columnExists(db, 'user_accounts_state', 'account_revision')) {
        db.exec(
          'ALTER TABLE user_accounts_state ADD COLUMN account_revision INTEGER NOT NULL DEFAULT 1'
        );
      }
    },
  },
];

export function applyMigrations(
  db: DatabaseSync,
  migrationList: readonly Migration[] = CORE_MIGRATIONS
): string[] {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)'
  );
  const exists = db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?');
  const record = db.prepare(
    "INSERT INTO schema_migrations (name, applied_at) VALUES (?, datetime('now'))"
  );

  // Pre-validate uniqueness before running any migration
  const ids = new Set<string>();
  for (const migration of migrationList) {
    if (!migration.id || !migration.id.trim()) {
      throw new Error('Migration id must be a non-empty string.');
    }
    if (ids.has(migration.id)) {
      throw new Error('Duplicate migration: ' + migration.id);
    }
    ids.add(migration.id);
  }

  const newlyApplied: string[] = [];
  for (const migration of migrationList) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!exists.get(migration.id)) {
        migration.up(db);
        record.run(migration.id);
        newlyApplied.push(migration.id);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return newlyApplied;
}

export function applyCoreMigrations(db: DatabaseSync): void {
  applyMigrations(db, CORE_MIGRATIONS);
}
