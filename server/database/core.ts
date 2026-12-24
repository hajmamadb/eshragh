import crypto from 'crypto';
import { toEnglishDigits } from '../../src/lib/normalization';
import { normalizePhone } from '../../src/lib/validation';

export class AccountConflict extends Error {
  constructor() { super('شناسه یا شماره با حساب ثبت‌شده سازگار نیست.'); }
}

function canonicalScope(scope: string) {
  const match = /^(phone|foreign|id)_(.+)$/.exec(toEnglishDigits(scope.trim()));
  if (!match || !/^[+\d ()-]+$/.test(match[2])) return scope.trim();
  const digits = match[2].replace(/\D/g, '');
  return match[1] + '_' + (match[1] === 'phone' ? normalizePhone(digits) : digits);
}

function verifyStoredPassword(password: string, stored: string): boolean {
  const [algorithm, iterationsValue, saltHex, expectedHash] = stored.split('$');
  if (algorithm !== 'pbkdf2-sha256') {
    return crypto.timingSafeEqual(
      crypto.createHash('sha256').update(password).digest(),
      crypto.createHash('sha256').update(stored).digest()
    );
  }

  const iterations = Number(iterationsValue);
  if (
    !Number.isInteger(iterations) ||
    iterations < 100_000 ||
    iterations > 1_000_000 ||
    !/^(?:[0-9a-f]{2}){16}$/i.test(saltHex || '') ||
    !/^(?:[0-9a-f]{2}){32}$/i.test(expectedHash || '')
  ) {
    return false;
  }

  const actual = crypto.pbkdf2Sync(
    password,
    Buffer.from(saltHex, 'hex'),
    iterations,
    32,
    'sha256'
  );
  const expected = Buffer.from(expectedHash, 'hex');
  return crypto.timingSafeEqual(actual, expected);
}
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { databaseName, openDatabase } from './unified';
import { APP_PAGES_CATALOG, AppPageDefinition } from '../../src/lib/routes';
import {
  calculateSkillValidityFormula,
  computeTotalCriteriaScore,
  CURRENT_SKILL_EVALUATION_RUBRIC_VERSION,
  normalizeSkillCriteria,
  setSkillValidityFormulaConfig,
} from '../../src/lib/skill-evaluation';
import {
  INITIAL_GROUPS_REGISTRY,
  INITIAL_REFERENCE_CATALOGS,
} from './catalog-seed';
import type {
  DirectMessageAttachment,
  DirectMessageItem,
  DirectThread,
} from '../../src/types/direct';
import {
  DatabaseTableOverview,
  FeedbackAttachmentRecord,
  FeedbackCreatePayload,
  FeedbackElementRect,
  FeedbackReportDetail,
  FeedbackReportItem,
  FeedbackReportPriority,
  FeedbackReportStatus,
  FeedbackReportType,
  FeedbackStatusHistoryItem,
  FeedbackSummaryStats,
  FeedbackTriggerMethod,
  UnifiedDatabaseOverview,
} from '../../src/types/feedback';
import type {
  AminPaymentRecord,
  DistributorEnvType,
  DistributorEnvironmentEvaluationRecord,
  DistributorEvalConfig,
  DistributorEvaluationInput,
  EvaluationPolicyConfig,
  EvaluatorTierKey,
  ExpiryNotificationSettings,
  PeerReviewCommentItem,
  PeerReviewMetaAuditItem,
  PeerReviewSystemConfig,
  RenewalStatusChoice,
  RenewalSubmissionRecord,
  RoleManagementMatrixConfig,
  RoleMatrixKey,
  RolePermissionSet,
  UiContentConfig,
  UserEntityAssignmentRecord,
  UserEntityRole,
  UserPeerStandingSummary,
} from '../../src/types/evaluation-policy';
import {
  allocateMonthlyStandardHours,
  computeDistributorEnvironmentScore,
  computeRollingAverage,
  computeSkillGradeFromPolicy,
  computeStandardHours,
  DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
  DEFAULT_EVALUATION_POLICY_CONFIG,
} from '../../src/lib/evaluation-engines';

const VALID_TYPES = new Set<FeedbackReportType>(['bug_fix', 'feature_request']);
const VALID_STATUSES = new Set<FeedbackReportStatus>([
  'new',
  'in_review',
  'in_progress',
  'resolved',
  'rejected',
]);
const VALID_PRIORITIES = new Set<FeedbackReportPriority>([
  'low',
  'medium',
  'high',
  'critical',
]);
const VALID_TRIGGERS = new Set<FeedbackTriggerMethod>(['right_click', 'touch_hold_7s']);

const ALLOWED_IMAGE_MIMES = new Map<string, string>([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
]);

function safeParseRect(raw: unknown): FeedbackElementRect | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const obj = JSON.parse(raw) as Partial<FeedbackElementRect>;
    if (
      typeof obj.x === 'number' &&
      typeof obj.y === 'number' &&
      typeof obj.width === 'number' &&
      typeof obj.height === 'number'
    ) {
      return {
        x: Math.round(obj.x),
        y: Math.round(obj.y),
        width: Math.round(obj.width),
        height: Math.round(obj.height),
        clickX: Math.round(Number(obj.clickX ?? obj.x)),
        clickY: Math.round(Number(obj.clickY ?? obj.y)),
      };
    }
  } catch {
    // ignore malformed json
  }
  return null;
}

export interface AccountStateBundle {
  accountScopeKey: string;
  userId: string;
  phone: string;
  identifierValue: string;
  profile: Record<string, unknown> | null;
  activity: Record<string, unknown> | null;
  socialProfile: Record<string, unknown> | null;
  directMessages: Record<string, unknown> | null;
  exploreInteractions: Record<string, unknown> | null;
  diagnosisResult: Record<string, unknown> | null;
  roleSelection: Record<string, unknown> | null;
  followUpAnswers: Record<string, unknown> | null;
  activityDraft: Record<string, unknown> | null;
  updatedAt: string;
}

export interface AccountStatePatch {
  userId?: string;
  phone?: string;
  identifierValue?: string;
  passwordMock?: string;
  profile?: Record<string, unknown> | null;
  activity?: Record<string, unknown> | null;
  socialProfile?: Record<string, unknown> | null;
  directMessages?: Record<string, unknown> | null;
  exploreInteractions?: Record<string, unknown> | null;
  diagnosisResult?: Record<string, unknown> | null;
  roleSelection?: Record<string, unknown> | null;
  followUpAnswers?: Record<string, unknown> | null;
  activityDraft?: Record<string, unknown> | null;
  clearDomains?: string[];
}

export interface SystemAnnouncementAudienceCriteria {
  mode: 'all' | 'filtered';
  roles: string[];
  specialties: string[];
  skills: string[];
  tendencies: string[];
  provinces: string[];
}

export interface SystemAnnouncementAudienceOptions {
  totalUsers: number;
  roles: string[];
  specialties: string[];
  skills: string[];
  tendencies: string[];
  provinces: string[];
}

export interface SystemAnnouncementRecord {
  id: string;
  title: string;
  body: string;
  createdBy: string;
  createdAt: string;
  audienceMode: 'all' | 'filtered';
  recipientCount: number;
  sendViaBale: boolean;
}

export interface RoleDocumentFileRecord {
  id: string;
  ownerPhone: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  cardId: string;
  verdictId: string;
  createdAt: string;
}

export class RoleDocumentQuotaExceeded extends Error {
  constructor() {
    super('سهمیهٔ ذخیره‌سازی مستندات این حساب تکمیل شده است.');
  }
}

export class EshraghCoreDatabase {
  private readonly db: DatabaseSync;
  private readonly dataDir: string;
  private readonly uploadsDir: string;

  constructor(dbFilePath?: string) {
    this.dataDir = path.resolve(process.cwd(), 'data');
    this.uploadsDir = path.join(this.dataDir, 'uploads', 'feedback');
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    this.db = openDatabase(dbFilePath);
    this.initSchema();
    this.seedSystemAdminsFromEnvironment();
    this.installAccountHistory();
    this.ensureSkillEvaluationColumns();
    this.syncPagesRegistry();
    this.seedReferenceCatalogsIfEmpty();
    this.seedGroupsRegistryIfEmpty();
  }

  private installAccountHistory(): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS account_history (
          revision INTEGER PRIMARY KEY,
          account_scope_key TEXT NOT NULL,
          domain TEXT NOT NULL,
          value_json TEXT,
          recorded_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS account_versions ON account_history(account_scope_key, domain, revision);
      `);
      for (const column of ['user_id', 'phone', 'identifier_value']) {
        this.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS unique_account_${column}
          ON user_accounts_state(${column}) WHERE ${column} <> ''`);
      }
      for (const domain of ['profile', 'activity', 'social_profile', 'direct_messages',
        'explore_interactions', 'diagnosis_result', 'role_selection', 'follow_up_answers', 'activity_draft']) {
        const column = domain + '_json';
        this.db.exec(`
          CREATE TRIGGER IF NOT EXISTS record_${domain}_change
          BEFORE UPDATE OF ${column} ON user_accounts_state
          WHEN OLD.${column} IS NOT NULL AND OLD.${column} IS NOT NEW.${column}
          BEGIN
            INSERT INTO account_history(account_scope_key,domain,value_json,recorded_at)
            VALUES(OLD.account_scope_key,'${domain}',OLD.${column},OLD.updated_at);
          END;
        `);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private seedSystemAdminsFromEnvironment(): void {
    const phones = Array.from(
      new Set(
        String(process.env.SYSTEM_ADMIN_PHONES || '')
          .split(/[,\s;]+/)
          .map((phone) => normalizePhone(phone))
          .filter((phone) => /^09\d{9}$/.test(phone))
      )
    );
    if (phones.length === 0) return;

    const now = new Date().toISOString();
    const seedAdmin = this.db.prepare(
      `INSERT INTO system_admins (phone, role, source, created_at, updated_at)
       VALUES (?, 'root', 'environment-seed', ?, ?)
       ON CONFLICT(phone) DO UPDATE SET
         role = 'root',
         source = 'environment-seed',
         updated_at = excluded.updated_at`
    );
    for (const phone of phones) seedAdmin.run(phone, now, now);
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_pages_registry (
        page_key TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        route_path TEXT NOT NULL,
        title_fa TEXT NOT NULL,
        module_group TEXT NOT NULL,
        requires_auth INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY,
        tracking_code TEXT NOT NULL UNIQUE,
        report_type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new',
        priority TEXT NOT NULL DEFAULT 'medium',
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        target_code TEXT NOT NULL,
        page_key TEXT NOT NULL,
        page_title TEXT NOT NULL,
        page_url TEXT NOT NULL,
        module_name TEXT NOT NULL DEFAULT '',
        component_name TEXT NOT NULL DEFAULT '',
        section_name TEXT NOT NULL DEFAULT '',
        element_selector TEXT NOT NULL DEFAULT '',
        element_tag TEXT NOT NULL DEFAULT '',
        element_text TEXT NOT NULL DEFAULT '',
        element_rect_json TEXT,
        trigger_method TEXT NOT NULL DEFAULT 'right_click',
        viewport_width INTEGER NOT NULL DEFAULT 0,
        viewport_height INTEGER NOT NULL DEFAULT 0,
        user_agent TEXT NOT NULL DEFAULT '',
        reporter_user_id TEXT NOT NULL DEFAULT '',
        reporter_name TEXT NOT NULL DEFAULT '',
        reporter_phone TEXT NOT NULL DEFAULT '',
        reporter_role TEXT NOT NULL DEFAULT '',
        admin_note TEXT NOT NULL DEFAULT '',
        has_screenshot INTEGER NOT NULL DEFAULT 0,
        resolved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feedback_created_at
        ON feedback_reports (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feedback_type_status
        ON feedback_reports (report_type, status);
      CREATE INDEX IF NOT EXISTS idx_feedback_page_key
        ON feedback_reports (page_key);
      CREATE INDEX IF NOT EXISTS idx_feedback_target_code
        ON feedback_reports (target_code);

      CREATE TABLE IF NOT EXISTS feedback_attachments (
        id TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES feedback_reports(id) ON DELETE CASCADE,
        kind TEXT NOT NULL DEFAULT 'screenshot',
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        byte_size INTEGER NOT NULL DEFAULT 0,
        width INTEGER,
        height INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feedback_attachments_report
        ON feedback_attachments (report_id);

      CREATE TABLE IF NOT EXISTS feedback_status_history (
        id TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES feedback_reports(id) ON DELETE CASCADE,
        from_status TEXT,
        to_status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        changed_by TEXT NOT NULL DEFAULT 'system',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feedback_history_report
        ON feedback_status_history (report_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS users_registry (
        user_id TEXT PRIMARY KEY,
        phone TEXT UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT '',
        province TEXT NOT NULL DEFAULT '',
        shahkar_verified INTEGER NOT NULL DEFAULT 0,
        profile_json TEXT NOT NULL DEFAULT '{}',
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bale_chat_links (
        phone TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL UNIQUE,
        linked_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bale_pending_phone_shares (
        chat_id TEXT PRIMARY KEY,
        requested_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activities_registry (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        primary_role TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        cards_count INTEGER NOT NULL DEFAULT 0,
        activity_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activities_user_id
        ON activities_registry (user_id);

      CREATE TABLE IF NOT EXISTS system_audit_log (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        action TEXT NOT NULL,
        actor TEXT NOT NULL DEFAULT 'system',
        summary TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_created_at
        ON system_audit_log (created_at DESC);

      CREATE TABLE IF NOT EXISTS user_accounts_state (
        account_scope_key TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        identifier_value TEXT NOT NULL DEFAULT '',
        password_mock TEXT NOT NULL DEFAULT '',
        profile_json TEXT,
        activity_json TEXT,
        social_profile_json TEXT,
        direct_messages_json TEXT,
        explore_interactions_json TEXT,
        diagnosis_result_json TEXT,
        role_selection_json TEXT,
        follow_up_answers_json TEXT,
        activity_draft_json TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_user_accounts_phone
        ON user_accounts_state (phone);
      CREATE INDEX IF NOT EXISTS idx_user_accounts_identifier
        ON user_accounts_state (identifier_value);
      CREATE INDEX IF NOT EXISTS idx_user_accounts_user_id
        ON user_accounts_state (user_id);

      CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_expiry
        ON auth_sessions (expires_at);

      CREATE TABLE IF NOT EXISTS direct_conversations (
        id TEXT PRIMARY KEY,
        participant_one_phone TEXT NOT NULL,
        participant_two_phone TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL,
        UNIQUE (participant_one_phone, participant_two_phone)
      );
      CREATE INDEX IF NOT EXISTS idx_direct_conversations_participants
        ON direct_conversations (participant_one_phone, participant_two_phone, updated_at_ms DESC);

      CREATE TABLE IF NOT EXISTS direct_messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
        sender_phone TEXT NOT NULL,
        recipient_phone TEXT NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        attachment_json TEXT,
        created_at_ms INTEGER NOT NULL,
        read_at_ms INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_direct_messages_conversation
        ON direct_messages (conversation_id, created_at_ms);
      CREATE INDEX IF NOT EXISTS idx_direct_messages_unread
        ON direct_messages (recipient_phone, read_at_ms);
      CREATE INDEX IF NOT EXISTS idx_direct_messages_sender_created
        ON direct_messages (sender_phone, created_at_ms);

      CREATE TABLE IF NOT EXISTS direct_conversation_hides (
        phone TEXT NOT NULL,
        conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
        created_at_ms INTEGER NOT NULL,
        PRIMARY KEY (phone, conversation_id)
      );

      CREATE TABLE IF NOT EXISTS bale_notification_outbox (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        message_text TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT NOT NULL DEFAULT '',
        next_attempt_at_ms INTEGER NOT NULL,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bale_notification_outbox_pending
        ON bale_notification_outbox (status, next_attempt_at_ms, created_at_ms);

      CREATE TABLE IF NOT EXISTS role_document_files (
        id TEXT PRIMARY KEY,
        owner_phone TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        card_id TEXT NOT NULL,
        verdict_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_role_document_owner
        ON role_document_files (owner_phone, created_at);

      CREATE TABLE IF NOT EXISTS admin_reviews_store (
        item_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'pending',
        latest_note TEXT NOT NULL DEFAULT '',
        notes_history_json TEXT NOT NULL DEFAULT '[]',
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS skill_evaluations_store (
        item_id TEXT PRIMARY KEY,
        card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT 'pending',
        score_percent INTEGER,
        rubric_version INTEGER NOT NULL DEFAULT 1,
        criteria_scores_json TEXT NOT NULL DEFAULT '{}',
        evaluator_note TEXT NOT NULL DEFAULT '',
        evaluated_by TEXT NOT NULL DEFAULT 'ارزیاب سامانه',
        validity_days INTEGER NOT NULL DEFAULT 0,
        reminder_days_before INTEGER NOT NULL DEFAULT 7,
        valid_until TEXT NOT NULL DEFAULT '',
        reminder_at TEXT NOT NULL DEFAULT '',
        lifecycle_status TEXT NOT NULL DEFAULT 'pending',
        reminder_sent_at TEXT NOT NULL DEFAULT '',
        reminder_response TEXT NOT NULL DEFAULT '',
        renewal_count INTEGER NOT NULL DEFAULT 0,
        last_renewed_at TEXT NOT NULL DEFAULT '',
        continuation_note TEXT NOT NULL DEFAULT '',
        closed_at TEXT NOT NULL DEFAULT '',
        history_json TEXT NOT NULL DEFAULT '[]',
        evaluated_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_skill_evaluations_grade
        ON skill_evaluations_store (grade);
      CREATE INDEX IF NOT EXISTS idx_skill_evaluations_user
        ON skill_evaluations_store (user_id);

      CREATE TABLE IF NOT EXISTS activity_renewal_notifications (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT 'pending',
        notification_type TEXT NOT NULL,
        channels_json TEXT NOT NULL DEFAULT '[]',
        message_fa TEXT NOT NULL,
        validity_days INTEGER NOT NULL DEFAULT 0,
        remaining_days INTEGER NOT NULL DEFAULT 0,
        requires_action INTEGER NOT NULL DEFAULT 0,
        action_status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        responded_at TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_renewal_notif_item
        ON activity_renewal_notifications (item_id);
      CREATE INDEX IF NOT EXISTS idx_renewal_notif_phone
        ON activity_renewal_notifications (user_phone);
      CREATE INDEX IF NOT EXISTS idx_renewal_notif_user
        ON activity_renewal_notifications (user_id);
      CREATE INDEX IF NOT EXISTS idx_renewal_notif_created
        ON activity_renewal_notifications (created_at DESC);

      CREATE TABLE IF NOT EXISTS system_announcements (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        created_by TEXT NOT NULL DEFAULT 'مدیر سامانه',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_system_announcements_created
        ON system_announcements (created_at DESC);

      CREATE TABLE IF NOT EXISTS system_admins (
        phone TEXT PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('root', 'admin')),
        source TEXT NOT NULL DEFAULT 'manual',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_announcement_reads (
        announcement_id TEXT NOT NULL REFERENCES system_announcements(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        read_at TEXT NOT NULL,
        PRIMARY KEY (announcement_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS system_announcement_dismissals (
        announcement_id TEXT NOT NULL REFERENCES system_announcements(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        dismissed_at TEXT NOT NULL,
        PRIMARY KEY (announcement_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS system_announcement_targets (
        announcement_id TEXT PRIMARY KEY REFERENCES system_announcements(id) ON DELETE CASCADE,
        mode TEXT NOT NULL CHECK (mode IN ('all', 'filtered')),
        filters_json TEXT NOT NULL DEFAULT '{}',
        recipient_count INTEGER NOT NULL DEFAULT 0,
        send_via_bale INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS system_announcement_recipients (
        announcement_id TEXT NOT NULL REFERENCES system_announcements(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        PRIMARY KEY (announcement_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_system_announcement_recipients_user
        ON system_announcement_recipients (user_id, announcement_id);

      CREATE TABLE IF NOT EXISTS global_app_state (
        state_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reference_catalogs (
        catalog_key TEXT PRIMARY KEY,
        title_fa TEXT NOT NULL,
        items_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS groups_registry (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        handle TEXT NOT NULL,
        entity_kind TEXT NOT NULL DEFAULT 'group',
        type_label TEXT NOT NULL DEFAULT 'گروه کنشگری رسانه‌ای',
        initials TEXT NOT NULL DEFAULT 'گر',
        tagline TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        province TEXT NOT NULL DEFAULT 'سراسری',
        city TEXT NOT NULL DEFAULT 'سراسری',
        established_year TEXT NOT NULL DEFAULT '۱۴۰۴',
        verified INTEGER NOT NULL DEFAULT 0,
        focus_areas_json TEXT NOT NULL DEFAULT '[]',
        official_channels_json TEXT NOT NULL DEFAULT '[]',
        initiatives_json TEXT NOT NULL DEFAULT '[]',
        header_data_url TEXT,
        avatar_data_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS explore_peer_evaluations (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target_title TEXT NOT NULL,
        activity_item_id TEXT NOT NULL DEFAULT '',
        owner_username TEXT NOT NULL DEFAULT '',
        evaluator_scope_key TEXT NOT NULL,
        evaluator_user_id TEXT NOT NULL DEFAULT '',
        evaluator_name TEXT NOT NULL,
        evaluator_username TEXT NOT NULL DEFAULT '',
        quantity_score INTEGER NOT NULL,
        quality_score INTEGER NOT NULL,
        content_score INTEGER NOT NULL,
        environment_score INTEGER NOT NULL,
        total_score INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(target_type, target_id, evaluator_scope_key)
      );

      CREATE INDEX IF NOT EXISTS idx_explore_peer_evals_target
        ON explore_peer_evaluations(target_type, target_id);

      CREATE TABLE IF NOT EXISTS evaluation_policy_store (
        policy_key TEXT PRIMARY KEY,
        version INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL,
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS distributor_environment_evaluations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        user_full_name TEXT NOT NULL,
        user_national_code TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        activity_card_id TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        environment_id TEXT NOT NULL,
        environment_title TEXT NOT NULL,
        environment_url TEXT NOT NULL DEFAULT '',
        environment_type TEXT NOT NULL,
        is_primary INTEGER NOT NULL DEFAULT 1,
        platform_group_id TEXT NOT NULL DEFAULT '',
        platform_name TEXT NOT NULL DEFAULT '',
        topic_group_id TEXT NOT NULL DEFAULT '',
        topic_name TEXT NOT NULL DEFAULT '',
        evaluator_name TEXT NOT NULL,
        evaluated_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'latest',
        raw_weighted_score REAL NOT NULL DEFAULT 0,
        platform_bonus_percent REAL NOT NULL DEFAULT 0,
        topic_bonus_percent REAL NOT NULL DEFAULT 0,
        final_score INTEGER NOT NULL DEFAULT 0,
        level_key TEXT NOT NULL DEFAULT 'weak',
        level_label TEXT NOT NULL DEFAULT '',
        quality_grade TEXT NOT NULL DEFAULT 'D',
        qualitative_audience INTEGER NOT NULL DEFAULT 0,
        strengths_json TEXT NOT NULL DEFAULT '[]',
        weaknesses_json TEXT NOT NULL DEFAULT '[]',
        amin_report_count INTEGER NOT NULL DEFAULT 0,
        amin_days_awarded INTEGER NOT NULL DEFAULT 0,
        evaluator_note TEXT NOT NULL DEFAULT '',
        details_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_dist_eval_user_env_status
        ON distributor_environment_evaluations(user_id, environment_id, status);
      CREATE INDEX IF NOT EXISTS idx_dist_eval_status_date
        ON distributor_environment_evaluations(status, evaluated_at DESC);

      CREATE TABLE IF NOT EXISTS amin_records_ledger (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role_title TEXT NOT NULL DEFAULT '',
        period_label TEXT NOT NULL DEFAULT '',
        standard_hours INTEGER NOT NULL DEFAULT 0,
        amin_days INTEGER NOT NULL DEFAULT 0,
        sync_status TEXT NOT NULL DEFAULT 'pending',
        paid_amount_rials INTEGER NOT NULL DEFAULT 0,
        tracking_code TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_amin_ledger_user
        ON amin_records_ledger(user_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS expiry_reminder_dispatches (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        milestone_days INTEGER NOT NULL,
        cycle_key TEXT NOT NULL,
        channels_json TEXT NOT NULL DEFAULT '[]',
        delivery_results_json TEXT NOT NULL DEFAULT '{}',
        sent_at TEXT NOT NULL,
        UNIQUE(item_id, milestone_days, cycle_key)
      );

      CREATE TABLE IF NOT EXISTS renewal_submissions (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        actor_name TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        status_choice TEXT NOT NULL CHECK (status_choice IN ('completed', 'renew', 'unsure')),
        note TEXT NOT NULL DEFAULT '',
        evidence_links_json TEXT NOT NULL DEFAULT '[]',
        review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'approved', 'rejected')),
        admin_note TEXT NOT NULL DEFAULT '',
        new_validity_days INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        reviewed_at TEXT NOT NULL DEFAULT '',
        reviewed_by TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_renewal_submissions_status
        ON renewal_submissions(review_status, created_at DESC);

      CREATE TABLE IF NOT EXISTS explore_card_reviews (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target_title TEXT NOT NULL,
        activity_item_id TEXT NOT NULL DEFAULT '',
        owner_username TEXT NOT NULL DEFAULT '',
        evaluator_scope_key TEXT NOT NULL,
        evaluator_user_id TEXT NOT NULL DEFAULT '',
        evaluator_name TEXT NOT NULL,
        evaluator_username TEXT NOT NULL DEFAULT '',
        review_box TEXT NOT NULL DEFAULT 'public' CHECK (review_box IN ('evaluator', 'public')),
        evaluator_tier TEXT NOT NULL DEFAULT 'public' CHECK (evaluator_tier IN ('A', 'B', 'C', 'public')),
        weight REAL NOT NULL DEFAULT 1,
        role_tag TEXT NOT NULL DEFAULT '',
        quantity_score INTEGER NOT NULL DEFAULT 0,
        quality_score INTEGER NOT NULL DEFAULT 0,
        content_score INTEGER NOT NULL DEFAULT 0,
        environment_score INTEGER NOT NULL DEFAULT 0,
        total_score INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        vetoed INTEGER NOT NULL DEFAULT 0,
        vetoed_by TEXT NOT NULL DEFAULT '',
        vetoed_at TEXT NOT NULL DEFAULT '',
        veto_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_explore_card_reviews_target
        ON explore_card_reviews(target_type, target_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_explore_card_reviews_owner
        ON explore_card_reviews(owner_username, role_tag);

      CREATE TABLE IF NOT EXISTS explore_review_comments (
        id TEXT PRIMARY KEY,
        review_id TEXT NOT NULL,
        author_scope_key TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_tier TEXT NOT NULL DEFAULT 'public',
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_explore_review_comments_rev
        ON explore_review_comments(review_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS peer_evaluation_point_ledger (
        id TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        user_name TEXT NOT NULL DEFAULT '',
        reason_type TEXT NOT NULL,
        points_delta INTEGER NOT NULL,
        ref_id TEXT NOT NULL DEFAULT '',
        day_key TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_peer_point_ledger_user_day
        ON peer_evaluation_point_ledger(user_key, day_key);

      CREATE TABLE IF NOT EXISTS user_specialist_badges (
        user_key TEXT NOT NULL,
        role_tag TEXT NOT NULL,
        distinct_card_count INTEGER NOT NULL DEFAULT 0,
        granted_at TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (user_key, role_tag)
      );

      CREATE TABLE IF NOT EXISTS user_entity_roles (
        phone TEXT PRIMARY KEY,
        full_name TEXT NOT NULL DEFAULT '',
        entity_role TEXT NOT NULL CHECK (entity_role IN ('developer', 'general_manager', 'official_expert', 'activist')),
        note TEXT NOT NULL DEFAULT '',
        updated_by TEXT NOT NULL DEFAULT 'system',
        updated_at TEXT NOT NULL
      );

      INSERT OR IGNORE INTO user_entity_roles (phone, full_name, entity_role, note, updated_by, updated_at)
      VALUES
        ('09112713098', 'محمد بختیاری', 'developer', 'توسعه‌دهنده و مالک فنی سامانه', 'system', datetime('now')),
        ('09136548063', 'جواد رحیمی', 'general_manager', 'مدیر کل سامانه اشراق', 'system', datetime('now')),
        ('09191963692', 'مرتضی حاجیانی', 'general_manager', 'مدیر کل سامانه اشراق', 'system', datetime('now'));

      CREATE TABLE IF NOT EXISTS explore_review_meta_audits (
        id TEXT PRIMARY KEY,
        review_id TEXT NOT NULL,
        auditor_scope_key TEXT NOT NULL,
        auditor_name TEXT NOT NULL,
        auditor_entity_role TEXT NOT NULL,
        accuracy_score INTEGER NOT NULL DEFAULT 0,
        verdict TEXT NOT NULL CHECK (verdict IN ('endorsed', 'needs_revision', 'vetoed_from_avg', 'rejected')),
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_review_meta_audits_rev
        ON explore_review_meta_audits(review_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS short_links (
        code TEXT PRIMARY KEY,
        target_url TEXT NOT NULL,
        clicks INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_short_links_target
        ON short_links(target_url);

      INSERT OR IGNORE INTO explore_card_reviews (
        id, target_type, target_id, target_title, activity_item_id, owner_username,
        evaluator_scope_key, evaluator_user_id, evaluator_name, evaluator_username,
        review_box, evaluator_tier, weight, role_tag,
        quantity_score, quality_score, content_score, environment_score, total_score,
        note, vetoed, vetoed_by, vetoed_at, veto_reason, created_at, updated_at
      )
      SELECT
        id, target_type, target_id, target_title, activity_item_id, owner_username,
        evaluator_scope_key, evaluator_user_id, evaluator_name, evaluator_username,
        'public', 'public', 1, '',
        quantity_score, quality_score, content_score, environment_score, total_score,
        note, 0, '', '', '', created_at, updated_at
      FROM explore_peer_evaluations;
    `);
    this.db
      .prepare(
        `UPDATE activity_renewal_notifications
         SET action_status = 'pending'
         WHERE requires_action = 0 AND action_status = 'dismissed' AND responded_at = ''`
      )
      .run();
    try {
      this.db.exec(`ALTER TABLE explore_card_reviews ADD COLUMN veto_mode TEXT NOT NULL DEFAULT ''`);
    } catch {
      // column already exists
    }
    try {
      this.db.exec(`ALTER TABLE explore_card_reviews ADD COLUMN evaluator_entity_role TEXT NOT NULL DEFAULT 'activist'`);
    } catch {
      // column already exists
    }
  }

  private syncPagesRegistry(): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO app_pages_registry (page_key, code, route_path, title_fa, module_group, requires_auth, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(page_key) DO UPDATE SET
        code = excluded.code,
        route_path = excluded.route_path,
        title_fa = excluded.title_fa,
        module_group = excluded.module_group,
        requires_auth = excluded.requires_auth,
        updated_at = excluded.updated_at
    `);
    for (const p of APP_PAGES_CATALOG) {
      stmt.run(
        p.pageKey,
        p.code,
        p.routePath,
        p.titleFa,
        p.moduleGroup,
        p.requiresAuth ? 1 : 0,
        now
      );
    }
  }

  public listPagesRegistry(): AppPageDefinition[] {
    const rows = this.db
      .prepare('SELECT * FROM app_pages_registry ORDER BY module_group ASC, route_path ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      pageKey: String(r.page_key),
      code: String(r.code),
      routePath: String(r.route_path),
      titleFa: String(r.title_fa),
      moduleGroup: String(r.module_group) as AppPageDefinition['moduleGroup'],
      requiresAuth: Number(r.requires_auth) === 1,
    }));
  }

  public requestBalePhoneShare(chatId: string): void {
    this.db
      .prepare(
        `INSERT INTO bale_pending_phone_shares (chat_id, requested_at)
         VALUES (?, ?)
         ON CONFLICT(chat_id) DO UPDATE SET requested_at = excluded.requested_at`
      )
      .run(chatId, Date.now());
  }

  public linkBaleChat(phone: string, chatId: string): boolean {
    const pending = this.db
      .prepare('SELECT requested_at FROM bale_pending_phone_shares WHERE chat_id = ?')
      .get(chatId) as { requested_at: number } | undefined;

    if (!pending || Date.now() - pending.requested_at > 10 * 60 * 1000) {
      this.db.prepare('DELETE FROM bale_pending_phone_shares WHERE chat_id = ?').run(chatId);
      return this.getBaleChatId(phone) === chatId;
    }

    const previousChatId = this.getBaleChatId(normalizePhone(phone));
    if (previousChatId && previousChatId !== chatId) {
      this.db
        .prepare(
          "DELETE FROM bale_notification_outbox WHERE chat_id = ? AND status IN ('pending', 'processing')"
        )
        .run(previousChatId);
    }
    this.db
      .prepare(
        `INSERT INTO bale_chat_links (phone, chat_id, linked_at)
         VALUES (?, ?, ?)
         ON CONFLICT(phone) DO UPDATE SET
           chat_id = excluded.chat_id,
           linked_at = excluded.linked_at`
      )
      .run(phone, chatId, new Date().toISOString());
    this.db.prepare('DELETE FROM bale_pending_phone_shares WHERE chat_id = ?').run(chatId);
    return true;
  }

  public getBaleChatId(phone: string): string | null {
    const row = this.db
      .prepare('SELECT chat_id FROM bale_chat_links WHERE phone = ?')
      .get(phone) as { chat_id: string } | undefined;
    return row?.chat_id ?? null;
  }

  public listBaleChatIds(): string[] {
    const rows = this.db
      .prepare('SELECT chat_id FROM bale_chat_links ORDER BY linked_at')
      .all() as Array<{ chat_id: string }>;
    return rows.map((row) => row.chat_id);
  }

  public queueBaleNotification(id: string, chatId: string, message: string): boolean {
    const cleanId = String(id || '').trim();
    const cleanChatId = String(chatId || '').trim();
    const rawMessage = String(message || '').trim();
    if (!cleanId || !/^\d+$/.test(cleanChatId) || !rawMessage) return false;
    const characters = Array.from(rawMessage);
    const cleanMessage =
      characters.length > 4096
        ? `${characters.slice(0, 4095).join('')}…`
        : rawMessage;
    const now = Date.now();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO bale_notification_outbox
          (id, chat_id, message_text, status, next_attempt_at_ms, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 'pending', ?, ?, ?)`
      )
      .run(cleanId, cleanChatId, cleanMessage, now, now, now);
    return true;
  }

  public queueBaleNotificationForPhone(id: string, phone: string, message: string): boolean {
    const chatId = this.getBaleChatId(normalizePhone(phone));
    return chatId ? this.queueBaleNotification(id, chatId, message) : false;
  }

  public queueBaleBroadcast(id: string, message: string): number {
    const cleanId = String(id || '').trim();
    const cleanMessage = String(message || '').trim();
    if (!cleanId || !cleanMessage) return 0;
    let queued = 0;
    for (const chatId of this.listBaleChatIds()) {
      if (this.queueBaleNotification(`${cleanId}:${chatId}`, chatId, cleanMessage)) queued += 1;
    }
    return queued;
  }

  public claimBaleNotificationBatch(limit = 20): Array<{ id: string; chatId: string; message: string }> {
    const now = Date.now();
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const rows = this.db
        .prepare(
          `SELECT id, chat_id AS chatId, message_text AS message
           FROM bale_notification_outbox
           WHERE (status = 'pending' AND next_attempt_at_ms <= ?)
              OR (status = 'processing' AND updated_at_ms <= ?)
           ORDER BY created_at_ms
           LIMIT ?`
        )
        .all(now, now - 120_000, safeLimit) as Array<{
          id: string;
          chatId: string;
          message: string;
        }>;
      const update = this.db.prepare(
        `UPDATE bale_notification_outbox
         SET status = 'processing', updated_at_ms = ?
         WHERE id = ?`
      );
      for (const row of rows) update.run(now, row.id);
      this.db.exec('COMMIT');
      return rows;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  public markBaleNotificationSent(id: string): void {
    this.db
      .prepare(
        `UPDATE bale_notification_outbox
         SET status = 'sent', last_error = '', updated_at_ms = ?
         WHERE id = ? AND status = 'processing'`
      )
      .run(Date.now(), id);
    const renewalId = /^renewal:(.+)$/.exec(id)?.[1];
    if (!renewalId) return;
    const row = this.db
      .prepare('SELECT channels_json FROM activity_renewal_notifications WHERE id = ?')
      .get(renewalId) as { channels_json?: unknown } | undefined;
    const channels = this.safeJsonParse<Array<Record<string, unknown>>>(row?.channels_json);
    if (!channels) return;
    this.db
      .prepare('UPDATE activity_renewal_notifications SET channels_json = ? WHERE id = ?')
      .run(
        JSON.stringify(
          channels.map((channel) =>
            channel.channel === 'social_bot'
              ? { ...channel, status: 'delivered', sentAt: new Date().toISOString() }
              : channel
          )
        ),
        renewalId
      );
  }

  public markBaleNotificationFailed(id: string, errorMessage: string): void {
    const current = this.db
      .prepare('SELECT attempts FROM bale_notification_outbox WHERE id = ?')
      .get(id) as { attempts?: number } | undefined;
    if (!current) return;
    const attempts = Number(current.attempts || 0) + 1;
    const now = Date.now();
    const retryDelay = Math.min(30_000 * 2 ** (attempts - 1), 30 * 60_000);
    this.db
      .prepare(
        `UPDATE bale_notification_outbox
         SET status = ?, attempts = ?, last_error = ?, next_attempt_at_ms = ?, updated_at_ms = ?
         WHERE id = ?`
      )
      .run(
        attempts >= 5 ? 'failed' : 'pending',
        attempts,
        String(errorMessage || 'Bale notification failed').slice(0, 300),
        now + retryDelay,
        now,
        id
      );
  }

  public unlinkBaleChat(chatId: string): void {
    this.db.prepare('DELETE FROM bale_chat_links WHERE chat_id = ?').run(chatId);
    this.db.prepare('DELETE FROM bale_pending_phone_shares WHERE chat_id = ?').run(chatId);
    this.db
      .prepare(
        "DELETE FROM bale_notification_outbox WHERE chat_id = ? AND status IN ('pending', 'processing')"
      )
      .run(chatId);
  }

  public countDirectMessagesSince(phone: string, sinceMs: number): number {
    const row = this.db
      .prepare(
        'SELECT COUNT(*) AS count FROM direct_messages WHERE sender_phone = ? AND created_at_ms >= ?'
      )
      .get(normalizePhone(phone), Math.max(0, Math.floor(sinceMs))) as { count: number };
    return Number(row.count || 0);
  }

  private logAudit(
    entityType: string,
    entityId: string,
    action: string,
    actor: string,
    summary: string,
    metadata: Record<string, unknown> = {}
  ): void {
    this.db
      .prepare(
        `INSERT INTO system_audit_log (id, entity_type, entity_id, action, actor, summary, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `aud-${crypto.randomUUID().slice(0, 12)}`,
        entityType,
        entityId,
        action,
        actor.slice(0, 100),
        summary.slice(0, 300),
        JSON.stringify(metadata).slice(0, 4000),
        new Date().toISOString()
      );
  }

  private rowToFeedbackItem(row: Record<string, unknown>): FeedbackReportItem {
    const id = String(row.id);
    const hasScreenshot = Number(row.has_screenshot) === 1;
    const reportType = VALID_TYPES.has(String(row.report_type) as FeedbackReportType)
      ? (String(row.report_type) as FeedbackReportType)
      : 'bug_fix';
    const status = VALID_STATUSES.has(String(row.status) as FeedbackReportStatus)
      ? (String(row.status) as FeedbackReportStatus)
      : 'new';
    const priority = VALID_PRIORITIES.has(String(row.priority) as FeedbackReportPriority)
      ? (String(row.priority) as FeedbackReportPriority)
      : 'medium';
    const triggerMethod = VALID_TRIGGERS.has(
      String(row.trigger_method) as FeedbackTriggerMethod
    )
      ? (String(row.trigger_method) as FeedbackTriggerMethod)
      : 'right_click';

    return {
      id,
      trackingCode: String(row.tracking_code || ''),
      reportType,
      status,
      priority,
      title: String(row.title || ''),
      description: String(row.description || ''),
      targetCode: String(row.target_code || ''),
      pageKey: String(row.page_key || ''),
      pageTitle: String(row.page_title || ''),
      pageUrl: String(row.page_url || ''),
      moduleName: String(row.module_name || ''),
      componentName: String(row.component_name || ''),
      sectionName: String(row.section_name || ''),
      elementSelector: String(row.element_selector || ''),
      elementTag: String(row.element_tag || ''),
      elementText: String(row.element_text || ''),
      elementRect: safeParseRect(row.element_rect_json),
      triggerMethod,
      viewportWidth: Number(row.viewport_width || 0),
      viewportHeight: Number(row.viewport_height || 0),
      userAgent: String(row.user_agent || ''),
      reporterUserId: String(row.reporter_user_id || ''),
      reporterName: String(row.reporter_name || ''),
      reporterPhone: String(row.reporter_phone || ''),
      reporterRole: String(row.reporter_role || ''),
      adminNote: String(row.admin_note || ''),
      hasScreenshot,
      screenshotUrl: hasScreenshot ? `/api/feedback/${encodeURIComponent(id)}/screenshot` : null,
      resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  private nextTrackingCode(reportType: FeedbackReportType): string {
    const prefix = reportType === 'bug_fix' ? 'BUG' : 'SUG';
    const dayStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM feedback_reports WHERE tracking_code LIKE ?')
      .get(`${prefix}-${dayStamp}-%`) as { cnt?: number } | undefined;
    const seq = Number(row?.cnt || 0) + 1;
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `${prefix}-${dayStamp}-${String(seq).padStart(3, '0')}-${suffix}`;
  }

  public createFeedbackReport(payload: FeedbackCreatePayload): FeedbackReportDetail {
    const reportType: FeedbackReportType = VALID_TYPES.has(payload.reportType)
      ? payload.reportType
      : 'bug_fix';
    const description = String(payload.description || '').trim().slice(0, 4000);
    if (description.length < 3) {
      throw new Error('لطفاً متن توضیح گزارش را وارد کنید (حداقل ۳ کاراکتر).');
    }

    const priority: FeedbackReportPriority =
      payload.priority && VALID_PRIORITIES.has(payload.priority)
        ? payload.priority
        : reportType === 'bug_fix'
        ? 'high'
        : 'medium';

    const triggerMethod: FeedbackTriggerMethod = VALID_TRIGGERS.has(payload.triggerMethod)
      ? payload.triggerMethod
      : 'right_click';

    const title =
      String(payload.title || '').trim().slice(0, 160) ||
      `${reportType === 'bug_fix' ? 'گزارش اشکال' : 'پیشنهاد افزودن'}: ${
        String(payload.sectionName || payload.pageTitle || 'بخش سامانه').slice(0, 80)
      }`;

    const id = `fb-${crypto.randomUUID().slice(0, 12)}`;
    const trackingCode = this.nextTrackingCode(reportType);
    const now = new Date().toISOString();

    const targetCode =
      String(payload.targetCode || '').trim().slice(0, 160) ||
      `ESH:${String(payload.pageKey || 'APP').toUpperCase()}:GENERAL`;

    let savedAttachment: {
      id: string;
      fileName: string;
      mimeType: string;
      filePath: string;
      byteSize: number;
      width: number | null;
      height: number | null;
    } | null = null;

    if (typeof payload.screenshotDataUrl === 'string' && payload.screenshotDataUrl.startsWith('data:')) {
      const match = payload.screenshotDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i);
      if (match) {
        const mime = match[1].toLowerCase();
        const ext = ALLOWED_IMAGE_MIMES.get(mime);
        const b64 = match[2].trim();
        if (ext && b64.length > 32 && b64.length <= 12_000_000) {
          const buf = Buffer.from(b64, 'base64');
          const fileName = `${trackingCode}.${ext}`;
          const absFilePath = path.join(this.uploadsDir, fileName);
          fs.writeFileSync(absFilePath, buf);
          savedAttachment = {
            id: `att-${crypto.randomUUID().slice(0, 10)}`,
            fileName,
            mimeType: mime,
            filePath: absFilePath,
            byteSize: buf.byteLength,
            width:
              typeof payload.screenshotWidth === 'number' && Number.isFinite(payload.screenshotWidth)
                ? Math.round(payload.screenshotWidth)
                : null,
            height:
              typeof payload.screenshotHeight === 'number' && Number.isFinite(payload.screenshotHeight)
                ? Math.round(payload.screenshotHeight)
                : null,
          };
        }
      }
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO feedback_reports (
            id, tracking_code, report_type, status, priority, title, description,
            target_code, page_key, page_title, page_url, module_name, component_name,
            section_name, element_selector, element_tag, element_text, element_rect_json,
            trigger_method, viewport_width, viewport_height, user_agent,
            reporter_user_id, reporter_name, reporter_phone, reporter_role,
            admin_note, has_screenshot, resolved_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          trackingCode,
          reportType,
          'new',
          priority,
          title,
          description,
          targetCode,
          String(payload.pageKey || 'unknown').trim().slice(0, 80),
          String(payload.pageTitle || 'سامانه اشراق').trim().slice(0, 140),
          String(payload.pageUrl || '/').trim().slice(0, 600),
          String(payload.moduleName || '').trim().slice(0, 120),
          String(payload.componentName || '').trim().slice(0, 120),
          String(payload.sectionName || '').trim().slice(0, 160),
          String(payload.elementSelector || '').trim().slice(0, 500),
          String(payload.elementTag || '').trim().slice(0, 40),
          String(payload.elementText || '').trim().slice(0, 400),
          payload.elementRect ? JSON.stringify(payload.elementRect) : null,
          triggerMethod,
          Math.max(0, Math.round(Number(payload.viewportWidth || 0))),
          Math.max(0, Math.round(Number(payload.viewportHeight || 0))),
          String(payload.userAgent || '').trim().slice(0, 320),
          String(payload.reporterUserId || '').trim().slice(0, 80),
          String(payload.reporterName || 'کاربر مهمان').trim().slice(0, 120),
          String(payload.reporterPhone || '').trim().slice(0, 40),
          String(payload.reporterRole || '').trim().slice(0, 80),
          '',
          savedAttachment ? 1 : 0,
          null,
          now,
          now
        );

      if (savedAttachment) {
        this.db
          .prepare(
            `INSERT INTO feedback_attachments (
              id, report_id, kind, file_name, mime_type, file_path, byte_size, width, height, created_at
            ) VALUES (?, ?, 'screenshot', ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            savedAttachment.id,
            id,
            savedAttachment.fileName,
            savedAttachment.mimeType,
            savedAttachment.filePath,
            savedAttachment.byteSize,
            savedAttachment.width,
            savedAttachment.height,
            now
          );
      }

      this.db
        .prepare(
          `INSERT INTO feedback_status_history (id, report_id, from_status, to_status, note, changed_by, created_at)
           VALUES (?, ?, NULL, 'new', ?, ?, ?)`
        )
        .run(
          `hist-${crypto.randomUUID().slice(0, 10)}`,
          id,
          `ثبت اولیه از طریق ${triggerMethod === 'touch_hold_7s' ? 'نگه‌داشتن لمس ۷ ثانیه‌ای' : 'کلیک راست'} با کد بخش ${targetCode}`,
          String(payload.reporterName || 'کاربر سامانه').slice(0, 100),
          now
        );

      this.logAudit(
        'feedback_report',
        id,
        'created',
        String(payload.reporterName || 'user'),
        `${trackingCode} (${reportType}) @ ${targetCode}`,
        { pageUrl: payload.pageUrl, hasScreenshot: Boolean(savedAttachment) }
      );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      if (savedAttachment && fs.existsSync(savedAttachment.filePath)) {
        try {
          fs.unlinkSync(savedAttachment.filePath);
        } catch {
          // ignore cleanup failure
        }
      }
      throw err;
    }

    const detail = this.getFeedbackReportById(id);
    if (!detail) {
      throw new Error('خطا در بازیابی گزارش ثبت‌شده از دیتابیس.');
    }
    return detail;
  }

  public listFeedbackReports(filters?: {
    type?: string;
    status?: string;
    pageKey?: string;
    q?: string;
  }): { reports: FeedbackReportItem[]; stats: FeedbackSummaryStats } {
    const clauses: string[] = [];
    const params: string[] = [];

    if (filters?.type && VALID_TYPES.has(filters.type as FeedbackReportType)) {
      clauses.push('report_type = ?');
      params.push(filters.type);
    }
    if (filters?.status && VALID_STATUSES.has(filters.status as FeedbackReportStatus)) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.pageKey && filters.pageKey !== 'all') {
      clauses.push('page_key = ?');
      params.push(filters.pageKey);
    }
    if (filters?.q && filters.q.trim()) {
      const like = `%${filters.q.trim()}%`;
      clauses.push(
        '(tracking_code LIKE ? OR title LIKE ? OR description LIKE ? OR target_code LIKE ? OR page_title LIKE ? OR page_url LIKE ? OR reporter_name LIKE ? OR reporter_phone LIKE ?)'
      );
      params.push(like, like, like, like, like, like, like, like);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM feedback_reports ${whereSql} ORDER BY created_at DESC LIMIT 300`)
      .all(...params) as Array<Record<string, unknown>>;

    const statsRow = this.db
      .prepare(
        `SELECT
          COUNT(*) as total,
          SUM(CASE WHEN report_type = 'bug_fix' THEN 1 ELSE 0 END) as bug_count,
          SUM(CASE WHEN report_type = 'feature_request' THEN 1 ELSE 0 END) as feature_count,
          SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) as new_count,
          SUM(CASE WHEN status = 'in_review' THEN 1 ELSE 0 END) as in_review_count,
          SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress_count,
          SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved_count,
          SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected_count
        FROM feedback_reports`
      )
      .get() as Record<string, unknown> | undefined;

    return {
      reports: rows.map((r) => this.rowToFeedbackItem(r)),
      stats: {
        total: Number(statsRow?.total || 0),
        bugCount: Number(statsRow?.bug_count || 0),
        featureCount: Number(statsRow?.feature_count || 0),
        newCount: Number(statsRow?.new_count || 0),
        inReviewCount: Number(statsRow?.in_review_count || 0),
        inProgressCount: Number(statsRow?.in_progress_count || 0),
        resolvedCount: Number(statsRow?.resolved_count || 0),
        rejectedCount: Number(statsRow?.rejected_count || 0),
      },
    };
  }

  public getFeedbackReportById(id: string): FeedbackReportDetail | null {
    const row = this.db
      .prepare('SELECT * FROM feedback_reports WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;

    const item = this.rowToFeedbackItem(row);
    const attRows = this.db
      .prepare('SELECT * FROM feedback_attachments WHERE report_id = ? ORDER BY created_at ASC')
      .all(id) as Array<Record<string, unknown>>;

    const attachments: FeedbackAttachmentRecord[] = attRows.map((a) => ({
      id: String(a.id),
      reportId: String(a.report_id),
      kind: String(a.kind) === 'extra' ? 'extra' : 'screenshot',
      fileName: String(a.file_name || ''),
      mimeType: String(a.mime_type || 'image/png'),
      byteSize: Number(a.byte_size || 0),
      width: a.width !== null && a.width !== undefined ? Number(a.width) : null,
      height: a.height !== null && a.height !== undefined ? Number(a.height) : null,
      url: `/api/feedback/${encodeURIComponent(id)}/screenshot`,
      createdAt: String(a.created_at || ''),
    }));

    const histRows = this.db
      .prepare('SELECT * FROM feedback_status_history WHERE report_id = ? ORDER BY created_at DESC')
      .all(id) as Array<Record<string, unknown>>;

    const history: FeedbackStatusHistoryItem[] = histRows.map((h) => ({
      id: String(h.id),
      reportId: String(h.report_id),
      fromStatus: h.from_status ? (String(h.from_status) as FeedbackReportStatus) : null,
      toStatus: String(h.to_status) as FeedbackReportStatus,
      note: String(h.note || ''),
      changedBy: String(h.changed_by || 'مدیر سامانه'),
      createdAt: String(h.created_at || ''),
    }));

    return {
      ...item,
      attachments,
      history,
    };
  }

  public getScreenshotFileForReport(
    reportId: string
  ): { filePath: string; mimeType: string; fileName: string } | null {
    const row = this.db
      .prepare(
        `SELECT file_path, mime_type, file_name FROM feedback_attachments
         WHERE report_id = ? AND kind = 'screenshot'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(reportId) as Record<string, unknown> | undefined;
    if (!row || typeof row.file_path !== 'string') return null;
    if (!fs.existsSync(row.file_path)) return null;
    return {
      filePath: row.file_path,
      mimeType: String(row.mime_type || 'image/png'),
      fileName: String(row.file_name || 'screenshot.png'),
    };
  }

  public updateFeedbackReport(
    id: string,
    patch: {
      status?: FeedbackReportStatus;
      priority?: FeedbackReportPriority;
      adminNote?: string;
      changedBy?: string;
    }
  ): FeedbackReportDetail | null {
    const existing = this.getFeedbackReportById(id);
    if (!existing) return null;

    const nextStatus =
      patch.status && VALID_STATUSES.has(patch.status) ? patch.status : existing.status;
    const nextPriority =
      patch.priority && VALID_PRIORITIES.has(patch.priority)
        ? patch.priority
        : existing.priority;
    const nextAdminNote =
      patch.adminNote !== undefined
        ? String(patch.adminNote).trim().slice(0, 2000)
        : existing.adminNote;
    const actor = String(patch.changedBy || 'مدیر سامانه').trim().slice(0, 100);
    const now = new Date().toISOString();
    const resolvedAt =
      nextStatus === 'resolved'
        ? existing.resolvedAt || now
        : nextStatus === 'rejected'
        ? existing.resolvedAt || now
        : null;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `UPDATE feedback_reports
           SET status = ?, priority = ?, admin_note = ?, resolved_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextStatus, nextPriority, nextAdminNote, resolvedAt, now, id);

      if (nextStatus !== existing.status || nextAdminNote !== existing.adminNote) {
        this.db
          .prepare(
            `INSERT INTO feedback_status_history (id, report_id, from_status, to_status, note, changed_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            `hist-${crypto.randomUUID().slice(0, 10)}`,
            id,
            existing.status,
            nextStatus,
            nextAdminNote || `تغییر وضعیت از ${existing.status} به ${nextStatus}`,
            actor,
            now
          );
      }

      this.logAudit(
        'feedback_report',
        id,
        'updated',
        actor,
        `${existing.trackingCode}: ${existing.status} -> ${nextStatus}`,
        { priority: nextPriority }
      );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getFeedbackReportById(id);
  }

  public deleteFeedbackReport(id: string): boolean {
    const existing = this.getFeedbackReportById(id);
    if (!existing) return false;

    const attFiles = this.db
      .prepare('SELECT file_path FROM feedback_attachments WHERE report_id = ?')
      .all(id) as Array<{ file_path?: string }>;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM feedback_reports WHERE id = ?').run(id);
      this.logAudit(
        'feedback_report',
        id,
        'deleted',
        'مدیر سامانه',
        `حذف گزارش ${existing.trackingCode}`
      );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    for (const a of attFiles) {
      if (a.file_path && fs.existsSync(a.file_path)) {
        try {
          fs.unlinkSync(a.file_path);
        } catch {
          // ignore
        }
      }
    }
    return true;
  }

  private syncUserAndActivity(payload: {
    userId: string;
    phone?: string;
    fullName?: string;
    role?: string;
    province?: string;
    shahkarVerified?: boolean;
    profile?: Record<string, unknown>;
    activity?: Record<string, unknown>;
  }): void {
    const userId = String(payload.userId || '').trim().slice(0, 100);
    if (!userId) return;
    const now = new Date().toISOString();
    const phone = String(payload.phone || '').trim().slice(0, 40) || null;
    const fullName = String(payload.fullName || '').trim().slice(0, 120);
    const role = String(payload.role || '').trim().slice(0, 80);
    const province = String(payload.province || '').trim().slice(0, 80);


    this.db
      .prepare(
        `INSERT INTO users_registry (
          user_id, phone, full_name, role, province, shahkar_verified, profile_json, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          phone = COALESCE(excluded.phone, users_registry.phone),
          full_name = CASE WHEN excluded.full_name != '' THEN excluded.full_name ELSE users_registry.full_name END,
          role = CASE WHEN excluded.role != '' THEN excluded.role ELSE users_registry.role END,
          province = CASE WHEN excluded.province != '' THEN excluded.province ELSE users_registry.province END,
          shahkar_verified = excluded.shahkar_verified,
          profile_json = excluded.profile_json,
          last_login_at = excluded.last_login_at,
          updated_at = excluded.updated_at`
      )
      .run(
        userId,
        phone,
        fullName,
        role,
        province,
        payload.shahkarVerified ? 1 : 0,
        JSON.stringify(payload.profile || {}),
        now,
        now,
        now
      );

    if (payload.activity && typeof payload.activity === 'object') {
      const act = payload.activity as Record<string, unknown>;
      const cards = Array.isArray(act.profileCards) ? act.profileCards : [];
      const primaryCard = (cards[0] || {}) as Record<string, unknown>;
      const title = String(primaryCard.title || act.title || '').slice(0, 140);
      const primaryRole = String(primaryCard.detectedRole || role || '').slice(0, 80);
      const specialty = String(primaryCard.detectedSpecialty || '').slice(0, 120);

      this.db
        .prepare(
          `INSERT INTO activities_registry (
            id, user_id, phone, title, primary_role, specialty, cards_count, activity_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            phone = excluded.phone,
            title = excluded.title,
            primary_role = excluded.primary_role,
            specialty = excluded.specialty,
            cards_count = excluded.cards_count,
            activity_json = excluded.activity_json,
            updated_at = excluded.updated_at`
        )
        .run(
          `act-${userId}`,
          userId,
          phone || '',
          title,
          primaryRole,
          specialty,
          cards.length,
          JSON.stringify(act),
          now
        );
    }
  }

  private safeJsonParse<T>(raw: unknown): T | null {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private rowToAccountBundle(row: Record<string, unknown>): AccountStateBundle {
    return {
      accountScopeKey: String(row.account_scope_key || ''),
      userId: String(row.user_id || ''),
      phone: String(row.phone || ''),
      identifierValue: String(row.identifier_value || ''),
      profile: this.safeJsonParse<Record<string, unknown>>(row.profile_json),
      activity: this.safeJsonParse<Record<string, unknown>>(row.activity_json),
      socialProfile: this.safeJsonParse<Record<string, unknown>>(row.social_profile_json),
      directMessages: this.safeJsonParse<Record<string, unknown>>(row.direct_messages_json),
      exploreInteractions: this.safeJsonParse<Record<string, unknown>>(row.explore_interactions_json),
      diagnosisResult: this.safeJsonParse<Record<string, unknown>>(row.diagnosis_result_json),
      roleSelection: this.safeJsonParse<Record<string, unknown>>(row.role_selection_json),
      followUpAnswers: this.safeJsonParse<Record<string, unknown>>(row.follow_up_answers_json),
      activityDraft: this.safeJsonParse<Record<string, unknown>>(row.activity_draft_json),
      updatedAt: String(row.updated_at || ''),
    };
  }

  public getAccountState(
    scopeKey: string,
    hints?: { phone?: string; identifierValue?: string }
  ): AccountStateBundle | null {
    const cleanScope = canonicalScope(scopeKey);
    let row: Record<string, unknown> | undefined;

    if (cleanScope) {
      row = this.db
        .prepare('SELECT * FROM user_accounts_state WHERE account_scope_key = ?')
        .get(cleanScope) as Record<string, unknown> | undefined;
    }

    if (!row) return null;
    return this.rowToAccountBundle(row);
  }

  public createAuthSession(
    tokenHash: string,
    phone: string,
    createdAt: string,
    expiresAt: string
  ): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(createdAt);
    this.db
      .prepare(
        `INSERT INTO auth_sessions (token_hash, phone, created_at, expires_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(tokenHash, phone, createdAt, expiresAt);
  }

  public hasSystemAdmins(): boolean {
    const row = this.db
      .prepare('SELECT 1 FROM system_admins LIMIT 1')
      .get();
    return Boolean(row);
  }

  public isRootSystemAdminPhone(phone: string): boolean {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) return false;
    const row = this.db
      .prepare('SELECT 1 FROM system_admins WHERE phone = ? AND role = \'root\'')
      .get(normalizedPhone);
    return Boolean(row);
  }

  public verifyPasswordLogin(
    phone: string,
    identifierValue: string,
    password: string
  ): string | null {
    const normalizedPhone = normalizePhone(toEnglishDigits(phone));
    const normalizedIdentifier = toEnglishDigits(identifierValue).replace(/\D+/g, '');
    if ((!normalizedPhone && !normalizedIdentifier) || !password || password.length > 128) {
      return null;
    }

    const rows = this.db
      .prepare(
        `SELECT phone, identifier_value, password_mock, profile_json
         FROM user_accounts_state
         WHERE (? != '' AND phone = ?) OR (? != '' AND identifier_value = ?)`
      )
      .all(
        normalizedPhone,
        normalizedPhone,
        normalizedIdentifier,
        normalizedIdentifier
      ) as Array<Record<string, unknown>>;

    for (const row of rows) {
      const storedPassword = String(row.password_mock || '');
      if (!storedPassword || !verifyStoredPassword(password, storedPassword)) continue;
      const profile = this.safeJsonParse<Record<string, unknown>>(row.profile_json);
      const accountPhone = normalizePhone(
        toEnglishDigits(String(row.phone || profile?.phone || ''))
      );
      if (accountPhone) return accountPhone;
    }
    return null;
  }

  public getAuthSession(
    tokenHash: string,
    now = new Date().toISOString()
  ): { phone: string } | null {
    const row = this.db
      .prepare('SELECT phone FROM auth_sessions WHERE token_hash = ? AND expires_at > ?')
      .get(tokenHash, now) as { phone?: unknown } | undefined;
    return row && typeof row.phone === 'string' ? { phone: row.phone } : null;
  }

  public deleteAuthSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
  }

  public saveRoleDocument(
    record: RoleDocumentFileRecord,
    limits: { excludingId?: string; maxCount: number; maxBytes: number }
  ): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const usage = this.db
        .prepare(
          `SELECT COUNT(*) AS count, COALESCE(SUM(byte_size), 0) AS byte_size
           FROM role_document_files
           WHERE owner_phone = ? AND id != ?`
        )
        .get(record.ownerPhone, limits.excludingId || '') as {
          count?: unknown;
          byte_size?: unknown;
        };
      if (
        Number(usage.count || 0) >= limits.maxCount ||
        Number(usage.byte_size || 0) + record.byteSize > limits.maxBytes
      ) {
        throw new RoleDocumentQuotaExceeded();
      }

      this.db
        .prepare(
          `INSERT INTO role_document_files (
            id, owner_phone, file_name, mime_type, byte_size, card_id, verdict_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          record.id,
          record.ownerPhone,
          record.fileName,
          record.mimeType,
          record.byteSize,
          record.cardId,
          record.verdictId,
          record.createdAt
        );
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  public getRoleDocument(id: string): RoleDocumentFileRecord | null {
    const row = this.db
      .prepare('SELECT * FROM role_document_files WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id || ''),
      ownerPhone: String(row.owner_phone || ''),
      fileName: String(row.file_name || ''),
      mimeType: String(row.mime_type || ''),
      byteSize: Number(row.byte_size || 0),
      cardId: String(row.card_id || ''),
      verdictId: String(row.verdict_id || ''),
      createdAt: String(row.created_at || ''),
    };
  }

  public deleteRoleDocument(id: string, ownerPhone: string): boolean {
    const result = this.db
      .prepare('DELETE FROM role_document_files WHERE id = ? AND owner_phone = ?')
      .run(id, ownerPhone);
    return Number(result.changes || 0) > 0;
  }

  public upsertAccountState(
    scopeKey: string,
    patch: AccountStatePatch,
    verifiedPhone?: string
  ): AccountStateBundle {
    const cleanScope = canonicalScope(scopeKey);
    if (!cleanScope || cleanScope === 'guest') {
      throw new Error('شناسه حساب کاربری برای ذخیره‌سازی نامعتبر است.');
    }

    const existingRow = this.db
      .prepare('SELECT * FROM user_accounts_state WHERE account_scope_key = ?')
      .get(cleanScope) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    const clearSet = new Set<string>(Array.isArray(patch.clearDomains) ? patch.clearDomains : []);

    const previous = this.safeJsonParse<Record<string, unknown>>(existingRow?.profile_json);
    const incoming = patch.profile;
    const userId = String(existingRow?.user_id || patch.userId || incoming?.id || 'usr_' + cleanScope).trim();
    const scopePhone = cleanScope.startsWith('phone_') ? cleanScope.slice(6) : '';
    const scopeCode = /^(foreign|id)_/.test(cleanScope) ? cleanScope.split('_')[1] : '';
    const digits = (value: unknown) => toEnglishDigits(String(value || '')).replace(/\D/g, '');
    const phoneCandidates = [scopePhone, existingRow?.phone, previous?.phone, patch.phone, incoming?.phone]
      .filter(Boolean).map(value => {
        const raw = digits(value);
        if (scopeCode && raw === scopeCode) return '';
        if (raw.length > 11 && !/^(?:0098|98)9\d{9}$/.test(raw)) throw new AccountConflict();
        return normalizePhone(raw);
      }).filter(Boolean);
    const codes = [scopeCode, existingRow?.identifier_value, previous?.identifierValue,
      patch.identifierValue, incoming?.identifierValue].map(digits).filter(Boolean);
    if (!userId || userId.length > 100 || cleanScope.length > 120 ||
        [patch.userId, incoming?.id].some(id => id && id !== userId) ||
        new Set(phoneCandidates).size > 1 || new Set(codes).size > 1) throw new AccountConflict();
    const phone = phoneCandidates[0] || '';
    const identifierValue = codes[0] || '';
    const stale = Date.parse(String(previous?.updatedAt)) > Date.parse(String(incoming?.updatedAt));
    if (incoming || previous) {
      const profile = stale ? { ...incoming, ...previous } : { ...previous, ...incoming };
      if (previous?.shahkarVerified === true) {
        profile.shahkarVerified = true;
        profile.shahkarTrackingId = previous.shahkarTrackingId || profile.shahkarTrackingId;
        profile.shahkarMode = previous.shahkarMode || profile.shahkarMode;
      }
      if (previous?.createdAt) profile.createdAt = previous.createdAt;
      patch = { ...patch, profile: { ...profile, id: userId, phone: phone || scopeCode, identifierValue } };
    }
    clearSet.delete('profile');

    const passwordMock =
      typeof patch.passwordMock === 'string' && patch.passwordMock.trim()
        ? patch.passwordMock.trim().slice(0, 128)
        : String(existingRow?.password_mock || '');

    const serializeField = (
      domainKey: string,
      incoming: unknown,
      existingVal: unknown,
      maxChars = 512_000
    ): string | null => {
      if (clearSet.has(domainKey)) return null;
      if (incoming !== undefined) {
        if (incoming === null) return null;
        return JSON.stringify(incoming);
      }
      return typeof existingVal === 'string' ? existingVal : null;
    };

    const profileJson = serializeField('profile', patch.profile, existingRow?.profile_json, 64_000);
    const activityJson = serializeField('activity', patch.activity, existingRow?.activity_json, 1_500_000);
    const socialProfileJson = serializeField(
      'socialProfile',
      patch.socialProfile,
      existingRow?.social_profile_json,
      256_000
    );
    const directMessagesJson = serializeField(
      'directMessages',
      patch.directMessages,
      existingRow?.direct_messages_json,
      1_500_000
    );
    const exploreInteractionsJson = serializeField(
      'exploreInteractions',
      patch.exploreInteractions,
      existingRow?.explore_interactions_json,
      512_000
    );
    const diagnosisResultJson = serializeField(
      'diagnosisResult',
      patch.diagnosisResult,
      existingRow?.diagnosis_result_json,
      256_000
    );
    const roleSelectionJson = serializeField(
      'roleSelection',
      patch.roleSelection,
      existingRow?.role_selection_json,
      128_000
    );
    const followUpAnswersJson = serializeField(
      'followUpAnswers',
      patch.followUpAnswers,
      existingRow?.follow_up_answers_json,
      128_000
    );
    const activityDraftJson = serializeField(
      'activityDraft',
      patch.activityDraft,
      existingRow?.activity_draft_json,
      512_000
    );
    const confirmedPhone = normalizePhone(verifiedPhone || '');
    const previousActivity = this.safeJsonParse<Record<string, unknown>>(
      existingRow?.activity_json
    );
    const nextActivity =
      patch.activity !== undefined && !clearSet.has('activity')
        ? this.safeJsonParse<Record<string, unknown>>(activityJson)
        : null;
    const previousConfirmedRoles = new Set<string>();
    for (const card of Array.isArray(previousActivity?.profileCards)
      ? (previousActivity.profileCards as Array<Record<string, unknown>>)
      : []) {
      const cardId = String(card.id || '');
      const verdicts = Array.isArray(card.roleSkillVerdicts)
        ? (card.roleSkillVerdicts as Array<Record<string, unknown>>)
        : [];
      for (const verdict of verdicts) {
        if (verdict.itemType === 'role' && verdict.status === 'confirmed_ai') {
          previousConfirmedRoles.add(`${cardId}\u0000${String(verdict.name || '')}`);
        }
      }
    }
    const newlyConfirmedRoles: Array<{
      cardId: string;
      activityTitle: string;
      name: string;
      confidencePercent: number;
    }> = [];
    for (const card of Array.isArray(nextActivity?.profileCards)
      ? (nextActivity.profileCards as Array<Record<string, unknown>>)
      : []) {
      const cardId = String(card.id || '');
      const verdicts = Array.isArray(card.roleSkillVerdicts)
        ? (card.roleSkillVerdicts as Array<Record<string, unknown>>)
        : [];
      for (const verdict of verdicts) {
        const name = String(verdict.name || '').trim();
        const key = `${cardId}\u0000${name}`;
        if (
          verdict.itemType !== 'role' ||
          verdict.status !== 'confirmed_ai' ||
          !name ||
          previousConfirmedRoles.has(key)
        ) {
          continue;
        }
        newlyConfirmedRoles.push({
          cardId,
          activityTitle: String(card.title || ''),
          name,
          confidencePercent: Number(verdict.confidencePercent) || 0,
        });
        previousConfirmedRoles.add(key);
      }
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO user_accounts_state (
            account_scope_key, user_id, phone, identifier_value, password_mock,
            profile_json, activity_json, social_profile_json, direct_messages_json,
            explore_interactions_json, diagnosis_result_json, role_selection_json,
            follow_up_answers_json, activity_draft_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(account_scope_key) DO UPDATE SET
            user_id = excluded.user_id,
            phone = excluded.phone,
            identifier_value = excluded.identifier_value,
            password_mock = CASE WHEN excluded.password_mock != '' THEN excluded.password_mock ELSE user_accounts_state.password_mock END,
            profile_json = excluded.profile_json,
            activity_json = excluded.activity_json,
            social_profile_json = excluded.social_profile_json,
            direct_messages_json = excluded.direct_messages_json,
            explore_interactions_json = excluded.explore_interactions_json,
            diagnosis_result_json = excluded.diagnosis_result_json,
            role_selection_json = excluded.role_selection_json,
            follow_up_answers_json = excluded.follow_up_answers_json,
            activity_draft_json = excluded.activity_draft_json,
            updated_at = excluded.updated_at`
        )
        .run(
          cleanScope,
          userId,
          phone,
          identifierValue,
          passwordMock,
          profileJson,
          activityJson,
          socialProfileJson,
          directMessagesJson,
          exploreInteractionsJson,
          diagnosisResultJson,
          roleSelectionJson,
          followUpAnswersJson,
          activityDraftJson,
          now
        );

      // Keep normalized users_registry & activities_registry continuously in sync
      const resolvedProfile = this.safeJsonParse<Record<string, unknown>>(profileJson);
      const resolvedActivity = this.safeJsonParse<Record<string, unknown>>(activityJson);
      if (confirmedPhone && confirmedPhone === phone) {
        for (const role of newlyConfirmedRoles) {
          this.createRoleConfirmedNotification({
            ...role,
            userId,
            userPhone: confirmedPhone,
          });
        }
      }
      if (resolvedProfile || resolvedActivity) {
        const fullName = resolvedProfile
          ? `${String(resolvedProfile.firstName || '')} ${String(resolvedProfile.lastName || '')}`.trim()
          : '';
        const cards = Array.isArray(resolvedActivity?.profileCards)
          ? (resolvedActivity.profileCards as Array<Record<string, unknown>>)
          : [];
        const primaryRole = String(cards[0]?.detectedRole || resolvedProfile?.status || '');
        this.syncUserAndActivity({
          userId,
          phone: phone || undefined,
          fullName,
          role: primaryRole,
          province: String(resolvedProfile?.province || ''),
          shahkarVerified: Boolean(resolvedProfile?.shahkarVerified),
          profile: resolvedProfile || undefined,
          activity: resolvedActivity || undefined,
        });
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updated = this.getAccountState(cleanScope);
    if (!updated) {
      throw new Error('خطا در بازیابی وضعیت حساب پس از ذخیره در دیتابیس.');
    }
    return updated;
  }

  public upsertRegisteredUsers(
    entries: Array<{ profile: Record<string, unknown>; passwordMock?: string }>
  ): number {
    let count = 0;
    for (const entry of entries) {
      if (!entry?.profile || typeof entry.profile !== 'object') continue;
      const p = entry.profile;
      const phone = normalizePhone(String(p.phone || ''));
      const nationality = String(p.nationality || 'iranian');
      const identifierType = String(p.identifierType || 'national_code');
      const identifierValue = toEnglishDigits(String(p.identifierValue || '')).replace(/\D+/g, '');

      let scopeKey = '';
      if ((nationality === 'foreign' || identifierType === 'unique_foreign_code') && identifierValue) {
        scopeKey = `foreign_${identifierValue}`;
      } else if (phone) {
        scopeKey = `phone_${phone.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      } else if (identifierValue) {
        scopeKey = `id_${identifierValue}`;
      }
      if (!scopeKey) continue;

      this.upsertAccountState(scopeKey, {
        userId: String(p.id || `usr_${scopeKey}`),
        phone,
        identifierValue,
        passwordMock: entry.passwordMock,
        profile: p,
      });
      count += 1;
    }
    return count;
  }

  public listRegisteredUsers(): Array<{ profile: Record<string, unknown>; passwordMock?: string }> {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, password_mock, profile_json
         FROM user_accounts_state
         WHERE profile_json IS NOT NULL AND profile_json != ''
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const seenScopes = new Set<string>();
    const results: Array<{ profile: Record<string, unknown>; passwordMock?: string }> = [];

    for (const r of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json);
      if (!profile || !profile.id) continue;
      seenScopes.add(String(r.account_scope_key || ''));
      const passwordMock = String(r.password_mock || '');
      results.push({
        profile,
        ...(passwordMock && passwordMock !== 'eshragh1404' ? { passwordMock } : {}),
      });
    }

    // Also include legacy users_registry rows that haven't been migrated to user_accounts_state yet
    const legacyRows = this.db
      .prepare('SELECT user_id, phone, profile_json FROM users_registry ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;

    const seenUserIds = new Set(results.map((item) => String(item.profile.id)));
    for (const r of legacyRows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json);
      if (!profile || !profile.id) continue;
      const uid = String(profile.id);
      if (seenUserIds.has(uid)) continue;
      seenUserIds.add(uid);
      results.push({
        profile,
      });
    }

    return results;
  }

  public getAdminReviews(): Record<string, unknown> {
    const rows = this.db
      .prepare('SELECT * FROM admin_reviews_store ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const store: Record<string, unknown> = {};
    for (const r of rows) {
      const itemId = String(r.item_id || '');
      if (!itemId) continue;
      store[itemId] = {
        status: String(r.status || 'pending'),
        latestNote: String(r.latest_note || ''),
        notesHistory: this.safeJsonParse<unknown[]>(r.notes_history_json) || [],
        updatedAt: String(r.updated_at || ''),
      };
    }
    return store;
  }

  public saveAdminReviews(
    store: Record<string, unknown>,
    actor = 'مدیر سامانه'
  ): number {
    if (!store || typeof store !== 'object') return 0;
    const entries = Object.entries(store);
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const stmt = this.db.prepare(`
        INSERT INTO admin_reviews_store (item_id, status, latest_note, notes_history_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_id) DO UPDATE SET
          status = excluded.status,
          latest_note = excluded.latest_note,
          notes_history_json = excluded.notes_history_json,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `);

      let savedCount = 0;
      for (const [itemId, rawVal] of entries) {
        if (!itemId || !rawVal || typeof rawVal !== 'object') continue;
        const val = rawVal as Record<string, unknown>;
        const prior = this.db.prepare('SELECT updated_at, notes_history_json FROM admin_reviews_store WHERE item_id = ?')
          .get(itemId) as { updated_at: string; notes_history_json: string } | undefined;
        const updatedAt = Date.parse(String(val.updatedAt || now));
        if (!Number.isFinite(updatedAt) || (prior && Date.parse(prior.updated_at) >= updatedAt)) continue;
        const notes = [...(Array.isArray(val.notesHistory) ? val.notesHistory : []),
          ...(this.safeJsonParse<unknown[]>(prior?.notes_history_json) || [])];
        stmt.run(
          itemId,
          String(val.status || 'pending').slice(0, 40),
          String(val.latestNote || '').slice(0, 2000),
          JSON.stringify(Array.from(new Map(notes.map(note => [note?.id || JSON.stringify(note), note])).values())),
          actor.slice(0, 100),
          new Date(updatedAt).toISOString()
        );
        savedCount += 1;
      }

      if (savedCount > 0) {
        this.logAudit(
          'admin_reviews',
          'bulk_sync',
          'updated',
          actor,
          `ذخیره ${savedCount} ردیف بررسی و احراز در دیتابیس مرکزی`,
          { savedCount }
        );
      }

      this.db.exec('COMMIT');
      return savedCount;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private ensureSkillEvaluationColumns(): void {
    const existingCols = new Set(
      (
        this.db
          .prepare('PRAGMA table_info(skill_evaluations_store)')
          .all() as Array<{ name?: string }>
      )
        .map((c) => String(c.name || ''))
        .filter(Boolean)
    );

    const migrations: Array<[string, string]> = [
      ['card_id', "TEXT NOT NULL DEFAULT ''"],
      ['rubric_version', 'INTEGER NOT NULL DEFAULT 1'],
      ['validity_days', 'INTEGER NOT NULL DEFAULT 0'],
      ['reminder_days_before', 'INTEGER NOT NULL DEFAULT 7'],
      ['valid_until', "TEXT NOT NULL DEFAULT ''"],
      ['reminder_at', "TEXT NOT NULL DEFAULT ''"],
      ['lifecycle_status', "TEXT NOT NULL DEFAULT 'pending'"],
      ['reminder_sent_at', "TEXT NOT NULL DEFAULT ''"],
      ['reminder_response', "TEXT NOT NULL DEFAULT ''"],
      ['renewal_count', 'INTEGER NOT NULL DEFAULT 0'],
      ['last_renewed_at', "TEXT NOT NULL DEFAULT ''"],
      ['continuation_note', "TEXT NOT NULL DEFAULT ''"],
      ['closed_at', "TEXT NOT NULL DEFAULT ''"],
    ];

    for (const [col, def] of migrations) {
      if (!existingCols.has(col)) {
        this.db.exec(`ALTER TABLE skill_evaluations_store ADD COLUMN ${col} ${def}`);
      }
    }
  }

  private buildMultiChannelDelivery(userPhone: string, now: string): Array<Record<string, unknown>> {
    const cleanPhone = userPhone || 'کاربر سامانه';
    return [
      {
        channel: 'in_app',
        labelFa: 'اعلان درون نرم‌افزاری و نوتیفیکیشن',
        destination: 'پروفایل کاربر در سامانه اشراق',
        status: 'delivered',
        sentAt: now,
      },
      {
        channel: 'sms',
        labelFa: 'پیامک (SMS)',
        destination: cleanPhone,
        status: 'queued',
        sentAt: now,
      },
      {
        channel: 'social_bot',
        labelFa: 'ربات اطلاع‌رسانی شبکه‌های اجتماعی (ایتا / بله)',
        destination: cleanPhone,
        status: 'queued',
        sentAt: now,
      },
    ];
  }

  private createRenewalNotificationRow(input: {
    itemId: string;
    cardId: string;
    userId: string;
    userPhone: string;
    skillName: string;
    activityTitle: string;
    grade: string;
    notificationType:
      | 'initial_grant'
      | 'pre_expiry_reminder'
      | 'renewal_confirmed'
      | 'activity_closed'
      | 'role_confirmed';
    messageFa: string;
    validityDays: number;
    remainingDays: number;
    requiresAction: boolean;
  }): Record<string, unknown> {
    const id = `rnf-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const channels = this.buildMultiChannelDelivery(input.userPhone, now);

    this.db
      .prepare(
        `INSERT INTO activity_renewal_notifications (
          id, item_id, card_id, user_id, user_phone, skill_name, activity_title, grade,
          notification_type, channels_json, message_fa, validity_days, remaining_days,
          requires_action, action_status, created_at, responded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.itemId,
        input.cardId,
        input.userId,
        input.userPhone,
        input.skillName,
        input.activityTitle,
        input.grade,
        input.notificationType,
        JSON.stringify(channels),
        input.messageFa,
        Math.max(0, Math.round(input.validityDays)),
        Math.max(0, Math.round(input.remainingDays)),
        input.requiresAction ? 1 : 0,
        'pending',
        now,
        ''
      );

    const notificationPrefix: Record<typeof input.notificationType, string> = {
      initial_grant: 'اطلاع‌رسانی اعتبار مهارت',
      pre_expiry_reminder: 'یادآوری وضعیت مهارت',
      renewal_confirmed: 'ثبت تمدید مهارت',
      activity_closed: 'ثبت پایان فعالیت',
      role_confirmed: 'ثبت نهایی نقش',
    };
    this.queueBaleNotificationForPhone(
      `renewal:${id}`,
      input.userPhone,
      `${notificationPrefix[input.notificationType]}\n${input.messageFa}`
    );

    return {
      id,
      itemId: input.itemId,
      cardId: input.cardId,
      userId: input.userId,
      userPhone: input.userPhone,
      skillName: input.skillName,
      activityTitle: input.activityTitle,
      grade: input.grade,
      notificationType: input.notificationType,
      channels,
      messageFa: input.messageFa,
      validityDays: Math.max(0, Math.round(input.validityDays)),
      remainingDays: Math.max(0, Math.round(input.remainingDays)),
      requiresAction: input.requiresAction,
      actionStatus: 'pending',
      createdAt: now,
      respondedAt: '',
    };
  }

  private createRoleConfirmedNotification(input: {
    cardId: string;
    activityTitle: string;
    name: string;
    confidencePercent: number;
    userId: string;
    userPhone: string;
  }): boolean {
    const itemId = `role:${input.userId}:${input.cardId}:${input.name}`;
    const exists = this.db
      .prepare(
        `SELECT 1 FROM activity_renewal_notifications
         WHERE item_id = ? AND notification_type = 'role_confirmed' LIMIT 1`
      )
      .get(itemId);
    if (exists) return false;

    this.createRenewalNotificationRow({
      itemId,
      cardId: input.cardId,
      userId: input.userId,
      userPhone: input.userPhone,
      skillName: input.name,
      activityTitle: input.activityTitle,
      grade: 'pending',
      notificationType: 'role_confirmed',
      messageFa: `نقش «${input.name}» با اطمینان ${input.confidencePercent}٪ در پرونده فعالیت شما ثبت شد.`,
      validityDays: 0,
      remainingDays: 0,
      requiresAction: false,
    });
    return true;
  }

  public ensureRecentConfirmedRoleNotifications(
    scopeKey: string,
    verifiedPhone: string,
    maxAgeMs = 48 * 60 * 60 * 1000
  ): number {
    const account = this.getAccountState(scopeKey);
    const phone = normalizePhone(verifiedPhone);
    if (!account || !phone || normalizePhone(account.phone) !== phone) return 0;

    const now = Date.now();
    const oldestAllowed = now - maxAgeMs;
    const candidates: Array<{
      cardId: string;
      activityTitle: string;
      name: string;
      confidencePercent: number;
    }> = [];
    for (const card of Array.isArray(account.activity?.profileCards)
      ? (account.activity.profileCards as Array<Record<string, unknown>>)
      : []) {
      const updatedAt = Date.parse(String(card.updatedAt || card.createdAt || ''));
      if (!Number.isFinite(updatedAt) || updatedAt < oldestAllowed || updatedAt > now + 5 * 60_000) {
        continue;
      }
      const cardId = String(card.id || '');
      const verdicts = Array.isArray(card.roleSkillVerdicts)
        ? (card.roleSkillVerdicts as Array<Record<string, unknown>>)
        : [];
      for (const verdict of verdicts) {
        const name = String(verdict.name || '').trim();
        if (verdict.itemType !== 'role' || verdict.status !== 'confirmed_ai' || !name) continue;
        candidates.push({
          cardId,
          activityTitle: String(card.title || ''),
          name,
          confidencePercent: Number(verdict.confidencePercent) || 0,
        });
      }
    }
    if (candidates.length === 0) return 0;

    this.db.exec('BEGIN IMMEDIATE');
    let created = 0;
    try {
      for (const candidate of candidates) {
        if (
          this.createRoleConfirmedNotification({
            ...candidate,
            userId: account.userId,
            userPhone: phone,
          })
        ) {
          created += 1;
        }
      }
      this.db.exec('COMMIT');
      return created;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private syncCardLifecycleInUserAccounts(params: {
    userId: string;
    userPhone: string;
    cardId: string;
    activityTitle: string;
    skillName: string;
    lifecycleStatus: 'active' | 'stagnant_closed';
    continuationNote?: string;
    continuationLink?: string;
    now: string;
  }): void {
    const cleanPhone = String(params.userPhone || '').replace(/\D/g, '');
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, user_id, phone, activity_json
         FROM user_accounts_state
         WHERE activity_json IS NOT NULL AND activity_json != ''`
      )
      .all() as Array<Record<string, unknown>>;

    for (const row of rows) {
      const rowPhone = String(row.phone || '').replace(/\D/g, '');
      const rowUserId = String(row.user_id || '');
      const matchesAccount =
        (params.userId && rowUserId === params.userId) ||
        (cleanPhone && rowPhone && rowPhone.endsWith(cleanPhone.slice(-10)));
      if (!matchesAccount) continue;

      const activity = this.safeJsonParse<Record<string, unknown>>(row.activity_json);
      if (!activity || !Array.isArray(activity.profileCards)) continue;

      let modified = false;
      const cards = (activity.profileCards as Array<Record<string, unknown>>).map((card) => {
        const cardId = String(card.id || '');
        const cardTitle = String(card.title || '').trim().toLowerCase();
        const targetTitle = String(params.activityTitle || '').trim().toLowerCase();
        const isTargetCard =
          (params.cardId && cardId === params.cardId) ||
          (targetTitle && cardTitle === targetTitle);
        if (!isTargetCard) return card;

        modified = true;
        if (params.lifecycleStatus === 'stagnant_closed') {
          return {
            ...card,
            lifecycleStatus: 'stagnant_closed',
            closedAt: params.now,
            updatedAt: params.now,
          };
        }

        const prevLogs = Array.isArray(card.continuationLogs)
          ? (card.continuationLogs as Array<Record<string, unknown>>)
          : [];
        const nextLogs = params.continuationNote
          ? [
              {
                id: `cont-${crypto.randomUUID().slice(0, 8)}`,
                note: params.continuationNote,
                link: params.continuationLink || undefined,
                skillName: params.skillName || undefined,
                createdAt: params.now,
              },
              ...prevLogs,
            ].slice(0, 20)
          : prevLogs;

        return {
          ...card,
          lifecycleStatus: 'active',
          closedAt: undefined,
          lastRenewedAt: params.now,
          renewalCount: Number(card.renewalCount || 0) + (params.continuationNote ? 1 : 0),
          continuationLogs: nextLogs,
          updatedAt: params.now,
        };
      });

      if (modified) {
        const nextActivity = {
          ...activity,
          profileCards: cards,
          updatedAt: params.now,
        };
        this.db
          .prepare(
            'UPDATE user_accounts_state SET activity_json = ?, updated_at = ? WHERE account_scope_key = ?'
          )
          .run(JSON.stringify(nextActivity), params.now, String(row.account_scope_key));
      }
    }
  }

  public checkAndDispatchDueReminders(): number {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const rows = this.db
      .prepare(
        `SELECT * FROM skill_evaluations_store
         WHERE grade IN ('A', 'B', 'C')
           AND lifecycle_status IN ('active', 'expiring_soon')
           AND reminder_sent_at = ''
           AND reminder_at != ''`
      )
      .all() as Array<Record<string, unknown>>;

    let dispatched = 0;
    for (const r of rows) {
      const reminderMs = Date.parse(String(r.reminder_at || ''));
      if (!Number.isFinite(reminderMs) || nowMs < reminderMs) continue;

      const itemId = String(r.item_id || '');
      const validUntilMs = Date.parse(String(r.valid_until || ''));
      const remainingDays = Number.isFinite(validUntilMs)
        ? Math.max(0, Math.ceil((validUntilMs - nowMs) / 86_400_000))
        : Number(r.reminder_days_before || 7);
      const skillName = String(r.skill_name || 'مهارت احرازشده');
      const activityTitle = String(r.activity_title || 'کارت فعالیت');
      const validityDays = Number(r.validity_days || 0);

      const messageFa =
        remainingDays > 0
          ? `تنها ${remainingDays} روز تا پایان اعتبار مهارت «${skillName}» در کارت فعالیت «${activityTitle}» باقی مانده است. آیا این فعالیت توسط شما هنوز در حال انجام است؟`
          : `مهلت اعتبار مهارت «${skillName}» در کارت فعالیت «${activityTitle}» به پایان رسیده است. آیا این فعالیت توسط شما هنوز در حال انجام است؟`;

      this.createRenewalNotificationRow({
        itemId,
        cardId: String(r.card_id || ''),
        userId: String(r.user_id || ''),
        userPhone: String(r.user_phone || ''),
        skillName,
        activityTitle,
        grade: String(r.grade || 'B'),
        notificationType: 'pre_expiry_reminder',
        messageFa,
        validityDays,
        remainingDays,
        requiresAction: true,
      });

      this.db
        .prepare(
          `UPDATE skill_evaluations_store
           SET reminder_sent_at = ?, reminder_response = '', lifecycle_status = ?, updated_at = ?
           WHERE item_id = ?`
        )
        .run(nowIso, remainingDays > 0 ? 'expiring_soon' : 'expired', nowIso, itemId);

      dispatched += 1;
    }
    return dispatched;
  }

  private mapSkillEvaluationRow(r: Record<string, unknown>): Record<string, unknown> {
    const itemId = String(r.item_id || '');
    const grade = String(r.grade || 'pending') as 'A' | 'B' | 'C' | 'D' | 'pending';
    const scorePercent =
      r.score_percent !== null && r.score_percent !== undefined ? Number(r.score_percent) : null;
    const rubricVersion =
      Number(r.rubric_version) === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION ? 2 : 1;
    const rawCriteria = this.safeJsonParse<Record<string, unknown>>(r.criteria_scores_json);
    const criteriaScores = normalizeSkillCriteria(rawCriteria, rubricVersion);
    const formula = calculateSkillValidityFormula(grade, scorePercent);
    const validityDays =
      Number(r.validity_days || 0) > 0 ? Number(r.validity_days) : formula.validityDays;
    const reminderDaysBefore =
      Number(r.reminder_days_before || 0) > 0
        ? Number(r.reminder_days_before)
        : formula.reminderDaysBefore;
    const evaluatedAt = String(r.evaluated_at || r.updated_at || '');
    const baseMs = Date.parse(String(r.last_renewed_at || evaluatedAt || ''));
    const validUntil =
      String(r.valid_until || '') ||
      (validityDays > 0 && Number.isFinite(baseMs)
        ? new Date(baseMs + validityDays * 86_400_000).toISOString()
        : '');
    const reminderAt =
      String(r.reminder_at || '') ||
      (validUntil && reminderDaysBefore > 0
        ? new Date(Date.parse(validUntil) - reminderDaysBefore * 86_400_000).toISOString()
        : '');
    const rawLifecycle = String(r.lifecycle_status || '');
    const lifecycleStatus =
      rawLifecycle && rawLifecycle !== 'pending'
        ? rawLifecycle
        : grade === 'D'
        ? 'rejected'
        : grade === 'pending'
        ? 'pending'
        : 'active';

    return {
      itemId,
      cardId: String(r.card_id || ''),
      userId: String(r.user_id || ''),
      userPhone: String(r.user_phone || ''),
      skillName: String(r.skill_name || ''),
      activityTitle: String(r.activity_title || ''),
      grade,
      scorePercent,
      rubricVersion,
      criteriaScores,
      evaluatorNote: String(r.evaluator_note || ''),
      evaluatedBy: String(r.evaluated_by || 'ارزیاب سامانه'),
      validityDays,
      reminderDaysBefore,
      validUntil,
      reminderAt,
      lifecycleStatus,
      reminderSentAt: String(r.reminder_sent_at || ''),
      reminderResponse: String(r.reminder_response || ''),
      renewalCount: Number(r.renewal_count || 0),
      lastRenewedAt: String(r.last_renewed_at || ''),
      continuationNote: String(r.continuation_note || ''),
      closedAt: String(r.closed_at || ''),
      history: this.safeJsonParse<unknown[]>(r.history_json) || [],
      evaluatedAt,
      updatedAt: String(r.updated_at || ''),
    };
  }

  public getSkillEvaluations(): Record<string, Record<string, unknown>> {
    this.checkAndDispatchDueReminders();
    const rows = this.db
      .prepare('SELECT * FROM skill_evaluations_store ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const store: Record<string, Record<string, unknown>> = {};
    for (const r of rows) {
      const itemId = String(r.item_id || '');
      if (!itemId) continue;
      store[itemId] = this.mapSkillEvaluationRow(r);
    }
    return store;
  }

  public upsertSkillEvaluation(
    itemId: string,
    payload: {
      cardId?: string;
      userId?: string;
      userPhone?: string;
      skillName?: string;
      activityTitle?: string;
      grade: string;
      scorePercent?: number | null;
      rubricVersion?: 1 | 2;
      criteriaScores?: Record<string, number>;
      evaluatorNote?: string;
      evaluatedBy?: string;
    }
  ): Record<string, unknown> {
    const cleanId = String(itemId || '').trim().slice(0, 220);
    if (!cleanId) {
      throw new Error('شناسه مهارت برای ثبت ارزیابی معتبر نیست.');
    }
    const validGrades = new Set(['A', 'B', 'C', 'D', 'pending']);
    const grade = (validGrades.has(payload.grade) ? payload.grade : 'pending') as
      | 'A'
      | 'B'
      | 'C'
      | 'D'
      | 'pending';
    const rubricVersion =
      payload.rubricVersion === 1 ? 1 : CURRENT_SKILL_EVALUATION_RUBRIC_VERSION;
    const criteria = normalizeSkillCriteria(payload.criteriaScores, rubricVersion);
    const computedScore = computeTotalCriteriaScore(criteria, rubricVersion);
    const scorePercent =
      typeof payload.scorePercent === 'number' && Number.isFinite(payload.scorePercent)
        ? Math.max(0, Math.min(100, Math.round(payload.scorePercent)))
        : computedScore > 0
        ? computedScore
        : null;
    const evaluatorNote = String(payload.evaluatorNote || '').trim().slice(0, 2000);
    const evaluatedBy = String(payload.evaluatedBy || 'ارزیاب سامانه اشراق')
      .trim()
      .slice(0, 100);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();

    const existingRow = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(cleanId) as Record<string, unknown> | undefined;

    const prevGrade = existingRow ? String(existingRow.grade || 'pending') : undefined;
    const prevHistory = existingRow
      ? this.safeJsonParse<Array<Record<string, unknown>>>(existingRow.history_json) || []
      : [];
    const previousRubricVersion =
      Number(existingRow?.rubric_version) === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION ? 2 : 1;

    const gradeLabelFa =
      grade === 'A'
        ? 'سطح الف (ممتاز)'
        : grade === 'B'
        ? 'سطح ب (توانمند)'
        : grade === 'C'
        ? 'سطح ج (پایه)'
        : grade === 'D'
        ? 'سطح د (رد شده)'
        : 'در انتظار سطح‌بندی';

    const formula = calculateSkillValidityFormula(grade, scorePercent);
    const validityDays = formula.validityDays;
    const reminderDaysBefore = formula.reminderDaysBefore;
    const validUntil =
      validityDays > 0 ? new Date(nowMs + validityDays * 86_400_000).toISOString() : '';
    const reminderAt =
      validityDays > 0 && reminderDaysBefore > 0
        ? new Date(nowMs + Math.max(1, validityDays - reminderDaysBefore) * 86_400_000).toISOString()
        : '';
    const lifecycleStatus =
      grade === 'D' ? 'rejected' : grade === 'pending' ? 'pending' : 'active';

    const newHistoryEntry = {
      id: `evh-${crypto.randomUUID().slice(0, 10)}`,
      fromGrade: prevGrade,
      toGrade: grade,
      scorePercent,
      rubricVersion,
      criteriaScores: criteria,
      ...(existingRow
        ? {
            previousEvaluation: {
              rubricVersion: previousRubricVersion,
              grade: prevGrade as 'A' | 'B' | 'C' | 'D' | 'pending',
              scorePercent:
                existingRow.score_percent !== null && existingRow.score_percent !== undefined
                  ? Number(existingRow.score_percent)
                  : null,
              criteriaScores: normalizeSkillCriteria(
                this.safeJsonParse<Record<string, unknown>>(existingRow.criteria_scores_json),
                previousRubricVersion
              ),
              evaluatorNote: String(existingRow.evaluator_note || ''),
              evaluatedBy: String(existingRow.evaluated_by || ''),
              evaluatedAt: String(existingRow.evaluated_at || ''),
            },
          }
        : {}),
      note:
        evaluatorNote ||
        (validityDays > 0
          ? `تعیین سطح مهارتی به «${gradeLabelFa}» با مدت اعتبار ${validityDays} روز`
          : `تعیین سطح مهارتی به «${gradeLabelFa}»`),
      evaluatedBy,
      createdAt: now,
    };
    const nextHistory = [newHistoryEntry, ...prevHistory];

    const cardId = String(payload.cardId || existingRow?.card_id || '').slice(0, 160);
    const userId = String(payload.userId || existingRow?.user_id || '').slice(0, 100);
    const userPhone = String(payload.userPhone || existingRow?.user_phone || '').slice(0, 40);
    const skillName = String(payload.skillName || existingRow?.skill_name || '').slice(0, 160);
    const activityTitle = String(
      payload.activityTitle || existingRow?.activity_title || ''
    ).slice(0, 200);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO skill_evaluations_store (
            item_id, card_id, user_id, user_phone, skill_name, activity_title,
            grade, score_percent, rubric_version, criteria_scores_json, evaluator_note,
            evaluated_by, validity_days, reminder_days_before, valid_until, reminder_at,
            lifecycle_status, reminder_sent_at, reminder_response,
            renewal_count, last_renewed_at, continuation_note, closed_at,
            history_json, evaluated_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', 0, '', '', '', ?, ?, ?)
          ON CONFLICT(item_id) DO UPDATE SET
            card_id = CASE WHEN excluded.card_id != '' THEN excluded.card_id ELSE skill_evaluations_store.card_id END,
            user_id = CASE WHEN excluded.user_id != '' THEN excluded.user_id ELSE skill_evaluations_store.user_id END,
            user_phone = CASE WHEN excluded.user_phone != '' THEN excluded.user_phone ELSE skill_evaluations_store.user_phone END,
            skill_name = CASE WHEN excluded.skill_name != '' THEN excluded.skill_name ELSE skill_evaluations_store.skill_name END,
            activity_title = CASE WHEN excluded.activity_title != '' THEN excluded.activity_title ELSE skill_evaluations_store.activity_title END,
            grade = excluded.grade,
            score_percent = excluded.score_percent,
            rubric_version = excluded.rubric_version,
            criteria_scores_json = excluded.criteria_scores_json,
            evaluator_note = excluded.evaluator_note,
            evaluated_by = excluded.evaluated_by,
            validity_days = excluded.validity_days,
            reminder_days_before = excluded.reminder_days_before,
            valid_until = excluded.valid_until,
            reminder_at = excluded.reminder_at,
            lifecycle_status = excluded.lifecycle_status,
            reminder_sent_at = '',
            reminder_response = '',
            closed_at = '',
            history_json = excluded.history_json,
            evaluated_at = excluded.evaluated_at,
            updated_at = excluded.updated_at`
        )
        .run(
          cleanId,
          cardId,
          userId,
          userPhone,
          skillName,
          activityTitle,
          grade,
          scorePercent,
          rubricVersion,
          JSON.stringify(criteria),
          evaluatorNote,
          evaluatedBy,
          validityDays,
          reminderDaysBefore,
          validUntil,
          reminderAt,
          lifecycleStatus,
          JSON.stringify(nextHistory),
          now,
          now
        );

      // Dispatch multi-channel initial validity grant notification for passing grades (A/B/C)
      if (validityDays > 0) {
        const grantMessage = `مدت اعتبار مهارت «${skillName || 'مهارت احرازشده'}» (${gradeLabelFa}) طبق مستندات احرازشده در کارت فعالیت «${activityTitle || 'فعالیت ثبت‌شده'}»، ${validityDays} روز است و بعد از ${validityDays} روز باید نسبت به تعیین وضعیت فعالیت خود اقدام کنید.`;
        this.createRenewalNotificationRow({
          itemId: cleanId,
          cardId,
          userId,
          userPhone,
          skillName,
          activityTitle,
          grade,
          notificationType: 'initial_grant',
          messageFa: grantMessage,
          validityDays,
          remainingDays: validityDays,
          requiresAction: false,
        });

        this.syncCardLifecycleInUserAccounts({
          userId,
          userPhone,
          cardId,
          activityTitle,
          skillName,
          lifecycleStatus: 'active',
          now,
        });
      }

      this.logAudit(
        'skill_evaluation',
        cleanId,
        'evaluated',
        evaluatedBy,
        `سطح‌بندی مهارت «${skillName || cleanId}» ← ${gradeLabelFa}${validityDays > 0 ? ` (اعتبار ${validityDays} روز)` : ''}`,
        { userId, userPhone, grade, scorePercent, validityDays, criteria }
      );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getSkillEvaluations()[cleanId];
  }

  public sendPreExpiryReminder(
    itemId: string,
    triggeredBy = 'مدیر سیستم'
  ): { evaluation: Record<string, unknown>; notification: Record<string, unknown> } {
    const cleanId = String(itemId || '').trim();
    const row = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(cleanId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error('رکورد ارزیابی این مهارت یافت نشد.');
    }
    const grade = String(row.grade || 'pending');
    if (!['A', 'B', 'C'].includes(grade)) {
      throw new Error('یادآوری استمرار فقط برای مهارت‌های دارای سطح الف، ب یا ج قابل ارسال است.');
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const validUntilMs = Date.parse(String(row.valid_until || ''));
    const validityDays = Number(row.validity_days || 0);
    const remainingDays = Number.isFinite(validUntilMs)
      ? Math.max(1, Math.ceil((validUntilMs - nowMs) / 86_400_000))
      : Math.max(1, Number(row.reminder_days_before || 7));
    const skillName = String(row.skill_name || 'مهارت احرازشده');
    const activityTitle = String(row.activity_title || 'کارت فعالیت');

    const messageFa = `تنها ${remainingDays} روز تا پایان اعتبار مهارت «${skillName}» در کارت فعالیت «${activityTitle}» باقی مانده است. آیا این فعالیت توسط شما هنوز در حال انجام است؟`;

    this.db.exec('BEGIN IMMEDIATE');
    let notification: Record<string, unknown>;
    try {
      notification = this.createRenewalNotificationRow({
        itemId: cleanId,
        cardId: String(row.card_id || ''),
        userId: String(row.user_id || ''),
        userPhone: String(row.user_phone || ''),
        skillName,
        activityTitle,
        grade,
        notificationType: 'pre_expiry_reminder',
        messageFa,
        validityDays,
        remainingDays,
        requiresAction: true,
      });

      this.db
        .prepare(
          `UPDATE skill_evaluations_store
           SET reminder_sent_at = ?, reminder_response = '', lifecycle_status = 'expiring_soon', updated_at = ?
           WHERE item_id = ?`
        )
        .run(nowIso, nowIso, cleanId);

      this.logAudit(
        'skill_evaluation',
        cleanId,
        'reminder_sent',
        triggeredBy,
        `ارسال یادآوری استمرار فعالیت «${activityTitle}» (درون‌برنامه‌ای، پیامک و ربات شبکه اجتماعی)`,
        { remainingDays, skillName }
      );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updatedRow = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(cleanId) as Record<string, unknown>;
    return {
      evaluation: this.mapSkillEvaluationRow(updatedRow),
      notification,
    };
  }

  public respondToSkillRenewal(
    itemId: string,
    payload: {
      response: 'yes' | 'no' | 'completed' | 'renew' | 'unsure';
      continuationNote?: string;
      continuationLink?: string;
      evidenceLinks?: string[];
      actorName?: string;
    }
  ): {
    evaluation: Record<string, unknown>;
    notification: Record<string, unknown>;
    submission?: RenewalSubmissionRecord;
  } {
    const cleanId = String(itemId || '').trim();
    const row = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(cleanId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error('رکورد ارزیابی مهارت مورد نظر یافت نشد.');
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const grade = String(row.grade || 'B') as 'A' | 'B' | 'C' | 'D' | 'pending';
    const scorePercent =
      row.score_percent !== null && row.score_percent !== undefined
        ? Number(row.score_percent)
        : null;
    const formula = calculateSkillValidityFormula(grade, scorePercent);
    const validityDays =
      Number(row.validity_days || 0) > 0 ? Number(row.validity_days) : formula.validityDays;
    const reminderDaysBefore =
      Number(row.reminder_days_before || 0) > 0
        ? Number(row.reminder_days_before)
        : formula.reminderDaysBefore;
    const cardId = String(row.card_id || '');
    const userId = String(row.user_id || '');
    const userPhone = String(row.user_phone || '');
    const skillName = String(row.skill_name || 'مهارت');
    const activityTitle = String(row.activity_title || 'کارت فعالیت');
    const actorName = String(payload.actorName || 'صاحب فعالیت').trim().slice(0, 100);
    const continuationNote = String(payload.continuationNote || '').trim().slice(0, 2000);
    const continuationLink = String(payload.continuationLink || '').trim().slice(0, 500);
    const linksArray = Array.from(
      new Set(
        [
          ...(Array.isArray(payload.evidenceLinks) ? payload.evidenceLinks : []),
          ...(continuationLink ? [continuationLink] : []),
        ]
          .map((l) => String(l || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 10);

    const prevHistory =
      this.safeJsonParse<Array<Record<string, unknown>>>(row.history_json) || [];

    const normalizedChoice: RenewalStatusChoice =
      payload.response === 'no' || payload.response === 'completed'
        ? 'completed'
        : payload.response === 'unsure'
        ? 'unsure'
        : 'renew';

    const submissionId = `rsub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    this.db.exec('BEGIN IMMEDIATE');
    let notification: Record<string, unknown>;
    try {
      // Record the structured user declaration in renewal_submissions
      const initialReviewStatus = normalizedChoice === 'completed' ? 'approved' : 'pending';
      this.db
        .prepare(
          `INSERT INTO renewal_submissions (
            id, item_id, card_id, user_id, user_phone, actor_name,
            skill_name, activity_title, status_choice, note, evidence_links_json,
            review_status, admin_note, new_validity_days, created_at, reviewed_at, reviewed_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          submissionId,
          cleanId,
          cardId,
          userId,
          userPhone,
          actorName,
          skillName,
          activityTitle,
          normalizedChoice,
          continuationNote,
          JSON.stringify(linksArray),
          initialReviewStatus,
          normalizedChoice === 'completed' ? 'ثبت اتمام فعالیت توسط کاربر' : '',
          0,
          nowIso,
          normalizedChoice === 'completed' ? nowIso : '',
          normalizedChoice === 'completed' ? actorName : ''
        );

      if (normalizedChoice === 'completed') {
        const finalReportText = continuationNote
          ? `اعلام اتمام فعالیت توسط کاربر — گزارش پایان کار: ${continuationNote}`
          : `اعلام اتمام فعالیت توسط کاربر — کارت فعالیت «${activityTitle}» بسته شد.`;
        const nextHistory = [
          {
            id: `evh-${crypto.randomUUID().slice(0, 10)}`,
            fromGrade: grade,
            toGrade: grade,
            scorePercent,
            note: finalReportText,
            evaluatedBy: actorName,
            createdAt: nowIso,
          },
          ...prevHistory,
        ];

        this.db
          .prepare(
            `UPDATE skill_evaluations_store
             SET lifecycle_status = 'stagnant_closed',
                 reminder_response = 'completed',
                 continuation_note = ?,
                 closed_at = ?,
                 history_json = ?,
                 updated_at = ?
             WHERE item_id = ?`
          )
          .run(continuationNote, nowIso, JSON.stringify(nextHistory), nowIso, cleanId);

        this.db
          .prepare(
            `UPDATE activity_renewal_notifications
             SET action_status = 'declined_no', responded_at = ?
             WHERE item_id = ? AND action_status = 'pending'`
          )
          .run(nowIso, cleanId);

        this.syncCardLifecycleInUserAccounts({
          userId,
          userPhone,
          cardId,
          activityTitle,
          skillName,
          lifecycleStatus: 'stagnant_closed',
          now: nowIso,
        });

        notification = this.createRenewalNotificationRow({
          itemId: cleanId,
          cardId,
          userId,
          userPhone,
          skillName,
          activityTitle,
          grade,
          notificationType: 'activity_closed',
          messageFa: `اتمام فعالیت «${activityTitle}» (نقش‌ـ‌مهارت ${skillName}) و گزارش پایان کار شما ثبت شد.`,
          validityDays,
          remainingDays: 0,
          requiresAction: false,
        });

        this.logAudit(
          'skill_evaluation',
          cleanId,
          'activity_completed',
          actorName,
          finalReportText,
          { userId, userPhone, cardId, submissionId }
        );
      } else if (normalizedChoice === 'unsure') {
        const unsureText = continuationNote
          ? `کاربر گزینه «مطمئن نیستم» را انتخاب کرد: ${continuationNote}`
          : `کاربر درباره ادامه یا اتمام «${activityTitle}» گزینه «مطمئن نیستم» را اعلام کرد (نیازمند پیگیری).`;
        const nextHistory = [
          {
            id: `evh-${crypto.randomUUID().slice(0, 10)}`,
            fromGrade: grade,
            toGrade: grade,
            scorePercent,
            note: unsureText,
            evaluatedBy: actorName,
            createdAt: nowIso,
          },
          ...prevHistory,
        ];

        this.db
          .prepare(
            `UPDATE skill_evaluations_store
             SET reminder_response = 'unsure',
                 continuation_note = ?,
                 history_json = ?,
                 updated_at = ?
             WHERE item_id = ?`
          )
          .run(continuationNote, JSON.stringify(nextHistory), nowIso, cleanId);

        this.db
          .prepare(
            `UPDATE activity_renewal_notifications
             SET action_status = 'confirmed_yes', responded_at = ?
             WHERE item_id = ? AND action_status = 'pending'`
          )
          .run(nowIso, cleanId);

        notification = this.createRenewalNotificationRow({
          itemId: cleanId,
          cardId,
          userId,
          userPhone,
          skillName,
          activityTitle,
          grade,
          notificationType: 'pre_expiry_reminder',
          messageFa: `وضعیت «مطمئن نیستم» برای «${skillName}» ثبت شد. کارت فعالیت شما فعلاً بسته نمی‌شود و کارشناس پیگیری خواهد کرد.`,
          validityDays,
          remainingDays: Math.max(1, reminderDaysBefore),
          requiresAction: false,
        });

        this.logAudit(
          'skill_evaluation',
          cleanId,
          'renewal_unsure',
          actorName,
          unsureText,
          { userId, userPhone, cardId, submissionId }
        );
      } else {
        // 'renew' or legacy 'yes': submit new evidence to verification/evaluation queue
        const finalNote =
          continuationNote || 'درخواست تمدید فعالیت و بررسی مستندات جدید توسط کاربر ثبت شد.';
        const isExplicitNewRenew = payload.response === 'renew';

        const nextValidUntil = isExplicitNewRenew
          ? String(row.valid_until || new Date(nowMs + Math.max(1, validityDays) * 86_400_000).toISOString())
          : new Date(nowMs + Math.max(1, validityDays) * 86_400_000).toISOString();
        const nextReminderAt = isExplicitNewRenew
          ? String(row.reminder_at || new Date(nowMs + Math.max(1, validityDays - reminderDaysBefore) * 86_400_000).toISOString())
          : new Date(nowMs + Math.max(1, validityDays - reminderDaysBefore) * 86_400_000).toISOString();
        const nextRenewalCount = Number(row.renewal_count || 0) + (isExplicitNewRenew ? 0 : 1);

        const nextHistory = [
          {
            id: `evh-${crypto.randomUUID().slice(0, 10)}`,
            fromGrade: grade,
            toGrade: grade,
            scorePercent,
            note: isExplicitNewRenew
              ? `درخواست تمدید فعالیت ثبت و به صف احراز و ارزیابی ارسال شد: ${finalNote}${linksArray.length ? ` (${linksArray.join(' , ')})` : ''}`
              : finalNote,
            evaluatedBy: actorName,
            createdAt: nowIso,
          },
          ...prevHistory,
        ];

        this.db
          .prepare(
            `UPDATE skill_evaluations_store
             SET lifecycle_status = ?,
                 reminder_response = ?,
                 valid_until = ?,
                 reminder_at = ?,
                 renewal_count = ?,
                 last_renewed_at = ?,
                 continuation_note = ?,
                 history_json = ?,
                 updated_at = ?
             WHERE item_id = ?`
          )
          .run(
            isExplicitNewRenew ? 'expiring_soon' : 'renewed',
            isExplicitNewRenew ? 'renew_pending' : 'yes',
            nextValidUntil,
            nextReminderAt,
            nextRenewalCount,
            nowIso,
            finalNote,
            JSON.stringify(nextHistory),
            nowIso,
            cleanId
          );

        // Also queue in admin_reviews_store so it surfaces in Verification/Evaluation workflow
        if (isExplicitNewRenew) {
          this.db
            .prepare(
              `INSERT INTO admin_reviews_store (item_id, status, latest_note, notes_history_json, updated_by, updated_at)
               VALUES (?, 'pending', ?, '[]', ?, ?)
               ON CONFLICT(item_id) DO UPDATE SET
                 status = 'pending',
                 latest_note = excluded.latest_note,
                 updated_by = excluded.updated_by,
                 updated_at = excluded.updated_at`
            )
            .run(
              cleanId,
              `درخواست تمدید با مستندات جدید: ${finalNote.slice(0, 300)}`,
              actorName,
              nowIso
            );
        }

        this.db
          .prepare(
            `UPDATE activity_renewal_notifications
             SET action_status = 'confirmed_yes', responded_at = ?
             WHERE item_id = ? AND action_status = 'pending'`
          )
          .run(nowIso, cleanId);

        notification = this.createRenewalNotificationRow({
          itemId: cleanId,
          cardId,
          userId,
          userPhone,
          skillName,
          activityTitle,
          grade,
          notificationType: 'renewal_confirmed',
          messageFa: isExplicitNewRenew
            ? `درخواست تمدید و مستندات جدید شما برای «${skillName}» ثبت شد و به فرآیند احراز و ارزیابی ارجاع گردید. پس از تأیید، اعتبار جدید اعمال خواهد شد.`
            : `استمرار فعالیت «${activityTitle}» تأیید شد و اعتبار آن برای ${validityDays} روز تمدید گردید.`,
          validityDays,
          remainingDays: validityDays,
          requiresAction: false,
        });

        this.logAudit(
          'skill_evaluation',
          cleanId,
          isExplicitNewRenew ? 'renewal_submitted_for_review' : 'activity_renewed',
          actorName,
          finalNote,
          { userId, userPhone, cardId, submissionId, linksArray }
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updatedRow = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(cleanId) as Record<string, unknown>;
    const subRow = this.db
      .prepare('SELECT * FROM renewal_submissions WHERE id = ?')
      .get(submissionId) as Record<string, unknown> | undefined;
    return {
      evaluation: this.mapSkillEvaluationRow(updatedRow),
      notification,
      submission: subRow ? this.rowToRenewalSubmission(subRow) : undefined,
    };
  }

  public getDefaultExpiryNotificationSettings(): ExpiryNotificationSettings {
    return {
      enabled: true,
      milestoneDays: [10, 7, 3, 1, 0],
      channels: {
        inApp: true,
        bale: true,
        sms: false,
        internalTicket: true,
      },
      baseActionUrl: 'https://masalname.ir/my-page',
      messageTemplate:
        'یادآوری اعتبار نقش‌ـ‌مهارت «{skillName}» در فعالیت «{activityTitle}»: {remainingText}. لطفاً از طریق لینک زیر وضعیت فعالیت خود (تمدید با مستندات جدید، اتمام یا مطمئن نیستم) را اعلام کنید:\n{actionUrl}',
      updatedBy: 'سیستم',
      updatedAt: new Date().toISOString(),
    };
  }

  public getExpiryNotificationSettings(): ExpiryNotificationSettings {
    const defaults = this.getDefaultExpiryNotificationSettings();
    const row = this.db
      .prepare('SELECT payload_json, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?')
      .get('expiry_notifications') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') return defaults;
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<ExpiryNotificationSettings>;
      return {
        ...defaults,
        ...parsed,
        milestoneDays:
          Array.isArray(parsed.milestoneDays) && parsed.milestoneDays.length > 0
            ? Array.from(new Set(parsed.milestoneDays.map((n) => Math.max(0, Math.round(Number(n)))))).sort((a, b) => b - a)
            : defaults.milestoneDays,
        channels: {
          ...defaults.channels,
          ...(parsed.channels || {}),
        },
        updatedBy: String(row.updated_by || parsed.updatedBy || defaults.updatedBy),
        updatedAt: String(row.updated_at || parsed.updatedAt || defaults.updatedAt),
      };
    } catch {
      return defaults;
    }
  }

  public saveExpiryNotificationSettings(
    input: Partial<ExpiryNotificationSettings>,
    updatedBy: string
  ): ExpiryNotificationSettings {
    const current = this.getExpiryNotificationSettings();
    const now = new Date().toISOString();
    const merged: ExpiryNotificationSettings = {
      ...current,
      ...input,
      milestoneDays:
        Array.isArray(input.milestoneDays) && input.milestoneDays.length > 0
          ? Array.from(new Set(input.milestoneDays.map((n) => Math.max(0, Math.round(Number(n)))))).sort((a, b) => b - a)
          : current.milestoneDays,
      channels: {
        ...current.channels,
        ...(input.channels || {}),
      },
      updatedBy: updatedBy || 'سوپرادمین',
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES ('expiry_notifications', 1, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = evaluation_policy_store.version + 1,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  private rowToRenewalSubmission(row: Record<string, unknown>): RenewalSubmissionRecord {
    let links: string[] = [];
    try {
      const p = JSON.parse(String(row.evidence_links_json || '[]'));
      if (Array.isArray(p)) links = p.map(String);
    } catch {
      links = [];
    }
    return {
      id: String(row.id || ''),
      itemId: String(row.item_id || ''),
      cardId: String(row.card_id || ''),
      userId: String(row.user_id || ''),
      userPhone: String(row.user_phone || ''),
      actorName: String(row.actor_name || ''),
      skillName: String(row.skill_name || ''),
      activityTitle: String(row.activity_title || ''),
      statusChoice: String(row.status_choice || 'renew') as RenewalStatusChoice,
      note: String(row.note || ''),
      evidenceLinks: links,
      reviewStatus: String(row.review_status || 'pending') as RenewalSubmissionRecord['reviewStatus'],
      adminNote: String(row.admin_note || ''),
      newValidityDays: Number(row.new_validity_days || 0),
      createdAt: String(row.created_at || ''),
      reviewedAt: String(row.reviewed_at || ''),
      reviewedBy: String(row.reviewed_by || ''),
    };
  }

  public listRenewalSubmissions(reviewStatus?: string): RenewalSubmissionRecord[] {
    const rows = (
      reviewStatus && reviewStatus !== 'all'
        ? this.db
            .prepare(
              'SELECT * FROM renewal_submissions WHERE review_status = ? ORDER BY created_at DESC LIMIT 200'
            )
            .all(reviewStatus)
        : this.db
            .prepare('SELECT * FROM renewal_submissions ORDER BY created_at DESC LIMIT 200')
            .all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => this.rowToRenewalSubmission(r));
  }

  public reviewRenewalSubmission(
    submissionId: string,
    payload: {
      decision: 'approved' | 'rejected';
      newValidityDays?: number;
      adminNote?: string;
      reviewerName?: string;
    }
  ): { submission: RenewalSubmissionRecord; evaluation?: Record<string, unknown> } {
    const subRow = this.db
      .prepare('SELECT * FROM renewal_submissions WHERE id = ?')
      .get(submissionId) as Record<string, unknown> | undefined;
    if (!subRow) {
      throw new Error('درخواست تمدید مورد نظر یافت نشد.');
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const reviewer = String(payload.reviewerName || 'مدیر سامانه').trim();
    const adminNote = String(payload.adminNote || '').trim();
    const itemId = String(subRow.item_id || '');
    const evalRow = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(itemId) as Record<string, unknown> | undefined;

    const appliedDays =
      payload.decision === 'approved'
        ? Math.max(
            1,
            Number(payload.newValidityDays || 0) ||
              Number(evalRow?.validity_days || 0) ||
              90
          )
        : 0;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `UPDATE renewal_submissions
           SET review_status = ?, admin_note = ?, new_validity_days = ?, reviewed_at = ?, reviewed_by = ?
           WHERE id = ?`
        )
        .run(payload.decision, adminNote, appliedDays, nowIso, reviewer, submissionId);

      if (evalRow && payload.decision === 'approved') {
        const nextValidUntil = new Date(nowMs + appliedDays * 86_400_000).toISOString();
        const reminderBefore = Math.min(appliedDays, Number(evalRow.reminder_days_before || 10));
        const nextReminderAt = new Date(
          nowMs + Math.max(1, appliedDays - reminderBefore) * 86_400_000
        ).toISOString();
        const nextRenewalCount = Number(evalRow.renewal_count || 0) + 1;
        const prevHistory =
          this.safeJsonParse<Array<Record<string, unknown>>>(evalRow.history_json) || [];
        const nextHistory = [
          {
            id: `evh-${crypto.randomUUID().slice(0, 10)}`,
            fromGrade: String(evalRow.grade || 'B'),
            toGrade: String(evalRow.grade || 'B'),
            scorePercent: evalRow.score_percent ?? null,
            note: `تأیید احراز تمدید و اعمال اعتبار جدید (${appliedDays} روز)${adminNote ? ` — ${adminNote}` : ''}`,
            evaluatedBy: reviewer,
            createdAt: nowIso,
          },
          ...prevHistory,
        ];

        this.db
          .prepare(
            `UPDATE skill_evaluations_store
             SET lifecycle_status = 'renewed',
                 reminder_response = 'yes',
                 validity_days = ?,
                 valid_until = ?,
                 reminder_at = ?,
                 renewal_count = ?,
                 last_renewed_at = ?,
                 history_json = ?,
                 updated_at = ?
             WHERE item_id = ?`
          )
          .run(
            appliedDays,
            nextValidUntil,
            nextReminderAt,
            nextRenewalCount,
            nowIso,
            JSON.stringify(nextHistory),
            nowIso,
            itemId
          );

        this.db
          .prepare(
            `UPDATE admin_reviews_store SET status = 'verified', latest_note = ?, updated_by = ?, updated_at = ? WHERE item_id = ?`
          )
          .run(
            `تمدید اعتبار برای ${appliedDays} روز تأیید شد.${adminNote ? ` ${adminNote}` : ''}`,
            reviewer,
            nowIso,
            itemId
          );

        this.createRenewalNotificationRow({
          itemId,
          cardId: String(evalRow.card_id || ''),
          userId: String(evalRow.user_id || ''),
          userPhone: String(evalRow.user_phone || ''),
          skillName: String(evalRow.skill_name || ''),
          activityTitle: String(evalRow.activity_title || ''),
          grade: String(evalRow.grade || 'B'),
          notificationType: 'renewal_confirmed',
          messageFa: `درخواست تمدید شما برای «${String(evalRow.skill_name || '')}» تأیید شد و اعتبار جدید به مدت ${appliedDays} روز اعمال گردید.`,
          validityDays: appliedDays,
          remainingDays: appliedDays,
          requiresAction: false,
        });
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updatedSub = this.db
      .prepare('SELECT * FROM renewal_submissions WHERE id = ?')
      .get(submissionId) as Record<string, unknown>;
    const updatedEval = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(itemId) as Record<string, unknown> | undefined;

    return {
      submission: this.rowToRenewalSubmission(updatedSub),
      evaluation: updatedEval ? this.mapSkillEvaluationRow(updatedEval) : undefined,
    };
  }

  public hasExpiryMilestoneDispatched(
    itemId: string,
    milestoneDays: number,
    cycleKey: string
  ): boolean {
    const row = this.db
      .prepare(
        'SELECT id FROM expiry_reminder_dispatches WHERE item_id = ? AND milestone_days = ? AND cycle_key = ?'
      )
      .get(itemId, milestoneDays, cycleKey);
    return Boolean(row);
  }

  public recordExpiryMilestoneDispatch(params: {
    itemId: string;
    milestoneDays: number;
    cycleKey: string;
    channels: string[];
    deliveryResults: Record<string, string>;
  }): void {
    const id = `exd_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    this.db
      .prepare(
        `INSERT OR IGNORE INTO expiry_reminder_dispatches (
          id, item_id, milestone_days, cycle_key, channels_json, delivery_results_json, sent_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.itemId,
        params.milestoneDays,
        params.cycleKey,
        JSON.stringify(params.channels),
        JSON.stringify(params.deliveryResults),
        new Date().toISOString()
      );
  }

  public listActiveEvaluationsForExpiryScan(): Array<Record<string, unknown>> {
    return this.db
      .prepare(
        `SELECT * FROM skill_evaluations_store
         WHERE grade IN ('A', 'B', 'C')
           AND lifecycle_status NOT IN ('stagnant_closed')
           AND valid_until <> ''`
      )
      .all() as Array<Record<string, unknown>>;
  }

  public getBaleChatIdForPhone(phone: string): string | null {
    const normalized = normalizePhone(String(phone || ''));
    const digits = normalized.replace(/\D/g, '');
    if (!digits) return null;
    try {
      const row = this.db
        .prepare(
          'SELECT chat_id FROM bale_chat_links WHERE phone = ? OR phone LIKE ? ORDER BY linked_at DESC LIMIT 1'
        )
        .get(normalized, `%${digits.slice(-10)}`) as Record<string, unknown> | undefined;
      return row?.chat_id ? String(row.chat_id) : null;
    } catch {
      return null;
    }
  }

  public createExpiryNotificationRecord(params: {
    itemId: string;
    cardId: string;
    userId: string;
    userPhone: string;
    skillName: string;
    activityTitle: string;
    grade: string;
    messageFa: string;
    validityDays: number;
    remainingDays: number;
    channels: string[];
  }): Record<string, unknown> {
    const id = `rn-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO activity_renewal_notifications (
          id, item_id, card_id, user_id, user_phone, skill_name, activity_title,
          grade, notification_type, channels_json, message_fa, validity_days,
          remaining_days, requires_action, action_status, created_at, responded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pre_expiry_reminder', ?, ?, ?, ?, 1, 'pending', ?, '')`
      )
      .run(
        id,
        params.itemId,
        params.cardId,
        params.userId,
        params.userPhone,
        params.skillName,
        params.activityTitle,
        params.grade,
        JSON.stringify(params.channels),
        params.messageFa,
        params.validityDays,
        params.remainingDays,
        now
      );
    return { id, createdAt: now };
  }

  public listRenewalNotifications(filter?: {
    userId?: string;
    phone?: string;
    itemId?: string;
    limit?: number;
  }): Array<Record<string, unknown>> {
    this.checkAndDispatchDueReminders();
    const limit = Math.max(1, Math.min(200, Number(filter?.limit || 80)));
    const cleanPhone = normalizePhone(String(filter?.phone || ''));
    const userId = String(filter?.userId || '').trim();
    const itemId = String(filter?.itemId || '').trim();
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (itemId) {
      conditions.push('item_id = ?');
      params.push(itemId);
    }
    if (userId || cleanPhone) {
      const ownerConditions: string[] = [];
      if (userId) {
        ownerConditions.push('user_id = ?');
        params.push(userId);
      }
      if (cleanPhone) {
        ownerConditions.push("substr(replace(user_phone, ' ', ''), -10) = ?");
        params.push(cleanPhone.slice(-10));
      }
      conditions.push(`(${ownerConditions.join(' OR ')})`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT * FROM activity_renewal_notifications
         ${where}
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(...params, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
        id: String(r.id || ''),
        itemId: String(r.item_id || ''),
        cardId: String(r.card_id || ''),
        userId: String(r.user_id || ''),
        userPhone: String(r.user_phone || ''),
        skillName: String(r.skill_name || ''),
        activityTitle: String(r.activity_title || ''),
        grade: String(r.grade || 'pending'),
        notificationType: String(r.notification_type || 'initial_grant'),
        channels: this.safeJsonParse<unknown[]>(r.channels_json) || [],
        messageFa: String(r.message_fa || ''),
        validityDays: Number(r.validity_days || 0),
        remainingDays: Number(r.remaining_days || 0),
        requiresAction: Number(r.requires_action || 0) === 1,
        actionStatus: String(r.action_status || 'pending'),
        createdAt: String(r.created_at || ''),
        respondedAt: String(r.responded_at || ''),
      }));
  }

  public markRenewalNotificationRead(notificationId: string, userPhone: string): boolean {
    const cleanId = String(notificationId || '').trim();
    const cleanPhone = normalizePhone(userPhone);
    if (!cleanId || !cleanPhone) return false;
    const result = this.db
      .prepare(
        `UPDATE activity_renewal_notifications
         SET action_status = 'confirmed_yes', responded_at = ?
         WHERE id = ? AND user_phone = ? AND requires_action = 0 AND action_status = 'pending'`
      )
      .run(new Date().toISOString(), cleanId, cleanPhone);
    return Number(result.changes || 0) > 0;
  }

  public dismissRenewalNotification(notificationId: string): boolean {
    const cleanId = String(notificationId || '').trim();
    if (!cleanId) return false;
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        "UPDATE activity_renewal_notifications SET action_status = 'dismissed', responded_at = ? WHERE id = ?"
      )
      .run(now, cleanId);
    return Number(res.changes || 0) > 0;
  }

  private getPublicMessagingRecipient(username: string): {
    phone: string;
    userId: string;
    fullName: string;
    initials: string;
    identityVerified: boolean;
  } {
    const cleanUsername = String(username || '').trim().replace(/^@/, '').toLowerCase();
    const matches = this.listPublicExploreFeed().filter(
      (entry) => entry.username.toLowerCase() === cleanUsername
    );
    if (matches.length !== 1) {
      throw new Error(matches.length ? 'شناسهٔ کاربری گیرنده یکتا نیست.' : 'کاربر عمومی پیدا نشد.');
    }

    const match = matches[0];
    const rows = this.db
      .prepare(
        `SELECT phone, profile_json, social_profile_json
         FROM user_accounts_state
         WHERE user_id = ?
         ORDER BY updated_at DESC`
      )
      .all(match.userId) as Array<Record<string, unknown>>;
    const row = rows.find((candidate) => {
      const social = this.safeJsonParse<Record<string, unknown>>(candidate.social_profile_json);
      return String(social?.username || '').trim().replace(/^@/, '').toLowerCase() === cleanUsername;
    });
    const profile = this.safeJsonParse<Record<string, unknown>>(row?.profile_json);
    const phone = normalizePhone(String(profile?.phone || row?.phone || ''));
    if (!phone) throw new Error('شمارهٔ تماس این کاربر در دسترس نیست.');
    return {
      phone,
      userId: match.userId,
      fullName: match.fullName,
      initials: match.initials,
      identityVerified: match.identityVerified,
    };
  }

  private getMessagingProfile(phone: string): {
    username: string;
    fullName: string;
    initials: string;
    identityVerified: boolean;
  } {
    const normalizedPhone = normalizePhone(phone);
    const row = this.db
      .prepare(
        `SELECT user_id, phone, profile_json, social_profile_json
         FROM user_accounts_state
         WHERE phone = ?
         ORDER BY updated_at DESC
         LIMIT 1`
      )
      .get(normalizedPhone) as Record<string, unknown> | undefined;
    const profile = this.safeJsonParse<Record<string, unknown>>(row?.profile_json) || {};
    const social = this.safeJsonParse<Record<string, unknown>>(row?.social_profile_json) || {};
    const firstName = String(profile.firstName || '').trim();
    const lastName = String(profile.lastName || '').trim();
    return {
      username:
        String(social.username || '').trim() ||
        `eshragh_${normalizedPhone.slice(-4) || String(row?.user_id || '').slice(-4) || '1404'}`,
      fullName: `${firstName} ${lastName}`.trim() || 'کنشگر اشراق',
      initials: `${firstName[0] || ''}${lastName[0] || ''}`.trim() || 'ا',
      identityVerified: Boolean(profile.shahkarVerified),
    };
  }

  public openDirectConversation(phone: string, peerUsername: string): DirectThread {
    const senderPhone = normalizePhone(phone);
    const peer = this.getPublicMessagingRecipient(peerUsername);
    if (!senderPhone || senderPhone === peer.phone) {
      throw new Error('شروع گفت‌وگو با این کاربر امکان‌پذیر نیست.');
    }
    const [participantOne, participantTwo] = [senderPhone, peer.phone].sort();
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO direct_conversations
          (id, participant_one_phone, participant_two_phone, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(participant_one_phone, participant_two_phone)
         DO UPDATE SET updated_at_ms = MAX(direct_conversations.updated_at_ms, excluded.updated_at_ms)`
      )
      .run(crypto.randomUUID(), participantOne, participantTwo, now, now);
    const conversation = this.db
      .prepare(
        `SELECT id FROM direct_conversations
         WHERE participant_one_phone = ? AND participant_two_phone = ?`
      )
      .get(participantOne, participantTwo) as { id: string };
    this.db
      .prepare('DELETE FROM direct_conversation_hides WHERE phone = ? AND conversation_id = ?')
      .run(senderPhone, conversation.id);
    return (
      this.listDirectThreads(senderPhone).find(
        (thread) => thread.id === `dm-${conversation.id}`
      ) || {
        id: `dm-${conversation.id}`,
        peerUsername: peerUsername.trim().replace(/^@/, ''),
        peerFullName: peer.fullName,
        peerInitials: peer.initials,
        peerSubtitle: 'کاربر شبکهٔ اشراق',
        isVerified: peer.identityVerified,
        folder: 'primary',
        unreadCount: 0,
        updatedAtLabel: '',
        updatedAtMs: now,
        messages: [],
      }
    );
  }

  public listDirectThreads(phone: string): DirectThread[] {
    const cleanPhone = normalizePhone(phone);
    const conversations = this.db
      .prepare(
        `SELECT id, participant_one_phone, participant_two_phone, updated_at_ms
         FROM direct_conversations
         WHERE (participant_one_phone = ? OR participant_two_phone = ?)
           AND NOT EXISTS (
             SELECT 1 FROM direct_conversation_hides hidden
             WHERE hidden.conversation_id = direct_conversations.id AND hidden.phone = ?
           )
         ORDER BY updated_at_ms DESC`
      )
      .all(cleanPhone, cleanPhone, cleanPhone) as Array<Record<string, unknown>>;

    return conversations.map((conversation) => {
      const conversationId = String(conversation.id);
      const peerPhone =
        String(conversation.participant_one_phone) === cleanPhone
          ? String(conversation.participant_two_phone)
          : String(conversation.participant_one_phone);
      const peer = this.getMessagingProfile(peerPhone);
      const messageRows = this.db
        .prepare(
          `SELECT id, sender_phone, text, attachment_json, created_at_ms, read_at_ms
           FROM direct_messages WHERE conversation_id = ?
           ORDER BY created_at_ms DESC LIMIT 200`
        )
        .all(conversationId) as Array<Record<string, unknown>>;
      const messages: DirectMessageItem[] = messageRows.reverse().map((row) => {
        const timestampMs = Number(row.created_at_ms || 0);
        const attachment = this.safeJsonParse<DirectMessageAttachment>(row.attachment_json);
        return {
          id: String(row.id),
          sender: String(row.sender_phone) === cleanPhone ? 'me' : 'peer',
          senderName: String(row.sender_phone) === cleanPhone ? undefined : peer.fullName,
          text: String(row.text || ''),
          createdAt: new Date(timestampMs).toLocaleTimeString('fa-IR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          timestampMs,
          ...(attachment ? { attachment } : {}),
          seen: row.read_at_ms !== null,
        };
      });
      const unreadRow = this.db
        .prepare(
          `SELECT COUNT(*) AS count FROM direct_messages
           WHERE conversation_id = ? AND recipient_phone = ? AND read_at_ms IS NULL`
        )
        .get(conversationId, cleanPhone) as { count: number };
      const updatedAtMs = Number(conversation.updated_at_ms || 0);
      return {
        id: `dm-${conversationId}`,
        peerUsername: peer.username,
        peerFullName: peer.fullName,
        peerInitials: peer.initials,
        peerSubtitle: 'کاربر شبکهٔ اشراق',
        isVerified: peer.identityVerified,
        folder: 'primary',
        unreadCount: Number(unreadRow.count || 0),
        updatedAtLabel: updatedAtMs
          ? new Date(updatedAtMs).toLocaleTimeString('fa-IR', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
        updatedAtMs,
        messages,
      };
    });
  }

  public createDirectMessage(
    phone: string,
    threadId: string,
    text: string,
    attachment?: DirectMessageAttachment
  ): DirectThread {
    const senderPhone = normalizePhone(phone);
    const conversationId = String(threadId || '').replace(/^dm-/, '');
    const conversation = this.db
      .prepare(
        `SELECT participant_one_phone, participant_two_phone
         FROM direct_conversations WHERE id = ?`
      )
      .get(conversationId) as
      | { participant_one_phone: string; participant_two_phone: string }
      | undefined;
    if (
      !conversation ||
      (conversation.participant_one_phone !== senderPhone &&
        conversation.participant_two_phone !== senderPhone)
    ) {
      throw new Error('گفت‌وگو پیدا نشد.');
    }
    const recipientPhone =
      conversation.participant_one_phone === senderPhone
        ? conversation.participant_two_phone
        : conversation.participant_one_phone;
    const cleanText = String(text || '').trim();
    if (!cleanText && !attachment) throw new Error('متن پیام خالی است.');
    const id = crypto.randomUUID();
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO direct_messages
            (id, conversation_id, sender_phone, recipient_phone, text, attachment_json, created_at_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          conversationId,
          senderPhone,
          recipientPhone,
          cleanText,
          attachment ? JSON.stringify(attachment) : null,
          now
        );
      this.db
        .prepare('UPDATE direct_conversations SET updated_at_ms = ? WHERE id = ?')
        .run(now, conversationId);
      this.db
        .prepare('DELETE FROM direct_conversation_hides WHERE phone = ? AND conversation_id = ?')
        .run(recipientPhone, conversationId);
      this.queueBaleNotificationForPhone(
        `direct-message:${id}`,
        recipientPhone,
        'پیام تازه‌ای در گفت‌وگوی خصوصی سامانهٔ اشراق دارید. برای مشاهده وارد سامانه شوید.'
      );
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    const thread = this.listDirectThreads(senderPhone).find(
      (item) => item.id === `dm-${conversationId}`
    );
    if (!thread) throw new Error('گفت‌وگو پس از ارسال پیام پیدا نشد.');
    return thread;
  }

  public markDirectConversationRead(phone: string, threadId: string): boolean {
    const cleanPhone = normalizePhone(phone);
    const conversationId = String(threadId || '').replace(/^dm-/, '');
    const result = this.db
      .prepare(
        `UPDATE direct_messages
         SET read_at_ms = ?
         WHERE conversation_id = ? AND recipient_phone = ? AND read_at_ms IS NULL
           AND EXISTS (
             SELECT 1 FROM direct_conversations
             WHERE id = ? AND (participant_one_phone = ? OR participant_two_phone = ?)
           )`
      )
      .run(Date.now(), conversationId, cleanPhone, conversationId, cleanPhone, cleanPhone);
    return Number(result.changes || 0) > 0;
  }

  public hideDirectConversation(phone: string, threadId: string): boolean {
    const cleanPhone = normalizePhone(phone);
    const conversationId = String(threadId || '').replace(/^dm-/, '');
    const conversation = this.db
      .prepare(
        `SELECT id FROM direct_conversations
         WHERE id = ? AND (participant_one_phone = ? OR participant_two_phone = ?)`
      )
      .get(conversationId, cleanPhone, cleanPhone);
    if (!conversation) return false;
    this.db
      .prepare(
        `INSERT OR IGNORE INTO direct_conversation_hides (phone, conversation_id, created_at_ms)
         VALUES (?, ?, ?)`
      )
      .run(cleanPhone, conversationId, Date.now());
    return true;
  }

  private listSystemAnnouncementAudienceMembers(): Array<{
    userId: string;
    phone: string;
    roles: string[];
    specialties: string[];
    skills: string[];
    tendencies: string[];
    provinces: string[];
  }> {
    const rows = this.db
      .prepare(
        `SELECT user_id, phone, profile_json, activity_json
         FROM user_accounts_state
         WHERE profile_json IS NOT NULL AND profile_json != ''`
      )
      .all() as Array<Record<string, unknown>>;
    const cleanValues = (...values: unknown[]): string[] =>
      values
        .flatMap((value) => (Array.isArray(value) ? value : [value]))
        .map((value) => String(value || '').trim())
        .filter(Boolean);

    const members = rows.flatMap((row) => {
      const profile = this.safeJsonParse<Record<string, unknown>>(row.profile_json);
      if (!profile) return [];
      const activity = this.safeJsonParse<Record<string, unknown>>(row.activity_json);
      const cards = Array.isArray(activity?.profileCards)
        ? activity.profileCards.filter(
            (card): card is Record<string, unknown> =>
              Boolean(card) && typeof card === 'object' && !Array.isArray(card)
          )
        : [];
      const userId = String(profile.id || row.user_id || '').trim();
      if (!userId) return [];
      return [{
        userId,
        phone: normalizePhone(String(profile.phone || row.phone || '')),
        roles: cleanValues(
          profile.role,
          profile.primaryRole,
          ...cards.map((card) => card.detectedRole),
          ...cards.map((card) => card.detectedRoles)
        ),
        specialties: cleanValues(
          ...cards.map((card) => card.detectedSpecialty),
          ...cards.map((card) => card.detectedSpecialties)
        ),
        skills: cleanValues(...cards.map((card) => card.detectedSkills)),
        tendencies: cleanValues(...cards.map((card) => card.detectedTendency)),
        provinces: cleanValues(profile.province),
      }];
    });
    return Array.from(new Map(members.map((member) => [member.userId, member])).values());
  }

  private matchSystemAnnouncementAudience(
    criteria: SystemAnnouncementAudienceCriteria
  ) {
    const selected = {
      roles: criteria.roles.map((value) => value.toLocaleLowerCase()),
      specialties: criteria.specialties.map((value) => value.toLocaleLowerCase()),
      skills: criteria.skills.map((value) => value.toLocaleLowerCase()),
      tendencies: criteria.tendencies.map((value) => value.toLocaleLowerCase()),
      provinces: criteria.provinces.map((value) => value.toLocaleLowerCase()),
    };
    const hasFilters = Object.values(selected).some((values) => values.length > 0);
    const members = this.listSystemAnnouncementAudienceMembers();
    if (criteria.mode === 'all') return members;
    if (!hasFilters) return [];

    return members.filter((member) =>
      Object.entries(selected).every(([key, values]) => {
        if (!values.length) return true;
        const memberValues = member[key as keyof typeof selected]
          .map((value) => value.toLocaleLowerCase());
        return values.some((value) => memberValues.includes(value));
      })
    );
  }

  public getSystemAnnouncementAudienceOptions(): SystemAnnouncementAudienceOptions {
    const members = this.listSystemAnnouncementAudienceMembers();
    const uniqueValues = (key: 'roles' | 'specialties' | 'skills' | 'tendencies' | 'provinces') =>
      Array.from(new Set(members.flatMap((member) => member[key])))
        .sort((left, right) => left.localeCompare(right, 'fa'));
    return {
      totalUsers: members.length,
      roles: uniqueValues('roles'),
      specialties: uniqueValues('specialties'),
      skills: uniqueValues('skills'),
      tendencies: uniqueValues('tendencies'),
      provinces: uniqueValues('provinces'),
    };
  }

  public countSystemAnnouncementAudience(
    criteria: SystemAnnouncementAudienceCriteria
  ): number {
    return this.matchSystemAnnouncementAudience(criteria).length;
  }

  public getSystemAnnouncementUserIdByPhone(phone: string): string | null {
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) return null;
    const rows = this.db
      .prepare(
        `SELECT user_id, profile_json
         FROM user_accounts_state
         WHERE phone = ?
         ORDER BY updated_at DESC`
      )
      .all(normalizedPhone) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(row.profile_json);
      const userId = String(profile?.id || row.user_id || '').trim();
      if (userId) return userId;
    }
    return null;
  }

  public createSystemAnnouncement(
    title: string,
    body: string,
    criteria: SystemAnnouncementAudienceCriteria = {
      mode: 'all',
      roles: [],
      specialties: [],
      skills: [],
      tendencies: [],
      provinces: [],
    },
    sendViaBale = false
  ): SystemAnnouncementRecord {
    const recipients = this.matchSystemAnnouncementAudience(criteria);
    if (criteria.mode === 'filtered' && recipients.length === 0) {
      throw new Error('برای فیلترهای انتخاب‌شده کاربری پیدا نشد.');
    }
    const id = `announcement-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const recipientIds = Array.from(new Set(recipients.map((recipient) => recipient.userId)));
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO system_announcements (id, title, body, created_by, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(id, title, body, 'مدیر سامانه', createdAt);
      this.db
        .prepare(
          `INSERT INTO system_announcement_targets
            (announcement_id, mode, filters_json, recipient_count, send_via_bale)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          id,
          criteria.mode,
          JSON.stringify(criteria),
          recipientIds.length,
          sendViaBale ? 1 : 0
        );
      const insertRecipient = this.db.prepare(
        `INSERT OR IGNORE INTO system_announcement_recipients (announcement_id, user_id)
         VALUES (?, ?)`
      );
      for (const userId of recipientIds) insertRecipient.run(id, userId);

      if (sendViaBale) {
        const message = `${title}\n\n${body}`;
        if (criteria.mode === 'all') {
          this.queueBaleBroadcast(`announcement:${id}`, message);
        } else {
          for (const phone of new Set(
            recipients.map((recipient) => recipient.phone).filter(Boolean)
          )) {
            this.queueBaleNotificationForPhone(
              `announcement:${id}:${phone}`,
              phone,
              message
            );
          }
        }
      }

      this.db
        .prepare(
          `INSERT INTO system_audit_log
            (id, entity_type, entity_id, action, actor, summary, metadata_json, created_at)
           VALUES (?, 'system_announcement', ?, 'published', 'مدیر سامانه', ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          id,
          title,
          JSON.stringify({
            bodyLength: body.length,
            audience: criteria,
            recipientCount: recipientIds.length,
            sendViaBale,
          }),
          createdAt
        );
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return {
      id,
      title,
      body,
      createdBy: 'مدیر سامانه',
      createdAt,
      audienceMode: criteria.mode,
      recipientCount: recipientIds.length,
      sendViaBale,
    };
  }

  public listSystemAnnouncementsForUser(
    userId: string,
    includeTargeted = true,
    limit = 50
  ): Array<Record<string, unknown>> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    return this.db
      .prepare(
        `SELECT a.id, a.title, a.body,
                a.created_by AS "createdBy", a.created_at AS "createdAt",
                CASE WHEN r.read_at IS NULL THEN 0 ELSE 1 END AS "isRead"
         FROM system_announcements a
         LEFT JOIN system_announcement_targets t ON t.announcement_id = a.id
         LEFT JOIN system_announcement_reads r
           ON r.announcement_id = a.id AND r.user_id = ?
         LEFT JOIN system_announcement_dismissals d
           ON d.announcement_id = a.id AND d.user_id = ?
         WHERE d.announcement_id IS NULL
           AND (
             t.announcement_id IS NULL
             OR t.mode = 'all'
             OR (? = 1 AND EXISTS (
               SELECT 1 FROM system_announcement_recipients target_recipient
               WHERE target_recipient.announcement_id = a.id
                 AND target_recipient.user_id = ?
             ))
           )
         ORDER BY a.created_at DESC
         LIMIT ?`
      )
      .all(userId, userId, includeTargeted ? 1 : 0, userId, safeLimit) as Array<Record<string, unknown>>;
  }

  public listSystemAnnouncementsForAdmin(limit = 100): Array<Record<string, unknown>> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    return this.db
      .prepare(
        `SELECT a.id, a.title, a.body,
                a.created_by AS "createdBy", a.created_at AS "createdAt",
                COUNT(r.user_id) AS "readCount",
                COALESCE(t.mode, 'all') AS "audienceMode",
                COALESCE(t.recipient_count, 0) AS "recipientCount",
                COALESCE(t.send_via_bale, 0) AS "sendViaBale",
                t.filters_json AS "audienceFilters"
         FROM system_announcements a
         LEFT JOIN system_announcement_targets t ON t.announcement_id = a.id
         LEFT JOIN system_announcement_reads r ON r.announcement_id = a.id
         GROUP BY a.id
         ORDER BY a.created_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<Record<string, unknown>>;
  }

  public markSystemAnnouncementRead(
    announcementId: string,
    userId: string,
    includeTargeted = true
  ): boolean {
    const announcement = this.db
      .prepare(
        `SELECT a.id
         FROM system_announcements a
         LEFT JOIN system_announcement_targets t ON t.announcement_id = a.id
         WHERE a.id = ?
           AND (
             t.announcement_id IS NULL OR t.mode = 'all' OR
             (? = 1 AND EXISTS (
               SELECT 1 FROM system_announcement_recipients recipient
               WHERE recipient.announcement_id = a.id AND recipient.user_id = ?
             ))
           )`
      )
      .get(announcementId, includeTargeted ? 1 : 0, userId);
    if (!announcement) return false;
    this.db
      .prepare(
        `INSERT OR IGNORE INTO system_announcement_reads
          (announcement_id, user_id, read_at)
         VALUES (?, ?, ?)`
      )
      .run(announcementId, userId, new Date().toISOString());
    return true;
  }

  public dismissSystemAnnouncement(
    announcementId: string,
    userId: string,
    includeTargeted = true
  ): boolean {
    const announcement = this.db
      .prepare(
        `SELECT a.id
         FROM system_announcements a
         LEFT JOIN system_announcement_targets t ON t.announcement_id = a.id
         WHERE a.id = ?
           AND (
             t.announcement_id IS NULL OR t.mode = 'all' OR
             (? = 1 AND EXISTS (
               SELECT 1 FROM system_announcement_recipients recipient
               WHERE recipient.announcement_id = a.id AND recipient.user_id = ?
             ))
           )`
      )
      .get(announcementId, includeTargeted ? 1 : 0, userId);
    if (!announcement) return false;
    this.db
      .prepare(
        `INSERT OR IGNORE INTO system_announcement_dismissals
          (announcement_id, user_id, dismissed_at)
         VALUES (?, ?, ?)`
      )
      .run(announcementId, userId, new Date().toISOString());
    return true;
  }

  public getGlobalStateKey<T = unknown>(stateKey: string): T | null {
    const cleanKey = String(stateKey || '').trim().slice(0, 100);
    if (!cleanKey) return null;
    const row = this.db
      .prepare('SELECT value_json FROM global_app_state WHERE state_key = ?')
      .get(cleanKey) as { value_json?: string } | undefined;
    return this.safeJsonParse<T>(row?.value_json);
  }

  public setGlobalStateKey(stateKey: string, value: unknown): void {
    const cleanKey = String(stateKey || '').trim().slice(0, 100);
    if (!cleanKey) return;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO global_app_state (state_key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(state_key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`
      )
      .run(cleanKey, JSON.stringify(value ?? null), now);
  }

  public listAdminDossiersData(): {
    users: Array<{
      scopeKey: string;
      profile: Record<string, unknown>;
      activity: Record<string, unknown> | null;
      updatedAt: string;
    }>;
    adminReviews: Record<string, unknown>;
  } {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, profile_json, activity_json, updated_at
         FROM user_accounts_state
         WHERE profile_json IS NOT NULL AND profile_json != ''
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const users: Array<{
      scopeKey: string;
      profile: Record<string, unknown>;
      activity: Record<string, unknown> | null;
      updatedAt: string;
    }> = [];
    const seenUserIds = new Set<string>();

    for (const r of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json);
      if (!profile || !profile.id) continue;
      const uid = String(profile.id);
      seenUserIds.add(uid);
      users.push({
        scopeKey: String(r.account_scope_key || ''),
        profile,
        activity: this.safeJsonParse<Record<string, unknown>>(r.activity_json),
        updatedAt: String(r.updated_at || ''),
      });
    }

    // Merge legacy users_registry + activities_registry rows not yet in user_accounts_state
    const legacyUsers = this.db
      .prepare('SELECT user_id, phone, profile_json, updated_at FROM users_registry ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const legacyActs = this.db
      .prepare('SELECT user_id, activity_json FROM activities_registry')
      .all() as Array<Record<string, unknown>>;
    const actByUserId = new Map<string, Record<string, unknown>>();
    for (const a of legacyActs) {
      const parsed = this.safeJsonParse<Record<string, unknown>>(a.activity_json);
      if (parsed) actByUserId.set(String(a.user_id || ''), parsed);
    }

    for (const u of legacyUsers) {
      const profile = this.safeJsonParse<Record<string, unknown>>(u.profile_json);
      if (!profile || !profile.id) continue;
      const uid = String(profile.id);
      if (seenUserIds.has(uid)) continue;
      seenUserIds.add(uid);
      users.push({
        scopeKey: `phone_${String(u.phone || uid).replace(/[^a-zA-Z0-9_-]/g, '')}`,
        profile,
        activity: actByUserId.get(uid) || null,
        updatedAt: String(u.updated_at || ''),
      });
    }

    return {
      users,
      adminReviews: this.getAdminReviews(),
    };
  }

  public listAdminUsersDirectory(): {
    users: Array<Record<string, unknown>>;
    stats: {
      totalUsers: number;
      shahkarVerifiedCount: number;
      identityVerifiedCount: number;
      activeWithCardsCount: number;
      totalCardsCount: number;
      totalEnvironmentsCount: number;
    };
  } {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, user_id, phone, identifier_value, profile_json,
                activity_json, social_profile_json, direct_messages_json,
                explore_interactions_json, updated_at
         FROM user_accounts_state
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    // Count feedback reports per user/phone
    const fbRows = this.db
      .prepare(
        `SELECT reporter_user_id, reporter_phone, COUNT(*) as cnt
         FROM feedback_reports
         GROUP BY reporter_user_id, reporter_phone`
      )
      .all() as Array<{ reporter_user_id?: string; reporter_phone?: string; cnt?: number }>;

    const fbByUserId = new Map<string, number>();
    const fbByPhone = new Map<string, number>();
    for (const f of fbRows) {
      const c = Number(f.cnt || 0);
      if (f.reporter_user_id) {
        fbByUserId.set(f.reporter_user_id, (fbByUserId.get(f.reporter_user_id) || 0) + c);
      }
      if (f.reporter_phone) {
        fbByPhone.set(f.reporter_phone, (fbByPhone.get(f.reporter_phone) || 0) + c);
      }
    }

    const seenUserIds = new Set<string>();
    const reviews = this.getAdminReviews() as Record<string, { status: string }>;
    const users: Array<Record<string, unknown>> = [];

    const pushUser = (
      scopeKey: string,
      profile: Record<string, unknown>,
      activity: Record<string, unknown> | null,
      social: Record<string, unknown> | null,
      direct: Record<string, unknown> | null,
      explore: Record<string, unknown> | null,
      updatedAt: string
    ) => {
      const userId = String(profile.id || scopeKey || '');
      if (!userId || seenUserIds.has(userId)) return;
      seenUserIds.add(userId);

      const firstName = String(profile.firstName || '').trim();
      const lastName = String(profile.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim() || 'کاربر اشراق';
      const initials = `${firstName[0] || ''}${lastName[0] || ''}`.trim() || 'ا';
      const phone = String(profile.phone || '').trim();
      const identifierValue = String(profile.identifierValue || '').trim();
      const province = String(profile.province || '').trim() || 'ثبت نشده';
      const seminaryStatus = String(profile.seminaryStatus || 'non_seminary');
      const educationSummary =
        seminaryStatus === 'seminary'
          ? [profile.seminaryLevel, profile.seminaryDegreeStatus].filter(Boolean).join(' · ') ||
            'حوزوی'
          : [profile.nonSeminaryEducation, profile.alternativeCertificate]
              .filter(Boolean)
              .join(' · ') || 'غیرحوزوی';

      const cards = Array.isArray(activity?.profileCards)
        ? (activity.profileCards as Array<Record<string, unknown>>)
        : [];
      const rolesSet = new Set<string>();
      const skillsSet = new Set<string>();
      let environmentsCount = 0;
      let verifiedEnvsCount = 0;

      for (const c of cards) {
        if (Array.isArray(c.detectedRoles)) {
          for (const rl of c.detectedRoles) {
            if (typeof rl === 'string' && rl.trim()) rolesSet.add(rl.trim());
          }
        } else if (typeof c.detectedRole === 'string' && c.detectedRole.trim()) {
          rolesSet.add(c.detectedRole.trim());
        }
        if (Array.isArray(c.detectedSkills)) {
          for (const sk of c.detectedSkills) {
            if (typeof sk === 'string' && sk.trim()) skillsSet.add(sk.trim());
          }
        }
        const envs = Array.isArray(c.environments)
          ? (c.environments as Array<Record<string, unknown>>)
          : [];
        environmentsCount += envs.length;
        verifiedEnvsCount += envs.filter((e) => e.verificationStatus === 'verified').length;
      }

      const username =
        String(social?.username || '').trim() || `eshragh_${phone.slice(-4) || '1404'}`;
      const groups = Array.isArray(social?.groups)
        ? (social.groups as unknown[]).filter((g): g is string => typeof g === 'string')
        : [];
      const threads = Array.isArray(direct?.threads) ? direct.threads : [];
      const savedExplore = Array.isArray(explore?.savedItemIds) ? explore.savedItemIds : [];
      const feedbackReportsCount = Math.max(
        fbByUserId.get(userId) || 0,
        phone ? fbByPhone.get(phone) || 0 : 0
      );

      users.push({
        scopeKey,
        userId,
        phone,
        identifierValue,
        identifierType: String(profile.identifierType || 'national_code'),
        nationality: String(profile.nationality || 'iranian'),
        firstName,
        lastName,
        fullName,
        initials,
        province,
        seminaryStatus,
        educationSummary,
        shahkarVerified: Boolean(profile.shahkarVerified),
        identityVerified: (reviews['live-identity-' + profile.id]?.status ??
          (profile.shahkarVerified ? 'verified' : 'pending')) === 'verified',
        shahkarTrackingId: String(profile.shahkarTrackingId || ''),
        status: String(profile.status || 'initial_info'),
        username,
        bio: String(social?.bio || ''),
        avatarDataUrl:
          typeof social?.avatarDataUrl === 'string' &&
          social.avatarDataUrl.startsWith('data:image/')
            ? social.avatarDataUrl
            : null,
        groups,
        followersCount: typeof social?.followersCount === 'number' ? social.followersCount : 0,
        activitiesCount: cards.length,
        environmentsCount,
        verifiedEnvsCount,
        roles: Array.from(rolesSet),
        skills: Array.from(skillsSet),
        directThreadsCount: threads.length,
        savedExploreCount: savedExplore.length,
        feedbackReportsCount,
        createdAt: String(profile.createdAt || updatedAt || ''),
        updatedAt: String(updatedAt || profile.updatedAt || ''),
        profile,
        activity,
      });
    };

    for (const r of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json);
      if (!profile) continue;
      pushUser(
        String(r.account_scope_key || ''),
        profile,
        this.safeJsonParse<Record<string, unknown>>(r.activity_json),
        this.safeJsonParse<Record<string, unknown>>(r.social_profile_json),
        this.safeJsonParse<Record<string, unknown>>(r.direct_messages_json),
        this.safeJsonParse<Record<string, unknown>>(r.explore_interactions_json),
        String(r.updated_at || '')
      );
    }

    // Merge any legacy users_registry rows not yet in user_accounts_state
    const legacyUsers = this.db
      .prepare('SELECT user_id, phone, profile_json, updated_at FROM users_registry ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const legacyActs = this.db
      .prepare('SELECT user_id, activity_json FROM activities_registry')
      .all() as Array<Record<string, unknown>>;
    const actMap = new Map<string, Record<string, unknown>>();
    for (const a of legacyActs) {
      const parsed = this.safeJsonParse<Record<string, unknown>>(a.activity_json);
      if (parsed) actMap.set(String(a.user_id || ''), parsed);
    }
    for (const u of legacyUsers) {
      const profile = this.safeJsonParse<Record<string, unknown>>(u.profile_json);
      if (!profile) continue;
      const uid = String(profile.id || u.user_id || '');
      const scope = `phone_${String(u.phone || uid).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      pushUser(scope, profile, actMap.get(uid) || null, null, null, null, String(u.updated_at || ''));
    }

    return {
      users,
      stats: {
        totalUsers: users.length,
        shahkarVerifiedCount: users.filter((u) => Boolean(u.shahkarVerified)).length,
        identityVerifiedCount: users.filter((user) => user.identityVerified).length,
        activeWithCardsCount: users.filter((u) => Number(u.activitiesCount || 0) > 0).length,
        totalCardsCount: users.reduce((acc, u) => acc + Number(u.activitiesCount || 0), 0),
        totalEnvironmentsCount: users.reduce((acc, u) => acc + Number(u.environmentsCount || 0), 0),
      },
    };
  }

  public deleteUserAccountByScope(scopeKey: string, actor = 'مدیر سامانه'): boolean {
    const cleanScope = String(scopeKey || '').trim();
    if (!cleanScope) return false;

    const existing = this.db
      .prepare('SELECT user_id, phone FROM user_accounts_state WHERE account_scope_key = ?')
      .get(cleanScope) as { user_id?: string; phone?: string } | undefined;

    const userId = existing?.user_id || `usr_${cleanScope}`;
    const phone = existing?.phone || cleanScope.replace(/^phone_/, '');

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r1 = this.db
        .prepare('DELETE FROM user_accounts_state WHERE account_scope_key = ? OR user_id = ?')
        .run(cleanScope, userId);
      const r2 = this.db
        .prepare('DELETE FROM users_registry WHERE user_id = ? OR phone = ?')
        .run(userId, phone);
      const r3 = this.db
        .prepare('DELETE FROM activities_registry WHERE user_id = ? OR phone = ?')
        .run(userId, phone);

      const totalDeleted =
        Number(r1.changes || 0) + Number(r2.changes || 0) + Number(r3.changes || 0);
      if (totalDeleted > 0) {
        this.logAudit(
          'user_account',
          userId,
          'deleted',
          actor,
          `حذف حساب کاربری ${phone || cleanScope} از دیتابیس توسط مدیریت`
        );
      }
      this.db.exec('COMMIT');
      return totalDeleted > 0;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public listPublicExploreFeed(): Array<{
    userId: string;
    fullName: string;
    identityVerified: boolean;
    username: string;
    initials: string;
    province: string;
    groups: string[];
    followersCount: number;
    avatarDataUrl: string | null;
    profileCards: Array<Record<string, unknown>>;
  }> {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, user_id, phone, profile_json, activity_json, social_profile_json
         FROM user_accounts_state
         WHERE activity_json IS NOT NULL AND activity_json != ''
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const reviews = this.getAdminReviews() as Record<string, { status: string }>;
    const seenUserIds = new Set<string>();
    const feed: Array<{
      userId: string;
      identityVerified: boolean;
      fullName: string;
      username: string;
      initials: string;
      province: string;
      groups: string[];
      followersCount: number;
      avatarDataUrl: string | null;
      profileCards: Array<Record<string, unknown>>;
    }> = [];

    for (const r of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json) || {};
      const activity = this.safeJsonParse<Record<string, unknown>>(r.activity_json);
      const social = this.safeJsonParse<Record<string, unknown>>(r.social_profile_json) || {};
      const cards = Array.isArray(activity?.profileCards)
        ? (activity.profileCards as Array<Record<string, unknown>>)
        : [];
      if (cards.length === 0) continue;
      const publicCards = cards.map((card) => ({
        ...card,
        ...(Array.isArray(card.roleSkillVerdicts)
          ? {
              roleSkillVerdicts: (
                card.roleSkillVerdicts as Array<Record<string, unknown>>
              ).map((verdict) => {
                const publicVerdict = { ...verdict };
                delete publicVerdict.verificationHistory;
                return publicVerdict;
              }),
            }
          : {}),
      }));

      const userId = String(profile.id || r.user_id || r.account_scope_key || '');
      if (!userId || seenUserIds.has(userId)) continue;
      seenUserIds.add(userId);

      const firstName = String(profile.firstName || '').trim();
      const lastName = String(profile.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim() || 'کنشگر اشراق';
      const initials = `${firstName[0] || ''}${lastName[0] || ''}`.trim() || 'ا';
      const phoneStr = String(profile.phone || r.phone || '');
      const fallbackSuffix = phoneStr.slice(-4) || userId.slice(-4) || '1404';
      const username = String(social.username || '').trim() || `eshragh_${fallbackSuffix}`;
      const province = String(profile.province || '').trim() || 'ثبت نشده';
      const groups = Array.isArray(social.groups)
        ? social.groups.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        : [];
      const followersCount =
        typeof social.followersCount === 'number' && Number.isFinite(social.followersCount)
          ? Math.max(0, Math.round(social.followersCount))
          : 0;
      const avatarDataUrl =
        typeof social.avatarDataUrl === 'string' && social.avatarDataUrl.startsWith('data:image/')
          ? social.avatarDataUrl
          : null;

      feed.push({
        userId,
        identityVerified: (reviews['live-identity-' + userId]?.status ??
          (profile.shahkarVerified ? 'verified' : 'pending')) === 'verified',
        fullName,
        username,
        initials,
        province,
        groups,
        followersCount,
        avatarDataUrl,
        profileCards: publicCards,
      });
    }

    return feed;
  }

  public listPublicExploreProfiles(): Array<{
    userId: string;
    fullName: string;
    username: string;
    initials: string;
    province: string;
    bio: string;
    identityVerified: boolean;
    groups: string[];
    followersCount: number;
    avatarDataUrl: string | null;
    activitiesCount: number;
    verifiedEnvironmentsCount: number;
    roles: string[];
    skills: string[];
  }> {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, user_id, phone, profile_json, activity_json, social_profile_json
         FROM user_accounts_state
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const reviews = this.getAdminReviews() as Record<string, { status: string }>;
    const seenUserIds = new Set<string>();
    const profiles: Array<{
      userId: string;
      fullName: string;
      username: string;
      initials: string;
      province: string;
      bio: string;
      identityVerified: boolean;
      groups: string[];
      followersCount: number;
      avatarDataUrl: string | null;
      activitiesCount: number;
      verifiedEnvironmentsCount: number;
      roles: string[];
      skills: string[];
    }> = [];

    for (const r of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json) || {};
      const activity = this.safeJsonParse<Record<string, unknown>>(r.activity_json) || {};
      const social = this.safeJsonParse<Record<string, unknown>>(r.social_profile_json) || {};

      const userId = String(profile.id || r.user_id || r.account_scope_key || '').trim();
      if (!userId || seenUserIds.has(userId)) continue;
      seenUserIds.add(userId);

      const firstName = String(profile.firstName || '').trim();
      const lastName = String(profile.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim() || 'کنشگر اشراق';
      const initials = `${firstName[0] || ''}${lastName[0] || ''}`.trim() || 'ا';
      const phoneStr = String(profile.phone || r.phone || '');
      const fallbackSuffix = phoneStr.slice(-4) || userId.slice(-4) || '1404';
      const username = String(social.username || '').trim() || `eshragh_${fallbackSuffix}`;
      const province = String(profile.province || '').trim() || 'ثبت نشده';
      const bio = String(social.bio || '').trim();
      const groups = Array.isArray(social.groups)
        ? social.groups.filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        : [];
      const followersCount =
        typeof social.followersCount === 'number' && Number.isFinite(social.followersCount)
          ? Math.max(0, Math.round(social.followersCount))
          : 0;
      const avatarDataUrl =
        typeof social.avatarDataUrl === 'string' && social.avatarDataUrl.startsWith('data:image/')
          ? social.avatarDataUrl
          : null;

      const cards = Array.isArray(activity.profileCards)
        ? (activity.profileCards as Array<Record<string, unknown>>)
        : [];
      const roleSet = new Set<string>();
      const skillSet = new Set<string>();
      const envSet = new Set<string>();

      for (const card of cards) {
        if (typeof card.detectedRole === 'string' && card.detectedRole.trim()) {
          roleSet.add(card.detectedRole.trim());
        }
        if (Array.isArray(card.detectedRoles)) {
          for (const role of card.detectedRoles) {
            if (typeof role === 'string' && role.trim()) roleSet.add(role.trim());
          }
        }
        if (Array.isArray(card.detectedSkills)) {
          for (const skill of card.detectedSkills) {
            if (typeof skill === 'string' && skill.trim()) skillSet.add(skill.trim());
          }
        }
        if (Array.isArray(card.environments)) {
          for (const env of card.environments as Array<Record<string, unknown>>) {
            const envId = String(env.id || env.url || env.title || '');
            const reviewKey = `live-env-${userId}-${card.id}-${env.id}`;
            const isVerified =
              env.verificationStatus === 'verified' ||
              reviews[reviewKey]?.status === 'verified';
            if (isVerified && envId) envSet.add(envId);
          }
        }
      }

      profiles.push({
        userId,
        fullName,
        username,
        initials,
        province,
        bio,
        identityVerified:
          (reviews['live-identity-' + userId]?.status ??
            (profile.shahkarVerified ? 'verified' : 'pending')) === 'verified',
        groups,
        followersCount,
        avatarDataUrl,
        activitiesCount: cards.length,
        verifiedEnvironmentsCount: envSet.size,
        roles: Array.from(roleSet),
        skills: Array.from(skillSet),
      });
    }

    return profiles;
  }

  public getDefaultUiContentConfig(): UiContentConfig {
    return {
      brandLogoUrl: '/assets/logo-eshragh.svg',
      brandTitleImageUrl: '/assets/title-eshragh.png',
      authLoginTabLabel: 'ورود',
      authRegisterTabLabel: 'ثبت‌نام',
      authLoginButtonLabel: 'ورود به سامانه',
      authOtherMethodsTitle: 'مسیرهای دیگر ورود',
      authBaleButtonLabel: 'ورود با بله',
      authOtpButtonLabel: 'رمز یک‌بارمصرف پیامکی',
      authGovGatewayButtonLabel: 'درگاه دولت من',
      authHawzahButtonLabel: 'مرکز خدمات حوزه',
      authRegisterCharterTitle: 'معرفی اشراق و امضای عهدنامه',
      authRegisterCharterText:
        'شبکه کنشگری رسانه‌ای اشراق بستری برای شناسایی، هم‌افزایی، ارزیابی حرفه‌ای و شبکه‌سازی کنشگران، آفرینشگران، توزیع‌گران و پژوهشگران فضای مجازی در راستای جهاد تبیین و ترویج معارف دینی است.\nعضویت در شبکه اشراق به معنای تعهد به اصالت محتوا، صداقت در ارائه مستندات و آثار، رعایت اخلاق حرفه‌ای رسانه‌ای، پایبندی به قوانین جمهوری اسلامی ایران و مشارکت فعال در هم‌افزایی شبکه‌ای است.\nبا امضای این عهدنامه متعهد می‌شوید اطلاعات هویتی و شواهد فعالیت‌های خود را به‌درستی ثبت کرده و در جهت ارتقای کیفی جریان رسانه‌ای مؤمن و انقلابی همکاری نمایید.',
      authRegisterCharterMoreLabel: 'بیشتر...',
      authRegisterCharterLessLabel: 'بستن متن',
      authRegisterCharterCheckboxLabel: 'موارد ذکر شده را مطالعه کردم و عهدنامه را امضا می‌کنم.',
      authRegisterSubmitLabel: 'تطبیق شاهکار و ادامه',
      authRegisterOtherMethodsTitle: 'ثبت‌نام از مسیرهای دیگر',
      authRegisterGovButtonLabel: 'ثبت‌نام از درگاه دولت',
      authRegisterHawzahButtonLabel: 'ثبت‌نام از درگاه مرکز خدمات حوزه',
      authShahkarFallbackNotice:
        'تطبیق خودکار شاهکار انجام نشد؛ لطفاً مشخصات هویتی خود را کامل کرده و تصویر یکی از مدارک هویتی (صفحه نخست شناسنامه یا کارت ملی) را جهت احراز بارگذاری نمایید.',
      authShahkarDocUploadLabel: 'بارگذاری تصویر مدرک هویتی (صفحه نخست شناسنامه یا کارت ملی) — الزامی',
      updatedBy: 'سیستم',
      updatedAt: new Date().toISOString(),
    };
  }

  public getUiContentConfig(): UiContentConfig {
    const defaults = this.getDefaultUiContentConfig();
    const row = this.db
      .prepare('SELECT payload_json, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?')
      .get('ui_content_config') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') return defaults;
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<UiContentConfig>;
      return {
        ...defaults,
        ...parsed,
        updatedBy: String(row.updated_by || parsed.updatedBy || defaults.updatedBy),
        updatedAt: String(row.updated_at || parsed.updatedAt || defaults.updatedAt),
      };
    } catch {
      return defaults;
    }
  }

  public saveUiContentConfig(
    input: Partial<UiContentConfig>,
    updatedBy: string
  ): UiContentConfig {
    const current = this.getUiContentConfig();
    const now = new Date().toISOString();
    const merged: UiContentConfig = {
      ...current,
      ...input,
      updatedBy: updatedBy || 'دولوپر',
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES ('ui_content_config', 1, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = evaluation_policy_store.version + 1,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public getDefaultPeerReviewSystemConfig(): PeerReviewSystemConfig {
    return {
      weights: { A: 3, B: 2, C: 1.5, public: 1 },
      positiveScoreThreshold: 50,
      ownerPositiveBasePoints: 10,
      ownerNegativePenaltyBasePoints: 5,
      evaluatorReviewRewardPoints: 15,
      publicCommentRewardPoints: 5,
      publicCommentDailyCap: 25,
      specialistBadgeThresholdCards: 5,
      specialistRoleTagOptions: [
        'آفرینشگر و طراح گرافیک',
        'توزیع‌گر و مدیر رسانه',
        'مستندساز و تدوین‌گر',
        'نویسنده و روایتگر',
        'توسعه‌دهنده ابزار دیجیتال',
        'پژوهشگر و محتواساز دینی',
        'پیشران و راهبر پویش',
      ],
      updatedBy: 'سیستم',
      updatedAt: new Date().toISOString(),
    };
  }

  public getPeerReviewSystemConfig(): PeerReviewSystemConfig {
    const defaults = this.getDefaultPeerReviewSystemConfig();
    const row = this.db
      .prepare('SELECT payload_json, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?')
      .get('peer_review_system') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') return defaults;
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<PeerReviewSystemConfig>;
      return {
        ...defaults,
        ...parsed,
        weights: {
          ...defaults.weights,
          ...(parsed.weights || {}),
        },
        specialistRoleTagOptions:
          Array.isArray(parsed.specialistRoleTagOptions) && parsed.specialistRoleTagOptions.length > 0
            ? parsed.specialistRoleTagOptions
            : defaults.specialistRoleTagOptions,
        updatedBy: String(row.updated_by || parsed.updatedBy || defaults.updatedBy),
        updatedAt: String(row.updated_at || parsed.updatedAt || defaults.updatedAt),
      };
    } catch {
      return defaults;
    }
  }

  public savePeerReviewSystemConfig(
    input: Partial<PeerReviewSystemConfig>,
    updatedBy: string
  ): PeerReviewSystemConfig {
    const current = this.getPeerReviewSystemConfig();
    const now = new Date().toISOString();
    const merged: PeerReviewSystemConfig = {
      ...current,
      ...input,
      weights: {
        ...current.weights,
        ...(input.weights || {}),
      },
      updatedBy: updatedBy || 'سوپرادمین',
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES ('peer_review_system', 1, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = evaluation_policy_store.version + 1,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public getDefaultRoleManagementMatrix(): RoleManagementMatrixConfig {
    return {
      roles: {
        developer: {
          canAccessAdminPanel: true,
          canEditCoreSettings: true,
          canManageRoles: true,
          canVerifyStage1: true,
          canEvaluateOfficial: true,
          canEvaluateCards: true,
          canAuditEvaluations: true,
          canVetoOrRejectAnyEvaluation: true,
          canVetoPublicComments: true,
          canTagSpecialistRoles: true,
          canPublishAnnouncements: true,
          canManageUsers: true,
        },
        general_manager: {
          canAccessAdminPanel: true,
          canEditCoreSettings: true,
          canManageRoles: true,
          canVerifyStage1: true,
          canEvaluateOfficial: true,
          canEvaluateCards: true,
          canAuditEvaluations: true,
          canVetoOrRejectAnyEvaluation: true,
          canVetoPublicComments: true,
          canTagSpecialistRoles: true,
          canPublishAnnouncements: true,
          canManageUsers: true,
        },
        official_expert: {
          canAccessAdminPanel: true,
          canEditCoreSettings: false,
          canManageRoles: false,
          canVerifyStage1: true,
          canEvaluateOfficial: true,
          canEvaluateCards: true,
          canAuditEvaluations: true,
          canVetoOrRejectAnyEvaluation: true,
          canVetoPublicComments: true,
          canTagSpecialistRoles: true,
          canPublishAnnouncements: false,
          canManageUsers: false,
        },
        activist_A: {
          canAccessAdminPanel: false,
          canEditCoreSettings: false,
          canManageRoles: false,
          canVerifyStage1: false,
          canEvaluateOfficial: false,
          canEvaluateCards: true,
          canAuditEvaluations: false,
          canVetoOrRejectAnyEvaluation: false,
          canVetoPublicComments: true,
          canTagSpecialistRoles: true,
          canPublishAnnouncements: false,
          canManageUsers: false,
        },
        activist_B: {
          canAccessAdminPanel: false,
          canEditCoreSettings: false,
          canManageRoles: false,
          canVerifyStage1: false,
          canEvaluateOfficial: false,
          canEvaluateCards: true,
          canAuditEvaluations: false,
          canVetoOrRejectAnyEvaluation: false,
          canVetoPublicComments: false,
          canTagSpecialistRoles: true,
          canPublishAnnouncements: false,
          canManageUsers: false,
        },
        activist_CD: {
          canAccessAdminPanel: false,
          canEditCoreSettings: false,
          canManageRoles: false,
          canVerifyStage1: false,
          canEvaluateOfficial: false,
          canEvaluateCards: false,
          canAuditEvaluations: false,
          canVetoOrRejectAnyEvaluation: false,
          canVetoPublicComments: false,
          canTagSpecialistRoles: false,
          canPublishAnnouncements: false,
          canManageUsers: false,
        },
      },
      updatedBy: 'سیستم',
      updatedAt: new Date().toISOString(),
    };
  }

  public getRoleManagementMatrix(): RoleManagementMatrixConfig {
    const defaults = this.getDefaultRoleManagementMatrix();
    const row = this.db
      .prepare('SELECT payload_json, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?')
      .get('role_management_matrix') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') return defaults;
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<RoleManagementMatrixConfig>;
      const mergedRoles: Record<RoleMatrixKey, RolePermissionSet> = {
        developer: { ...defaults.roles.developer, ...(parsed.roles?.developer || {}) },
        general_manager: {
          ...defaults.roles.general_manager,
          ...(parsed.roles?.general_manager || {}),
        },
        official_expert: {
          ...defaults.roles.official_expert,
          ...(parsed.roles?.official_expert || {}),
        },
        activist_A: { ...defaults.roles.activist_A, ...(parsed.roles?.activist_A || {}) },
        activist_B: { ...defaults.roles.activist_B, ...(parsed.roles?.activist_B || {}) },
        activist_CD: { ...defaults.roles.activist_CD, ...(parsed.roles?.activist_CD || {}) },
      };
      return {
        roles: mergedRoles,
        updatedBy: String(row.updated_by || parsed.updatedBy || defaults.updatedBy),
        updatedAt: String(row.updated_at || parsed.updatedAt || defaults.updatedAt),
      };
    } catch {
      return defaults;
    }
  }

  public saveRoleManagementMatrix(
    input: Partial<RoleManagementMatrixConfig>,
    updatedBy: string
  ): RoleManagementMatrixConfig {
    const current = this.getRoleManagementMatrix();
    const now = new Date().toISOString();
    const nextRoles: Record<RoleMatrixKey, RolePermissionSet> = {
      developer: { ...current.roles.developer, ...(input.roles?.developer || {}) },
      general_manager: {
        ...current.roles.general_manager,
        ...(input.roles?.general_manager || {}),
      },
      official_expert: {
        ...current.roles.official_expert,
        ...(input.roles?.official_expert || {}),
      },
      activist_A: { ...current.roles.activist_A, ...(input.roles?.activist_A || {}) },
      activist_B: { ...current.roles.activist_B, ...(input.roles?.activist_B || {}) },
      activist_CD: { ...current.roles.activist_CD, ...(input.roles?.activist_CD || {}) },
    };
    // Guarantee Developer always retains core management + expert/evaluator rights
    nextRoles.developer.canManageRoles = true;
    nextRoles.developer.canEditCoreSettings = true;
    nextRoles.developer.canAccessAdminPanel = true;

    const merged: RoleManagementMatrixConfig = {
      roles: nextRoles,
      updatedBy: updatedBy || 'توسعه‌دهنده',
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES ('role_management_matrix', 1, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = evaluation_policy_store.version + 1,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public getEffectivePermissionsForUser(scopeKey?: string, userId?: string): RolePermissionSet {
    const matrix = this.getRoleManagementMatrix();
    const entityRole = this.resolveUserEntityRole(scopeKey, userId);
    if (entityRole === 'developer') return matrix.roles.developer;
    if (entityRole === 'general_manager') return matrix.roles.general_manager;
    if (entityRole === 'official_expert') return matrix.roles.official_expert;
    const highest = this.getHighestSkillGradeForUser(scopeKey, userId);
    if (highest === 'A') return matrix.roles.activist_A;
    if (highest === 'B') return matrix.roles.activist_B;
    return matrix.roles.activist_CD;
  }

  public listUserEntityRoles(): UserEntityAssignmentRecord[] {
    const rows = this.db
      .prepare(
        `SELECT phone, full_name, entity_role, note, updated_by, updated_at
         FROM user_entity_roles
         ORDER BY CASE entity_role
           WHEN 'developer' THEN 1
           WHEN 'general_manager' THEN 2
           WHEN 'official_expert' THEN 3
           ELSE 4 END, phone ASC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      phone: String(r.phone || ''),
      fullName: String(r.full_name || ''),
      entityRole: String(r.entity_role || 'activist') as UserEntityRole,
      note: String(r.note || ''),
      updatedBy: String(r.updated_by || ''),
      updatedAt: String(r.updated_at || ''),
    }));
  }

  public upsertUserEntityRole(input: {
    phone: string;
    fullName?: string;
    entityRole: UserEntityRole;
    note?: string;
    updatedBy?: string;
  }): UserEntityAssignmentRecord {
    const normalized = normalizePhone(String(input.phone || ''));
    if (!/^09\d{9}$/.test(normalized)) {
      throw new Error('شماره موبایل معتبر ۱۱ رقمی الزامی است.');
    }
    const now = new Date().toISOString();
    const updatedBy = String(input.updatedBy || 'توسعه‌دهنده').trim();
    this.db
      .prepare(
        `INSERT INTO user_entity_roles (phone, full_name, entity_role, note, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(phone) DO UPDATE SET
           full_name = CASE WHEN excluded.full_name <> '' THEN excluded.full_name ELSE user_entity_roles.full_name END,
           entity_role = excluded.entity_role,
           note = excluded.note,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run(
        normalized,
        String(input.fullName || '').trim().slice(0, 120),
        input.entityRole,
        String(input.note || '').trim().slice(0, 300),
        updatedBy,
        now
      );

    // Keep system_admins synced for developer & general_manager so admin features work seamlessly
    if (input.entityRole === 'developer' || input.entityRole === 'general_manager') {
      this.db
        .prepare(
          `INSERT INTO system_admins (phone, role, source, created_at, updated_at)
           VALUES (?, 'root', 'entity-role', ?, ?)
           ON CONFLICT(phone) DO UPDATE SET role = 'root', updated_at = excluded.updated_at`
        )
        .run(normalized, now, now);
    }

    const row = this.db
      .prepare('SELECT * FROM user_entity_roles WHERE phone = ?')
      .get(normalized) as Record<string, unknown>;
    return {
      phone: String(row.phone || ''),
      fullName: String(row.full_name || ''),
      entityRole: String(row.entity_role || 'activist') as UserEntityRole,
      note: String(row.note || ''),
      updatedBy: String(row.updated_by || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  public deleteUserEntityRole(phone: string): boolean {
    const normalized = normalizePhone(String(phone || ''));
    if (normalized === '09112713098') {
      throw new Error('حذف نقش توسعه‌دهنده اصلی سامانه مجاز نیست.');
    }
    const res = this.db.prepare('DELETE FROM user_entity_roles WHERE phone = ?').run(normalized);
    return Number(res.changes || 0) > 0;
  }

  public resolveUserEntityRole(scopeKey?: string, userId?: string): UserEntityRole {
    const raw = String(scopeKey || '').trim();
    const digits = raw.replace(/\D/g, '');
    const normalizedPhone = digits.length >= 10 ? normalizePhone(digits) : '';

    if (normalizedPhone) {
      const roleRow = this.db
        .prepare('SELECT entity_role FROM user_entity_roles WHERE phone = ?')
        .get(normalizedPhone) as { entity_role?: string } | undefined;
      if (roleRow?.entity_role) {
        return roleRow.entity_role as UserEntityRole;
      }
      const adminRow = this.db
        .prepare('SELECT role FROM system_admins WHERE phone = ?')
        .get(normalizedPhone) as { role?: string } | undefined;
      if (adminRow?.role) return 'general_manager';
    }
    if (userId) {
      const acc = this.db
        .prepare('SELECT phone FROM user_accounts_state WHERE user_id = ?')
        .get(userId) as { phone?: string } | undefined;
      if (acc?.phone) {
        const p = normalizePhone(String(acc.phone));
        const roleRow = this.db
          .prepare('SELECT entity_role FROM user_entity_roles WHERE phone = ?')
          .get(p) as { entity_role?: string } | undefined;
        if (roleRow?.entity_role) return roleRow.entity_role as UserEntityRole;
      }
    }
    return 'activist';
  }

  public getHighestSkillGradeForUser(scopeKey?: string, userId?: string): 'A' | 'B' | 'C' | 'D' | 'none' {
    const raw = String(scopeKey || '').trim();
    const digits = raw.replace(/\D/g, '');
    const normalizedPhone = digits.length >= 10 ? normalizePhone(digits) : '';
    const clauses: string[] = [];
    const params: string[] = [];
    if (userId && userId.trim()) {
      clauses.push('user_id = ?');
      params.push(userId.trim());
    }
    if (normalizedPhone) {
      clauses.push('user_phone LIKE ?');
      params.push(`%${normalizedPhone.slice(-10)}`);
    }
    if (clauses.length === 0) return 'none';
    const rows = this.db
      .prepare(
        `SELECT grade FROM skill_evaluations_store
         WHERE (${clauses.join(' OR ')})
           AND grade IN ('A', 'B', 'C', 'D')
           AND lifecycle_status NOT IN ('stagnant_closed')`
      )
      .all(...params) as Array<{ grade?: string }>;
    const grades = new Set(rows.map((r) => String(r.grade || '')));
    if (grades.has('A')) return 'A';
    if (grades.has('B')) return 'B';
    if (grades.has('C')) return 'C';
    if (grades.has('D')) return 'D';
    return 'none';
  }

  private getHighestSkillGradeByOwnerUsername(ownerUsername?: string): 'A' | 'B' | 'C' | 'D' | 'none' {
    const clean = String(ownerUsername || '').trim().toLowerCase();
    if (!clean) return 'none';
    const accs = this.db
      .prepare('SELECT user_id, phone, social_profile_json FROM user_accounts_state')
      .all() as Array<{ user_id?: string; phone?: string; social_profile_json?: string }>;
    for (const acc of accs) {
      let uname = '';
      try {
        const sp = acc.social_profile_json ? JSON.parse(acc.social_profile_json) : {};
        uname = String(sp.username || '').trim().toLowerCase();
      } catch {
        uname = '';
      }
      if (uname && uname === clean) {
        return this.getHighestSkillGradeForUser(acc.phone ? `phone_${acc.phone}` : '', acc.user_id);
      }
    }
    return 'none';
  }

  public resolveEvaluatorTier(scopeKey?: string, userId?: string): EvaluatorTierKey {
    const entityRole = this.resolveUserEntityRole(scopeKey, userId);
    if (
      entityRole === 'developer' ||
      entityRole === 'general_manager' ||
      entityRole === 'official_expert'
    ) {
      return 'A';
    }
    const highest = this.getHighestSkillGradeForUser(scopeKey, userId);
    // Activists with Grade A or Grade B can evaluate lower levels; Grade C & D only get public star/comment!
    if (highest === 'A') return 'A';
    if (highest === 'B') return 'B';
    return 'public';
  }

  private awardPointLedger(params: {
    userKey: string;
    userName: string;
    reasonType: string;
    pointsDelta: number;
    refId: string;
    enforceDailyCap?: number;
  }): number {
    const userKey = String(params.userKey || '').trim();
    if (!userKey || !params.pointsDelta) return 0;
    const now = new Date().toISOString();
    const dayKey = now.slice(0, 10);
    let delta = Math.round(params.pointsDelta);

    if (params.enforceDailyCap && params.enforceDailyCap > 0 && delta > 0) {
      const usedRow = this.db
        .prepare(
          `SELECT COALESCE(SUM(points_delta), 0) AS used
           FROM peer_evaluation_point_ledger
           WHERE user_key = ? AND day_key = ? AND reason_type IN ('public_review', 'review_comment')`
        )
        .get(userKey, dayKey) as { used?: number } | undefined;
      const used = Number(usedRow?.used || 0);
      const remaining = Math.max(0, params.enforceDailyCap - used);
      delta = Math.min(delta, remaining);
      if (delta <= 0) return 0;
    }

    const id = `pts_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    this.db
      .prepare(
        `INSERT INTO peer_evaluation_point_ledger (id, user_key, user_name, reason_type, points_delta, ref_id, day_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userKey, params.userName || '', params.reasonType, delta, params.refId || '', dayKey, now);
    return delta;
  }

  public listExplorePeerEvaluations(): Record<
    string,
    Array<{
      id: string;
      targetType: 'product' | 'environment' | 'activity' | 'user';
      targetId: string;
      targetTitle: string;
      activityItemId: string;
      ownerUsername: string;
      evaluatorScopeKey: string;
      evaluatorUserId: string;
      evaluatorName: string;
      evaluatorUsername: string;
      reviewBox: 'evaluator' | 'public';
      evaluatorTier: EvaluatorTierKey;
      weight: number;
      roleTag: string;
      scores: {
        quantity: number;
        quality: number;
        content: number;
        environment: number;
      };
      totalScore: number;
      note: string;
      vetoed: boolean;
      vetoedBy: string;
      vetoedAt: string;
      vetoReason: string;
      comments: PeerReviewCommentItem[];
      createdAt: string;
      updatedAt: string;
    }>
  > {
    const rows = this.db
      .prepare(
        `SELECT * FROM explore_card_reviews ORDER BY created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const commentRows = this.db
      .prepare(
        `SELECT * FROM explore_review_comments ORDER BY created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const auditRows = this.db
      .prepare(
        `SELECT * FROM explore_review_meta_audits ORDER BY created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const commentsByReview = new Map<string, PeerReviewCommentItem[]>();
    for (const c of commentRows) {
      const rid = String(c.review_id || '');
      const list = commentsByReview.get(rid) || [];
      list.push({
        id: String(c.id || ''),
        reviewId: rid,
        authorScopeKey: String(c.author_scope_key || ''),
        authorName: String(c.author_name || 'کاربر'),
        authorTier: (String(c.author_tier || 'public') as EvaluatorTierKey),
        body: String(c.body || ''),
        createdAt: String(c.created_at || ''),
      });
      commentsByReview.set(rid, list);
    }

    const auditsByReview = new Map<string, PeerReviewMetaAuditItem[]>();
    for (const a of auditRows) {
      const rid = String(a.review_id || '');
      const list = auditsByReview.get(rid) || [];
      list.push({
        id: String(a.id || ''),
        reviewId: rid,
        auditorScopeKey: String(a.auditor_scope_key || ''),
        auditorName: String(a.auditor_name || 'کارشناس رسمی'),
        auditorEntityRole: (String(a.auditor_entity_role || 'official_expert') as UserEntityRole),
        accuracyScore: Number(a.accuracy_score || 0),
        verdict: (String(a.verdict || 'endorsed') as PeerReviewMetaAuditItem['verdict']),
        note: String(a.note || ''),
        createdAt: String(a.created_at || ''),
      });
      auditsByReview.set(rid, list);
    }

    const grouped: Record<string, Array<any>> = {};

    for (const r of rows) {
      const targetType: 'product' | 'environment' | 'activity' | 'user' =
        r.target_type === 'environment'
          ? 'environment'
          : r.target_type === 'activity'
            ? 'activity'
            : r.target_type === 'user'
              ? 'user'
              : 'product';
      const targetId = String(r.target_id || '');
      const key = `${targetType}:${targetId}`;
      const id = String(r.id || '');
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push({
        id,
        targetType,
        targetId,
        targetTitle: String(r.target_title || ''),
        activityItemId: String(r.activity_item_id || ''),
        ownerUsername: String(r.owner_username || ''),
        evaluatorScopeKey: String(r.evaluator_scope_key || ''),
        evaluatorUserId: String(r.evaluator_user_id || ''),
        evaluatorName: String(r.evaluator_name || 'کاربر اشراق'),
        evaluatorUsername: String(r.evaluator_username || ''),
        reviewBox: r.review_box === 'evaluator' ? 'evaluator' : 'public',
        evaluatorTier: (String(r.evaluator_tier || 'public') as EvaluatorTierKey),
        evaluatorEntityRole: (String(r.evaluator_entity_role || 'activist') as UserEntityRole),
        weight: Number(r.weight || 1),
        roleTag: String(r.role_tag || ''),
        scores: {
          quantity: Number(r.quantity_score || 0),
          quality: Number(r.quality_score || 0),
          content: Number(r.content_score || 0),
          environment: Number(r.environment_score || 0),
        },
        totalScore: Number(r.total_score || 0),
        note: String(r.note || ''),
        vetoed: Boolean(r.vetoed),
        vetoMode: String(r.veto_mode || (r.vetoed ? 'exclude_from_avg' : '')),
        vetoedBy: String(r.vetoed_by || ''),
        vetoedAt: String(r.vetoed_at || ''),
        vetoReason: String(r.veto_reason || ''),
        comments: commentsByReview.get(id) || [],
        metaAudits: auditsByReview.get(id) || [],
        createdAt: String(r.created_at || ''),
        updatedAt: String(r.updated_at || ''),
      });
    }

    return grouped;
  }

  public upsertExplorePeerEvaluation(input: {
    targetType: 'product' | 'environment' | 'activity' | 'user';
    targetId: string;
    targetTitle: string;
    activityItemId?: string;
    ownerUsername?: string;
    evaluatorScopeKey: string;
    evaluatorUserId?: string;
    evaluatorName: string;
    evaluatorUsername?: string;
    reviewBox?: 'evaluator' | 'public';
    roleTag?: string;
    scores: {
      quantity: number;
      quality: number;
      content: number;
      environment: number;
    };
    note?: string;
  }) {
    const config = this.getPeerReviewSystemConfig();
    const entityRole = this.resolveUserEntityRole(
      input.evaluatorScopeKey,
      input.evaluatorUserId
    );
    const resolvedTier = this.resolveEvaluatorTier(
      input.evaluatorScopeKey,
      input.evaluatorUserId
    );
    const requestedBox = input.reviewBox === 'evaluator' ? 'evaluator' : 'public';
    if (requestedBox === 'evaluator') {
      if (resolvedTier === 'public') {
        throw new Error(
          'کنشگران سطح ج، سطح د و کاربران عادی دسترسی ارزیابی تخصصی ندارند و فقط می‌توانند در بخش نظرات عمومی (۱ تا ۵ ستاره و نظر) مشارکت کنند.'
        );
      }
      // Hierarchical lower-level check for activist evaluators (A evaluates < A; B evaluates < B)
      if (entityRole === 'activist') {
        const targetOwnerGrade = this.getHighestSkillGradeByOwnerUsername(input.ownerUsername);
        const rankMap: Record<string, number> = { A: 4, B: 3, C: 2, D: 1, none: 0 };
        const evaluatorRank = rankMap[resolvedTier] || 0;
        const ownerRank = rankMap[targetOwnerGrade] || 0;
        if (ownerRank >= evaluatorRank) {
          throw new Error(
            `کنشگران سطح ${resolvedTier === 'A' ? 'الف' : 'ب'} فقط مجاز به ارزیابی سطوح پایین‌تر از خود هستند.`
          );
        }
      }
    }

    const effectiveBox: 'evaluator' | 'public' =
      requestedBox === 'evaluator' ? 'evaluator' : 'public';
    const effectiveTier: EvaluatorTierKey =
      effectiveBox === 'evaluator' ? resolvedTier : 'public';
    const weight = Number(config.weights[effectiveTier] ?? 1);
    const roleTag =
      effectiveBox === 'evaluator' ? String(input.roleTag || '').trim().slice(0, 80) : '';

    const clamp = (n: number) => Math.max(0, Math.min(25, Math.round(Number(n) || 0)));
    const quantity = clamp(input.scores.quantity);
    const quality = clamp(input.scores.quality);
    const content = clamp(input.scores.content);
    const environment = clamp(input.scores.environment);
    const totalScore = quantity + quality + content + environment;
    const now = new Date().toISOString();
    const recordId = `rev-${input.targetType}-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    const ownerKey = (input.ownerUsername || '').trim().slice(0, 120);
    const evaluatorKey = input.evaluatorScopeKey.trim().slice(0, 120);

    this.db
      .prepare(
        `INSERT INTO explore_card_reviews (
          id, target_type, target_id, target_title, activity_item_id, owner_username,
          evaluator_scope_key, evaluator_user_id, evaluator_name, evaluator_username,
          review_box, evaluator_tier, evaluator_entity_role, weight, role_tag,
          quantity_score, quality_score, content_score, environment_score, total_score,
          note, vetoed, veto_mode, vetoed_by, vetoed_at, veto_reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', '', '', '', ?, ?)`
      )
      .run(
        recordId,
        input.targetType,
        input.targetId,
        input.targetTitle.trim().slice(0, 240),
        (input.activityItemId || '').trim().slice(0, 180),
        ownerKey,
        evaluatorKey,
        (input.evaluatorUserId || '').trim().slice(0, 120),
        input.evaluatorName.trim().slice(0, 120),
        (input.evaluatorUsername || '').trim().slice(0, 120),
        effectiveBox,
        effectiveTier,
        entityRole,
        weight,
        roleTag,
        quantity,
        quality,
        content,
        environment,
        totalScore,
        (input.note || '').trim().slice(0, 1500),
        now,
        now
      );

    // 1. Points economy: Owner positive or negative delta proportional to weight
    let ownerPointsDelta = 0;
    if (ownerKey) {
      if (totalScore >= config.positiveScoreThreshold) {
        ownerPointsDelta = this.awardPointLedger({
          userKey: ownerKey,
          userName: ownerKey,
          reasonType: 'card_positive_feedback',
          pointsDelta: Math.round(config.ownerPositiveBasePoints * weight),
          refId: recordId,
        });
      } else {
        ownerPointsDelta = this.awardPointLedger({
          userKey: ownerKey,
          userName: ownerKey,
          reasonType: 'card_negative_feedback',
          pointsDelta: -Math.round(config.ownerNegativePenaltyBasePoints * weight),
          refId: recordId,
        });
      }
    }

    // 2. Points economy: Evaluator reward OR public user daily-capped reward
    const reviewerPointsDelta =
      effectiveBox === 'evaluator'
        ? this.awardPointLedger({
            userKey: evaluatorKey,
            userName: input.evaluatorName,
            reasonType: 'evaluator_review',
            pointsDelta: config.evaluatorReviewRewardPoints,
            refId: recordId,
          })
        : this.awardPointLedger({
            userKey: evaluatorKey,
            userName: input.evaluatorName,
            reasonType: 'public_review',
            pointsDelta: config.publicCommentRewardPoints,
            refId: recordId,
            enforceDailyCap: config.publicCommentDailyCap,
          });

    // 3. Specialist role-tag aggregation (>= 5 distinct cards grants official specialist badge!)
    let badgeGranted: { roleTag: string; distinctCardCount: number; granted: boolean } | null = null;
    if (roleTag && ownerKey) {
      const cntRow = this.db
        .prepare(
          `SELECT COUNT(DISTINCT COALESCE(NULLIF(activity_item_id, ''), target_id)) AS cnt
           FROM explore_card_reviews
           WHERE owner_username = ? AND role_tag = ? AND review_box = 'evaluator' AND vetoed = 0`
        )
        .get(ownerKey, roleTag) as { cnt?: number } | undefined;
      const distinctCount = Number(cntRow?.cnt || 0);
      const granted = distinctCount >= config.specialistBadgeThresholdCards;
      this.db
        .prepare(
          `INSERT INTO user_specialist_badges (user_key, role_tag, distinct_card_count, granted_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_key, role_tag) DO UPDATE SET
             distinct_card_count = excluded.distinct_card_count,
             granted_at = CASE WHEN user_specialist_badges.granted_at <> '' THEN user_specialist_badges.granted_at ELSE excluded.granted_at END`
        )
        .run(ownerKey, roleTag, distinctCount, granted ? now : '');
      badgeGranted = { roleTag, distinctCardCount: distinctCount, granted };
    }

    return {
      id: recordId,
      targetType: input.targetType,
      targetId: input.targetId,
      targetTitle: input.targetTitle.trim().slice(0, 240),
      activityItemId: (input.activityItemId || '').trim().slice(0, 180),
      ownerUsername: ownerKey,
      evaluatorScopeKey: evaluatorKey,
      evaluatorUserId: (input.evaluatorUserId || '').trim().slice(0, 120),
      evaluatorName: input.evaluatorName.trim().slice(0, 120),
      evaluatorUsername: (input.evaluatorUsername || '').trim().slice(0, 120),
      reviewBox: effectiveBox,
      evaluatorTier: effectiveTier,
      weight,
      roleTag,
      scores: { quantity, quality, content, environment },
      totalScore,
      note: (input.note || '').trim().slice(0, 1500),
      vetoed: false,
      vetoedBy: '',
      vetoedAt: '',
      vetoReason: '',
      comments: [] as PeerReviewCommentItem[],
      ownerPointsDelta,
      reviewerPointsDelta,
      badgeGranted,
      createdAt: now,
      updatedAt: now,
    };
  }

  public addPeerReviewComment(
    reviewId: string,
    payload: {
      authorScopeKey: string;
      authorUserId?: string;
      authorName: string;
      body: string;
    }
  ): { comment: PeerReviewCommentItem; pointsAwarded: number } {
    const cleanReviewId = String(reviewId || '').trim();
    const body = String(payload.body || '').trim().slice(0, 1000);
    if (!cleanReviewId || !body) {
      throw new Error('شناسه نقد و متن دیدگاه الزامی است.');
    }
    const revExists = this.db
      .prepare('SELECT id FROM explore_card_reviews WHERE id = ?')
      .get(cleanReviewId);
    if (!revExists) {
      throw new Error('نقد و بررسی مورد نظر یافت نشد.');
    }

    const config = this.getPeerReviewSystemConfig();
    const authorTier = this.resolveEvaluatorTier(payload.authorScopeKey, payload.authorUserId);
    const id = `rcm_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO explore_review_comments (id, review_id, author_scope_key, author_name, author_tier, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        cleanReviewId,
        payload.authorScopeKey.trim().slice(0, 120),
        payload.authorName.trim().slice(0, 120),
        authorTier,
        body,
        now
      );

    const pointsAwarded = this.awardPointLedger({
      userKey: payload.authorScopeKey,
      userName: payload.authorName,
      reasonType: 'review_comment',
      pointsDelta: config.publicCommentRewardPoints,
      refId: id,
      enforceDailyCap: config.publicCommentDailyCap,
    });

    return {
      comment: {
        id,
        reviewId: cleanReviewId,
        authorScopeKey: payload.authorScopeKey,
        authorName: payload.authorName,
        authorTier,
        body,
        createdAt: now,
      },
      pointsAwarded,
    };
  }

  public vetoPeerEvaluation(
    reviewId: string,
    payload: {
      vetoed: boolean;
      vetoMode?: 'exclude_from_avg' | 'rejected' | 'none';
      actorScopeKey: string;
      actorUserId?: string;
      actorName: string;
      reason?: string;
    }
  ): { ok: boolean; targetKey: string } {
    const entityRole = this.resolveUserEntityRole(payload.actorScopeKey, payload.actorUserId);
    const tier = this.resolveEvaluatorTier(payload.actorScopeKey, payload.actorUserId);
    const isOfficialAuthority =
      entityRole === 'developer' ||
      entityRole === 'general_manager' ||
      entityRole === 'official_expert';

    const row = this.db
      .prepare('SELECT id, target_type, target_id, review_box FROM explore_card_reviews WHERE id = ?')
      .get(reviewId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error('نظر یا ارزیابی مورد نظر یافت نشد.');
    }

    if (row.review_box === 'evaluator' && !isOfficialAuthority) {
      throw new Error(
        'وتو یا رد کامل ارزیابی‌های تخصصی فقط برای کارشناس رسمی، مدیر کل و توسعه‌دهنده مجاز است.'
      );
    }
    if (row.review_box === 'public' && !isOfficialAuthority && tier !== 'A') {
      throw new Error('فقط ارزیابان سطح الف، کارشناس رسمی و مدیران مجاز به وتوی نظرات عمومی هستند.');
    }

    const mode = payload.vetoed
      ? payload.vetoMode === 'rejected'
        ? 'rejected'
        : 'exclude_from_avg'
      : '';
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE explore_card_reviews
         SET vetoed = ?, veto_mode = ?, vetoed_by = ?, vetoed_at = ?, veto_reason = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        payload.vetoed ? 1 : 0,
        mode,
        payload.vetoed ? payload.actorName : '',
        payload.vetoed ? now : '',
        payload.vetoed
          ? String(
              payload.reason ||
                (mode === 'rejected'
                  ? 'رد کامل ارزیابی توسط کارشناس رسمی'
                  : 'وتو و حذف از معدل کارت')
            )
              .trim()
              .slice(0, 300)
          : '',
        now,
        reviewId
      );

    return {
      ok: true,
      targetKey: `${String(row.target_type)}:${String(row.target_id)}`,
    };
  }

  public auditPeerEvaluation(
    reviewId: string,
    payload: {
      auditorScopeKey: string;
      auditorUserId?: string;
      auditorName: string;
      accuracyScore: number;
      verdict: 'endorsed' | 'needs_revision' | 'vetoed_from_avg' | 'rejected';
      note?: string;
    }
  ): { audit: PeerReviewMetaAuditItem; targetKey: string } {
    const entityRole = this.resolveUserEntityRole(
      payload.auditorScopeKey,
      payload.auditorUserId
    );
    if (
      entityRole !== 'developer' &&
      entityRole !== 'general_manager' &&
      entityRole !== 'official_expert'
    ) {
      throw new Error(
        'ارزیابیِ ارزیابی‌های انجام‌شده فقط در اختیار کارشناس رسمی، مدیر کل و توسعه‌دهنده است.'
      );
    }
    const row = this.db
      .prepare('SELECT id, target_type, target_id FROM explore_card_reviews WHERE id = ?')
      .get(reviewId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error('ارزیابی مورد نظر یافت نشد.');
    }

    const id = `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    const score = Math.max(0, Math.min(100, Math.round(Number(payload.accuracyScore) || 0)));
    const note = String(payload.note || '').trim().slice(0, 1000);

    this.db
      .prepare(
        `INSERT INTO explore_review_meta_audits (
          id, review_id, auditor_scope_key, auditor_name, auditor_entity_role,
          accuracy_score, verdict, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        reviewId,
        payload.auditorScopeKey.trim().slice(0, 120),
        payload.auditorName.trim().slice(0, 120),
        entityRole,
        score,
        payload.verdict,
        note,
        now
      );

    // If verdict is vetoed_from_avg or rejected, apply it immediately to the review
    if (payload.verdict === 'vetoed_from_avg' || payload.verdict === 'rejected') {
      this.vetoPeerEvaluation(reviewId, {
        vetoed: true,
        vetoMode: payload.verdict === 'rejected' ? 'rejected' : 'exclude_from_avg',
        actorScopeKey: payload.auditorScopeKey,
        actorUserId: payload.auditorUserId,
        actorName: payload.auditorName,
        reason:
          note ||
          (payload.verdict === 'rejected'
            ? 'رد کامل ارزیابی توسط کارشناس رسمی'
            : 'وتو و حذف از معدل توسط کارشناس رسمی'),
      });
    } else if (payload.verdict === 'endorsed') {
      // Un-veto if previously vetoed and now officially endorsed
      this.db
        .prepare(
          `UPDATE explore_card_reviews
           SET vetoed = 0, veto_mode = '', vetoed_by = '', vetoed_at = '', veto_reason = '', updated_at = ?
           WHERE id = ?`
        )
        .run(now, reviewId);
    }

    return {
      audit: {
        id,
        reviewId,
        auditorScopeKey: payload.auditorScopeKey,
        auditorName: payload.auditorName,
        auditorEntityRole: entityRole,
        accuracyScore: score,
        verdict: payload.verdict,
        note,
        createdAt: now,
      },
      targetKey: `${String(row.target_type)}:${String(row.target_id)}`,
    };
  }

  public getUserPeerStanding(params: {
    userKey?: string;
    scopeKey?: string;
    userId?: string;
  }): UserPeerStandingSummary {
    const config = this.getPeerReviewSystemConfig();
    const userKey = String(params.userKey || params.scopeKey || '').trim();
    const entityRole = this.resolveUserEntityRole(params.scopeKey, params.userId);
    const highestSkillGrade = this.getHighestSkillGradeForUser(params.scopeKey, params.userId);
    const evaluatorTier = this.resolveEvaluatorTier(params.scopeKey, params.userId);
    const entityRoleLabelMap: Record<UserEntityRole, string> = {
      developer: 'توسعه‌دهنده سامانه',
      general_manager: 'مدیر کل',
      official_expert: 'کارشناس رسمی ارزیابی',
      activist: 'کنشگر',
    };
    const isOfficialAuthority =
      entityRole === 'developer' ||
      entityRole === 'general_manager' ||
      entityRole === 'official_expert';

    // Compute weighted score per card owned by this user
    const ownerReviews = (userKey
      ? this.db
          .prepare(
            `SELECT target_type, target_id, total_score, weight
             FROM explore_card_reviews
             WHERE owner_username = ? AND vetoed = 0`
          )
          .all(userKey)
      : []) as Array<{
      target_type: string;
      target_id: string;
      total_score: number;
      weight: number;
    }>;

    const cardMap = new Map<string, { wSum: number; wTotal: number }>();
    for (const r of ownerReviews) {
      const k = `${r.target_type}:${r.target_id}`;
      const cur = cardMap.get(k) || { wSum: 0, wTotal: 0 };
      const w = Number(r.weight || 1);
      cur.wSum += Number(r.total_score || 0) * w;
      cur.wTotal += w;
      cardMap.set(k, cur);
    }

    const cardScores = Array.from(cardMap.values())
      .filter((c) => c.wTotal > 0)
      .map((c) => c.wSum / c.wTotal);
    const overallWeightedScore =
      cardScores.length > 0
        ? Math.round((cardScores.reduce((a, b) => a + b, 0) / cardScores.length) * 10) / 10
        : null;

    const overallLevelLabel =
      overallWeightedScore === null
        ? 'هنوز ارزیابی نشده'
        : overallWeightedScore >= 81
        ? 'سطح الف (ممتاز)'
        : overallWeightedScore >= 61
        ? 'سطح ب (خوب)'
        : overallWeightedScore >= 41
        ? 'سطح ج (متوسط)'
        : 'نیازمند ارتقا';

    const ledgerKeys = Array.from(
      new Set([userKey, String(params.scopeKey || '').trim()].filter(Boolean))
    );
    let totalPoints = 0;
    let dailyCommentPointsUsed = 0;
    if (ledgerKeys.length > 0) {
      const placeholders = ledgerKeys.map(() => '?').join(',');
      const sumRow = this.db
        .prepare(
          `SELECT COALESCE(SUM(points_delta), 0) AS total FROM peer_evaluation_point_ledger WHERE user_key IN (${placeholders})`
        )
        .get(...ledgerKeys) as { total?: number } | undefined;
      totalPoints = Number(sumRow?.total || 0);

      const today = new Date().toISOString().slice(0, 10);
      const dayRow = this.db
        .prepare(
          `SELECT COALESCE(SUM(points_delta), 0) AS used
           FROM peer_evaluation_point_ledger
           WHERE user_key IN (${placeholders}) AND day_key = ? AND reason_type IN ('public_review', 'review_comment')`
        )
        .get(...ledgerKeys, today) as { used?: number } | undefined;
      dailyCommentPointsUsed = Number(dayRow?.used || 0);
    }

    const badgeRows = (userKey
      ? this.db
          .prepare(
            'SELECT role_tag, distinct_card_count, granted_at FROM user_specialist_badges WHERE user_key = ? ORDER BY distinct_card_count DESC'
          )
          .all(userKey)
      : []) as Array<{ role_tag: string; distinct_card_count: number; granted_at: string }>;

    const specialistBadges = badgeRows.map((b) => ({
      roleTag: b.role_tag,
      distinctCardCount: Number(b.distinct_card_count || 0),
      threshold: config.specialistBadgeThresholdCards,
      granted: Number(b.distinct_card_count || 0) >= config.specialistBadgeThresholdCards,
      grantedAt: b.granted_at || '',
    }));

    const perms = this.getEffectivePermissionsForUser(params.scopeKey, params.userId);
    return {
      userKey,
      entityRole,
      entityRoleLabel: entityRoleLabelMap[entityRole],
      evaluatorTier,
      highestSkillGrade,
      canEvaluateInEvaluatorBox: perms.canEvaluateCards,
      canVetoPublicComments: perms.canVetoPublicComments || perms.canVetoOrRejectAnyEvaluation,
      canAuditAndVetoAnyEvaluation:
        perms.canAuditEvaluations || perms.canVetoOrRejectAnyEvaluation,
      evaluatedCardsCount: cardScores.length,
      overallWeightedScore,
      overallLevelLabel,
      totalPoints,
      dailyCommentPointsUsed,
      dailyCommentPointsCap: config.publicCommentDailyCap,
      specialistBadges,
      canCreateSpecialistActivity:
        perms.canEvaluateOfficial || evaluatorTier === 'A' || specialistBadges.some((b) => b.granted),
    };
  }

  public getExploreSavesByCardId(): Record<string, string[]> {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, explore_interactions_json
         FROM user_accounts_state
         WHERE explore_interactions_json IS NOT NULL AND explore_interactions_json != ''`
      )
      .all() as Array<{ account_scope_key?: string; explore_interactions_json?: string }>;

    const map = new Map<string, Set<string>>();
    for (const r of rows) {
      const scope = String(r.account_scope_key || '').trim();
      if (!scope) continue;
      const parsed = this.safeJsonParse<{ savedItemIds?: unknown }>(r.explore_interactions_json);
      if (!parsed || !Array.isArray(parsed.savedItemIds)) continue;
      for (const rawId of parsed.savedItemIds) {
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        // Extract canonical cardId from "own-<cardId>" or "db-<userId>-<cardId>" or raw "<cardId>"
        const cardMatch = rawId.match(/(card-[A-Za-z0-9_-]+)$/);
        const key = cardMatch ? cardMatch[1] : rawId.trim();
        let set = map.get(key);
        if (!set) {
          set = new Set<string>();
          map.set(key, set);
        }
        set.add(scope);
      }
    }

    const result: Record<string, string[]> = {};
    for (const [k, set] of map.entries()) {
      result[k] = Array.from(set);
    }
    return result;
  }

  private seedReferenceCatalogsIfEmpty(): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO reference_catalogs (catalog_key, title_fa, items_json, updated_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const cat of INITIAL_REFERENCE_CATALOGS) {
      stmt.run(cat.key, cat.titleFa, JSON.stringify(cat.items), now);
    }
    const formulaRow = this.db
      .prepare('SELECT items_json FROM reference_catalogs WHERE catalog_key = ?')
      .get('skill_validity_formula_config') as { items_json?: string } | undefined;
    if (formulaRow?.items_json) {
      setSkillValidityFormulaConfig(this.safeJsonParse(formulaRow.items_json));
    }
  }

  private seedGroupsRegistryIfEmpty(): void {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO groups_registry (
        id, name, handle, entity_kind, type_label, initials, tagline, description,
        province, city, established_year, verified, focus_areas_json,
        official_channels_json, initiatives_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const g of INITIAL_GROUPS_REGISTRY) {
      stmt.run(
        g.id,
        g.name,
        g.handle,
        g.entityKind,
        g.typeLabel,
        g.initials,
        g.tagline,
        g.description,
        g.province,
        g.city,
        g.establishedYear,
        g.verified ? 1 : 0,
        JSON.stringify(g.focusAreas),
        JSON.stringify(g.officialChannels),
        JSON.stringify(g.initiatives),
        now,
        now
      );
    }
  }

  public getAllReferenceCatalogs(): Record<string, unknown> {
    const rows = this.db
      .prepare('SELECT catalog_key, items_json FROM reference_catalogs ORDER BY catalog_key ASC')
      .all() as Array<{ catalog_key: string; items_json: string }>;
    const out: Record<string, unknown> = {};
    for (const row of rows) {
      out[row.catalog_key] = this.safeJsonParse(row.items_json) ?? [];
    }
    return out;
  }

  public getReferenceCatalog(key: string): { key: string; titleFa: string; items: unknown; updatedAt: string } | null {
    const row = this.db
      .prepare('SELECT catalog_key, title_fa, items_json, updated_at FROM reference_catalogs WHERE catalog_key = ?')
      .get(key) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      key: String(row.catalog_key),
      titleFa: String(row.title_fa || ''),
      items: this.safeJsonParse(row.items_json) ?? [],
      updatedAt: String(row.updated_at || ''),
    };
  }

  public upsertReferenceCatalog(key: string, titleFa: string, items: unknown): void {
    const cleanKey = String(key || '').trim().slice(0, 80);
    if (!cleanKey) return;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO reference_catalogs (catalog_key, title_fa, items_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(catalog_key) DO UPDATE SET
           title_fa = CASE WHEN excluded.title_fa != '' THEN excluded.title_fa ELSE reference_catalogs.title_fa END,
           items_json = excluded.items_json,
           updated_at = excluded.updated_at`
      )
      .run(cleanKey, String(titleFa || cleanKey).slice(0, 140), JSON.stringify(items ?? []), now);
  }

  private normalizeGroupNameKey(name: string): string {
    return String(name || '')
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private computeRealMembersForGroup(groupName: string): {
    members: Array<{
      username: string;
      fullName: string;
      initials: string;
      role: string;
      city: string;
      isCommunityProfile: boolean;
    }>;
    relatedActivities: Array<Record<string, unknown>>;
  } {
    const normTarget = this.normalizeGroupNameKey(groupName);
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, user_id, phone, profile_json, activity_json, social_profile_json
         FROM user_accounts_state
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const members: Array<{
      username: string;
      fullName: string;
      initials: string;
      role: string;
      city: string;
      isCommunityProfile: boolean;
    }> = [];
    const relatedActivities: Array<Record<string, unknown>> = [];

    for (const r of rows) {
      const social = this.safeJsonParse<Record<string, unknown>>(r.social_profile_json);
      const groups = Array.isArray(social?.groups)
        ? (social.groups as unknown[]).filter((g): g is string => typeof g === 'string')
        : [];
      const belongs = groups.some((g) => this.normalizeGroupNameKey(g) === normTarget);
      if (!belongs) continue;

      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json) || {};
      const activity = this.safeJsonParse<Record<string, unknown>>(r.activity_json);
      const cards = Array.isArray(activity?.profileCards)
        ? (activity.profileCards as Array<Record<string, unknown>>)
        : [];

      const firstName = String(profile.firstName || '').trim();
      const lastName = String(profile.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim() || 'کنشگر اشراق';
      const initials = `${firstName[0] || ''}${lastName[0] || ''}`.trim() || 'ا';
      const phoneStr = String(profile.phone || r.phone || '');
      const username =
        String(social?.username || '').trim() || `eshragh_${phoneStr.slice(-4) || '1404'}`;
      const province = String(profile.province || '').trim() || 'ثبت نشده';
      const primaryRole = String(cards[0]?.detectedRole || 'کنشگر رسانه‌ای');

      members.push({
        username,
        fullName,
        initials,
        role: primaryRole,
        city: province,
        isCommunityProfile: true,
      });

      for (const card of cards) {
        relatedActivities.push({
          id: `db-${String(profile.id || r.user_id)}-${String(card.id || '')}`,
          ownerFullName: fullName,
          ownerUsername: username,
          ownerInitials: initials,
          ownerProvince: province,
          ownerCity: province,
          ownerGroup: groupName,
          followersCount: typeof social?.followersCount === 'number' ? social.followersCount : 0,
          filterGroups: ['content_tabyin'],
          synergyRequesters: [],
          initialComments: [],
          initialRating: 0,
          initialRatingsCount: 0,
          card,
        });
      }
    }

    return { members, relatedActivities };
  }

  private rowToGroupProfile(row: Record<string, unknown>): Record<string, unknown> {
    const name = String(row.name || '');
    const { members, relatedActivities } = this.computeRealMembersForGroup(name);
    const initiatives = (this.safeJsonParse<unknown[]>(row.initiatives_json) || []) as Array<
      Record<string, unknown>
    >;
    const firstMember = members[0];

    return {
      id: String(row.id || ''),
      name,
      handle: String(row.handle || 'eshragh_group'),
      entityKind: String(row.entity_kind) === 'official_org' ? 'official_org' : 'group',
      typeLabel: String(row.type_label || 'گروه کنشگری رسانه‌ای'),
      initials: String(row.initials || 'گر'),
      tagline: String(row.tagline || ''),
      description: String(row.description || ''),
      province: String(row.province || 'سراسری'),
      city: String(row.city || 'سراسری'),
      establishedYear: String(row.established_year || '۱۴۰۴'),
      verified: Number(row.verified) === 1,
      membersCount: members.length,
      activeProjectsCount: initiatives.length,
      coordinator: firstMember
        ? {
            fullName: firstMember.fullName,
            username: firstMember.username,
            initials: firstMember.initials,
            role: firstMember.role,
          }
        : {
            fullName: 'دبیرخانه مجموعه',
            username: String(row.handle || 'eshragh_group'),
            initials: String(row.initials || 'گر'),
            role: 'هماهنگ‌کننده ثبت‌شده در دیتابیس',
          },
      focusAreas: this.safeJsonParse<string[]>(row.focus_areas_json) || [],
      officialChannels: this.safeJsonParse<unknown[]>(row.official_channels_json) || [],
      initiatives,
      featuredMembers: members,
      relatedActivities,
      headerDataUrl: typeof row.header_data_url === 'string' ? row.header_data_url : null,
      avatarDataUrl: typeof row.avatar_data_url === 'string' ? row.avatar_data_url : null,
    };
  }

  public listGroupsFromDb(): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare('SELECT * FROM groups_registry ORDER BY verified DESC, name ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.rowToGroupProfile(r));
  }

  public ensureAndGetGroupByName(groupName: string): Record<string, unknown> {
    const cleanName = this.normalizeGroupNameKey(groupName);
    const existing = this.db
      .prepare('SELECT * FROM groups_registry WHERE name = ?')
      .get(cleanName) as Record<string, unknown> | undefined;
    if (existing) {
      return this.rowToGroupProfile(existing);
    }

    const now = new Date().toISOString();
    const id = `grp-custom-${crypto.createHash('md5').update(cleanName).digest('hex').slice(0, 10)}`;
    const isOfficial = /اتحادیه|نهضت|شبکه|قرارگاه|بنیاد|مؤسسه|موسسه|سازمان|مرکز/.test(cleanName);
    const words = cleanName.split(' ').filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0] || ''}${words[1][0] || ''}`
        : cleanName.slice(0, 2) || 'گر';
    const handle = `eshragh_${id.slice(-6)}`;

    this.db
      .prepare(
        `INSERT OR IGNORE INTO groups_registry (
          id, name, handle, entity_kind, type_label, initials, tagline, description,
          province, city, established_year, verified, focus_areas_json,
          official_channels_json, initiatives_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        cleanName,
        handle,
        isOfficial ? 'official_org' : 'group',
        isOfficial ? 'تشکل رسمی · ثبت‌شده توسط اعضا' : 'گروه کنشگری رسانه‌ای',
        initials,
        'گروه و مجموعه هم‌افزایی ثبت‌شده در دیتابیس سامانه اشراق',
        `مجموعه «${cleanName}» توسط کنشگران شبکه اشراق ثبت شده است و فعالیت‌ها و اعضای آن به‌صورت زنده از دیتابیس نمایش داده می‌شوند.`,
        'سراسری',
        'سراسری',
        '۱۴۰۴',
        0,
        JSON.stringify(['هم‌افزایی رسانه‌ای', 'تولید محتوا']),
        '[]',
        '[]',
        now,
        now
      );

    const inserted = this.db
      .prepare('SELECT * FROM groups_registry WHERE name = ?')
      .get(cleanName) as Record<string, unknown>;
    return this.rowToGroupProfile(inserted);
  }

  public updateGroupMedia(
    groupId: string,
    media: { headerDataUrl?: string | null; avatarDataUrl?: string | null }
  ): boolean {
    const cleanId = String(groupId || '').trim();
    if (!cleanId) return false;
    const existing = this.db
      .prepare('SELECT id, header_data_url, avatar_data_url FROM groups_registry WHERE id = ?')
      .get(cleanId) as Record<string, unknown> | undefined;
    if (!existing) return false;

    const nextHeader =
      media.headerDataUrl !== undefined
        ? media.headerDataUrl
        : (existing.header_data_url as string | null);
    const nextAvatar =
      media.avatarDataUrl !== undefined
        ? media.avatarDataUrl
        : (existing.avatar_data_url as string | null);

    this.db
      .prepare(
        'UPDATE groups_registry SET header_data_url = ?, avatar_data_url = ?, updated_at = ? WHERE id = ?'
      )
      .run(
        nextHeader ? String(nextHeader).slice(0, 2_000_000) : null,
        nextAvatar ? String(nextAvatar).slice(0, 1_000_000) : null,
        new Date().toISOString(),
        cleanId
      );
    return true;
  }

  // =========================================================================
  // Evaluation Policy (Amin 1405 + Distributor Environment) — Super Admin DB
  // =========================================================================

  public getEvaluationPolicyConfig(): EvaluationPolicyConfig {
    const row = this.db
      .prepare('SELECT payload_json, version, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?')
      .get('amin_1405') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') {
      return { ...DEFAULT_EVALUATION_POLICY_CONFIG };
    }
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<EvaluationPolicyConfig>;
      return {
        ...DEFAULT_EVALUATION_POLICY_CONFIG,
        ...parsed,
        version: Number(row.version || parsed.version || 1),
        updatedBy: String(row.updated_by || parsed.updatedBy || 'system'),
        updatedAt: String(row.updated_at || parsed.updatedAt || new Date().toISOString()),
        gradeThresholds: {
          ...DEFAULT_EVALUATION_POLICY_CONFIG.gradeThresholds,
          ...(parsed.gradeThresholds || {}),
        },
        timeTiers:
          Array.isArray(parsed.timeTiers) && parsed.timeTiers.length > 0
            ? parsed.timeTiers
            : DEFAULT_EVALUATION_POLICY_CONFIG.timeTiers,
        roleValidityDays: {
          ...DEFAULT_EVALUATION_POLICY_CONFIG.roleValidityDays,
          ...(parsed.roleValidityDays || {}),
        },
        skillTimeTierMap: {
          ...DEFAULT_EVALUATION_POLICY_CONFIG.skillTimeTierMap,
          ...(parsed.skillTimeTierMap || {}),
        },
      };
    } catch {
      return { ...DEFAULT_EVALUATION_POLICY_CONFIG };
    }
  }

  public saveEvaluationPolicyConfig(
    input: Partial<EvaluationPolicyConfig>,
    updatedBy: string
  ): EvaluationPolicyConfig {
    const current = this.getEvaluationPolicyConfig();
    const now = new Date().toISOString();
    const nextVersion = (current.version || 1) + 1;
    const merged: EvaluationPolicyConfig = {
      ...current,
      ...input,
      version: nextVersion,
      updatedBy: updatedBy || 'سوپرادمین',
      updatedAt: now,
      gradeThresholds: {
        ...current.gradeThresholds,
        ...(input.gradeThresholds || {}),
      },
      timeTiers:
        Array.isArray(input.timeTiers) && input.timeTiers.length > 0
          ? input.timeTiers
          : current.timeTiers,
      roleValidityDays: {
        ...current.roleValidityDays,
        ...(input.roleValidityDays || {}),
      },
      skillTimeTierMap:
        input.skillTimeTierMap !== undefined
          ? { ...input.skillTimeTierMap }
          : current.skillTimeTierMap,
    };

    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = excluded.version,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run('amin_1405', nextVersion, JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public getDistributorEvalConfig(): DistributorEvalConfig {
    const row = this.db
      .prepare('SELECT payload_json, version, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?')
      .get('distributor_env') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') {
      return { ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG };
    }
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<DistributorEvalConfig>;
      return {
        ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
        ...parsed,
        version: Number(row.version || parsed.version || 1),
        updatedBy: String(row.updated_by || parsed.updatedBy || 'system'),
        updatedAt: String(row.updated_at || parsed.updatedAt || new Date().toISOString()),
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.categories,
        parameters:
          Array.isArray(parsed.parameters) && parsed.parameters.length > 0
            ? parsed.parameters
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.parameters,
        memberTiers:
          Array.isArray(parsed.memberTiers) && parsed.memberTiers.length > 0
            ? parsed.memberTiers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.memberTiers,
        viewTiers:
          Array.isArray(parsed.viewTiers) && parsed.viewTiers.length > 0
            ? parsed.viewTiers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.viewTiers,
        platformMultipliers:
          Array.isArray(parsed.platformMultipliers) && parsed.platformMultipliers.length > 0
            ? parsed.platformMultipliers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.platformMultipliers,
        topicMultipliers:
          Array.isArray(parsed.topicMultipliers) && parsed.topicMultipliers.length > 0
            ? parsed.topicMultipliers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.topicMultipliers,
        levelThresholds: {
          ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG.levelThresholds,
          ...(parsed.levelThresholds || {}),
        },
        aminDaysPerReportByGrade: {
          ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG.aminDaysPerReportByGrade,
          ...(parsed.aminDaysPerReportByGrade || {}),
        },
      };
    } catch {
      return { ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG };
    }
  }

  public saveDistributorEvalConfig(
    input: Partial<DistributorEvalConfig>,
    updatedBy: string
  ): DistributorEvalConfig {
    const current = this.getDistributorEvalConfig();
    const now = new Date().toISOString();
    const nextVersion = (current.version || 1) + 1;
    const merged: DistributorEvalConfig = {
      ...current,
      ...input,
      version: nextVersion,
      updatedBy: updatedBy || 'سوپرادمین',
      updatedAt: now,
      aminDaysPerReportByGrade: {
        ...current.aminDaysPerReportByGrade,
        ...(input.aminDaysPerReportByGrade || {}),
      },
      levelThresholds: {
        ...current.levelThresholds,
        ...(input.levelThresholds || {}),
      },
    };
    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = excluded.version,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run('distributor_env', nextVersion, JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public resetEvaluationPoliciesToDefaults(updatedBy: string): {
    aminPolicy: EvaluationPolicyConfig;
    distributorPolicy: DistributorEvalConfig;
  } {
    const aminPolicy = this.saveEvaluationPolicyConfig(
      { ...DEFAULT_EVALUATION_POLICY_CONFIG },
      updatedBy
    );
    const distributorPolicy = this.saveDistributorEvalConfig(
      { ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG },
      updatedBy
    );
    return { aminPolicy, distributorPolicy };
  }

  private rowToDistributorEvaluation(
    row: Record<string, unknown>,
    stripDetailsForUser = false
  ): DistributorEnvironmentEvaluationRecord {
    const safeArr = (raw: unknown): string[] => {
      if (typeof raw !== 'string') return [];
      try {
        const p = JSON.parse(raw);
        return Array.isArray(p) ? p.map(String) : [];
      } catch {
        return [];
      }
    };
    let details: DistributorEnvironmentEvaluationRecord['details'] | undefined = undefined;
    if (!stripDetailsForUser && typeof row.details_json === 'string' && row.details_json.trim()) {
      try {
        details = JSON.parse(row.details_json);
      } catch {
        details = undefined;
      }
    }
    return {
      id: String(row.id || ''),
      userId: String(row.user_id || ''),
      userFullName: String(row.user_full_name || ''),
      userNationalCode: String(row.user_national_code || ''),
      userPhone: String(row.user_phone || ''),
      activityCardId: String(row.activity_card_id || ''),
      activityTitle: String(row.activity_title || ''),
      environmentId: String(row.environment_id || ''),
      environmentTitle: String(row.environment_title || ''),
      environmentUrl: String(row.environment_url || ''),
      environmentType: String(row.environment_type || 'messenger') as DistributorEnvType,
      isPrimaryEnvironment: Boolean(row.is_primary),
      platformGroupId: (String(row.platform_group_id || 'medium') as 'low' | 'medium' | 'high'),
      platformName: String(row.platform_name || ''),
      topicGroupId: (String(row.topic_group_id || 'medium') as 'low' | 'medium' | 'high'),
      topicName: String(row.topic_name || ''),
      evaluatorName: String(row.evaluator_name || ''),
      evaluatedAt: String(row.evaluated_at || ''),
      status: String(row.status || 'latest') === 'archived' ? 'archived' : 'latest',
      rawWeightedScore: Number(row.raw_weighted_score || 0),
      platformBonusPercent: Number(row.platform_bonus_percent || 0),
      topicBonusPercent: Number(row.topic_bonus_percent || 0),
      finalScore: Number(row.final_score || 0),
      levelKey: String(row.level_key || 'weak') as DistributorEnvironmentEvaluationRecord['levelKey'],
      levelLabel: String(row.level_label || ''),
      qualityGrade: String(row.quality_grade || 'D') as DistributorEnvironmentEvaluationRecord['qualityGrade'],
      qualitativeAudience: Number(row.qualitative_audience || 0),
      strengths: safeArr(row.strengths_json),
      weaknesses: safeArr(row.weaknesses_json),
      aminReportCount: Number(row.amin_report_count || 0),
      aminDaysAwarded: Number(row.amin_days_awarded || 0),
      evaluatorNote: String(row.evaluator_note || ''),
      details,
    };
  }

  public createDistributorEvaluation(
    input: DistributorEvaluationInput
  ): DistributorEnvironmentEvaluationRecord {
    const config = this.getDistributorEvalConfig();
    const computed = computeDistributorEnvironmentScore(input, config);
    const now = new Date().toISOString();
    const id = `deval_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      // Immutable history: archive any previous 'latest' record for this user + environment
      this.db
        .prepare(
          `UPDATE distributor_environment_evaluations
           SET status = 'archived'
           WHERE user_id = ? AND environment_id = ? AND status = 'latest'`
        )
        .run(input.userId, input.environmentId);

      const detailsPayload = {
        memberCount: Number(input.memberCount || 0),
        avgViews: Number(input.avgViews || 0),
        avgLikes: Number(input.avgLikes || 0),
        avgComments: Number(input.avgComments || 0),
        parameterScores: input.parameterScores || {},
        computation: computed,
      };

      this.db
        .prepare(
          `INSERT INTO distributor_environment_evaluations (
            id, user_id, user_full_name, user_national_code, user_phone,
            activity_card_id, activity_title, environment_id, environment_title,
            environment_url, environment_type, is_primary,
            platform_group_id, platform_name, topic_group_id, topic_name,
            evaluator_name, evaluated_at, status,
            raw_weighted_score, platform_bonus_percent, topic_bonus_percent, final_score,
            level_key, level_label, quality_grade, qualitative_audience,
            strengths_json, weaknesses_json, amin_report_count, amin_days_awarded,
            evaluator_note, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'latest', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.userId,
          input.userFullName,
          input.userNationalCode || '',
          input.userPhone || '',
          input.activityCardId || '',
          input.activityTitle || '',
          input.environmentId,
          input.environmentTitle,
          input.environmentUrl || '',
          input.environmentType,
          input.isPrimaryEnvironment !== false ? 1 : 0,
          input.platformGroupId || '',
          input.platformName || '',
          input.topicGroupId || '',
          input.topicName || '',
          input.evaluatorName || 'کارشناس ارزیاب',
          now,
          computed.rawWeightedScore,
          computed.platformBonusPercent,
          computed.topicBonusPercent,
          computed.finalScore,
          computed.levelKey,
          computed.levelLabel,
          computed.qualityGrade,
          computed.qualitativeAudience,
          JSON.stringify(computed.strengths),
          JSON.stringify(computed.weaknesses),
          Math.max(0, Math.round(Number(input.aminReportCount || 0))),
          computed.aminDaysAwarded,
          String(input.evaluatorNote || '').trim(),
          JSON.stringify(detailsPayload)
        );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const inserted = this.db
      .prepare('SELECT * FROM distributor_environment_evaluations WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return this.rowToDistributorEvaluation(inserted, false);
  }

  public listDistributorEvaluations(
    filters?: {
      userId?: string;
      userPhone?: string;
      userName?: string;
      nationalCode?: string;
      status?: 'all' | 'latest' | 'archived';
      envType?: string;
      topic?: string;
      envUrl?: string;
      minScore?: number;
      maxScore?: number;
      fromDate?: string;
      toDate?: string;
    },
    stripDetailsForUser = false
  ): DistributorEnvironmentEvaluationRecord[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters?.userId) {
      clauses.push('user_id = ?');
      params.push(filters.userId);
    }
    if (filters?.userPhone) {
      clauses.push('user_phone LIKE ?');
      params.push(`%${filters.userPhone}%`);
    }
    if (filters?.userName) {
      clauses.push('user_full_name LIKE ?');
      params.push(`%${filters.userName}%`);
    }
    if (filters?.nationalCode) {
      clauses.push('user_national_code LIKE ?');
      params.push(`%${filters.nationalCode}%`);
    }
    if (filters?.status && filters.status !== 'all') {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.envType && filters.envType !== 'all') {
      clauses.push('environment_type = ?');
      params.push(filters.envType);
    }
    if (filters?.topic) {
      clauses.push('(topic_name LIKE ? OR topic_group_id = ?)');
      params.push(`%${filters.topic}%`, filters.topic);
    }
    if (filters?.envUrl) {
      clauses.push('(environment_url LIKE ? OR environment_title LIKE ?)');
      params.push(`%${filters.envUrl}%`, `%${filters.envUrl}%`);
    }
    if (typeof filters?.minScore === 'number' && !Number.isNaN(filters.minScore)) {
      clauses.push('final_score >= ?');
      params.push(filters.minScore);
    }
    if (typeof filters?.maxScore === 'number' && !Number.isNaN(filters.maxScore)) {
      clauses.push('final_score <= ?');
      params.push(filters.maxScore);
    }
    if (filters?.fromDate) {
      clauses.push('evaluated_at >= ?');
      params.push(filters.fromDate);
    }
    if (filters?.toDate) {
      clauses.push('evaluated_at <= ?');
      params.push(filters.toDate.length <= 10 ? `${filters.toDate}T23:59:59.999Z` : filters.toDate);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT * FROM distributor_environment_evaluations ${where} ORDER BY evaluated_at DESC LIMIT 500`
      )
      .all(...params) as Array<Record<string, unknown>>;

    return rows.map((r) => this.rowToDistributorEvaluation(r, stripDetailsForUser));
  }

  public listAminLedger(userId?: string): AminPaymentRecord[] {
    const rows = (
      userId
        ? this.db
            .prepare('SELECT * FROM amin_records_ledger WHERE user_id = ? ORDER BY updated_at DESC')
            .all(userId)
        : this.db
            .prepare('SELECT * FROM amin_records_ledger ORDER BY updated_at DESC LIMIT 500')
            .all()
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id || ''),
      userId: String(r.user_id || ''),
      roleTitle: String(r.role_title || ''),
      periodLabel: String(r.period_label || ''),
      standardHours: Number(r.standard_hours || 0),
      aminDays: Number(r.amin_days || 0),
      syncStatus: String(r.sync_status || 'pending') as AminPaymentRecord['syncStatus'],
      paidAmountRials: Number(r.paid_amount_rials || 0),
      trackingCode: String(r.tracking_code || ''),
      note: String(r.note || ''),
      updatedAt: String(r.updated_at || ''),
    }));
  }

  public upsertAminPayment(record: Partial<AminPaymentRecord> & { userId: string }): AminPaymentRecord {
    const now = new Date().toISOString();
    const id = record.id?.trim() || `amin_${record.userId}_${Date.now()}`;
    this.db
      .prepare(
        `INSERT INTO amin_records_ledger (
          id, user_id, role_title, period_label, standard_hours, amin_days,
          sync_status, paid_amount_rials, tracking_code, note, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          role_title = excluded.role_title,
          period_label = excluded.period_label,
          standard_hours = excluded.standard_hours,
          amin_days = excluded.amin_days,
          sync_status = excluded.sync_status,
          paid_amount_rials = excluded.paid_amount_rials,
          tracking_code = excluded.tracking_code,
          note = excluded.note,
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        record.userId,
        record.roleTitle || '',
        record.periodLabel || '۱۴۰۵',
        Math.max(0, Math.round(Number(record.standardHours || 0))),
        Math.max(0, Math.round(Number(record.aminDays || 0))),
        record.syncStatus || 'pending',
        Math.max(0, Math.round(Number(record.paidAmountRials || 0))),
        record.trackingCode || '',
        record.note || '',
        now
      );

    const row = this.db
      .prepare('SELECT * FROM amin_records_ledger WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return {
      id: String(row.id || ''),
      userId: String(row.user_id || ''),
      roleTitle: String(row.role_title || ''),
      periodLabel: String(row.period_label || ''),
      standardHours: Number(row.standard_hours || 0),
      aminDays: Number(row.amin_days || 0),
      syncStatus: String(row.sync_status || 'pending') as AminPaymentRecord['syncStatus'],
      paidAmountRials: Number(row.paid_amount_rials || 0),
      trackingCode: String(row.tracking_code || ''),
      note: String(row.note || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  public computeAmin1405Summary(targetUserId?: string): {
    policyVersion: number;
    generatedAt: string;
    users: Array<{
      userId: string;
      fullName: string;
      nationalCode: string;
      phone: string;
      seminaryStatus: string;
      approvedEvaluationsCount: number;
      totalStandardHours: number;
      monthlyAllocations: ReturnType<typeof allocateMonthlyStandardHours>;
      rollingAverageHours: number;
      distributorAminDays: number;
      roles: Array<{
        roleTitle: string;
        skillName: string;
        grade: string;
        score: number;
        tierNumber: number;
        standardHours: number;
        validUntil: string;
        isCurrentlyActive: boolean;
        activityCardId: string;
        activityTitle: string;
        directReportUrl: string;
      }>;
      payments: AminPaymentRecord[];
    }>;
  } {
    const policy = this.getEvaluationPolicyConfig();
    const accountRows = (
      targetUserId
        ? this.db
            .prepare('SELECT * FROM user_accounts_state WHERE user_id = ?')
            .all(targetUserId)
        : this.db.prepare('SELECT * FROM user_accounts_state ORDER BY updated_at DESC').all()
    ) as Array<Record<string, unknown>>;

    const evalRows = this.db
      .prepare('SELECT * FROM skill_evaluations_store')
      .all() as Array<Record<string, unknown>>;
    const distRows = this.listDistributorEvaluations({ status: 'latest' }, false);
    const ledgerRows = this.listAminLedger(targetUserId);

    const nowMs = Date.now();
    const users = accountRows.map((acc) => {
      const userId = String(acc.user_id || '');
      const phone = String(acc.phone || '');
      let profile: Record<string, unknown> = {};
      try {
        profile = acc.profile_json ? JSON.parse(String(acc.profile_json)) : {};
      } catch {
        profile = {};
      }
      const fullName =
        String(profile.fullName || '').trim() ||
        `${String(profile.firstName || '')} ${String(profile.lastName || '')}`.trim() ||
        phone ||
        userId;
      const nationalCode = String(profile.nationalCode || acc.identifier_value || '').trim();
      const seminaryStatus = String(
        profile.seminaryStatus || profile.hawzahStatus || profile.educationLevel || 'ثبت‌شده در سامانه'
      ).trim();

      const userEvals = evalRows.filter(
        (ev) =>
          String(ev.user_id || '') === userId ||
          (phone && String(ev.user_phone || '').replace(/\D/g, '') === phone.replace(/\D/g, ''))
      );

      const roles: Array<{
        roleTitle: string;
        skillName: string;
        grade: string;
        score: number;
        tierNumber: number;
        standardHours: number;
        validUntil: string;
        isCurrentlyActive: boolean;
        activityCardId: string;
        activityTitle: string;
        directReportUrl: string;
      }> = [];

      const monthlyScoreMap = new Map<string, number[]>();

      for (const ev of userEvals) {
        const score = Number(ev.score_percent ?? 0);
        const computedGrade = computeSkillGradeFromPolicy(score, policy);
        const grade: 'A' | 'B' | 'C' | 'D' =
          computedGrade !== 'D'
            ? computedGrade
            : (String(ev.grade || 'D') as 'A' | 'B' | 'C' | 'D');
        const skillName = String(ev.skill_name || '').trim();
        const roleTitle = skillName || String(ev.activity_title || 'نقش تخصصی');
        const tierNumber = policy.skillTimeTierMap[skillName] || 3;
        const stdHours =
          grade === 'A' || grade === 'B' || grade === 'C'
            ? computeStandardHours(tierNumber, grade, policy)
            : 0;

        const validUntil = String(ev.valid_until || '');
        const isCurrentlyActive =
          grade !== 'D' &&
          (!validUntil || new Date(validUntil).getTime() >= nowMs);

        if (stdHours > 0) {
          const monthKey = String(ev.evaluated_at || new Date().toISOString()).slice(0, 7);
          const list = monthlyScoreMap.get(monthKey) || [];
          list.push(stdHours);
          monthlyScoreMap.set(monthKey, list);
        }

        const cardId = String(ev.card_id || '');
        roles.push({
          roleTitle,
          skillName,
          grade,
          score,
          tierNumber,
          standardHours: stdHours,
          validUntil,
          isCurrentlyActive,
          activityCardId: cardId,
          activityTitle: String(ev.activity_title || ''),
          directReportUrl: cardId ? `/explore?card=${encodeURIComponent(cardId)}` : '/explore',
        });
      }

      const totalStandardHours = roles.reduce((sum, r) => sum + r.standardHours, 0);
      const monthlyAllocations = allocateMonthlyStandardHours(totalStandardHours, policy);
      const monthlyRecords = Array.from(monthlyScoreMap.entries()).map(([monthKey, scores]) => ({
        monthKey,
        scores,
      }));
      const rollingRes = computeRollingAverage(
        monthlyRecords.length > 0
          ? monthlyRecords
          : monthlyAllocations.map((m) => ({
              monthKey: `m-${String(m.monthIndex).padStart(2, '0')}`,
              scores: [m.allocatedHours],
            })),
        policy.rollingMonthsWindow
      );
      const rollingAverageHours = rollingRes.averageScore ?? 0;

      const userDistEvals = distRows.filter(
        (d) =>
          d.userId === userId ||
          (phone && d.userPhone.replace(/\D/g, '') === phone.replace(/\D/g, ''))
      );
      const distributorAminDays = userDistEvals.reduce((sum, d) => sum + d.aminDaysAwarded, 0);

      const payments = ledgerRows.filter((p) => p.userId === userId);

      return {
        userId,
        fullName,
        nationalCode,
        phone,
        seminaryStatus,
        approvedEvaluationsCount: roles.filter((r) => r.grade !== 'D').length,
        totalStandardHours,
        monthlyAllocations,
        rollingAverageHours,
        distributorAminDays,
        roles,
        payments,
      };
    });

    return {
      policyVersion: policy.version,
      generatedAt: new Date().toISOString(),
      users,
    };
  }

  public createOrGetShortLink(targetUrl: string): string {
    const cleanTarget = String(targetUrl || '').trim();
    if (!cleanTarget) return '';
    const existing = this.db
      .prepare('SELECT code FROM short_links WHERE target_url = ? LIMIT 1')
      .get(cleanTarget) as { code?: string } | undefined;
    if (existing?.code) return existing.code;

    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    for (let attempt = 0; attempt < 10; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += alphabet[bytes[i] % alphabet.length];
      }
      const collision = this.db
        .prepare('SELECT code FROM short_links WHERE code = ?')
        .get(code);
      if (!collision) {
        this.db
          .prepare('INSERT INTO short_links (code, target_url, clicks, created_at) VALUES (?, ?, 0, ?)')
          .run(code, cleanTarget, new Date().toISOString());
        return code;
      }
    }
    const fallback = crypto.randomBytes(4).toString('hex');
    this.db
      .prepare('INSERT OR REPLACE INTO short_links (code, target_url, clicks, created_at) VALUES (?, ?, 0, ?)')
      .run(fallback, cleanTarget, new Date().toISOString());
    return fallback;
  }

  public resolveShortLink(code: string): string | null {
    const clean = String(code || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{4,16}$/.test(clean)) return null;
    const row = this.db
      .prepare('SELECT target_url FROM short_links WHERE code = ?')
      .get(clean) as { target_url?: string } | undefined;
    if (!row?.target_url) return null;
    this.db.prepare('UPDATE short_links SET clicks = clicks + 1 WHERE code = ?').run(clean);
    return row.target_url;
  }

  public getUnifiedDatabaseOverview(): UnifiedDatabaseOverview {
    const rows = this.db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).all();
    const tables: DatabaseTableOverview[] = rows.map(row => {
      const tableName = String(row.name);
      const escaped = tableName.replace(/"/g, '""');
      const count = this.db.prepare(`SELECT COUNT(*) AS total FROM "${escaped}"`).get();
      return {
        databaseFile: databaseName,
        databaseLabel: 'پایگاه داده یکپارچه اشراق',
        tableName,
        rowCount: Number(count?.total || 0),
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      totalDatabases: 1,
      totalTables: tables.length,
      totalRows: tables.reduce((acc, item) => acc + item.rowCount, 0),
      tables,
    };
  }
}

let coreDbSingleton: EshraghCoreDatabase | null = null;

export function getCoreDatabase(): EshraghCoreDatabase {
  if (!coreDbSingleton) {
    coreDbSingleton = new EshraghCoreDatabase();
  }
  return coreDbSingleton;
}
