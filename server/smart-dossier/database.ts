import crypto from 'node:crypto';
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
import {
  HUMAN_ONLY_DOSSIER_STATUSES,
  MANDATORY_CARD_FIELD_LABELS,
  type ActivityCardFieldKey,
  type AiClassificationFeedbackRecord,
  type AminVerifiedHistoryRecord,
  type DossierCaseStatus,
  type DossierNotificationKind,
  type DossierNotificationRecord,
  type DossierScoreBreakdown,
  type EvidenceRecord,
  type FieldAssessmentRecord,
  type FieldEvidenceStatus,
  type HumanReviewDecisionRecord,
  type HumanReviewFieldDecision,
  type InitialVerificationStatus,
  type OwnershipVerificationProviderType,
  type SmartDossierAuditLogEntry,
  type SmartDossierPolicyConfig,
  type SmartDossierPolicyVersionSnapshot,
  type SmartSkillCatalogEntry,
  type SmartSkillDossierCase,
  type SmartWeightedIndicatorScores,
  type SpecialistQueuePriority,
  type VerificationFieldDecision,
  type VerificationQueueItem,
  type WeightChangeAuditEntry,
} from '../../src/types/smart-dossier';
import {
  calculateAminVerifiedHistory,
  isOfficialFieldKey,
  resolveVerificationPointEvent,
  validateFinalApprovalReadiness,
} from './amin-and-points';

export interface StoredQaQuestionRecord {
  id: string;
  fieldKey: string;
  evidenceGap: string;
  expectedEvidenceType: string;
  itemType?: 'role' | 'skill' | 'general';
  itemName?: string;
  options: Array<{
    id: string;
    label: string;
    claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
  }>;
}

export interface StoredQaSession {
  sessionId: string;
  userPhone: string;
  caseId: string;
  activityCardId: string;
  questions: StoredQaQuestionRecord[];
  maxQuestions: number;
  createdAt: string;
  expiresAt: string;
}

export interface StoredOwnershipChallenge {
  id: string;
  userPhone: string;
  normalizedUrl: string;
  platform: string;
  providerType: OwnershipVerificationProviderType;
  code: string;
  status: 'issued' | 'verified' | 'pending' | 'pending_human_review' | 'failed' | 'prototype' | 'expired';
  observedEvidence: string;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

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

      CREATE TABLE IF NOT EXISTS smart_dossier_policy_versions (
        id TEXT PRIMARY KEY,
        version INTEGER NOT NULL,
        prompt_version INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL,
        change_reason TEXT NOT NULL DEFAULT '',
        changed_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sd_policy_ver ON smart_dossier_policy_versions (version DESC);

      CREATE TABLE IF NOT EXISTS smart_dossier_audit_log (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        actor_id TEXT NOT NULL DEFAULT '',
        actor_role TEXT NOT NULL DEFAULT 'system',
        case_id TEXT NOT NULL DEFAULT '',
        policy_version INTEGER NOT NULL DEFAULT 1,
        prompt_version INTEGER NOT NULL DEFAULT 1,
        summary TEXT NOT NULL DEFAULT '',
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sd_audit_case ON smart_dossier_audit_log (case_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sd_audit_time ON smart_dossier_audit_log (created_at DESC);

      CREATE TABLE IF NOT EXISTS smart_dossier_evidence (
        evidence_id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL DEFAULT '',
        activity_card_id TEXT NOT NULL DEFAULT '',
        field_key TEXT NOT NULL,
        claim TEXT NOT NULL,
        source_type TEXT NOT NULL,
        source_reference TEXT NOT NULL DEFAULT '',
        extracted_value TEXT NOT NULL DEFAULT '',
        reliability_score INTEGER NOT NULL DEFAULT 0,
        directness_score INTEGER NOT NULL DEFAULT 0,
        freshness_score INTEGER NOT NULL DEFAULT 0,
        relevance_score INTEGER NOT NULL DEFAULT 0,
        is_direct INTEGER NOT NULL DEFAULT 0,
        is_independent INTEGER NOT NULL DEFAULT 0,
        is_fresh INTEGER NOT NULL DEFAULT 1,
        related_targets_json TEXT NOT NULL DEFAULT '[]',
        contradiction_status TEXT NOT NULL DEFAULT 'none',
        privacy_status TEXT NOT NULL DEFAULT 'clean',
        requires_human_review INTEGER NOT NULL DEFAULT 1,
        extracted_by TEXT NOT NULL DEFAULT 'ai',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sd_evidence_case ON smart_dossier_evidence (case_id, field_key);

      CREATE TABLE IF NOT EXISTS smart_dossier_qa_sessions (
        session_id TEXT PRIMARY KEY,
        user_phone TEXT NOT NULL DEFAULT '',
        case_id TEXT NOT NULL DEFAULT '',
        activity_card_id TEXT NOT NULL DEFAULT '',
        questions_json TEXT NOT NULL DEFAULT '[]',
        answers_json TEXT NOT NULL DEFAULT '[]',
        max_questions INTEGER NOT NULL DEFAULT 4,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sd_qa_user ON smart_dossier_qa_sessions (user_phone, created_at DESC);

      CREATE TABLE IF NOT EXISTS smart_environment_challenges (
        id TEXT PRIMARY KEY,
        user_phone TEXT NOT NULL,
        normalized_url TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'other',
        provider_type TEXT NOT NULL,
        code TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'issued',
        observed_evidence TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL,
        verified_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sd_env_chal ON smart_environment_challenges (user_phone, normalized_url, code);

      CREATE TABLE IF NOT EXISTS smart_verification_queue_items (
        field_item_id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL,
        activity_card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        user_full_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT '',
        skill_id TEXT NOT NULL DEFAULT '',
        field_key TEXT NOT NULL,
        label TEXT NOT NULL,
        claim TEXT NOT NULL DEFAULT '',
        current_value TEXT NOT NULL DEFAULT '',
        previous_values_json TEXT NOT NULL DEFAULT '[]',
        evidence_ids_json TEXT NOT NULL DEFAULT '[]',
        attachment_refs_json TEXT NOT NULL DEFAULT '[]',
        source_type TEXT NOT NULL DEFAULT 'user_text',
        ai_confidence INTEGER NOT NULL DEFAULT 0,
        evidence_score INTEGER NOT NULL DEFAULT 0,
        contradictions_json TEXT NOT NULL DEFAULT '[]',
        required_documents_json TEXT NOT NULL DEFAULT '[]',
        queue_priority TEXT NOT NULL DEFAULT 'complete_no_conflict',
        status TEXT NOT NULL DEFAULT 'pending_human_review',
        specialist_type TEXT NOT NULL DEFAULT '',
        referral_reason TEXT NOT NULL DEFAULT '',
        reviewer_id TEXT NOT NULL DEFAULT '',
        reviewer_name TEXT NOT NULL DEFAULT '',
        reviewer_note TEXT NOT NULL DEFAULT '',
        reviewed_at TEXT,
        points_awarded INTEGER NOT NULL DEFAULT 0,
        action_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sd_queue_case ON smart_verification_queue_items (case_id, field_key);
      CREATE INDEX IF NOT EXISTS idx_sd_queue_status ON smart_verification_queue_items (status, queue_priority, updated_at DESC);

      CREATE TABLE IF NOT EXISTS smart_dossier_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        card_id TEXT NOT NULL DEFAULT '',
        case_id TEXT NOT NULL DEFAULT '',
        field_key TEXT NOT NULL DEFAULT '',
        event_kind TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'unread',
        action_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        read_at TEXT,
        dismissed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sd_notif_user ON smart_dossier_notifications (user_phone, created_at DESC);

      CREATE TABLE IF NOT EXISTS smart_dossier_field_points (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        case_id TEXT NOT NULL,
        field_key TEXT NOT NULL,
        user_phone TEXT NOT NULL,
        event_type TEXT NOT NULL,
        points INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    this.ensureCasesExtendedColumns();
  }

  private ensureCasesExtendedColumns(): void {
    const existingCols = new Set(
      (
        this.db.prepare('PRAGMA table_info(smart_skill_cases)').all() as Array<{
          name?: string;
        }>
      ).map((r) => String(r.name || ''))
    );
    const additions: Array<[string, string]> = [
      ['case_status', "TEXT NOT NULL DEFAULT 'ai_pre_reviewed'"],
      ['queue_priority', "TEXT NOT NULL DEFAULT 'complete_no_conflict'"],
      ['field_assessments_json', "TEXT NOT NULL DEFAULT '[]'"],
      ['score_breakdown_json', 'TEXT'],
      ['human_review_json', 'TEXT'],
      ['policy_version', 'INTEGER NOT NULL DEFAULT 1'],
      ['prompt_version', 'INTEGER NOT NULL DEFAULT 1'],
      ['anti_fraud_flags_json', "TEXT NOT NULL DEFAULT '[]'"],
      ['specialist_summary', "TEXT NOT NULL DEFAULT ''"],
      ['amin_history_json', 'TEXT'],
    ];
    for (const [col, def] of additions) {
      if (!existingCols.has(col)) {
        this.db.exec(`ALTER TABLE smart_skill_cases ADD COLUMN ${col} ${def}`);
      }
    }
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

    const prevPlaybook = current.clarificationPlaybook;
    const nextPlaybook = patch.clarificationPlaybook
      ? { ...prevPlaybook, ...patch.clarificationPlaybook }
      : prevPlaybook;
    const promptsChanged =
      prevPlaybook?.systemPromptPass1 !== nextPlaybook?.systemPromptPass1 ||
      prevPlaybook?.systemPromptPass2 !== nextPlaybook?.systemPromptPass2 ||
      prevPlaybook?.promptInitialAnalysis !== nextPlaybook?.promptInitialAnalysis ||
      prevPlaybook?.promptDocumentAnalysis !== nextPlaybook?.promptDocumentAnalysis ||
      prevPlaybook?.promptInteractiveQa !== nextPlaybook?.promptInteractiveQa ||
      prevPlaybook?.promptSpecialistSummary !== nextPlaybook?.promptSpecialistSummary ||
      prevPlaybook?.processPromptRules !== nextPlaybook?.processPromptRules;
    const nextPromptVersion = Number(current.promptVersion || 1) + (promptsChanged ? 1 : 0);

    const saved: SmartDossierPolicyConfig = {
      ...current,
      ...patch,
      version: nextVersion,
      promptVersion: nextPromptVersion,
      updatedAt: now,
      updatedBy,
      changeReason: (changeReason || '').trim() || 'ویرایش سیاست پرونده هوشمند',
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

    // Save immutable policy version snapshot for rollback
    this.db
      .prepare(
        `INSERT INTO smart_dossier_policy_versions (
          id, version, prompt_version, payload_json, change_reason, changed_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `pv_${nextVersion}_${Date.now()}`,
        nextVersion,
        nextPromptVersion,
        JSON.stringify(saved),
        saved.changeReason || '',
        updatedBy,
        now
      );

    this.appendAuditLog({
      eventType: 'policy_updated',
      actorId: updatedBy,
      actorRole: 'admin',
      caseId: '',
      policyVersion: nextVersion,
      promptVersion: nextPromptVersion,
      summary: `ذخیره نسخه ${nextVersion} سیاست پرونده هوشمند (پرامپت نسخه ${nextPromptVersion}): ${saved.changeReason}`,
      payload: { promptsChanged, changeReason: saved.changeReason },
    });

    return saved;
  }

  public listPolicyVersions(limit = 30): SmartDossierPolicyVersionSnapshot[] {
    const rows = this.db
      .prepare('SELECT * FROM smart_dossier_policy_versions ORDER BY version DESC, created_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id || ''),
      version: Number(r.version || 1),
      promptVersion: Number(r.prompt_version || 1),
      changeReason: String(r.change_reason || ''),
      changedBy: String(r.changed_by || ''),
      createdAt: String(r.created_at || ''),
      snapshot: JSON.parse(String(r.payload_json || '{}')) as SmartDossierPolicyConfig,
    }));
  }

  public rollbackPolicyToVersion(
    targetVersion: number,
    actor: string,
    reason?: string
  ): SmartDossierPolicyConfig {
    const row = this.db
      .prepare('SELECT * FROM smart_dossier_policy_versions WHERE version = ? ORDER BY created_at DESC LIMIT 1')
      .get(targetVersion) as Record<string, unknown> | undefined;
    if (!row?.payload_json) {
      throw new Error(`نسخه ${targetVersion} در تاریخچه سیاست‌ها یافت نشد.`);
    }
    const targetSnap = JSON.parse(String(row.payload_json)) as SmartDossierPolicyConfig;
    const current = this.getPolicy();
    const now = new Date().toISOString();
    const nextVersion = Number(current.version || 1) + 1;
    const restoredPromptVersion = Number(targetSnap.promptVersion || 1);

    const restored: SmartDossierPolicyConfig = {
      ...targetSnap,
      version: nextVersion,
      promptVersion: restoredPromptVersion,
      updatedAt: now,
      updatedBy: actor,
      changeReason: (reason || '').trim() || `بازگشت (Rollback) به نسخه ${targetVersion}`,
    };

    this.db
      .prepare(
        `INSERT INTO smart_dossier_policy (policy_key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run('main', JSON.stringify(restored), now);

    this.db
      .prepare(
        `INSERT INTO smart_dossier_policy_versions (
          id, version, prompt_version, payload_json, change_reason, changed_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `pv_${nextVersion}_${Date.now()}`,
        nextVersion,
        restoredPromptVersion,
        JSON.stringify(restored),
        restored.changeReason || '',
        actor,
        now
      );

    this.appendAuditLog({
      eventType: 'policy_rollback',
      actorId: actor,
      actorRole: 'admin',
      caseId: '',
      policyVersion: nextVersion,
      promptVersion: restoredPromptVersion,
      summary: `بازگشت سیاست به نسخه ${targetVersion} (ثبت‌شده به‌عنوان نسخه ${nextVersion})`,
      payload: { targetVersion, nextVersion, reason: restored.changeReason },
    });

    return restored;
  }

  public appendAuditLog(
    input: Omit<SmartDossierAuditLogEntry, 'id' | 'createdAt'>
  ): SmartDossierAuditLogEntry {
    const id = `aud_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO smart_dossier_audit_log (
          id, event_type, actor_id, actor_role, case_id,
          policy_version, prompt_version, summary, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.eventType,
        input.actorId,
        input.actorRole,
        input.caseId || '',
        Number(input.policyVersion || 1),
        Number(input.promptVersion || 1),
        input.summary,
        JSON.stringify(input.payload || {}),
        now
      );
    return { ...input, id, createdAt: now };
  }

  public listAuditLogs(filters?: { caseId?: string; limit?: number }): SmartDossierAuditLogEntry[] {
    const limit = Math.min(200, Math.max(1, Number(filters?.limit || 80)));
    const rows = filters?.caseId
      ? (this.db
          .prepare('SELECT * FROM smart_dossier_audit_log WHERE case_id = ? ORDER BY created_at DESC LIMIT ?')
          .all(filters.caseId, limit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM smart_dossier_audit_log ORDER BY created_at DESC LIMIT ?')
          .all(limit) as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: String(r.id || ''),
      eventType: String(r.event_type) as SmartDossierAuditLogEntry['eventType'],
      actorId: String(r.actor_id || ''),
      actorRole: String(r.actor_role || 'system') as SmartDossierAuditLogEntry['actorRole'],
      caseId: String(r.case_id || ''),
      policyVersion: Number(r.policy_version || 1),
      promptVersion: Number(r.prompt_version || 1),
      summary: String(r.summary || ''),
      payload: JSON.parse(String(r.payload_json || '{}')) as Record<string, unknown>,
      createdAt: String(r.created_at || ''),
    }));
  }

  public saveEvidenceRecords(
    caseId: string,
    activityCardId: string,
    records: EvidenceRecord[]
  ): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO smart_dossier_evidence (
        evidence_id, case_id, activity_card_id, field_key, claim, source_type,
        source_reference, extracted_value, reliability_score, directness_score,
        freshness_score, relevance_score, is_direct, is_independent, is_fresh,
        related_targets_json, contradiction_status, privacy_status,
        requires_human_review, extracted_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of records) {
      stmt.run(
        e.evidenceId,
        caseId,
        activityCardId,
        e.fieldKey,
        e.claim,
        e.sourceType,
        e.sourceReference,
        e.extractedValue,
        e.reliabilityScore,
        e.directnessScore,
        e.freshnessScore,
        e.relevanceScore,
        e.isDirect ? 1 : 0,
        e.isIndependent ? 1 : 0,
        e.isFresh ? 1 : 0,
        JSON.stringify(e.relatedTargets || []),
        e.contradictionStatus,
        e.privacyStatus,
        e.requiresHumanReview ? 1 : 0,
        e.extractedBy,
        e.createdAt
      );
    }
  }

  public listEvidenceForCase(caseId: string): EvidenceRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM smart_dossier_evidence WHERE case_id = ? ORDER BY created_at DESC')
      .all(caseId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      evidenceId: String(r.evidence_id),
      fieldKey: String(r.field_key) as EvidenceRecord['fieldKey'],
      claim: String(r.claim),
      sourceType: String(r.source_type) as EvidenceRecord['sourceType'],
      sourceReference: String(r.source_reference || ''),
      extractedValue: String(r.extracted_value || ''),
      reliabilityScore: Number(r.reliability_score || 0),
      directnessScore: Number(r.directness_score || 0),
      freshnessScore: Number(r.freshness_score || 0),
      relevanceScore: Number(r.relevance_score || 0),
      isDirect: Number(r.is_direct || 0) === 1,
      isIndependent: Number(r.is_independent || 0) === 1,
      isFresh: Number(r.is_fresh || 1) === 1,
      relatedTargets: JSON.parse(String(r.related_targets_json || '[]')) as string[],
      contradictionStatus: String(r.contradiction_status || 'none') as EvidenceRecord['contradictionStatus'],
      privacyStatus: String(r.privacy_status || 'clean') as EvidenceRecord['privacyStatus'],
      requiresHumanReview: Number(r.requires_human_review || 1) === 1,
      extractedBy: String(r.extracted_by || 'ai') as EvidenceRecord['extractedBy'],
      createdAt: String(r.created_at),
    }));
  }

  // Server-side QA Session Management (prevents forged Pass-2 answers or cross-case replay)
  public createQaSession(params: {
    userPhone: string;
    caseId?: string;
    activityCardId?: string;
    questions: StoredQaQuestionRecord[];
    maxQuestions?: number;
  }): StoredQaSession {
    const sessionId = `qas_${crypto.randomUUID().slice(0, 14)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
    const createdAt = now.toISOString();
    const maxQuestions = params.maxQuestions ?? 4;

    this.db
      .prepare(
        `INSERT INTO smart_dossier_qa_sessions (
          session_id, user_phone, case_id, activity_card_id,
          questions_json, answers_json, max_questions, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?)`
      )
      .run(
        sessionId,
        params.userPhone,
        params.caseId || '',
        params.activityCardId || '',
        JSON.stringify(params.questions),
        maxQuestions,
        createdAt,
        expiresAt
      );

    return {
      sessionId,
      userPhone: params.userPhone,
      caseId: params.caseId || '',
      activityCardId: params.activityCardId || '',
      questions: params.questions,
      maxQuestions,
      createdAt,
      expiresAt,
    };
  }

  public getQaSession(sessionId: string): StoredQaSession | null {
    const row = this.db
      .prepare('SELECT * FROM smart_dossier_qa_sessions WHERE session_id = ?')
      .get(sessionId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      sessionId: String(row.session_id),
      userPhone: String(row.user_phone || ''),
      caseId: String(row.case_id || ''),
      activityCardId: String(row.activity_card_id || ''),
      questions: JSON.parse(String(row.questions_json || '[]')) as StoredQaQuestionRecord[],
      maxQuestions: Number(row.max_questions || 4),
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
    };
  }

  public validateQaAnswers(
    sessionId: string,
    userPhone: string,
    answers: Array<{
      questionId: string;
      selectedOptionId?: string;
      selectedLabel?: string;
      itemName?: string;
      claimAction?: string;
    }>
  ): { ok: true; session: StoredQaSession } | { ok: false; error: string } {
    const session = this.getQaSession(sessionId);
    if (!session) {
      return { ok: false, error: 'نشست پرسش و پاسخ معتبر نیست یا منقضی شده است.' };
    }
    if (session.userPhone && userPhone && session.userPhone !== userPhone) {
      return { ok: false, error: 'این پرسش متعلق به پرونده کاربری شما نیست.' };
    }
    if (Date.now() > new Date(session.expiresAt).getTime()) {
      return { ok: false, error: 'مهلت پاسخ‌گویی به این پرسش‌ها به پایان رسیده است.' };
    }

    const catalog = this.listCatalog();
    const validRoleSet = new Set(catalog.map((c) => normalizeRoleNameCanonical(c.role)));
    const validSkillNameSet = new Set(
      catalog.flatMap((c) => [
        c.id.toLowerCase(),
        c.officialTitle.trim().toLowerCase(),
        c.userLabel.trim().toLowerCase(),
        c.tendency.trim().toLowerCase(),
        c.specialty.trim().toLowerCase(),
      ])
    );

    for (const ans of answers) {
      const q = session.questions.find((item) => item.id === ans.questionId);
      if (!q) {
        return { ok: false, error: `شناسه سؤال «${ans.questionId}» در این پرونده صادر نشده است.` };
      }

      if (q.options.length > 0 && (ans.selectedOptionId || ans.selectedLabel)) {
        const matchedOpt = q.options.find(
          (o) =>
            (ans.selectedOptionId && o.id === ans.selectedOptionId) ||
            (ans.selectedLabel && o.label.trim() === ans.selectedLabel.trim())
        );
        if (!matchedOpt) {
          return { ok: false, error: 'گزینه انتخاب‌شده متعلق به این سؤال نیست.' };
        }
        if (ans.claimAction && matchedOpt.claimAction && ans.claimAction !== matchedOpt.claimAction) {
          return { ok: false, error: 'عملیات ادعا (claimAction) با گزینه انتخاب‌شده تطابق ندارد.' };
        }
      }

      if (ans.itemName && ans.itemName.trim()) {
        const normRole = normalizeRoleNameCanonical(ans.itemName);
        const lower = ans.itemName.trim().toLowerCase();
        const inCatalog = validRoleSet.has(normRole) || validSkillNameSet.has(lower);
        if (!inCatalog) {
          return {
            ok: false,
            error: `عنوان «${ans.itemName}» در کاتالوگ رسمی ۳۰۱ نقش و مهارت وجود ندارد.`,
          };
        }
      }
    }

    const policy = this.getPolicy();
    this.db
      .prepare('UPDATE smart_dossier_qa_sessions SET answers_json = ? WHERE session_id = ?')
      .run(JSON.stringify(answers), sessionId);

    this.appendAuditLog({
      eventType: 'user_qa_answer',
      actorId: userPhone || 'user',
      actorRole: 'user',
      caseId: session.caseId,
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `ثبت ${answers.length} پاسخ کاربر در نشست پرسش و پاسخ ${sessionId}`,
      payload: { sessionId, answerCount: answers.length },
    });

    return { ok: true, session };
  }

  // Server-side Ownership Verification Challenges
  public issueOwnershipChallenge(params: {
    userPhone: string;
    normalizedUrl: string;
    platform: string;
    providerType: OwnershipVerificationProviderType;
  }): StoredOwnershipChallenge {
    const id = `och_${crypto.randomUUID().slice(0, 12)}`;
    const code = `ESH-${crypto.randomInt(100000, 999999)}`;
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    this.db
      .prepare(
        `INSERT INTO smart_environment_challenges (
          id, user_phone, normalized_url, platform, provider_type, code,
          status, observed_evidence, expires_at, consumed_at, created_at, verified_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'issued', '', ?, NULL, ?, NULL)`
      )
      .run(
        id,
        params.userPhone,
        params.normalizedUrl,
        params.platform,
        params.providerType,
        code,
        expiresAt,
        createdAt
      );

    const policy = this.getPolicy();
    this.appendAuditLog({
      eventType: 'ownership_challenge_issued',
      actorId: params.userPhone,
      actorRole: 'user',
      caseId: '',
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `صدور کد احراز مالکیت برای ${params.normalizedUrl} (${params.providerType})`,
      payload: { challengeId: id, url: params.normalizedUrl, providerType: params.providerType, expiresAt },
    });

    return {
      id,
      userPhone: params.userPhone,
      normalizedUrl: params.normalizedUrl,
      platform: params.platform,
      providerType: params.providerType,
      code,
      status: 'issued',
      observedEvidence: '',
      expiresAt,
      consumedAt: null,
      createdAt,
      verifiedAt: null,
    };
  }

  public findValidOwnershipChallenge(params: {
    userPhone: string;
    normalizedUrl: string;
    code: string;
  }): StoredOwnershipChallenge | null {
    const row = this.db
      .prepare(
        `SELECT * FROM smart_environment_challenges
         WHERE user_phone = ? AND normalized_url = ? AND code = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(params.userPhone, params.normalizedUrl, params.code) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      userPhone: String(row.user_phone),
      normalizedUrl: String(row.normalized_url),
      platform: String(row.platform),
      providerType: String(row.provider_type) as OwnershipVerificationProviderType,
      code: String(row.code),
      status: String(row.status) as StoredOwnershipChallenge['status'],
      observedEvidence: String(row.observed_evidence || ''),
      expiresAt: String(row.expires_at),
      consumedAt: row.consumed_at ? String(row.consumed_at) : null,
      createdAt: String(row.created_at),
      verifiedAt: row.verified_at ? String(row.verified_at) : null,
    };
  }

  public recordOwnershipChallengeResult(params: {
    challengeId: string;
    userPhone: string;
    status: StoredOwnershipChallenge['status'];
    observedEvidence: string;
    verified: boolean;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE smart_environment_challenges
         SET status = ?, observed_evidence = ?, consumed_at = CASE WHEN ? = 1 THEN ? ELSE consumed_at END,
             verified_at = CASE WHEN ? = 1 THEN ? ELSE verified_at END
         WHERE id = ?`
      )
      .run(
        params.status,
        params.observedEvidence,
        params.verified ? 1 : 0,
        now,
        params.verified ? 1 : 0,
        now,
        params.challengeId
      );

    const policy = this.getPolicy();
    this.appendAuditLog({
      eventType: 'ownership_verification_checked',
      actorId: params.userPhone,
      actorRole: 'user',
      caseId: '',
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `بررسی احراز مالکیت (${params.status}): ${params.observedEvidence.slice(0, 120)}`,
      payload: {
        challengeId: params.challengeId,
        verified: params.verified,
        status: params.status,
        observedEvidence: params.observedEvidence,
      },
    });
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
      caseStatus: (row.case_status ? String(row.case_status) : 'ai_pre_reviewed') as DossierCaseStatus,
      queuePriority: (row.queue_priority ? String(row.queue_priority) : 'complete_no_conflict') as SpecialistQueuePriority,
      fieldAssessments: parseJson<FieldAssessmentRecord[]>(row.field_assessments_json, []),
      scoreBreakdown: parseJson<DossierScoreBreakdown | null>(row.score_breakdown_json, null),
      humanReview: parseJson<HumanReviewDecisionRecord | null>(row.human_review_json, null),
      policyVersion: Number(row.policy_version || 1),
      promptVersion: Number(row.prompt_version || 1),
      antiFraudFlags: parseJson<string[]>(row.anti_fraud_flags_json, []),
      specialistSummary: String(row.specialist_summary || ''),
      aminHistory: parseJson<AminVerifiedHistoryRecord | null>(row.amin_history_json, null),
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
    caseStatus?: DossierCaseStatus;
    queuePriority?: SpecialistQueuePriority;
    fieldAssessments?: FieldAssessmentRecord[];
    evidenceRecords?: EvidenceRecord[];
    scoreBreakdown?: DossierScoreBreakdown | null;
    antiFraudFlags?: string[];
    specialistSummary?: string;
  }): SmartSkillDossierCase {
    const policy = this.getPolicy();
    const catalogEntry = this.getCatalogEntry(String(input.skillId || '').trim());
    if (!catalogEntry) {
      throw new Error(`شناسه مهارت «${input.skillId}» در کاتالوگ رسمی ۳۰۱ مهارت وجود ندارد.`);
    }
    if (input.caseStatus && HUMAN_ONLY_DOSSIER_STATUSES.has(input.caseStatus)) {
      throw new Error('وضعیت نهایی پرونده (تأیید، رد یا ارجاع تخصصی) فقط توسط کارشناس انسانی قابل ثبت است.');
    }

    // Deduplication: if a case already exists for this activityCardId, return it without duplicating
    const cleanCardId = String(input.activityCardId || '').trim();
    if (cleanCardId) {
      const existingRow = this.db
        .prepare('SELECT id FROM smart_skill_cases WHERE activity_card_id = ? LIMIT 1')
        .get(cleanCardId) as { id?: string } | undefined;
      if (existingRow?.id) {
        return this.getCase(existingRow.id)!;
      }
    }

    const now = new Date().toISOString();
    const id = `CASE-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    const userPhone = String(input.userPhone || '').trim();
    const isRenewal = Boolean(input.isPeriodicRenewal);
    const canSkipInitial =
      isRenewal &&
      policy.skipInitialVerificationOnRenewal &&
      this.hasPriorApprovedSkill(userPhone, catalogEntry.id);

    // AI NEVER approves a new case; only periodic renewal of a previously human-approved skill can skip initial verification
    const initialStatus: InitialVerificationStatus = canSkipInitial ? 'approved' : 'pending';
    const safeCaseStatus: DossierCaseStatus =
      input.caseStatus && !HUMAN_ONLY_DOSSIER_STATUSES.has(input.caseStatus)
        ? input.caseStatus
        : 'ready_for_human_review';

    // Cap AI confidence strictly below 90 when no independent evidence is present
    const hasIndepEvidence = (input.evidenceRecords || []).some(
      (e) => e.isIndependent && e.reliabilityScore >= 60
    );
    const safeAiConfidence = hasIndepEvidence
      ? Math.min(0.89, Math.max(0, Number(input.aiConfidence || 0)))
      : Math.min(0.85, Math.max(0, Number(input.aiConfidence || 0)));

    this.db
      .prepare(`
        INSERT INTO smart_skill_cases (
          id, activity_card_id, user_id, user_phone, user_full_name,
          skill_id, role, domain, specialty, tendency, user_label,
          ai_confidence, ai_evidence_json, user_confirmed, user_confirmation_note,
          is_periodic_renewal, skipped_initial_verification,
          initial_verification_status, missing_documents_note, verifier_name, verified_at,
          case_status, queue_priority, field_assessments_json, score_breakdown_json,
          policy_version, prompt_version, anti_fraud_flags_json, specialist_summary,
          created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?,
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
        catalogEntry.id,
        normalizeRoleNameCanonical(catalogEntry.role),
        String(input.domain || catalogEntry.domain || ''),
        String(input.specialty || catalogEntry.specialty || ''),
        String(input.tendency || catalogEntry.tendency || ''),
        String(input.userLabel || catalogEntry.userLabel || ''),
        safeAiConfidence,
        JSON.stringify(input.aiEvidence || []),
        input.userConfirmed ? 1 : 0,
        String(input.userConfirmationNote || ''),
        isRenewal ? 1 : 0,
        canSkipInitial ? 1 : 0,
        initialStatus,
        '',
        canSkipInitial ? 'سیستم (تمدید مهارت احرازشده)' : '',
        canSkipInitial ? now : null,
        safeCaseStatus,
        input.queuePriority || 'complete_no_conflict',
        JSON.stringify(input.fieldAssessments || []),
        input.scoreBreakdown ? JSON.stringify(input.scoreBreakdown) : null,
        policy.version,
        policy.promptVersion || 1,
        JSON.stringify(input.antiFraudFlags || []),
        String(input.specialistSummary || ''),
        now,
        now
      );

    if (input.evidenceRecords && input.evidenceRecords.length > 0) {
      this.saveEvidenceRecords(id, String(input.activityCardId || ''), input.evidenceRecords);
    }

    // Automatically generate per-field verification queue items for every applicable field
    if (input.fieldAssessments && input.fieldAssessments.length > 0) {
      const activityTitle =
        input.fieldAssessments.find((f) => f.fieldKey === 'title')?.value ||
        catalogEntry.userLabel ||
        'فعالیت ثبت‌شده';
      this.seedVerificationQueueItems({
        caseId: id,
        activityCardId: String(input.activityCardId || ''),
        userId: String(input.userId || ''),
        userPhone,
        userFullName: String(input.userFullName || ''),
        activityTitle,
        role: normalizeRoleNameCanonical(catalogEntry.role),
        skillId: catalogEntry.id,
        fieldAssessments: input.fieldAssessments,
        evidenceScore: input.scoreBreakdown?.evidenceScore ?? 0,
        queuePriority: input.queuePriority || 'complete_no_conflict',
      });
    }

    this.appendAuditLog({
      eventType: 'case_created',
      actorId: userPhone || input.userId || 'user',
      actorRole: 'user',
      caseId: id,
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `ثبت پرونده پیش‌بررسی هوشمند برای مهارت ${catalogEntry.id} (${catalogEntry.userLabel}) در وضعیت ${safeCaseStatus}`,
      payload: {
        skillId: catalogEntry.id,
        role: catalogEntry.role,
        caseStatus: safeCaseStatus,
        queuePriority: input.queuePriority || 'complete_no_conflict',
      },
    });

    return this.getCase(id)!;
  }

  public submitHumanReview(
    caseId: string,
    input: {
      reviewerId: string;
      reviewerName: string;
      decision: HumanReviewDecisionRecord['decision'];
      reviewedFields?: HumanReviewFieldDecision[];
      reviewerNote: string;
      scores?: SmartWeightedIndicatorScores;
      correctedSkillId?: string;
    }
  ): SmartSkillDossierCase | null {
    const existing = this.getCase(caseId);
    if (!existing) return null;
    const policy = this.getPolicy();
    const now = new Date().toISOString();

    // Validate official fieldKeys on all reviewedFields
    for (const fd of input.reviewedFields || []) {
      if (!isOfficialFieldKey(fd.fieldKey)) {
        throw new Error(`شناسه فیلد «${fd.fieldKey}» در فهرست رسمی فیلدهای کارت فعالیت معتبر نیست.`);
      }
    }

    // Strict Final Approval Guard: cannot approve with empty/incomplete reviewedFields or missing 4-criteria scores
    if (input.decision === 'approved') {
      const readiness = validateFinalApprovalReadiness({
        existingFields: existing.fieldAssessments || [],
        reviewedFields: input.reviewedFields || [],
        scores: input.scores,
      });
      if (!readiness.ok) {
        throw new Error(readiness.error);
      }
    }

    const updatedFields: FieldAssessmentRecord[] = [...(existing.fieldAssessments || [])];
    for (const fd of input.reviewedFields || []) {
      const idx = updatedFields.findIndex((f) => f.fieldKey === fd.fieldKey);
      const nextStatus: FieldAssessmentRecord['status'] =
        fd.decision === 'verified'
          ? 'verified_by_human'
          : fd.decision === 'rejected'
          ? 'rejected_by_human'
          : fd.decision === 'needs_document'
          ? 'needs_document'
          : fd.decision === 'needs_revision'
          ? 'needs_revision'
          : 'conflicting';
      if (idx >= 0) {
        updatedFields[idx] = {
          ...updatedFields[idx],
          status: nextStatus,
          origin: 'human',
          humanDecision: fd.decision,
          reviewerId: input.reviewerId,
          reviewerName: input.reviewerName,
          reviewerNote: fd.note || '',
          reviewedAt: now,
          humanNote: fd.note || '',
        };
      } else {
        updatedFields.push({
          fieldKey: fd.fieldKey,
          label: MANDATORY_CARD_FIELD_LABELS[fd.fieldKey],
          value: '',
          status: nextStatus,
          origin: 'human',
          evidenceIds: [],
          confidencePercent: nextStatus === 'verified_by_human' ? 100 : 0,
          humanDecision: fd.decision,
          reviewerId: input.reviewerId,
          reviewerName: input.reviewerName,
          reviewerNote: fd.note || '',
          reviewedAt: now,
          humanNote: fd.note || '',
        });
      }
    }

    const mappedInitialStatus: InitialVerificationStatus =
      input.decision === 'approved' || input.decision === 'approved_with_conditions'
        ? 'approved'
        : input.decision === 'rejected'
        ? 'rejected'
        : input.decision === 'referred_for_specialist_review'
        ? 'referred'
        : 'needs_revision';

    let finalScore = existing.finalScore;
    let levelLabel = existing.levelLabel;
    let grade = existing.grade;
    let weightsUsed = existing.weightsUsed;
    let indicatorScores = existing.indicatorScores;

    if (input.scores) {
      const { weights, source } = resolveEffectiveWeights(policy, existing.role, existing.skillId);
      const evalRes = calculateWeightedDossierScore(
        input.scores,
        weights,
        policy.levelThresholds,
        source
      );
      finalScore = evalRes.finalScore;
      levelLabel = evalRes.levelLabel;
      grade = evalRes.grade;
      weightsUsed = evalRes.weightsUsed;
      indicatorScores = input.scores;
    }

    const nextScoreBreakdown: DossierScoreBreakdown = {
      aiConfidence: existing.scoreBreakdown?.aiConfidence ?? Math.round((existing.aiConfidence || 0) * 100),
      evidenceScore: existing.scoreBreakdown?.evidenceScore ?? 0,
      completenessScore: existing.scoreBreakdown?.completenessScore ?? 0,
      ownershipScore: existing.scoreBreakdown?.ownershipScore ?? 0,
      consistencyScore: existing.scoreBreakdown?.consistencyScore ?? 100,
      humanReviewScore: finalScore,
      finalScore,
    };

    const evidenceRefs = this.listEvidenceForCase(caseId).map((e) => e.evidenceId);
    const humanReview: HumanReviewDecisionRecord = {
      reviewerId: input.reviewerId,
      reviewerName: input.reviewerName,
      reviewedAt: now,
      decision: input.decision,
      reviewedFields: input.reviewedFields || [],
      reviewerNote: input.reviewerNote.trim(),
      evidenceReferences: evidenceRefs,
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      scoreSnapshot: nextScoreBreakdown,
    };

    const aminHistory = calculateAminVerifiedHistory({
      fieldAssessments: updatedFields,
      performanceScore: finalScore,
      policyVersion: policy.version,
    });

    this.db
      .prepare(`
        UPDATE smart_skill_cases SET
          case_status = ?,
          initial_verification_status = ?,
          verifier_name = ?,
          verified_at = ?,
          field_assessments_json = ?,
          score_breakdown_json = ?,
          human_review_json = ?,
          amin_history_json = ?,
          indicator_scores_json = ?,
          weights_used_json = ?,
          final_score = ?,
          level_label = ?,
          grade = ?,
          evaluator_name = ?,
          evaluator_note = ?,
          evaluated_at = CASE WHEN ? IS NOT NULL THEN ? ELSE evaluated_at END,
          updated_at = ?
        WHERE id = ?
      `)
      .run(
        input.decision,
        mappedInitialStatus,
        input.reviewerName,
        now,
        JSON.stringify(updatedFields),
        JSON.stringify(nextScoreBreakdown),
        JSON.stringify(humanReview),
        JSON.stringify(aminHistory),
        indicatorScores ? JSON.stringify(indicatorScores) : null,
        weightsUsed ? JSON.stringify(weightsUsed) : null,
        finalScore,
        levelLabel,
        grade,
        input.scores ? input.reviewerName : existing.evaluatorName,
        input.reviewerNote.trim(),
        input.scores ? now : null,
        now,
        now,
        caseId
      );

    // Emit user notifications for performance evaluation & Amin verified history
    if (existing.userPhone) {
      if (input.scores && finalScore !== null) {
        this.createDossierNotification({
          userId: existing.userId,
          userPhone: existing.userPhone,
          cardId: existing.activityCardId,
          caseId,
          fieldKey: 'skills',
          eventKind: 'performance_evaluated',
          title: 'ارزیابی عملکرد پرونده ثبت شد',
          message: `امتیاز ارزیابی چهارشاخصه شما برای «${existing.userLabel}»: ${finalScore} از ۱۰۰ (${levelLabel || ''}).`,
          actionUrl: '/points',
        });
      }
      if (aminHistory.verifiedMonths > 0 || input.decision === 'approved') {
        this.createDossierNotification({
          userId: existing.userId,
          userPhone: existing.userPhone,
          cardId: existing.activityCardId,
          caseId,
          fieldKey: 'experience_duration',
          eventKind: 'amin_history_calculated',
          title: 'سابقه امین محاسبه شد',
          message: aminHistory.summaryFa,
          actionUrl: '/points',
        });
      }
    }

    this.appendAuditLog({
      eventType: 'human_review_decision',
      actorId: input.reviewerId,
      actorRole: 'specialist',
      caseId,
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `تصمیم کارشناس «${input.reviewerName}» برای پرونده ${caseId}: ${input.decision}`,
      payload: {
        decision: input.decision,
        reviewedFieldsCount: (input.reviewedFields || []).length,
        finalScore,
        aminScore: aminHistory.aminScore,
        verifiedMonths: aminHistory.verifiedMonths,
        reviewerNote: input.reviewerNote.trim(),
      },
    });

    return this.getCase(caseId);
  }

  // ============================================================================
  // Per-Field Specialist Queue, User Actions, Notifications & Idempotent Points
  // ============================================================================

  private mapQueueRow(row: Record<string, unknown>): VerificationQueueItem {
    const parseArr = (raw: unknown): string[] => {
      if (typeof raw !== 'string') return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        return [];
      }
    };
    return {
      fieldItemId: String(row.field_item_id),
      caseId: String(row.case_id),
      activityCardId: String(row.activity_card_id || ''),
      userId: String(row.user_id || ''),
      userPhone: String(row.user_phone || ''),
      userFullName: String(row.user_full_name || ''),
      activityTitle: String(row.activity_title || ''),
      role: String(row.role || ''),
      skillId: String(row.skill_id || ''),
      fieldKey: String(row.field_key) as ActivityCardFieldKey,
      label: String(row.label || ''),
      claim: String(row.claim || ''),
      currentValue: String(row.current_value || ''),
      previousValues: parseArr(row.previous_values_json),
      evidenceIds: parseArr(row.evidence_ids_json),
      attachmentReferences: parseArr(row.attachment_refs_json),
      sourceType: String(row.source_type || 'user_text') as VerificationQueueItem['sourceType'],
      aiConfidence: Number(row.ai_confidence || 0),
      evidenceScore: Number(row.evidence_score || 0),
      contradictions: parseArr(row.contradictions_json),
      requiredDocuments: parseArr(row.required_documents_json),
      queuePriority: String(row.queue_priority || 'complete_no_conflict') as SpecialistQueuePriority,
      status: String(row.status || 'pending_human_review') as FieldEvidenceStatus,
      specialistType: String(row.specialist_type || ''),
      referralReason: String(row.referral_reason || ''),
      reviewerId: String(row.reviewer_id || ''),
      reviewerName: String(row.reviewer_name || ''),
      reviewerNote: String(row.reviewer_note || ''),
      reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
      pointsAwarded: Number(row.points_awarded || 0),
      actionUrl: String(row.action_url || ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public seedVerificationQueueItems(params: {
    caseId: string;
    activityCardId: string;
    userId: string;
    userPhone: string;
    userFullName: string;
    activityTitle: string;
    role: string;
    skillId: string;
    fieldAssessments: FieldAssessmentRecord[];
    evidenceScore: number;
    queuePriority: SpecialistQueuePriority;
  }): VerificationQueueItem[] {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO smart_verification_queue_items (
        field_item_id, case_id, activity_card_id, user_id, user_phone, user_full_name,
        activity_title, role, skill_id, field_key, label, claim, current_value,
        previous_values_json, evidence_ids_json, attachment_refs_json, source_type,
        ai_confidence, evidence_score, contradictions_json, required_documents_json,
        queue_priority, status, specialist_type, referral_reason,
        reviewer_id, reviewer_name, reviewer_note, reviewed_at, points_awarded, action_url,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        '[]', ?, '[]', ?,
        ?, ?, ?, ?,
        ?, ?, '', '',
        '', '', '', NULL, 0, ?,
        ?, ?
      )
    `);

    for (const f of params.fieldAssessments) {
      if (f.status === 'not_applicable') continue;
      const fieldItemId = `fq_${params.caseId}_${f.fieldKey}`;
      const queueStatus: FieldEvidenceStatus =
        f.status === 'needs_document' || f.status === 'conflicting'
          ? f.status
          : 'pending_human_review';
      const reqDocs =
        f.requiredDocuments && f.requiredDocuments.length > 0
          ? f.requiredDocuments
          : f.missingEvidenceNote
          ? [f.missingEvidenceNote]
          : [];
      const actionUrl =
        queueStatus === 'needs_document'
          ? `/workspace?card=${encodeURIComponent(params.activityCardId)}&field=${encodeURIComponent(f.fieldKey)}&action=upload_doc`
          : `/my-page?card=${encodeURIComponent(params.activityCardId)}&field=${encodeURIComponent(f.fieldKey)}`;
      stmt.run(
        fieldItemId,
        params.caseId,
        params.activityCardId,
        params.userId,
        params.userPhone,
        params.userFullName,
        params.activityTitle,
        params.role,
        params.skillId,
        f.fieldKey,
        f.label,
        `${f.label}: ${f.value}`,
        f.value,
        JSON.stringify(f.evidenceIds || []),
        f.origin === 'crawler' ? 'crawler' : f.origin === 'file' ? 'document' : 'user_text',
        f.confidencePercent,
        params.evidenceScore,
        JSON.stringify(f.contradictionNote ? [f.contradictionNote] : []),
        JSON.stringify(reqDocs),
        params.queuePriority,
        queueStatus,
        actionUrl,
        now,
        now
      );
    }

    return this.listVerificationQueueItems({ caseId: params.caseId });
  }

  public listVerificationQueueItems(filters?: {
    caseId?: string;
    activityCardId?: string;
    status?: string;
    role?: string;
    skillId?: string;
    fieldKey?: string;
    queuePriority?: string;
    hasContradiction?: boolean;
    specialistType?: string;
    fromDate?: string;
    toDate?: string;
  }): VerificationQueueItem[] {
    const rows = this.db
      .prepare('SELECT * FROM smart_verification_queue_items ORDER BY updated_at DESC, created_at DESC')
      .all() as Array<Record<string, unknown>>;
    let items = rows.map((r) => this.mapQueueRow(r));
    if (filters?.caseId) items = items.filter((i) => i.caseId === filters.caseId);
    if (filters?.activityCardId) items = items.filter((i) => i.activityCardId === filters.activityCardId);
    if (filters?.status && filters.status !== 'all') items = items.filter((i) => i.status === filters.status);
    if (filters?.role && filters.role !== 'all') {
      const nr = normalizeRoleNameCanonical(filters.role);
      items = items.filter((i) => normalizeRoleNameCanonical(i.role) === nr);
    }
    if (filters?.skillId && filters.skillId !== 'all') items = items.filter((i) => i.skillId === filters.skillId);
    if (filters?.fieldKey && filters.fieldKey !== 'all') items = items.filter((i) => i.fieldKey === filters.fieldKey);
    if (filters?.queuePriority && filters.queuePriority !== 'all') {
      items = items.filter((i) => i.queuePriority === filters.queuePriority);
    }
    if (filters?.hasContradiction) {
      items = items.filter((i) => i.contradictions.length > 0 || i.status === 'conflicting');
    }
    if (filters?.specialistType && filters.specialistType !== 'all') {
      items = items.filter((i) => i.specialistType === filters.specialistType);
    }
    if (filters?.fromDate) {
      const fromMs = Date.parse(filters.fromDate);
      if (Number.isFinite(fromMs)) items = items.filter((i) => Date.parse(i.createdAt) >= fromMs);
    }
    if (filters?.toDate) {
      const toMs = Date.parse(filters.toDate);
      if (Number.isFinite(toMs)) items = items.filter((i) => Date.parse(i.createdAt) <= toMs);
    }
    return items;
  }

  public getVerificationQueueItem(fieldItemId: string): VerificationQueueItem | null {
    const row = this.db
      .prepare('SELECT * FROM smart_verification_queue_items WHERE field_item_id = ?')
      .get(fieldItemId) as Record<string, unknown> | undefined;
    return row ? this.mapQueueRow(row) : null;
  }

  public awardFieldVerificationPointsIdempotent(params: {
    caseId: string;
    fieldKey: ActivityCardFieldKey;
    userPhone: string;
  }): { awarded: boolean; points: number; eventType: string; idempotencyKey: string } {
    const idempotencyKey = `VerificationItemApproved::${params.caseId}::${params.fieldKey}`;
    const existing = this.db
      .prepare('SELECT points, event_type FROM smart_dossier_field_points WHERE idempotency_key = ?')
      .get(idempotencyKey) as { points?: number; event_type?: string } | undefined;
    if (existing) {
      return {
        awarded: false,
        points: Number(existing.points || 0),
        eventType: String(existing.event_type || 'VerificationItemApproved'),
        idempotencyKey,
      };
    }

    const rule = resolveVerificationPointEvent(params.fieldKey);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO smart_dossier_field_points (
          id, idempotency_key, case_id, field_key, user_phone, event_type, points, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `fp_${crypto.randomUUID().slice(0, 12)}`,
        idempotencyKey,
        params.caseId,
        params.fieldKey,
        params.userPhone,
        rule.eventType,
        rule.points,
        now
      );

    return { awarded: true, points: rule.points, eventType: rule.eventType, idempotencyKey };
  }

  public listFieldPointGrantsForUser(userPhone: string): Array<{
    idempotencyKey: string;
    caseId: string;
    fieldKey: string;
    eventType: string;
    points: number;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare('SELECT * FROM smart_dossier_field_points WHERE user_phone = ? ORDER BY created_at DESC')
      .all(userPhone) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      idempotencyKey: String(r.idempotency_key),
      caseId: String(r.case_id),
      fieldKey: String(r.field_key),
      eventType: String(r.event_type),
      points: Number(r.points || 0),
      createdAt: String(r.created_at),
    }));
  }

  public reviewFieldItem(
    fieldItemId: string,
    input: {
      reviewerId: string;
      reviewerName: string;
      decision: VerificationFieldDecision;
      reviewerNote?: string;
      requiredDocuments?: string[];
      specialistType?: string;
      referralReason?: string;
    }
  ): { item: VerificationQueueItem; case: SmartSkillDossierCase; pointsAwardedNow: number } {
    const item = this.getVerificationQueueItem(fieldItemId);
    if (!item) throw new Error('آیتم صف احراز مورد نظر یافت نشد.');
    const parentCase = this.getCase(item.caseId);
    if (!parentCase) throw new Error('پرونده مرتبط با این آیتم یافت نشد.');

    if (input.decision === 'rejected' && !(input.reviewerNote || '').trim()) {
      throw new Error('برای رد کردن یک مؤلفه، ثبت دلیل رد توسط کارشناس الزامی است.');
    }

    const now = new Date().toISOString();
    const policy = this.getPolicy();
    const nextStatus: FieldEvidenceStatus =
      input.decision === 'verified'
        ? 'verified_by_human'
        : input.decision === 'rejected'
        ? 'rejected_by_human'
        : input.decision === 'needs_document'
        ? 'needs_document'
        : input.decision === 'needs_revision'
        ? 'needs_revision'
        : input.decision === 'referred_to_specialist'
        ? 'referred_to_specialist'
        : 'closed_by_user';

    let pointsAwardedNow = 0;
    let totalPointsForItem = item.pointsAwarded;
    if (input.decision === 'verified') {
      const grant = this.awardFieldVerificationPointsIdempotent({
        caseId: item.caseId,
        fieldKey: item.fieldKey,
        userPhone: item.userPhone,
      });
      if (grant.awarded) pointsAwardedNow = grant.points;
      totalPointsForItem = grant.points;
    }

    const nextReqDocs =
      input.requiredDocuments && input.requiredDocuments.length > 0
        ? input.requiredDocuments
        : item.requiredDocuments;

    const actionUrl =
      input.decision === 'needs_document'
        ? `/workspace?card=${encodeURIComponent(item.activityCardId)}&field=${encodeURIComponent(item.fieldKey)}&action=upload_doc`
        : input.decision === 'needs_revision'
        ? `/activity?editCard=${encodeURIComponent(item.activityCardId)}&field=${encodeURIComponent(item.fieldKey)}`
        : `/my-page?card=${encodeURIComponent(item.activityCardId)}&field=${encodeURIComponent(item.fieldKey)}`;

    this.db
      .prepare(`
        UPDATE smart_verification_queue_items SET
          status = ?,
          required_documents_json = ?,
          specialist_type = ?,
          referral_reason = ?,
          reviewer_id = ?,
          reviewer_name = ?,
          reviewer_note = ?,
          reviewed_at = ?,
          points_awarded = ?,
          action_url = ?,
          updated_at = ?
        WHERE field_item_id = ?
      `)
      .run(
        nextStatus,
        JSON.stringify(nextReqDocs),
        (input.specialistType || '').trim(),
        (input.referralReason || '').trim(),
        input.reviewerId,
        input.reviewerName,
        (input.reviewerNote || '').trim(),
        now,
        totalPointsForItem,
        actionUrl,
        now,
        fieldItemId
      );

    // Sync decision back into parent case fieldAssessments & recalculate caseStatus + Amin history
    const updatedFields = [...(parentCase.fieldAssessments || [])];
    const fIdx = updatedFields.findIndex((f) => f.fieldKey === item.fieldKey);
    const updatedFieldRec: FieldAssessmentRecord = {
      ...(fIdx >= 0
        ? updatedFields[fIdx]
        : {
            fieldKey: item.fieldKey,
            label: item.label,
            value: item.currentValue,
            evidenceIds: item.evidenceIds,
            confidencePercent: item.aiConfidence,
          }),
      status: nextStatus,
      origin: 'human',
      humanDecision: input.decision,
      reviewerId: input.reviewerId,
      reviewerName: input.reviewerName,
      reviewerNote: (input.reviewerNote || '').trim(),
      reviewedAt: now,
      pointsAwarded: totalPointsForItem,
      requiredDocuments: nextReqDocs,
      actionUrl,
    };
    if (fIdx >= 0) updatedFields[fIdx] = updatedFieldRec;
    else updatedFields.push(updatedFieldRec);

    const hasVerified = updatedFields.some((f) => f.status === 'verified_by_human');
    const hasNeedsDoc = updatedFields.some((f) => f.status === 'needs_document');
    const hasNeedsRev = updatedFields.some((f) => f.status === 'needs_revision');
    const hasReferred = updatedFields.some((f) => f.status === 'referred_to_specialist');
    const nextCaseStatus: DossierCaseStatus = hasNeedsDoc
      ? 'needs_user_documents'
      : hasNeedsRev
      ? 'needs_user_revision'
      : hasReferred
      ? 'referred_for_specialist_review'
      : hasVerified
      ? 'partially_approved'
      : 'in_human_review';

    const aminHistory = calculateAminVerifiedHistory({
      fieldAssessments: updatedFields,
      performanceScore: parentCase.finalScore,
      policyVersion: policy.version,
    });

    this.db
      .prepare(
        `UPDATE smart_skill_cases SET
          case_status = ?, field_assessments_json = ?, amin_history_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextCaseStatus,
        JSON.stringify(updatedFields),
        JSON.stringify(aminHistory),
        now,
        parentCase.id
      );

    // Create notification for user
    if (item.userPhone) {
      const notifMap: Record<
        VerificationFieldDecision,
        { kind: DossierNotificationKind; title: string; msg: string }
      > = {
        verified: {
          kind: 'item_verified',
          title: `مؤلفه «${item.label}» احراز شد`,
          msg: `کارشناس «${input.reviewerName}» مؤلفه «${item.label}» کارت فعالیت شما را تأیید کرد.${pointsAwardedNow > 0 ? ` (+${pointsAwardedNow} امتیاز احراز)` : ''}`,
        },
        needs_document: {
          kind: 'needs_document',
          title: `نیاز به بارگذاری مدرک برای «${item.label}»`,
          msg: `${(input.reviewerNote || '').trim() || 'لطفاً مدرک معتبر را برای بررسی مجدد بارگذاری کنید.'}${nextReqDocs.length > 0 ? ` مدارک لازم: ${nextReqDocs.join('، ')}` : ''}`,
        },
        needs_revision: {
          kind: 'needs_revision',
          title: `نیاز به اصلاح اطلاعات «${item.label}»`,
          msg: (input.reviewerNote || '').trim() || 'لطفاً اطلاعات این بخش را اصلاح و مجدداً ارسال کنید.',
        },
        rejected: {
          kind: 'item_rejected',
          title: `مؤلفه «${item.label}» رد شد`,
          msg: `دلیل کارشناس: ${(input.reviewerNote || '').trim()}`,
        },
        referred_to_specialist: {
          kind: 'referred_to_specialist',
          title: `پرونده «${item.label}» به کارشناس تخصصی ارجاع شد`,
          msg: `${input.specialistType ? `کارشناس مقصد: ${input.specialistType}. ` : ''}${(input.referralReason || input.reviewerNote || '').trim()}`,
        },
        closed_by_user: {
          kind: 'closed_by_user',
          title: `احراز «${item.label}» مختومه شد`,
          msg: 'این مؤلفه به درخواست کاربر مختومه شد و کارت همچنان منتشر باقی می‌ماند.',
        },
      };
      const n = notifMap[input.decision];
      this.createDossierNotification({
        userId: item.userId,
        userPhone: item.userPhone,
        cardId: item.activityCardId,
        caseId: item.caseId,
        fieldKey: item.fieldKey,
        eventKind: n.kind,
        title: n.title,
        message: n.msg,
        actionUrl,
      });

      if (pointsAwardedNow > 0) {
        this.createDossierNotification({
          userId: item.userId,
          userPhone: item.userPhone,
          cardId: item.activityCardId,
          caseId: item.caseId,
          fieldKey: item.fieldKey,
          eventKind: 'verification_points_awarded',
          title: `دریافت +${pointsAwardedNow} امتیاز احراز`,
          message: `بابت تأیید «${item.label}» توسط کارشناس، +${pointsAwardedNow} امتیاز احراز ثبت شد.`,
          actionUrl: '/points',
        });
      }
    }

    this.appendAuditLog({
      eventType: 'human_review_decision',
      actorId: input.reviewerId,
      actorRole: 'specialist',
      caseId: item.caseId,
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `تصمیم کارشناس برای فیلد «${item.label}» (${item.fieldKey}): ${input.decision}`,
      payload: {
        fieldItemId,
        fieldKey: item.fieldKey,
        decision: input.decision,
        pointsAwardedNow,
        specialistType: input.specialistType || '',
        reviewerNote: input.reviewerNote || '',
      },
    });

    return {
      item: this.getVerificationQueueItem(fieldItemId)!,
      case: this.getCase(parentCase.id)!,
      pointsAwardedNow,
    };
  }

  public submitFieldDocumentByUser(params: {
    caseId: string;
    fieldKey: ActivityCardFieldKey;
    userPhone: string;
    attachmentRef: string;
    note?: string;
  }): VerificationQueueItem {
    const fieldItemId = `fq_${params.caseId}_${params.fieldKey}`;
    const item = this.getVerificationQueueItem(fieldItemId);
    if (!item) throw new Error('آیتم احراز مورد نظر یافت نشد.');
    if (item.userPhone && params.userPhone && item.userPhone !== params.userPhone) {
      throw new Error('شما مجاز به ارسال مدرک برای پرونده کاربر دیگر نیستید.');
    }
    const now = new Date().toISOString();
    const nextAttachments = Array.from(
      new Set([...item.attachmentReferences, params.attachmentRef.trim()].filter(Boolean))
    );
    const evId = `ev_${crypto.randomUUID().slice(0, 12)}`;
    this.saveEvidenceRecords(item.caseId, item.activityCardId, [
      {
        evidenceId: evId,
        fieldKey: item.fieldKey,
        claim: `مدرک تکمیلی ارسال‌شده توسط کاربر برای «${item.label}»`,
        sourceType: 'document',
        sourceReference: params.attachmentRef.trim(),
        extractedValue: (params.note || params.attachmentRef).trim(),
        reliabilityScore: 72,
        directnessScore: 75,
        freshnessScore: 100,
        relevanceScore: 85,
        isDirect: true,
        isIndependent: true,
        isFresh: true,
        relatedTargets: [item.role, item.skillId],
        contradictionStatus: 'none',
        privacyStatus: 'clean',
        requiresHumanReview: true,
        extractedBy: 'user',
        createdAt: now,
      },
    ]);
    const nextEvidenceIds = [...item.evidenceIds, evId];

    this.db
      .prepare(
        `UPDATE smart_verification_queue_items
         SET attachment_refs_json = ?, evidence_ids_json = ?, status = 'pending_human_review', updated_at = ?
         WHERE field_item_id = ?`
      )
      .run(JSON.stringify(nextAttachments), JSON.stringify(nextEvidenceIds), now, fieldItemId);

    this.syncSingleFieldStatusToCase(item.caseId, item.fieldKey, 'pending_human_review');
    return this.getVerificationQueueItem(fieldItemId)!;
  }

  public submitFieldRevisionByUser(params: {
    caseId: string;
    fieldKey: ActivityCardFieldKey;
    userPhone: string;
    newValue: string;
    note?: string;
  }): VerificationQueueItem {
    const fieldItemId = `fq_${params.caseId}_${params.fieldKey}`;
    const item = this.getVerificationQueueItem(fieldItemId);
    if (!item) throw new Error('آیتم احراز مورد نظر یافت نشد.');
    if (item.userPhone && params.userPhone && item.userPhone !== params.userPhone) {
      throw new Error('شما مجاز به اصلاح پرونده کاربر دیگر نیستید.');
    }
    const now = new Date().toISOString();
    const prevVals = [...(item.previousValues || []), item.currentValue].filter(Boolean);
    this.db
      .prepare(
        `UPDATE smart_verification_queue_items
         SET previous_values_json = ?, current_value = ?, status = 'pending_human_review', updated_at = ?
         WHERE field_item_id = ?`
      )
      .run(JSON.stringify(prevVals), params.newValue.trim(), now, fieldItemId);

    this.syncSingleFieldStatusToCase(item.caseId, item.fieldKey, 'pending_human_review', params.newValue.trim());
    return this.getVerificationQueueItem(fieldItemId)!;
  }

  public closeFieldByUser(params: {
    caseId: string;
    fieldKey: ActivityCardFieldKey;
    userPhone: string;
    reason?: string;
  }): VerificationQueueItem {
    const fieldItemId = `fq_${params.caseId}_${params.fieldKey}`;
    const item = this.getVerificationQueueItem(fieldItemId);
    if (!item) throw new Error('آیتم احراز مورد نظر یافت نشد.');
    if (item.userPhone && params.userPhone && item.userPhone !== params.userPhone) {
      throw new Error('شما مجاز به مختومه‌کردن پرونده کاربر دیگر نیستید.');
    }
    const now = new Date().toISOString();
    const policy = this.getPolicy();
    this.db
      .prepare(
        `UPDATE smart_verification_queue_items
         SET status = 'closed_by_user', reviewer_note = ?, updated_at = ?
         WHERE field_item_id = ?`
      )
      .run((params.reason || 'مختومه به درخواست کاربر').trim(), now, fieldItemId);

    this.syncSingleFieldStatusToCase(item.caseId, item.fieldKey, 'closed_by_user');

    this.createDossierNotification({
      userId: item.userId,
      userPhone: item.userPhone,
      cardId: item.activityCardId,
      caseId: item.caseId,
      fieldKey: item.fieldKey,
      eventKind: 'closed_by_user',
      title: `احراز «${item.label}» مختومه شد`,
      message: 'این مؤلفه به درخواست شما مختومه شد. کارت فعالیت همچنان منتشر باقی می‌ماند و در آینده امکان بازگشایی مجدد وجود دارد.',
      actionUrl: `/my-page?card=${encodeURIComponent(item.activityCardId)}`,
    });

    this.appendAuditLog({
      eventType: 'case_created',
      actorId: params.userPhone,
      actorRole: 'user',
      caseId: item.caseId,
      policyVersion: policy.version,
      promptVersion: policy.promptVersion || 1,
      summary: `مختومه‌کردن احراز فیلد «${item.label}» به درخواست کاربر`,
      payload: { fieldItemId, fieldKey: item.fieldKey, reason: params.reason || '' },
    });

    return this.getVerificationQueueItem(fieldItemId)!;
  }

  public reopenFieldByUser(params: {
    caseId: string;
    fieldKey: ActivityCardFieldKey;
    userPhone: string;
  }): VerificationQueueItem {
    const fieldItemId = `fq_${params.caseId}_${params.fieldKey}`;
    const item = this.getVerificationQueueItem(fieldItemId);
    if (!item) throw new Error('آیتم احراز مورد نظر یافت نشد.');
    if (item.userPhone && params.userPhone && item.userPhone !== params.userPhone) {
      throw new Error('شما مجاز به بازگشایی پرونده کاربر دیگر نیستید.');
    }
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE smart_verification_queue_items
         SET status = 'pending_human_review', updated_at = ?
         WHERE field_item_id = ?`
      )
      .run(now, fieldItemId);

    this.syncSingleFieldStatusToCase(item.caseId, item.fieldKey, 'pending_human_review');
    return this.getVerificationQueueItem(fieldItemId)!;
  }

  private syncSingleFieldStatusToCase(
    caseId: string,
    fieldKey: ActivityCardFieldKey,
    status: FieldEvidenceStatus,
    newValue?: string
  ): void {
    const parent = this.getCase(caseId);
    if (!parent) return;
    const fields = [...(parent.fieldAssessments || [])];
    const idx = fields.findIndex((f) => f.fieldKey === fieldKey);
    if (idx >= 0) {
      fields[idx] = {
        ...fields[idx],
        status,
        ...(newValue !== undefined ? { value: newValue } : {}),
      };
    }
    this.db
      .prepare('UPDATE smart_skill_cases SET field_assessments_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(fields), new Date().toISOString(), caseId);
  }

  public createDossierNotification(input: {
    userId: string;
    userPhone: string;
    cardId: string;
    caseId: string;
    fieldKey: string;
    eventKind: DossierNotificationKind;
    title: string;
    message: string;
    actionUrl: string;
  }): DossierNotificationRecord {
    const id = `dnt_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO smart_dossier_notifications (
          id, user_id, user_phone, card_id, case_id, field_key,
          event_kind, title, message, status, action_url, created_at, read_at, dismissed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unread', ?, ?, NULL, NULL)`
      )
      .run(
        id,
        input.userId,
        input.userPhone,
        input.cardId,
        input.caseId,
        input.fieldKey,
        input.eventKind,
        input.title,
        input.message,
        input.actionUrl,
        now
      );
    return {
      ...input,
      id,
      status: 'unread',
      createdAt: now,
      readAt: null,
      dismissedAt: null,
    };
  }

  public listDossierNotifications(userPhone: string, limit = 60): DossierNotificationRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM smart_dossier_notifications
         WHERE user_phone = ? AND status != 'dismissed'
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(userPhone, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id || ''),
      userPhone: String(r.user_phone || ''),
      cardId: String(r.card_id || ''),
      caseId: String(r.case_id || ''),
      fieldKey: String(r.field_key || ''),
      eventKind: String(r.event_kind) as DossierNotificationKind,
      title: String(r.title),
      message: String(r.message),
      status: String(r.status) as DossierNotificationRecord['status'],
      actionUrl: String(r.action_url || ''),
      createdAt: String(r.created_at),
      readAt: r.read_at ? String(r.read_at) : null,
      dismissedAt: r.dismissed_at ? String(r.dismissed_at) : null,
    }));
  }

  public markDossierNotificationRead(id: string, userPhone: string): boolean {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `UPDATE smart_dossier_notifications SET status = 'read', read_at = ?
         WHERE id = ? AND user_phone = ?`
      )
      .run(now, id, userPhone);
    return Number(res.changes || 0) > 0;
  }

  public dismissDossierNotification(id: string, userPhone: string): boolean {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `UPDATE smart_dossier_notifications SET status = 'dismissed', dismissed_at = ?
         WHERE id = ? AND user_phone = ?`
      )
      .run(now, id, userPhone);
    return Number(res.changes || 0) > 0;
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

  public deleteCardDossierArtifacts(params: {
    activityCardId: string;
    userPhone: string;
    isAdmin?: boolean;
  }): {
    deletedCasesCount: number;
    deletedQueueItemsCount: number;
    revokedFieldPointsCount: number;
    revokedFieldPointsTotal: number;
    deletedNotificationsCount: number;
    caseIds: string[];
  } {
    const cleanCardId = String(params.activityCardId || '').trim();
    const cleanPhone = String(params.userPhone || '').trim();
    if (!cleanCardId) {
      return {
        deletedCasesCount: 0,
        deletedQueueItemsCount: 0,
        revokedFieldPointsCount: 0,
        revokedFieldPointsTotal: 0,
        deletedNotificationsCount: 0,
        caseIds: [],
      };
    }

    const matchingCases = this.db
      .prepare('SELECT id, user_phone FROM smart_skill_cases WHERE activity_card_id = ?')
      .all(cleanCardId) as Array<{ id: string; user_phone: string }>;

    if (!params.isAdmin) {
      const foreign = matchingCases.find(
        (c) => String(c.user_phone || '').trim() && String(c.user_phone || '').trim() !== cleanPhone
      );
      if (foreign) {
        throw new Error('شما مجوز حذف پرونده مربوط به کاربر دیگر را ندارید.');
      }
    }

    const caseIds = matchingCases.map((c) => String(c.id));
    let deletedQueueItemsCount = 0;
    let revokedFieldPointsCount = 0;
    let revokedFieldPointsTotal = 0;
    let deletedNotificationsCount = 0;

    for (const caseId of caseIds) {
      const qRes = this.db
        .prepare('DELETE FROM smart_verification_queue_items WHERE case_id = ?')
        .run(caseId);
      deletedQueueItemsCount += Number(qRes.changes || 0);

      const fpRows = this.db
        .prepare('SELECT points FROM smart_dossier_field_points WHERE case_id = ?')
        .all(caseId) as Array<{ points?: number }>;
      revokedFieldPointsCount += fpRows.length;
      revokedFieldPointsTotal += fpRows.reduce((sum, r) => sum + Number(r.points || 0), 0);
      this.db.prepare('DELETE FROM smart_dossier_field_points WHERE case_id = ?').run(caseId);

      this.db.prepare('DELETE FROM smart_dossier_evidence WHERE case_id = ?').run(caseId);

      const nRes = this.db
        .prepare('DELETE FROM smart_dossier_notifications WHERE case_id = ?')
        .run(caseId);
      deletedNotificationsCount += Number(nRes.changes || 0);

      this.db.prepare('DELETE FROM smart_skill_cases WHERE id = ?').run(caseId);

      const policy = this.getPolicy();
      this.appendAuditLog({
        eventType: 'card_deleted',
        actorId: cleanPhone || 'user',
        actorRole: params.isAdmin ? 'admin' : 'user',
        caseId,
        policyVersion: Number(policy.version || 1),
        promptVersion: Number(policy.promptVersion || 1),
        summary: `حذف کارت فعالیت (${cleanCardId}) و غیرفعال‌سازی ${revokedFieldPointsTotal} امتیاز احراز`,
        payload: {
          activityCardId: cleanCardId,
          revokedFieldPointsCount,
          revokedFieldPointsTotal,
        },
      });
    }

    // Also remove any stray notifications/queue items linked directly by card_id
    const strayQueue = this.db
      .prepare('DELETE FROM smart_verification_queue_items WHERE activity_card_id = ?')
      .run(cleanCardId);
    deletedQueueItemsCount += Number(strayQueue.changes || 0);

    const strayNotif = this.db
      .prepare('DELETE FROM smart_dossier_notifications WHERE card_id = ?')
      .run(cleanCardId);
    deletedNotificationsCount += Number(strayNotif.changes || 0);

    return {
      deletedCasesCount: caseIds.length,
      deletedQueueItemsCount,
      revokedFieldPointsCount,
      revokedFieldPointsTotal,
      deletedNotificationsCount,
      caseIds,
    };
  }
}

let singleton: SmartDossierRepository | null = null;
export function getSmartDossierRepository(): SmartDossierRepository {
  if (!singleton) {
    singleton = new SmartDossierRepository();
  }
  return singleton;
}
