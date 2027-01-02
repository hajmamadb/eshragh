import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const SECRET_FIELD_PATTERNS = /api[_-]?key|password|bot[_-]?token|webhook[_-]?secret|access[_-]?token|^secret$/i;

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  return `'${String(value).replace(/\0/g, '').replace(/'/g, "''")}'`;
}

function stripSecrets(obj) {
  if (Array.isArray(obj)) return obj.map(stripSecrets);
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SECRET_FIELD_PATTERNS.test(k)) continue;
    out[k] = stripSecrets(v);
  }
  return out;
}

function sqlJsonb(value, sanitizeSecrets = false) {
  if (value === null || value === undefined) return `'{}'::jsonb`;
  let parsed;
  try {
    parsed = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return `'{}'::jsonb`;
  }
  const safe = sanitizeSecrets ? stripSecrets(parsed) : parsed;
  return `${sqlLiteral(JSON.stringify(safe))}::jsonb`;
}

function tableExists(db, name) {
  const row = db.prepare(`SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);
  return Boolean(row?.ok);
}

function computeChecksum(statements) {
  const hash = crypto.createHash('sha256');
  for (const stmt of statements) {
    hash.update(stmt);
    hash.update('\n');
  }
  return hash.digest('hex');
}

function safeTimestamp(value) {
  if (typeof value === 'string' && value.trim().length > 0) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return sqlLiteral(new Date(ms).toISOString());
  }
  return 'NOW()';
}

function safeBoolean(value) {
  return value === 1 || value === true || value === '1' || value === 'true' ? 'TRUE' : 'FALSE';
}

function openSqliteSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return new DatabaseSync(filePath, { readOnly: true });
  } catch {
    return null;
  }
}

export function runEtlMigration({ dataDir, outDir, backupDir, catalogJsonPath, dryRun = true }) {
  if (!dryRun && outDir) fs.mkdirSync(outDir, { recursive: true });
  const backups = [];
  if (backupDir && !dryRun) {
    fs.mkdirSync(backupDir, { recursive: true });
    for (const file of fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : []) {
      if (file.endsWith('.sqlite') || file.endsWith('.db')) {
        const src = path.join(dataDir, file);
        const dst = path.join(backupDir, `${Date.now()}-${file}`);
        fs.copyFileSync(src, dst);
        backups.push(dst);
      }
    }
  }

  const tables = [];
  const conflicts = [];
  const rollbackByDb = new Map();

  const invariants = {
    users: 0,
    activityCards: 0,
    roleSkills: 0,
    dossiers: 0,
    points: 0,
    notifications: 0,
    tickets: 0,
    documents: 0,
  };

  const writeTable = (domain, sourceDb, sourceTable, targetDb, targetTable, pkColumn, statements, sourceCount = statements.length, skippedCount = 0) => {
    const sha256 = computeChecksum(statements);
    let sqlFile;
    if (!dryRun && outDir) {
      sqlFile = `${targetDb}__${targetTable}.sql`;
      const header = `-- Auto-generated idempotent ETL export\n-- Domain: ${domain}\n-- Source: ${sourceDb}.${sourceTable}\n-- Target: ${targetDb}.${targetTable}\n-- SourceRows: ${sourceCount}\n-- ExportedRows: ${statements.length}\n-- SkippedRows: ${skippedCount}\n-- SHA256: ${sha256}\n\nBEGIN;\n`;
      const body = statements.join('\n');
      const footer = `${statements.length > 0 ? '\n' : ''}COMMIT;\n`;
      fs.writeFileSync(path.join(outDir, sqlFile), header + body + footer, 'utf8');

      if (!rollbackByDb.has(targetDb)) rollbackByDb.set(targetDb, []);
      rollbackByDb.get(targetDb).push(`-- Rollback ${targetDb}.${targetTable} (review before running in production)\n-- TRUNCATE TABLE ${targetTable} CASCADE;\n-- PK: ${pkColumn}`);
    }
    tables.push({
      domain,
      sourceDb,
      sourceTable,
      targetDb,
      targetTable,
      sourceCount,
      exportedCount: statements.length,
      skippedCount,
      rowCount: statements.length,
      sha256,
      sqlFile,
    });
  };

  const coreDb = openSqliteSafe(path.join(dataDir, 'eshragh-core.sqlite'));
  const gamDbFallback = openSqliteSafe(path.join(dataDir, 'gamification.sqlite'));
  const aiDbFallback = openSqliteSafe(path.join(dataDir, 'ai-models.sqlite'));
  const tsmsDbFallback = openSqliteSafe(path.join(dataDir, 'tsms.sqlite'));
  const baleDbFallback = openSqliteSafe(path.join(dataDir, 'bale.sqlite'));
  const roleDbFallback = openSqliteSafe(path.join(dataDir, 'role-skills.sqlite'));

  const pickDb = (tableName, fallbackDb) => {
    if (coreDb && tableExists(coreDb, tableName)) return { db: coreDb, name: 'eshragh-core.sqlite' };
    if (fallbackDb && tableExists(fallbackDb, tableName)) return { db: fallbackDb, name: 'split-db.sqlite' };
    return null;
  };

  try {
    // 1. users & 2. profiles + bale_chat_links
    if (coreDb && tableExists(coreDb, 'users_registry')) {
      const rows = coreDb.prepare('SELECT * FROM users_registry ORDER BY user_id ASC').all();
      const seen = new Set();
      const stmts = [];
      let skipped = 0;
      for (const r of rows) {
        if (seen.has(r.user_id)) {
          skipped++;
          conflicts.push({ domain: 'users', id: r.user_id, reason: 'duplicate_user_id' });
          continue;
        }
        seen.add(r.user_id);
        stmts.push(`INSERT INTO users (user_id, phone, full_name, role_label, province, shahkar_verified, profile_json, last_login_at_utc, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.user_id)}, ${sqlLiteral(r.phone)}, ${sqlLiteral(r.full_name)}, ${sqlLiteral(r.role)}, ${sqlLiteral(r.province)}, ${safeBoolean(r.shahkar_verified)}, ${sqlJsonb(r.profile_json, true)}, ${r.last_login_at ? safeTimestamp(r.last_login_at) : 'NULL'}, ${safeTimestamp(r.created_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (user_id) DO NOTHING;`);
      }
      invariants.users = stmts.length;
      writeTable('users_and_profiles', 'eshragh-core.sqlite', 'users_registry', 'eshragh_identity', 'users', 'user_id', stmts, rows.length, skipped);
    }

    if (coreDb && tableExists(coreDb, 'bale_chat_links')) {
      const rows = coreDb.prepare('SELECT * FROM bale_chat_links ORDER BY phone ASC').all();
      const stmts = rows.map((r) => `INSERT INTO bale_chat_links (phone, chat_id, linked_at_utc) VALUES (${sqlLiteral(r.phone)}, ${sqlLiteral(r.chat_id)}, ${safeTimestamp(r.linked_at)}) ON CONFLICT (phone) DO NOTHING;`);
      writeTable('profiles', 'eshragh-core.sqlite', 'bale_chat_links', 'eshragh_identity', 'bale_chat_links', 'phone', stmts);
    }

    // 3. activity_cards
    if (coreDb && tableExists(coreDb, 'activities_registry')) {
      const rows = coreDb.prepare('SELECT * FROM activities_registry ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO activity_cards (id, user_id, owner_phone, title, primary_role, specialty, cards_count, activity_json, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.user_id)}, ${sqlLiteral(r.phone)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.primary_role)}, ${sqlLiteral(r.specialty)}, ${Number(r.cards_count) || 0}, ${sqlJsonb(r.activity_json, true)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`);
      invariants.activityCards = stmts.length;
      writeTable('activity_cards', 'eshragh-core.sqlite', 'activities_registry', 'eshragh_activities', 'activity_cards', 'id', stmts);
    }

    // 4. role_skills (official 301 catalog)
    let catalogWritten = false;
    const skillSource = pickDb('smart_skill_catalog', roleDbFallback) || pickDb('role_skill_entries', roleDbFallback);
    if (skillSource) {
      const tbl = tableExists(skillSource.db, 'smart_skill_catalog') ? 'smart_skill_catalog' : 'role_skill_entries';
      const rows = skillSource.db.prepare(`SELECT * FROM "${tbl}" ORDER BY id ASC`).all();
      if (rows.length >= 301) {
        const stmts = rows.map((r, i) => `INSERT INTO smart_skill_catalog (id, role, domain, specialty, tendency, skill_title, required_docs, description, active, sort_order, version, legacy_id, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.role || '')}, ${sqlLiteral(r.domain || '')}, ${sqlLiteral(r.specialty || '')}, ${sqlLiteral(r.tendency || '')}, ${sqlLiteral(r.official_title || r.skill_title || r.user_label || r.tendency || r.id)}, ${sqlLiteral(r.required_portfolio || r.required_docs || '')}, ${sqlLiteral(r.simple_definition || r.description || '')}, TRUE, ${Number(r.row_index) || (i + 1)}, 1, ${sqlLiteral(r.id)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`);
        invariants.roleSkills = stmts.length;
        writeTable('role_skills', skillSource.name, tbl, 'eshragh_dossiers', 'smart_skill_catalog', 'id', stmts);
        catalogWritten = true;
      }
    }
    if (!catalogWritten) {
      const resolvedJson = catalogJsonPath || path.resolve(process.cwd(), 'src', 'data', 'smart-skill-catalog-301.json');
      if (fs.existsSync(resolvedJson)) {
        const items = JSON.parse(fs.readFileSync(resolvedJson, 'utf8'));
        const stmts = items.map((r, i) => `INSERT INTO smart_skill_catalog (id, role, domain, specialty, tendency, skill_title, required_docs, description, active, sort_order, version, legacy_id, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.role || '')}, ${sqlLiteral(r.domain || '')}, ${sqlLiteral(r.specialty || '')}, ${sqlLiteral(r.tendency || '')}, ${sqlLiteral(r.officialTitle || r.tendency || r.id)}, ${sqlLiteral(r.requiredPortfolio || '')}, ${sqlLiteral(r.simpleDefinition || '')}, TRUE, ${Number(r.rowIndex) || (i + 1)}, 1, ${sqlLiteral(r.id)}, NOW()) ON CONFLICT (id) DO NOTHING;`);
        invariants.roleSkills = stmts.length;
        writeTable('role_skills', 'smart-skill-catalog-301.json', 'catalog', 'eshragh_dossiers', 'smart_skill_catalog', 'id', stmts);
      }
    }

    // 5. dossiers & 6. evidence / role_documents
    if (coreDb && tableExists(coreDb, 'smart_skill_cases')) {
      const rows = coreDb.prepare('SELECT * FROM smart_skill_cases ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO dossier_cases (id, activity_card_id, user_id, user_phone, activity_title, case_status, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.activity_card_id || r.id)}, ${sqlLiteral(r.user_id || '')}, ${sqlLiteral(r.user_phone || '')}, ${sqlLiteral(r.user_label || r.specialty || '')}, ${sqlLiteral(r.initial_verification_status || 'ready_for_human_review')}, ${safeTimestamp(r.created_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`);
      invariants.dossiers = stmts.length;
      writeTable('dossiers', 'eshragh-core.sqlite', 'smart_skill_cases', 'eshragh_dossiers', 'dossier_cases', 'id', stmts);
    }

    if (coreDb && tableExists(coreDb, 'role_document_files')) {
      const rows = coreDb.prepare('SELECT * FROM role_document_files ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO role_documents (id, owner_phone, card_id, field_key, file_name, storage_key, mime_type, byte_size, created_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.owner_phone || '')}, ${sqlLiteral(r.card_id || '')}, ${sqlLiteral(r.verdict_id || '')}, ${sqlLiteral(r.file_name || 'document')}, ${sqlLiteral(`${r.id}.bin`)}, ${sqlLiteral(r.mime_type || 'application/octet-stream')}, ${Number(r.byte_size) || 0}, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`);
      invariants.documents = stmts.length;
      writeTable('evidence_documents', 'eshragh-core.sqlite', 'role_document_files', 'eshragh_dossiers', 'role_documents', 'id', stmts);
    }

    // 7. evaluations (skill_evaluations, distributor_evaluations, amin_records_ledger, renewal_submissions)
    if (coreDb && tableExists(coreDb, 'skill_evaluations_store')) {
      const rows = coreDb.prepare('SELECT * FROM skill_evaluations_store').all();
      const stmts = rows.map((r, i) => `INSERT INTO evaluation_policies (policy_key, version, payload_json, updated_by, updated_at_utc) VALUES (${sqlLiteral(`legacy_eval_${r.id || i}`)}, 1, ${sqlJsonb(r.payload || r, true)}, 'etl', NOW()) ON CONFLICT (policy_key) DO NOTHING;`);
      writeTable('evaluations', 'eshragh-core.sqlite', 'skill_evaluations_store', 'eshragh_evaluations', 'evaluation_policies', 'policy_key', stmts);
    }
    if (coreDb && tableExists(coreDb, 'amin_records_ledger')) {
      const rows = coreDb.prepare('SELECT * FROM amin_records_ledger').all();
      const stmts = rows.map((r, i) => `INSERT INTO amin_verified_history (id, case_id, user_id, start_date_verified_by_human, declared_months, verified_months, policy_version, calculated_at_utc) VALUES (${sqlLiteral(r.id || `amin-${i}`)}, ${sqlLiteral(r.case_id || '')}, ${sqlLiteral(r.user_id || '')}, ${safeBoolean(r.verified_by_human ?? r.start_date_verified_by_human)}, ${Number(r.declared_months) || 0}, ${Number(r.verified_months) || 0}, 1, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`);
      writeTable('evaluations_amin', 'eshragh-core.sqlite', 'amin_records_ledger', 'eshragh_evaluations', 'amin_verified_history', 'id', stmts);
    }
    if (coreDb && tableExists(coreDb, 'renewal_submissions')) {
      const rows = coreDb.prepare('SELECT * FROM renewal_submissions').all();
      const stmts = rows.map((r, i) => `INSERT INTO renewal_submissions (id, activity_card_id, user_id, user_phone, evidence_note, status, created_at_utc) VALUES (${sqlLiteral(r.id || `ren-${i}`)}, ${sqlLiteral(r.activity_card_id || '')}, ${sqlLiteral(r.user_id || '')}, ${sqlLiteral(r.user_phone || '')}, ${sqlLiteral(r.note || '')}, ${sqlLiteral(r.status || 'pending')}, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`);
      writeTable('evaluations_renewals', 'eshragh-core.sqlite', 'renewal_submissions', 'eshragh_evaluations', 'renewal_submissions', 'id', stmts);
    }

    // 8. points & 9. badges / gamification configs
    const ptSource = pickDb('gamification_point_ledger', gamDbFallback);
    if (ptSource) {
      const rows = ptSource.db.prepare('SELECT id, payload, updated_at FROM gamification_point_ledger ORDER BY id ASC').all();
      const stmts = rows.map((r) => {
        let payload = {};
        try { payload = JSON.parse(r.payload); } catch { payload = {}; }
        return `INSERT INTO point_ledger (id, user_id, event_type, point_type, amount, status, reason, source_id, idempotency_key, payload_json, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(payload.userId || '')}, ${sqlLiteral(payload.eventType || payload.sourceType || 'legacy')}, ${sqlLiteral(payload.pointType || 'xp')}, ${Number(payload.amount) || 0}, ${sqlLiteral(payload.status || 'active')}, ${sqlLiteral(payload.reason || payload.title || '')}, ${sqlLiteral(payload.sourceId ?? null)}, ${sqlLiteral(payload.idempotencyKey ?? null)}, ${sqlJsonb(r.payload, true)}, ${safeTimestamp(payload.createdAt || r.updated_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`;
      });
      invariants.points = stmts.length;
      writeTable('points', ptSource.name, 'gamification_point_ledger', 'eshragh_gamification', 'point_ledger', 'id', stmts);
    }

    const badgeSource = pickDb('gamification_user_badges', gamDbFallback);
    if (badgeSource) {
      const rows = badgeSource.db.prepare('SELECT * FROM gamification_user_badges').all();
      const stmts = rows.map((r, i) => {
        let p = {};
        try { p = typeof r.payload === 'string' ? JSON.parse(r.payload) : r; } catch { p = r; }
        return `INSERT INTO gamification_user_badges (grant_id, user_id, badge_id, status, reason, granted_at_utc) VALUES (${sqlLiteral(r.id || p.grantId || `ub-${i}`)}, ${sqlLiteral(p.userId || '')}, ${sqlLiteral(p.badgeId || '')}, ${sqlLiteral(p.status || 'active')}, ${sqlLiteral(p.reason || '')}, ${safeTimestamp(p.grantedAt || r.updated_at)}) ON CONFLICT (grant_id) DO NOTHING;`;
      });
      writeTable('badges', badgeSource.name, 'gamification_user_badges', 'eshragh_gamification', 'gamification_user_badges', 'grant_id', stmts);
    }

    const gamCollections = [
      ['gamification_point_types', 'point-types'],
      ['gamification_badges', 'badges'],
      ['gamification_levels', 'levels'],
      ['gamification_missions', 'missions'],
      ['gamification_rules', 'rules'],
      ['gamification_rewards', 'rewards'],
    ];
    for (const [srcTbl, collName] of gamCollections) {
      const src = pickDb(srcTbl, gamDbFallback);
      if (!src) continue;
      const rows = src.db.prepare(`SELECT * FROM "${srcTbl}"`).all();
      const stmts = rows.map((r, i) => `INSERT INTO gamification_configs (collection_name, item_id, payload_json, active, sort_order, updated_at_utc) VALUES (${sqlLiteral(collName)}, ${sqlLiteral(r.id || `${collName}-${i}`)}, ${sqlJsonb(r.payload || r, true)}, TRUE, ${i + 1}, NOW()) ON CONFLICT (collection_name, item_id) DO NOTHING;`);
      writeTable('badges_config', src.name, srcTbl, 'eshragh_gamification', 'gamification_configs', 'collection_name,item_id', stmts);
    }

    // 10. notifications & announcements
    if (coreDb && tableExists(coreDb, 'system_announcements')) {
      const rows = coreDb.prepare('SELECT * FROM system_announcements ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO announcements (id, title, body, created_by, created_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.body)}, ${sqlLiteral(r.created_by)}, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`);
      invariants.notifications = stmts.length;
      writeTable('notifications', 'eshragh-core.sqlite', 'system_announcements', 'eshragh_communications', 'announcements', 'id', stmts);
    }

    // 11. direct_messages
    if (coreDb && tableExists(coreDb, 'direct_conversations')) {
      const rows = coreDb.prepare('SELECT * FROM direct_conversations').all();
      const stmts = rows.map((r, i) => `INSERT INTO direct_threads (id, participant_one_phone, participant_two_phone, updated_at_utc) VALUES (${sqlLiteral(r.id || `thr-${i}`)}, ${sqlLiteral(r.participant_a || r.participant_one || '')}, ${sqlLiteral(r.participant_b || r.participant_two || '')}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`);
      writeTable('direct_messages', 'eshragh-core.sqlite', 'direct_conversations', 'eshragh_communications', 'direct_threads', 'id', stmts);
    }

    // 12. groups
    if (coreDb && tableExists(coreDb, 'groups_registry')) {
      const rows = coreDb.prepare('SELECT * FROM groups_registry').all();
      const stmts = rows.map((r, i) => {
        const name = r.name || r.title || `group-${i}`;
        const slug = String(r.slug || name).trim().toLowerCase().replace(/\s+/g, '-');
        return `INSERT INTO groups (id, slug, name, description, owner_user_id, owner_phone, is_active, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id || `grp-${i}`)}, ${sqlLiteral(slug)}, ${sqlLiteral(name)}, ${sqlLiteral(r.description || '')}, ${sqlLiteral(r.owner_user_id || 'legacy')}, ${sqlLiteral(r.owner_phone || '')}, TRUE, NOW(), NOW()) ON CONFLICT (id) DO NOTHING;`;
      });
      writeTable('groups', 'eshragh-core.sqlite', 'groups_registry', 'eshragh_activities', 'groups', 'id', stmts);
    }

    // 13. feedback (support_tickets)
    if (coreDb && tableExists(coreDb, 'feedback_reports')) {
      const rows = coreDb.prepare('SELECT * FROM feedback_reports ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO support_tickets (id, tracking_code, reporter_phone, reporter_name, subject, description, status, admin_note, created_at_utc, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.tracking_code)}, ${sqlLiteral(r.reporter_phone)}, ${sqlLiteral(r.reporter_name)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.description)}, ${sqlLiteral(r.status)}, ${sqlLiteral(r.admin_note)}, ${safeTimestamp(r.created_at)}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`);
      invariants.tickets = stmts.length;
      writeTable('feedback', 'eshragh-core.sqlite', 'feedback_reports', 'eshragh_communications', 'support_tickets', 'id', stmts);
    }

    // 14. policies & audit_logs & hub_services
    if (coreDb && tableExists(coreDb, 'system_audit_log')) {
      const rows = coreDb.prepare('SELECT * FROM system_audit_log ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO audit_logs (id, entity_type, entity_id, event_type, actor, summary, metadata_json, created_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.entity_type)}, ${sqlLiteral(r.entity_id)}, ${sqlLiteral(r.action)}, ${sqlLiteral(r.actor)}, ${sqlLiteral(r.summary)}, ${sqlJsonb(r.metadata_json, true)}, ${safeTimestamp(r.created_at)}) ON CONFLICT (id) DO NOTHING;`);
      writeTable('policies_audit', 'eshragh-core.sqlite', 'system_audit_log', 'eshragh_admin_ops', 'audit_logs', 'id', stmts);
    }
    if (coreDb && tableExists(coreDb, 'smart_dossier_policy')) {
      const rows = coreDb.prepare('SELECT * FROM smart_dossier_policy').all();
      const stmts = rows.map((r, i) => `INSERT INTO dossier_policy_versions (version, policy_json, changed_by, reason, is_active, created_at_utc) VALUES (${Number(r.version) || (i + 1)}, ${sqlJsonb(r.payload || r.policy_json || {}, true)}, 'etl', 'legacy migration', TRUE, NOW()) ON CONFLICT (version) DO NOTHING;`);
      writeTable('policies', 'eshragh-core.sqlite', 'smart_dossier_policy', 'eshragh_dossiers', 'dossier_policy_versions', 'version', stmts);
    }
    if (coreDb && tableExists(coreDb, 'hub_services')) {
      const rows = coreDb.prepare('SELECT * FROM hub_services ORDER BY id ASC').all();
      const stmts = rows.map((r) => `INSERT INTO hub_services (id, title, category, cost_baha, capacity_label, summary, tags_json, status, sort_order, updated_at_utc) VALUES (${sqlLiteral(r.id)}, ${sqlLiteral(r.title)}, ${sqlLiteral(r.category)}, ${Number(r.cost_points) || 0}, ${sqlLiteral(r.capacity_label)}, ${sqlLiteral(r.description)}, ${sqlJsonb(r.tags_json)}, ${sqlLiteral(r.status || 'active')}, ${Number(r.sort_order) || 100}, ${safeTimestamp(r.updated_at)}) ON CONFLICT (id) DO NOTHING;`);
      writeTable('hub_services', 'eshragh-core.sqlite', 'hub_services', 'eshragh_hub_services', 'hub_services', 'id', stmts);
    }

    // 15. integrations (AI models, TSMS, Bale — secrets strictly stripped!)
    const aiSource = pickDb('ai_models', aiDbFallback);
    if (aiSource) {
      const rows = aiSource.db.prepare('SELECT * FROM ai_models').all();
      const stmts = rows.map((r, i) => `INSERT INTO ai_model_configs (id, provider, model_name, display_name, endpoint_url, enabled, is_default, api_key_env_name, updated_at_utc) VALUES (${sqlLiteral(r.id || `aim-${i}`)}, ${sqlLiteral(r.provider || 'openai')}, ${sqlLiteral(r.model || r.model_name || 'default')}, ${sqlLiteral(r.label || r.display_name || r.model || 'AI Model')}, ${sqlLiteral(r.base_url || r.endpoint_url || '')}, ${safeBoolean(r.enabled)}, ${safeBoolean(r.is_default)}, 'AI_API_KEY', NOW()) ON CONFLICT (id) DO NOTHING;`);
      writeTable('integrations_ai', aiSource.name, 'ai_models', 'eshragh_admin_ops', 'ai_model_configs', 'id', stmts);
    }
    const tsmsSource = pickDb('tsms_settings', tsmsDbFallback);
    if (tsmsSource) {
      const rows = tsmsSource.db.prepare('SELECT * FROM tsms_settings').all();
      const stmts = [`INSERT INTO integration_configs (provider, enabled, settings_json, updated_by, updated_at_utc) VALUES ('tsms', TRUE, ${sqlJsonb(rows, true)}, 'etl', NOW()) ON CONFLICT (provider) DO NOTHING;`];
      writeTable('integrations_tsms', tsmsSource.name, 'tsms_settings', 'eshragh_admin_ops', 'integration_configs', 'provider', stmts, rows.length);
    }
    const baleSource = pickDb('bale_settings', baleDbFallback);
    if (baleSource) {
      const rows = baleSource.db.prepare('SELECT * FROM bale_settings').all();
      const stmts = [`INSERT INTO integration_configs (provider, enabled, settings_json, updated_by, updated_at_utc) VALUES ('bale', TRUE, ${sqlJsonb(rows, true)}, 'etl', NOW()) ON CONFLICT (provider) DO NOTHING;`];
      writeTable('integrations_bale', baleSource.name, 'bale_settings', 'eshragh_admin_ops', 'integration_configs', 'provider', stmts, rows.length);
    }
  } finally {
    coreDb?.close();
    gamDbFallback?.close();
    aiDbFallback?.close();
    tsmsDbFallback?.close();
    baleDbFallback?.close();
    roleDbFallback?.close();
  }

  const rollbackFiles = [];
  if (!dryRun && outDir) {
    for (const [dbName, entries] of rollbackByDb.entries()) {
      const rbFile = `rollback__${dbName}.sql`;
      fs.writeFileSync(path.join(outDir, rbFile), entries.join('\n\n') + '\n', 'utf8');
      rollbackFiles.push(rbFile);
    }
  }

  const manifest = {
    dryRun,
    dataDir,
    outDir: dryRun ? undefined : outDir,
    backups,
    generatedAtUtc: new Date().toISOString(),
    invariants,
    conflicts,
    rollbackFiles,
    secretsStripped: true,
    tables,
  };

  if (!dryRun && outDir) {
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  }
  return manifest;
}

const isCli = typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run') || !args.includes('--write');
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? path.resolve(args[idx + 1]) : undefined;
  };
  const dataDir = getArg('--data-dir') || path.resolve(process.cwd(), 'data');
  const outDir = getArg('--out-dir') || path.resolve(process.cwd(), 'etl-out');
  const backupDir = getArg('--backup-dir');
  const catalogJsonPath = getArg('--catalog-json');
  console.log(JSON.stringify(runEtlMigration({ dataDir, outDir, backupDir, catalogJsonPath, dryRun }), null, 2));
}
