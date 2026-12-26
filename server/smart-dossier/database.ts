import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../database/unified';
import rawCatalogSeed from '../../src/data/smart-skill-catalog-301.json';
import {
  calculateWeightedDossierScore,
  DEFAULT_SMART_CLARIFICATION_PLAYBOOK,
  DEFAULT_SMART_DOSSIER_POLICY,
  normalizeRoleNameCanonical,
  resolveEffectiveWeights,
  validateWeightsSum100,
} from '../../src/lib/smart-dossier-engine';
import type {
  AiClassificationFeedbackRecord,
  InitialVerificationStatus,
  SmartDossierPolicyConfig,
  SmartSkillCatalogEntry,
  SmartSkillDossierCase,
  SmartWeightedIndicatorScores,
  WeightChangeAuditEntry,
} from '../../src/types/smart-dossier';

export class SmartDossierRepository {
  private db: DatabaseSync;

  constructor(dbFilePath?: string) {
    this.db = openDatabase(dbFilePath);
    this.initSchema();
    this.ensureSeeded();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS smart_skill_catalog (
        id TEXT PRIMARY KEY,
        row_index INTEGER NOT NULL,
        role TEXT NOT NULL,
        domain TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        tendency TEXT NOT NULL DEFAULT '',
        official_title TEXT NOT NULL DEFAULT '',
        user_label TEXT NOT NULL DEFAULT '',
        simple_definition TEXT NOT NULL DEFAULT '',
        user_phrases TEXT NOT NULL DEFAULT '',
        colloquial_names TEXT NOT NULL DEFAULT '',
        synonyms TEXT NOT NULL DEFAULT '',
        search_keywords TEXT NOT NULL DEFAULT '',
        descriptive_phrases TEXT NOT NULL DEFAULT '',
        similar_phrases TEXT NOT NULL DEFAULT '',
        common_typos TEXT NOT NULL DEFAULT '',
        sample_real_activity TEXT NOT NULL DEFAULT '',
        sample_output TEXT NOT NULL DEFAULT '',
        nearby_skills TEXT NOT NULL DEFAULT '',
        search_alternatives TEXT NOT NULL DEFAULT '',
        detection_scenario TEXT NOT NULL DEFAULT '',
        follow_up_question TEXT NOT NULL DEFAULT '',
        required_portfolio TEXT NOT NULL DEFAULT '',
        related_roles TEXT NOT NULL DEFAULT '',
        search_priority INTEGER NOT NULL DEFAULT 100,
        search_tech_notes TEXT NOT NULL DEFAULT '',
        revision_new REAL,
        revision_old REAL,
        revision_tier REAL,
        grade_a_value REAL,
        grade_b_value REAL,
        grade_c_value REAL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_smart_skill_role ON smart_skill_catalog (role);
      CREATE INDEX IF NOT EXISTS idx_smart_skill_row ON smart_skill_catalog (row_index ASC);

      CREATE TABLE IF NOT EXISTS smart_dossier_policy (
        policy_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS smart_skill_cases (
        id TEXT PRIMARY KEY,
        activity_card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        user_full_name TEXT NOT NULL DEFAULT '',
        skill_id TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT '',
        domain TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        tendency TEXT NOT NULL DEFAULT '',
        user_label TEXT NOT NULL DEFAULT '',
        ai_confidence REAL NOT NULL DEFAULT 0,
        ai_evidence_json TEXT NOT NULL DEFAULT '[]',
        user_confirmed INTEGER NOT NULL DEFAULT 0,
        user_confirmation_note TEXT NOT NULL DEFAULT '',
        is_periodic_renewal INTEGER NOT NULL DEFAULT 0,
        skipped_initial_verification INTEGER NOT NULL DEFAULT 0,
        initial_verification_status TEXT NOT NULL DEFAULT 'pending',
        missing_documents_note TEXT NOT NULL DEFAULT '',
        verifier_name TEXT NOT NULL DEFAULT '',
        verified_at TEXT,
        indicator_scores_json TEXT,
        weights_used_json TEXT,
        final_score REAL,
        level_label TEXT,
        grade TEXT,
        evaluator_name TEXT NOT NULL DEFAULT '',
        evaluator_note TEXT NOT NULL DEFAULT '',
        evaluated_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_smart_cases_user ON smart_skill_cases (user_phone, user_id);
      CREATE INDEX IF NOT EXISTS idx_smart_cases_status ON smart_skill_cases (initial_verification_status);
      CREATE INDEX IF NOT EXISTS idx_smart_cases_card ON smart_skill_cases (activity_card_id);

      CREATE TABLE IF NOT EXISTS ai_classification_feedback (
        id TEXT PRIMARY KEY,
        activity_card_id TEXT NOT NULL DEFAULT '',
        case_id TEXT NOT NULL DEFAULT '',
        input_text TEXT NOT NULL DEFAULT '',
        ai_predicted_skill_id TEXT NOT NULL DEFAULT '',
        ai_predicted_path TEXT NOT NULL DEFAULT '',
        expert_corrected_skill_id TEXT NOT NULL DEFAULT '',
        expert_corrected_path TEXT NOT NULL DEFAULT '',
        expert_name TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
    `);
  }

  private ensureSeeded(): void {
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM smart_skill_catalog')
      .get() as { cnt?: number } | undefined;
    if (!countRow || Number(countRow.cnt || 0) === 0) {
      this.seedCatalogFromJson();
    }

    const policyRow = this.db
      .prepare('SELECT policy_key FROM smart_dossier_policy WHERE policy_key = ?')
      .get('main');
    if (!policyRow) {
      const now = new Date().toISOString();
      this.db
        .prepare(
          'INSERT INTO smart_dossier_policy (policy_key, payload_json, updated_at) VALUES (?, ?, ?)'
        )
        .run('main', JSON.stringify(DEFAULT_SMART_DOSSIER_POLICY), now);
    }
  }

  public seedCatalogFromJson(): SmartSkillCatalogEntry[] {
    const items = rawCatalogSeed as SmartSkillCatalogEntry[];
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM smart_skill_catalog');
      const stmt = this.db.prepare(`
        INSERT INTO smart_skill_catalog (
          id, row_index, role, domain, specialty, tendency,
          official_title, user_label, simple_definition, user_phrases,
          colloquial_names, synonyms, search_keywords, descriptive_phrases,
          similar_phrases, common_typos, sample_real_activity, sample_output,
          nearby_skills, search_alternatives, detection_scenario, follow_up_question,
          required_portfolio, related_roles, search_priority, search_tech_notes,
          revision_new, revision_old, revision_tier,
          grade_a_value, grade_b_value, grade_c_value, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?
        )
      `);
      for (const item of items) {
        stmt.run(
          item.id,
          item.rowIndex,
          normalizeRoleNameCanonical(item.role),
          item.domain || '',
          item.specialty || '',
          item.tendency || '',
          item.officialTitle || '',
          item.userLabel || '',
          item.simpleDefinition || '',
          item.userPhrases || '',
          item.colloquialNames || '',
          item.synonyms || '',
          item.searchKeywords || '',
          item.descriptivePhrases || '',
          item.similarPhrases || '',
          item.commonTypos || '',
          item.sampleRealActivity || '',
          item.sampleOutput || '',
          item.nearbySkills || '',
          item.searchAlternatives || '',
          item.detectionScenario || '',
          item.followUpQuestion || '',
          item.requiredPortfolio || '',
          item.relatedRoles || '',
          Number(item.searchPriority || 100),
          item.searchTechNotes || '',
          item.revisionNew ?? null,
          item.revisionOld ?? null,
          item.revisionTier ?? null,
          item.gradeAValue ?? null,
          item.gradeBValue ?? null,
          item.gradeCValue ?? null,
          now
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.listCatalog();
  }

  private mapCatalogRow(row: Record<string, unknown>): SmartSkillCatalogEntry {
    return {
      id: String(row.id || ''),
      rowIndex: Number(row.row_index || 0),
      role: String(row.role || ''),
      domain: String(row.domain || ''),
      specialty: String(row.specialty || ''),
      tendency: String(row.tendency || ''),
      officialTitle: String(row.official_title || ''),
      userLabel: String(row.user_label || ''),
      simpleDefinition: String(row.simple_definition || ''),
      userPhrases: String(row.user_phrases || ''),
      colloquialNames: String(row.colloquial_names || ''),
      synonyms: String(row.synonyms || ''),
      searchKeywords: String(row.search_keywords || ''),
      descriptivePhrases: String(row.descriptive_phrases || ''),
      similarPhrases: String(row.similar_phrases || ''),
      commonTypos: String(row.common_typos || ''),
      sampleRealActivity: String(row.sample_real_activity || ''),
      sampleOutput: String(row.sample_output || ''),
      nearbySkills: String(row.nearby_skills || ''),
      searchAlternatives: String(row.search_alternatives || ''),
      detectionScenario: String(row.detection_scenario || ''),
      followUpQuestion: String(row.follow_up_question || ''),
      requiredPortfolio: String(row.required_portfolio || ''),
      relatedRoles: String(row.related_roles || ''),
      searchPriority: Number(row.search_priority || 100),
      searchTechNotes: String(row.search_tech_notes || ''),
      revisionNew: row.revision_new === null || row.revision_new === undefined ? null : Number(row.revision_new),
      revisionOld: row.revision_old === null || row.revision_old === undefined ? null : Number(row.revision_old),
      revisionTier: row.revision_tier === null || row.revision_tier === undefined ? null : Number(row.revision_tier),
      gradeAValue: row.grade_a_value === null || row.grade_a_value === undefined ? null : Number(row.grade_a_value),
      gradeBValue: row.grade_b_value === null || row.grade_b_value === undefined ? null : Number(row.grade_b_value),
      gradeCValue: row.grade_c_value === null || row.grade_c_value === undefined ? null : Number(row.grade_c_value),
      updatedAt: String(row.updated_at || ''),
    };
  }

  public listCatalog(filters?: { role?: string; q?: string }): SmartSkillCatalogEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM smart_skill_catalog ORDER BY row_index ASC, id ASC')
      .all() as Array<Record<string, unknown>>;
    let entries = rows.map((r) => this.mapCatalogRow(r));
    if (filters?.role && filters.role !== 'all') {
      const targetRole = normalizeRoleNameCanonical(filters.role);
      entries = entries.filter((e) => normalizeRoleNameCanonical(e.role) === targetRole);
    }
    if (filters?.q && filters.q.trim()) {
      const q = filters.q.trim().toLowerCase();
      entries = entries.filter((e) =>
        `${e.id} ${e.role} ${e.domain} ${e.specialty} ${e.tendency} ${e.officialTitle} ${e.userLabel} ${e.searchKeywords} ${e.synonyms} ${e.colloquialNames}`
          .toLowerCase()
          .includes(q)
      );
    }
    return entries;
  }

  public getCatalogEntry(id: string): SmartSkillCatalogEntry | null {
    const row = this.db
      .prepare('SELECT * FROM smart_skill_catalog WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapCatalogRow(row) : null;
  }

  public createCatalogEntry(input: Partial<SmartSkillCatalogEntry>): SmartSkillCatalogEntry {
    const role = normalizeRoleNameCanonical(String(input.role || ''));
    if (!role) throw new Error('ستون نقش الزامی است.');
    const maxRow = this.db
      .prepare('SELECT MAX(row_index) as mx FROM smart_skill_catalog')
      .get() as { mx?: number } | undefined;
    const nextRowIndex = Number(maxRow?.mx || 301) + 1;
    const id = (input.id && input.id.trim()) || `SK-${String(nextRowIndex).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const officialTitle = String(input.officialTitle || input.tendency || input.specialty || input.domain || id).trim();
    const userLabel = String(input.userLabel || officialTitle).trim();

    this.db
      .prepare(`
        INSERT INTO smart_skill_catalog (
          id, row_index, role, domain, specialty, tendency,
          official_title, user_label, simple_definition, user_phrases,
          colloquial_names, synonyms, search_keywords, descriptive_phrases,
          similar_phrases, common_typos, sample_real_activity, sample_output,
          nearby_skills, search_alternatives, detection_scenario, follow_up_question,
          required_portfolio, related_roles, search_priority, search_tech_notes,
          revision_new, revision_old, revision_tier,
          grade_a_value, grade_b_value, grade_c_value, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?
        )
      `)
      .run(
        id,
        nextRowIndex,
        role,
        String(input.domain || '').trim(),
        String(input.specialty || '').trim(),
        String(input.tendency || '').trim(),
        officialTitle,
        userLabel,
        String(input.simpleDefinition || '').trim(),
        String(input.userPhrases || '').trim(),
        String(input.colloquialNames || '').trim(),
        String(input.synonyms || '').trim(),
        String(input.searchKeywords || '').trim(),
        String(input.descriptivePhrases || '').trim(),
        String(input.similarPhrases || '').trim(),
        String(input.commonTypos || '').trim(),
        String(input.sampleRealActivity || '').trim(),
        String(input.sampleOutput || '').trim(),
        String(input.nearbySkills || '').trim(),
        String(input.searchAlternatives || '').trim(),
        String(input.detectionScenario || '').trim(),
        String(input.followUpQuestion || '').trim(),
        String(input.requiredPortfolio || '').trim(),
        String(input.relatedRoles || '').trim(),
        Number(input.searchPriority || 100),
        String(input.searchTechNotes || '').trim(),
        input.revisionNew ?? null,
        input.revisionOld ?? null,
        input.revisionTier ?? null,
        input.gradeAValue ?? null,
        input.gradeBValue ?? null,
        input.gradeCValue ?? null,
        now
      );

    return this.getCatalogEntry(id)!;
  }

  public updateCatalogEntry(
    id: string,
    patch: Partial<SmartSkillCatalogEntry>
  ): SmartSkillCatalogEntry | null {
    const existing = this.getCatalogEntry(id);
    if (!existing) return null;
    const merged: SmartSkillCatalogEntry = {
      ...existing,
      ...patch,
      id: existing.id,
      role: patch.role !== undefined ? normalizeRoleNameCanonical(patch.role) : existing.role,
      updatedAt: new Date().toISOString(),
    };

    this.db
      .prepare(`
        UPDATE smart_skill_catalog SET
          role = ?, domain = ?, specialty = ?, tendency = ?,
          official_title = ?, user_label = ?, simple_definition = ?, user_phrases = ?,
          colloquial_names = ?, synonyms = ?, search_keywords = ?, descriptive_phrases = ?,
          similar_phrases = ?, common_typos = ?, sample_real_activity = ?, sample_output = ?,
          nearby_skills = ?, search_alternatives = ?, detection_scenario = ?, follow_up_question = ?,
          required_portfolio = ?, related_roles = ?, search_priority = ?, search_tech_notes = ?,
          revision_new = ?, revision_old = ?, revision_tier = ?,
          grade_a_value = ?, grade_b_value = ?, grade_c_value = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        merged.role,
        merged.domain,
        merged.specialty,
        merged.tendency,
        merged.officialTitle,
        merged.userLabel,
        merged.simpleDefinition,
        merged.userPhrases,
        merged.colloquialNames,
        merged.synonyms,
        merged.searchKeywords,
        merged.descriptivePhrases,
        merged.similarPhrases,
        merged.commonTypos,
        merged.sampleRealActivity,
        merged.sampleOutput,
        merged.nearbySkills,
        merged.searchAlternatives,
        merged.detectionScenario,
        merged.followUpQuestion,
        merged.requiredPortfolio,
        merged.relatedRoles,
        Number(merged.searchPriority || 100),
        merged.searchTechNotes,
        merged.revisionNew ?? null,
        merged.revisionOld ?? null,
        merged.revisionTier ?? null,
        merged.gradeAValue ?? null,
        merged.gradeBValue ?? null,
        merged.gradeCValue ?? null,
        merged.updatedAt,
        id
      );

    return this.getCatalogEntry(id);
  }

  public deleteCatalogEntry(id: string): boolean {
    const res = this.db.prepare('DELETE FROM smart_skill_catalog WHERE id = ?').run(id);
    return Number(res.changes || 0) > 0;
  }

  public getPolicy(): SmartDossierPolicyConfig {
    const row = this.db
      .prepare('SELECT payload_json FROM smart_dossier_policy WHERE policy_key = ?')
      .get('main') as { payload_json?: string } | undefined;
    if (!row?.payload_json) return { ...DEFAULT_SMART_DOSSIER_POLICY };
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<SmartDossierPolicyConfig>;
      return {
        ...DEFAULT_SMART_DOSSIER_POLICY,
        ...parsed,
        baseWeights: {
          ...DEFAULT_SMART_DOSSIER_POLICY.baseWeights,
          ...(parsed.baseWeights || {}),
        },
        roleWeights: {
          ...DEFAULT_SMART_DOSSIER_POLICY.roleWeights,
          ...(parsed.roleWeights || {}),
        },
        levelThresholds: {
          ...DEFAULT_SMART_DOSSIER_POLICY.levelThresholds,
          ...(parsed.levelThresholds || {}),
        },
        aiMatching: {
          ...DEFAULT_SMART_DOSSIER_POLICY.aiMatching,
          ...(parsed.aiMatching || {}),
          searchWeights: {
            ...DEFAULT_SMART_DOSSIER_POLICY.aiMatching.searchWeights,
            ...(parsed.aiMatching?.searchWeights || {}),
          },
        },
        roleReportTemplates:
          Array.isArray(parsed.roleReportTemplates) && parsed.roleReportTemplates.length > 0
            ? parsed.roleReportTemplates
            : DEFAULT_SMART_DOSSIER_POLICY.roleReportTemplates,
        generalEvidenceRules:
          Array.isArray(parsed.generalEvidenceRules) && parsed.generalEvidenceRules.length > 0
            ? parsed.generalEvidenceRules
            : DEFAULT_SMART_DOSSIER_POLICY.generalEvidenceRules,
        skillWeightOverrides: Array.isArray(parsed.skillWeightOverrides)
          ? parsed.skillWeightOverrides
          : [],
        weightHistory: Array.isArray(parsed.weightHistory) ? parsed.weightHistory : [],
        clarificationPlaybook: parsed.clarificationPlaybook
          ? {
              ...DEFAULT_SMART_CLARIFICATION_PLAYBOOK,
              ...parsed.clarificationPlaybook,
              rules:
                Array.isArray(parsed.clarificationPlaybook.rules) &&
                parsed.clarificationPlaybook.rules.length > 0
                  ? parsed.clarificationPlaybook.rules
                  : DEFAULT_SMART_CLARIFICATION_PLAYBOOK.rules,
            }
          : DEFAULT_SMART_CLARIFICATION_PLAYBOOK,
      };
    } catch {
      return { ...DEFAULT_SMART_DOSSIER_POLICY };
    }
  }

  public savePolicy(
    patch: Partial<SmartDossierPolicyConfig>,
    updatedBy: string,
    changeReason?: string
  ): SmartDossierPolicyConfig {
    const current = this.getPolicy();
    const now = new Date().toISOString();
    const nextVersion = Number(current.version || 1) + 1;

    const nextBase = patch.baseWeights
      ? { ...current.baseWeights, ...patch.baseWeights }
      : current.baseWeights;
    if (!validateWeightsSum100(nextBase)) {
      throw new Error('جمع وزن‌های پایه سامانه باید دقیقاً برابر ۱۰۰ باشد.');
    }

    const nextRoleWeights = patch.roleWeights
      ? { ...current.roleWeights, ...patch.roleWeights }
      : current.roleWeights;
    for (const [roleName, w] of Object.entries(nextRoleWeights)) {
      if (!validateWeightsSum100(w)) {
        throw new Error(`جمع وزن‌های نقش «${roleName}» باید دقیقاً برابر ۱۰۰ باشد.`);
      }
    }

    const nextOverrides = patch.skillWeightOverrides ?? current.skillWeightOverrides;
    for (const ov of nextOverrides) {
      if (!validateWeightsSum100(ov.weights)) {
        throw new Error(`جمع وزن‌های مهارت «${ov.skillLabel || ov.skillId}» باید دقیقاً برابر ۱۰۰ باشد.`);
      }
    }

    const history: WeightChangeAuditEntry[] = [...(current.weightHistory || [])];
    if (JSON.stringify(current.baseWeights) !== JSON.stringify(nextBase)) {
      history.unshift({
        id: `wh-${Date.now()}-base`,
        version: nextVersion,
        scope: 'base',
        target: 'پایه سامانه',
        previousWeights: current.baseWeights,
        newWeights: nextBase,
        reason: (changeReason || '').trim() || 'ویرایش وزن پایه در تنظیمات اساسی',
        changedBy: updatedBy,
        changedAt: now,
      });
    }
    for (const [roleName, w] of Object.entries(nextRoleWeights)) {
      const prev = current.roleWeights[roleName];
      if (prev && JSON.stringify(prev) !== JSON.stringify(w)) {
        history.unshift({
          id: `wh-${Date.now()}-${roleName}`,
          version: nextVersion,
          scope: 'role',
          target: roleName,
          previousWeights: prev,
          newWeights: w,
          reason: (changeReason || '').trim() || `ویرایش وزن نقش ${roleName}`,
          changedBy: updatedBy,
          changedAt: now,
        });
      }
    }

    const saved: SmartDossierPolicyConfig = {
      ...current,
      ...patch,
      version: nextVersion,
      updatedAt: now,
      updatedBy,
      baseWeights: nextBase,
      roleWeights: nextRoleWeights,
      skillWeightOverrides: nextOverrides,
      weightHistory: history.slice(0, 100),
    };

    this.db
      .prepare(
        `INSERT INTO smart_dossier_policy (policy_key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run('main', JSON.stringify(saved), now);

    return saved;
  }

  public resetPolicy(updatedBy: string): SmartDossierPolicyConfig {
    const now = new Date().toISOString();
    const resetVal: SmartDossierPolicyConfig = {
      ...DEFAULT_SMART_DOSSIER_POLICY,
      updatedAt: now,
      updatedBy,
    };
    this.db
      .prepare(
        `INSERT INTO smart_dossier_policy (policy_key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run('main', JSON.stringify(resetVal), now);
    return resetVal;
  }

  private mapCaseRow(row: Record<string, unknown>): SmartSkillDossierCase {
    const parseJson = <T>(raw: unknown, fallback: T): T => {
      if (!raw || typeof raw !== 'string') return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    };
    return {
      id: String(row.id || ''),
      activityCardId: String(row.activity_card_id || ''),
      userId: String(row.user_id || ''),
      userPhone: String(row.user_phone || ''),
      userFullName: String(row.user_full_name || ''),
      skillId: String(row.skill_id || ''),
      role: String(row.role || ''),
      domain: String(row.domain || ''),
      specialty: String(row.specialty || ''),
      tendency: String(row.tendency || ''),
      userLabel: String(row.user_label || ''),
      aiConfidence: Number(row.ai_confidence || 0),
      aiEvidence: parseJson<string[]>(row.ai_evidence_json, []),
      userConfirmed: Number(row.user_confirmed || 0) === 1,
      userConfirmationNote: String(row.user_confirmation_note || ''),
      isPeriodicRenewal: Number(row.is_periodic_renewal || 0) === 1,
      skippedInitialVerification: Number(row.skipped_initial_verification || 0) === 1,
      initialVerificationStatus: (String(row.initial_verification_status || 'pending') as InitialVerificationStatus),
      missingDocumentsNote: String(row.missing_documents_note || ''),
      verifierName: String(row.verifier_name || ''),
      verifiedAt: row.verified_at ? String(row.verified_at) : null,
      indicatorScores: parseJson<SmartWeightedIndicatorScores | null>(row.indicator_scores_json, null),
      weightsUsed: parseJson(row.weights_used_json, null),
      finalScore: row.final_score === null || row.final_score === undefined ? null : Number(row.final_score),
      levelLabel: row.level_label ? String(row.level_label) : null,
      grade: (row.grade ? String(row.grade) : null) as 'A' | 'B' | 'C' | 'D' | null,
      evaluatorName: String(row.evaluator_name || ''),
      evaluatorNote: String(row.evaluator_note || ''),
      evaluatedAt: row.evaluated_at ? String(row.evaluated_at) : null,
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  public hasPriorApprovedSkill(userPhone: string, skillId: string): boolean {
    if (!userPhone || !skillId) return false;
    const row = this.db
      .prepare(
        `SELECT id FROM smart_skill_cases
         WHERE user_phone = ? AND skill_id = ? AND initial_verification_status = 'approved'
         LIMIT 1`
      )
      .get(userPhone, skillId);
    return Boolean(row);
  }

  public createCase(input: {
    activityCardId?: string;
    userId?: string;
    userPhone?: string;
    userFullName?: string;
    skillId: string;
    role: string;
    domain?: string;
    specialty?: string;
    tendency?: string;
    userLabel?: string;
    aiConfidence?: number;
    aiEvidence?: string[];
    userConfirmed?: boolean;
    userConfirmationNote?: string;
    isPeriodicRenewal?: boolean;
  }): SmartSkillDossierCase {
    const policy = this.getPolicy();
    const now = new Date().toISOString();
    const id = `CASE-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    const userPhone = String(input.userPhone || '').trim();
    const isRenewal = Boolean(input.isPeriodicRenewal);
    const canSkipInitial =
      isRenewal &&
      policy.skipInitialVerificationOnRenewal &&
      this.hasPriorApprovedSkill(userPhone, input.skillId);

    const initialStatus: InitialVerificationStatus = canSkipInitial ? 'approved' : 'pending';

    this.db
      .prepare(`
        INSERT INTO smart_skill_cases (
          id, activity_card_id, user_id, user_phone, user_full_name,
          skill_id, role, domain, specialty, tendency, user_label,
          ai_confidence, ai_evidence_json, user_confirmed, user_confirmation_note,
          is_periodic_renewal, skipped_initial_verification,
          initial_verification_status, missing_documents_note, verifier_name, verified_at,
          created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?, ?,
          ?, ?
        )
      `)
      .run(
        id,
        String(input.activityCardId || ''),
        String(input.userId || ''),
        userPhone,
        String(input.userFullName || ''),
        String(input.skillId || ''),
        normalizeRoleNameCanonical(input.role),
        String(input.domain || ''),
        String(input.specialty || ''),
        String(input.tendency || ''),
        String(input.userLabel || input.tendency || input.specialty || ''),
        Number(input.aiConfidence || 0),
        JSON.stringify(input.aiEvidence || []),
        input.userConfirmed ? 1 : 0,
        String(input.userConfirmationNote || ''),
        isRenewal ? 1 : 0,
        canSkipInitial ? 1 : 0,
        initialStatus,
        '',
        canSkipInitial ? 'سیستم (تمدید مهارت احرازشده)' : '',
        canSkipInitial ? now : null,
        now,
        now
      );

    return this.getCase(id)!;
  }

  public getCase(id: string): SmartSkillDossierCase | null {
    const row = this.db
      .prepare('SELECT * FROM smart_skill_cases WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapCaseRow(row) : null;
  }

  public listCases(filters?: {
    userPhone?: string;
    activityCardId?: string;
    status?: string;
    role?: string;
  }): SmartSkillDossierCase[] {
    const rows = this.db
      .prepare('SELECT * FROM smart_skill_cases ORDER BY updated_at DESC, created_at DESC')
      .all() as Array<Record<string, unknown>>;
    let items = rows.map((r) => this.mapCaseRow(r));
    if (filters?.userPhone) {
      items = items.filter((c) => c.userPhone === filters.userPhone);
    }
    if (filters?.activityCardId) {
      items = items.filter((c) => c.activityCardId === filters.activityCardId);
    }
    if (filters?.status && filters.status !== 'all') {
      items = items.filter((c) => c.initialVerificationStatus === filters.status);
    }
    if (filters?.role && filters.role !== 'all') {
      const r = normalizeRoleNameCanonical(filters.role);
      items = items.filter((c) => normalizeRoleNameCanonical(c.role) === r);
    }
    return items;
  }

  public updateInitialVerification(
    id: string,
    input: {
      status: InitialVerificationStatus;
      missingDocumentsNote?: string;
      verifierName: string;
      correctedSkillId?: string;
      correctionNote?: string;
      inputText?: string;
    }
  ): SmartSkillDossierCase | null {
    const existing = this.getCase(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    let skillId = existing.skillId;
    let role = existing.role;
    let domain = existing.domain;
    let specialty = existing.specialty;
    let tendency = existing.tendency;
    let userLabel = existing.userLabel;

    if (input.correctedSkillId && input.correctedSkillId !== existing.skillId) {
      const targetSkill = this.getCatalogEntry(input.correctedSkillId);
      if (targetSkill) {
        const oldPath = `${existing.role} > ${existing.domain} > ${existing.specialty} > ${existing.tendency}`;
        const newPath = `${targetSkill.role} > ${targetSkill.domain} > ${targetSkill.specialty} > ${targetSkill.tendency}`;
        this.recordAiFeedback({
          activityCardId: existing.activityCardId,
          caseId: existing.id,
          inputText: input.inputText || existing.userConfirmationNote || existing.userLabel,
          aiPredictedSkillId: existing.skillId,
          aiPredictedPath: oldPath,
          expertCorrectedSkillId: targetSkill.id,
          expertCorrectedPath: newPath,
          expertName: input.verifierName,
          note: input.correctionNote || 'اصلاح مسیر مهارت توسط کارشناس در مرحله احراز اولیه',
        });
        skillId = targetSkill.id;
        role = targetSkill.role;
        domain = targetSkill.domain;
        specialty = targetSkill.specialty;
        tendency = targetSkill.tendency;
        userLabel = targetSkill.userLabel;
      }
    }

    this.db
      .prepare(`
        UPDATE smart_skill_cases SET
          skill_id = ?, role = ?, domain = ?, specialty = ?, tendency = ?, user_label = ?,
          initial_verification_status = ?, missing_documents_note = ?,
          verifier_name = ?, verified_at = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        skillId,
        role,
        domain,
        specialty,
        tendency,
        userLabel,
        input.status,
        String(input.missingDocumentsNote || '').trim(),
        input.verifierName,
        now,
        now,
        id
      );

    return this.getCase(id);
  }

  public evaluateCase(
    id: string,
    input: {
      scores: SmartWeightedIndicatorScores;
      evaluatorName: string;
      evaluatorNote?: string;
    }
  ): SmartSkillDossierCase | null {
    const existing = this.getCase(id);
    if (!existing) return null;
    if (existing.initialVerificationStatus !== 'approved') {
      throw new Error('ارزیابی عملکرد فقط پس از تأیید مرحله احراز اولیه امکان‌پذیر است.');
    }

    const policy = this.getPolicy();
    const { weights, source } = resolveEffectiveWeights(policy, existing.role, existing.skillId);
    const result = calculateWeightedDossierScore(
      input.scores,
      weights,
      policy.levelThresholds,
      source
    );
    const now = new Date().toISOString();

    this.db
      .prepare(`
        UPDATE smart_skill_cases SET
          indicator_scores_json = ?,
          weights_used_json = ?,
          final_score = ?,
          level_label = ?,
          grade = ?,
          evaluator_name = ?,
          evaluator_note = ?,
          evaluated_at = ?,
          updated_at = ?
        WHERE id = ?
      `)
      .run(
        JSON.stringify(input.scores),
        JSON.stringify(result.weightsUsed),
        result.finalScore,
        result.levelLabel,
        result.grade,
        input.evaluatorName,
        String(input.evaluatorNote || '').trim(),
        now,
        now,
        id
      );

    return this.getCase(id);
  }

  public recordAiFeedback(input: {
    activityCardId?: string;
    caseId?: string;
    inputText: string;
    aiPredictedSkillId: string;
    aiPredictedPath: string;
    expertCorrectedSkillId: string;
    expertCorrectedPath: string;
    expertName: string;
    note?: string;
  }): AiClassificationFeedbackRecord {
    const id = `AIFB-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO ai_classification_feedback (
          id, activity_card_id, case_id, input_text,
          ai_predicted_skill_id, ai_predicted_path,
          expert_corrected_skill_id, expert_corrected_path,
          expert_name, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        String(input.activityCardId || ''),
        String(input.caseId || ''),
        String(input.inputText || ''),
        String(input.aiPredictedSkillId || ''),
        String(input.aiPredictedPath || ''),
        String(input.expertCorrectedSkillId || ''),
        String(input.expertCorrectedPath || ''),
        String(input.expertName || ''),
        String(input.note || ''),
        now
      );
    return {
      id,
      activityCardId: String(input.activityCardId || ''),
      caseId: String(input.caseId || ''),
      inputText: String(input.inputText || ''),
      aiPredictedSkillId: String(input.aiPredictedSkillId || ''),
      aiPredictedPath: String(input.aiPredictedPath || ''),
      expertCorrectedSkillId: String(input.expertCorrectedSkillId || ''),
      expertCorrectedPath: String(input.expertCorrectedPath || ''),
      expertName: String(input.expertName || ''),
      note: String(input.note || ''),
      createdAt: now,
    };
  }

  public listAiFeedback(): AiClassificationFeedbackRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM ai_classification_feedback ORDER BY created_at DESC LIMIT 200')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id || ''),
      activityCardId: String(r.activity_card_id || ''),
      caseId: String(r.case_id || ''),
      inputText: String(r.input_text || ''),
      aiPredictedSkillId: String(r.ai_predicted_skill_id || ''),
      aiPredictedPath: String(r.ai_predicted_path || ''),
      expertCorrectedSkillId: String(r.expert_corrected_skill_id || ''),
      expertCorrectedPath: String(r.expert_corrected_path || ''),
      expertName: String(r.expert_name || ''),
      note: String(r.note || ''),
      createdAt: String(r.created_at || ''),
    }));
  }
}

let singleton: SmartDossierRepository | null = null;
export function getSmartDossierRepository(): SmartDossierRepository {
  if (!singleton) {
    singleton = new SmartDossierRepository();
  }
  return singleton;
}
