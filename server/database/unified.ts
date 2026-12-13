import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const databaseName = 'eshragh-core.sqlite';

function migrateLegacyFiles(db: DatabaseSync, directory: string) {
  const sources = [
    ['ai-models.sqlite', /^ai_models(?:_meta)?$/],
    ['role-skills.sqlite', /^role_skill_(entries|meta)$/],
    ['gamification.sqlite', /^gamification_[a-z_]+$/],
    ['tsms.sqlite', /^tsms_settings$/],
    [process.env.BALE_SETTINGS_DB_PATH?.trim() || 'bale.sqlite', /^bale_settings$/],
    [process.env.DIAGNOSTICS_DB_PATH?.trim() || 'diagnostics.sqlite', /^diagnostic_events$/],
  ] as const;
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = db.prepare("SELECT 1 FROM schema_migrations WHERE name = 'unified_v1'");
  if (applied.get()) return;

  const attached: Array<{ alias: string; pattern: RegExp }> = [];
  try {
    for (const [source, pattern] of sources) {
      const file = path.resolve(path.dirname(source) === '.' ? directory : process.cwd(), source);
      if (source === ':memory:' || !fs.existsSync(file) || file === path.join(directory, databaseName)) continue;
      const alias = 'legacy' + attached.length;
      db.prepare('ATTACH DATABASE ? AS ' + alias).run(file);
      attached.push({ alias, pattern });
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!applied.get()) {
        for (const { alias, pattern } of attached) {
          const tables = db.prepare(`SELECT name, sql FROM ${alias}.sqlite_master
            WHERE type='table' AND name NOT LIKE 'sqlite_%'`).all();
          for (const table of tables) {
            const name = String(table.name);
            if (!pattern.test(name)) throw new Error('Unexpected legacy table: ' + name);
            if (db.prepare("SELECT 1 FROM main.sqlite_master WHERE type='table' AND name=?").get(name)) {
              throw new Error('Migration conflict: ' + name);
            }
            db.exec(String(table.sql));
            db.exec(`INSERT INTO main."${name}" SELECT * FROM ${alias}."${name}"`);
            const mismatch = db.prepare(`SELECT * FROM ${alias}."${name}"
              EXCEPT SELECT * FROM main."${name}" LIMIT 1`).get();
            if (mismatch) throw new Error('Incomplete migration: ' + name);
          }
          const indexes = db.prepare(`SELECT sql FROM ${alias}.sqlite_master
            WHERE type='index' AND sql IS NOT NULL`).all();
          for (const index of indexes) db.exec(String(index.sql));
        }
        db.exec("INSERT INTO schema_migrations VALUES ('unified_v1', datetime('now'))");
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    for (const { alias } of attached) db.exec('DETACH DATABASE ' + alias);
  }
}

export function openDatabase(override?: string): DatabaseSync {
  const directory = path.resolve(process.cwd(), 'data');
  const file = override || path.join(directory, databaseName);
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    if (!override) migrateLegacyFiles(db, directory);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
