import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

export interface TableManifestEntry {
  sourceDb: string;
  sourceTable: string;
  targetDb: string;
  targetTable: string;
  rowCount: number;
  sha256: string;
  sqlFile?: string;
}

export interface EtlManifest {
  dryRun: boolean;
  dataDir: string;
  outDir?: string;
  generatedAtUtc: string;
  tables: TableManifestEntry[];
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  const cleaned = String(value).replace(/\0/g, '').replace(/'/g, "''");
  return `'${cleaned}'`;
}

function sqlJsonb(value: unknown): string {
  if (value === null || value === undefined) return `'{}'::jsonb`;
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  try {
    const parsed = JSON.parse(raw);
    return `${sqlLiteral(JSON.stringify(parsed))}::jsonb`;
  } catch {
    return `'{}'::jsonb`;
  }
}

function tableExists(db: DatabaseSync, name: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(name) as { ok?: number } | undefined;
  return Boolean(row?.ok);
}

function computeChecksum(statements: string[]): string {
  const hash = crypto.createHash('sha256');
  for (const stmt of statements) {
    hash.update(stmt);
    hash.update('\n');
  }
  return hash.digest('hex');
}

function safeTimestamp(value: unknown): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return sqlLiteral(new Date(ms).toISOString());
  }
  return 'NOW()';
}

function safeBoolean(value: unknown): string {
  return value === 1 || value === true || value === '1' || value === 'true' ? 'TRUE' : 'FALSE';
}

export function runEtlMigration(options: {
  dataDir: string;
  outDir?: string;
  dryRun?: boolean;
}): EtlManifest {
  const dryRun = options.dryRun ?? true;
  const outDir = options.outDir;
  if (!dryRun && outDir) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const tables: TableManifestEntry[] = [];
  const corePath = path.join(options.dataDir, 'eshragh-core.sqlite');
  const gamificationPath = path.join(options.dataDir, 'gamification.sqlite');

  const writeTable = (
    sourceDb: string,
    sourceTable: string,
    targetDb: string,
    targetTable: string,
    statements: string[]
  ) => {
    const sha256 = computeChecksum(statements);
    let sqlFile: string | undefined;

    if (!dryRun && outDir) {
      sqlFile = `${targetDb}__${targetTable}.sql`;
      const header = `-- Auto-generated idempotent ETL export\n-- Source: ${sourceDb}.${sourceTable}\n-- Target: ${targetDb}.${targetTable}\n-- Rows: ${statements.length}\n-- SHA256: ${sha256}\n\nBEGIN;\n`;
      const body = statements.join('\n');
      const footer = `${statements.length > 0 ? '\n' : ''}COMMIT;\n`;
      fs.writeFileSync(path.join(outDir, sqlFile), header + body + footer, 'utf8');
    }

    tables.push({
      sourceDb,
      sourceTable,
      targetDb,
      targetTable,
      rowCount: statements.length,
      sha256,
      sqlFile,
    });
  };

  // --- Read-Only Extraction: eshragh-core.sqlite ---
  if (fs.existsSync(corePath)) {
    const db = new DatabaseSync(corePath, { readOnly: true });
    try {
      if (tableExists(db, 'users_registry')) {
        const rows = db.prepare('SELECT * FROM users_registry ORDER BY user_id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO users (user_id, phone, full_name, role_label, province, shahkar_verified, profile_json, last_login_at_utc, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.user_id)}, ${sqlLiteral(r.phone)}, ${sqlLiteral(r.full_name)}, ${sqlLiteral(r.role)}, ${sqlLiteral(r.province)}, ${safeBoolean(r.shahkar_verified)}, ${sqlJsonb(r.profile_json)}, ${r.last_login_at ? safeTimestamp(r.last_login_at) : 'NULL'}, ${safeTimestamp(r.created_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (user_id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'users_registry', 'eshragh_identity', 'users', stmts);
      }

      if (tableExists(db, 'bale_chat_links')) {
        const rows = db.prepare('SELECT * FROM bale_chat_links ORDER BY phone ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO bale_chat_links (phone, chat_id, linked_at_utc) VALUES (${sqlLiteral(r.phone)}, ${sqlLiteral(r.chat_id)}, ${safeTimestamp(r.linked_at)}) ON CONFLICT (phone) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'bale_chat_links', 'eshragh_identity', 'bale_chat_links', stmts);
      }

      if (tableExists(db, 'activities_registry')) {
        const rows = db.prepare('SELECT * FROM activities_registry ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO activity_cards (id, user_id, owner_phone, title, primary_role, specialty, cards_count, activity_json, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.user_id)}, ${sqlLiteral(r.phone)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.primary_role)}, ${sqlLiteral(r.specialty)}, ${Number(r.cards_count) || 0}, ${sqlJsonb(r.activity_json)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'activities_registry', 'eshragh_activities', 'activity_cards', stmts);
      }

      if (tableExists(db, 'smart_skill_catalog')) {
        const rows = db.prepare('SELECT * FROM smart_skill_catalog ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO smart_skill_catalog (id, role, domain, specialty, tendency, skill_title, required_docs, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.role)}, ${sqlLiteral(r.domain)}, ${sqlLiteral(r.specialty)}, ${sqlLiteral(r.tendency)}, ${sqlLiteral(r.official_title || r.user_label)}, ${sqlLiteral(r.required_portfolio)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'smart_skill_catalog', 'eshragh_dossiers', 'smart_skill_catalog', stmts);
      }

      if (tableExists(db, 'smart_skill_cases')) {
        const rows = db.prepare('SELECT * FROM smart_skill_cases ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO dossier_cases (id, activity_card_id, user_id, user_phone, activity_title, case_status, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.activity_card_id || r.id)}, ${sqlLiteral(r.user_id)}, ${sqlLiteral(r.user_phone)}, ${sqlLiteral(r.user_label || r.specialty)}, ${sqlLiteral(r.initial_verification_status || 'ready_for_human_review')}, ${safeTimestamp(r.created_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'smart_skill_cases', 'eshragh_dossiers', 'dossier_cases', stmts);
      }

      if (tableExists(db, 'system_announcements')) {
        const rows = db.prepare('SELECT * FROM system_announcements ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO announcements (id, title, body, created_by, created_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.body)}, ${sqlLiteral(r.created_by)}, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'system_announcements', 'eshragh_communications', 'announcements', stmts);
      }

      if (tableExists(db, 'feedback_reports')) {
        const rows = db.prepare('SELECT * FROM feedback_reports ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO support_tickets (id, tracking_code, reporter_phone, reporter_name, subject, description, status, admin_note, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.tracking_code)}, ${sqlLiteral(r.reporter_phone)}, ${sqlLiteral(r.reporter_name)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.description)}, ${sqlLiteral(r.status)}, ${sqlLiteral(r.admin_note)}, ${safeTimestamp(r.created_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'feedback_reports', 'eshragh_communications', 'support_tickets', stmts);
      }

      if (tableExists(db, 'system_audit_log')) {
        const rows = db.prepare('SELECT * FROM system_audit_log ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO audit_logs (id, entity_type, entity_id, event_type, actor, summary, metadata_json, created_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.entity_type)}, ${sqlLiteral(r.entity_id)}, ${sqlLiteral(r.action)}, ${sqlLiteral(r.actor)}, ${sqlLiteral(r.summary)}, ${sqlJsonb(r.metadata_json)}, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'system_audit_log', 'eshragh_admin_ops', 'audit_logs', stmts);
      }

      if (tableExists(db, 'hub_services')) {
        const rows = db.prepare('SELECT * FROM hub_services ORDER BY id ASC').all() as Array<Record<string, unknown>>;
        const stmts = rows.map(
          (r) =>
            `INSERT INTO hub_services (id, title, category, cost_baha, capacity_label, summary, tags_json, status, sort_order, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.category)}, ${Number(r.cost_points) || 0}, ${sqlLiteral(r.capacity_label)}, ${sqlLiteral(r.description)}, ${sqlJsonb(r.tags_json)}, ${sqlLiteral(r.status || 'active')}, ${Number(r.sort_order) || 100}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`
        );
        writeTable('eshragh-core.sqlite', 'hub_services', 'eshragh_hub_services', 'hub_services', stmts);
      }
    } finally {
      db.close();
    }
  }

  // --- Read-Only Extraction: gamification.sqlite ---
  if (fs.existsSync(gamificationPath)) {
    const gdb = new DatabaseSync(gamificationPath, { readOnly: true });
    try {
      if (tableExists(gdb, 'gamification_point_ledger')) {
        const rows = gdb
          .prepare('SELECT id, payload, updated_at FROM gamification_point_ledger ORDER BY id ASC')
          .all() as Array<{ id: string; payload: string; updated_at: string }>;
        const stmts = rows.map((r) => {
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(r.payload) as Record<string, unknown>;
          } catch {
            payload = {};
          }
          return `INSERT INTO point_ledger (id, user_id, event_type, point_type, amount, status, reason, source_id, idempotency_key, payload_json, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(payload.userId || '')}, ${sqlLiteral(payload.eventType || payload.sourceType || 'legacy')}, ${sqlLiteral(payload.pointType || 'xp')}, ${Number(payload.amount) || 0}, ${sqlLiteral(payload.status || 'active')}, ${sqlLiteral(payload.reason || payload.title || '')}, ${sqlLiteral(payload.sourceId ?? null)}, ${sqlLiteral(payload.idempotencyKey ?? null)}, ${sqlJsonb(r.payload)}, ${safeTimestamp(payload.createdAt || r.updated_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`;
        });
        writeTable(
          'gamification.sqlite',
          'gamification_point_ledger',
          'eshragh_gamification',
          'point_ledger',
          stmts
        );
      }
    } finally {
      gdb.close();
    }
  }

  const manifest: EtlManifest = {
    dryRun,
    dataDir: options.dataDir,
    outDir: dryRun ? undefined : outDir,
    generatedAtUtc: new Date().toISOString(),
    tables,
  };

  if (!dryRun && outDir) {
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  }

  return manifest;
}

const isCli =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run') || !args.includes('--write');
  const dataDirIdx = args.indexOf('--data-dir');
  const outDirIdx = args.indexOf('--out-dir');
  const dataDir =
    dataDirIdx >= 0 && args[dataDirIdx + 1]
      ? path.resolve(args[dataDirIdx + 1])
      : path.resolve(process.cwd(), '..', '..', '..', 'data');
  const outDir =
    outDirIdx >= 0 && args[outDirIdx + 1]
      ? path.resolve(args[outDirIdx + 1])
      : path.resolve(process.cwd(), 'output');

  const manifest = runEtlMigration({ dataDir, outDir, dryRun });
  console.log(JSON.stringify(manifest, null, 2));
}
