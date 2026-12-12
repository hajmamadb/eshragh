import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { createInitialGamificationSeed } from '../../src/gamification/seed';
import { GamificationDatabaseSnapshot } from '../../src/gamification/types';

// ============================================================================
// Persistent SQLite Database Layer for Gamification Subsystem
// Stores every entity in normalized relational tables inside data/gamification.sqlite
// ============================================================================

const TABLE_SPECS: Array<{
  table: string;
  key: keyof Omit<GamificationDatabaseSnapshot, 'schemaVersion'>;
  idField: string;
}> = [
  { table: 'gamification_point_types', key: 'pointTypes', idField: 'id' },
  { table: 'gamification_point_ledger', key: 'pointLedger', idField: 'id' },
  { table: 'gamification_badge_chains', key: 'badgeChains', idField: 'id' },
  { table: 'gamification_badges', key: 'badges', idField: 'id' },
  { table: 'gamification_user_badges', key: 'userBadges', idField: 'id' },
  { table: 'gamification_levels', key: 'levels', idField: 'id' },
  { table: 'gamification_progression_paths', key: 'progressionPaths', idField: 'id' },
  { table: 'gamification_user_path_progress', key: 'userPathProgress', idField: 'pathId' },
  { table: 'gamification_service_paths', key: 'servicePaths', idField: 'id' },
  { table: 'gamification_user_service_paths', key: 'userServicePaths', idField: 'id' },
  { table: 'gamification_skill_roadmaps', key: 'skillRoadmaps', idField: 'id' },
  { table: 'gamification_skill_roadmap_submissions', key: 'skillRoadmapSubmissions', idField: 'id' },
  { table: 'gamification_multi_role_collabs', key: 'multiRoleCollaborations', idField: 'id' },
  { table: 'gamification_missions', key: 'missions', idField: 'id' },
  { table: 'gamification_user_missions', key: 'userMissions', idField: 'id' },
  { table: 'gamification_rules', key: 'rules', idField: 'id' },
  { table: 'gamification_rule_versions', key: 'ruleVersions', idField: 'id' },
  { table: 'gamification_rewards', key: 'rewards', idField: 'id' },
  { table: 'gamification_event_definitions', key: 'eventDefinitions', idField: 'id' },
  { table: 'gamification_event_log', key: 'eventLog', idField: 'id' },
  { table: 'gamification_audiences', key: 'audiences', idField: 'id' },
  { table: 'gamification_campaigns', key: 'campaigns', idField: 'id' },
  { table: 'gamification_user_profiles', key: 'userProfiles', idField: 'userId' },
  { table: 'gamification_audit_logs', key: 'auditLogs', idField: 'id' },
  { table: 'gamification_fraud_alerts', key: 'fraudAlerts', idField: 'id' },
];

export class GamificationSqliteRepository {
  private db: DatabaseSync;
  private cache: GamificationDatabaseSnapshot;

  constructor(dbFilePath?: string) {
    const resolvedPath =
      dbFilePath || path.resolve(process.cwd(), 'data', 'gamification.sqlite');
    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    this.initSchema();
    this.cache = this.loadOrSeed();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS gamification_meta (
        meta_key TEXT PRIMARY KEY,
        meta_value TEXT NOT NULL
      );
    `);

    for (const spec of TABLE_SPECS) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS ${spec.table} (
          id TEXT PRIMARY KEY,
          sort_order INTEGER NOT NULL DEFAULT 0,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    }
  }

  private loadOrSeed(): GamificationDatabaseSnapshot {
    const initialized = this.db
      .prepare('SELECT meta_value FROM gamification_meta WHERE meta_key = ?')
      .get('schema_version');

    if (!initialized || String(initialized.meta_value) !== '3') {
      const seed = createInitialGamificationSeed();
      this.saveSnapshot(seed);
      return seed;
    }

    const snapshot: Record<string, unknown> = { schemaVersion: 3 };
    for (const spec of TABLE_SPECS) {
      const rows = this.db
        .prepare(`SELECT payload FROM ${spec.table} ORDER BY sort_order ASC`)
        .all();
      snapshot[spec.key] = rows.map((row) => JSON.parse(String(row.payload)));
    }
    return snapshot as unknown as GamificationDatabaseSnapshot;
  }

  public getSnapshot(): GamificationDatabaseSnapshot {
    return this.cache;
  }

  public saveSnapshot(next: GamificationDatabaseSnapshot): void {
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const spec of TABLE_SPECS) {
        const items =
          (next[spec.key] as unknown as Array<Record<string, unknown>>) || [];
        this.db.exec(`DELETE FROM ${spec.table}`);
        const stmt = this.db.prepare(
          `INSERT INTO ${spec.table} (id, sort_order, payload, updated_at) VALUES (?, ?, ?, ?)`
        );
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const id =
            spec.key === 'userPathProgress'
              ? `${String(item.userId)}::${String(item.pathId)}`
              : String(item[spec.idField] ?? `${spec.table}-${i}`);
          stmt.run(id, i, JSON.stringify(item), now);
        }
      }

      this.db
        .prepare(
          `INSERT INTO gamification_meta (meta_key, meta_value) VALUES ('initialized', 'true')
           ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value`
        )
        .run();
      this.db
        .prepare(
          `INSERT INTO gamification_meta (meta_key, meta_value) VALUES ('schema_version', '3')
           ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value`
        )
        .run();
      this.db
        .prepare(
          `INSERT INTO gamification_meta (meta_key, meta_value) VALUES ('updated_at', ?)
           ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value`
        )
        .run(now);

      this.db.exec('COMMIT');
      this.cache = next;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public resetToSeed(): GamificationDatabaseSnapshot {
    const seed = createInitialGamificationSeed();
    this.saveSnapshot(seed);
    return seed;
  }

  public close(): void {
    this.db.close();
  }
}

let singletonRepo: GamificationSqliteRepository | null = null;

export function getGamificationRepository(): GamificationSqliteRepository {
  if (!singletonRepo) {
    singletonRepo = new GamificationSqliteRepository();
  }
  return singletonRepo;
}
