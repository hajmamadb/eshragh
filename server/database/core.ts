import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { APP_PAGES_CATALOG, AppPageDefinition } from '../../src/lib/routes';
import {
  INITIAL_GROUPS_REGISTRY,
  INITIAL_REFERENCE_CATALOGS,
} from './catalog-seed';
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

export class EshraghCoreDatabase {
  private readonly db: DatabaseSync;
  private readonly dataDir: string;
  private readonly uploadsDir: string;

  constructor(dbFilePath?: string) {
    this.dataDir = path.resolve(process.cwd(), 'data');
    this.uploadsDir = path.join(this.dataDir, 'uploads', 'feedback');
    const targetPath = dbFilePath || path.join(this.dataDir, 'eshragh-core.sqlite');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.mkdirSync(this.uploadsDir, { recursive: true });

    this.db = new DatabaseSync(targetPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.syncPagesRegistry();
    this.seedReferenceCatalogsIfEmpty();
    this.seedGroupsRegistryIfEmpty();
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
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        skill_name TEXT NOT NULL DEFAULT '',
        activity_title TEXT NOT NULL DEFAULT '',
        grade TEXT NOT NULL DEFAULT 'pending',
        score_percent INTEGER,
        criteria_scores_json TEXT NOT NULL DEFAULT '{}',
        evaluator_note TEXT NOT NULL DEFAULT '',
        evaluated_by TEXT NOT NULL DEFAULT 'ارزیاب سامانه',
        history_json TEXT NOT NULL DEFAULT '[]',
        evaluated_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_skill_evaluations_grade
        ON skill_evaluations_store (grade);
      CREATE INDEX IF NOT EXISTS idx_skill_evaluations_user
        ON skill_evaluations_store (user_id);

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
    `);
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

  public syncUserAndActivity(payload: {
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

    // Avoid UNIQUE constraint conflict on phone when a user_id format changed
    if (phone) {
      const conflictRow = this.db
        .prepare('SELECT user_id FROM users_registry WHERE phone = ? AND user_id != ?')
        .get(phone, userId) as { user_id?: string } | undefined;
      if (conflictRow?.user_id) {
        this.db
          .prepare('UPDATE users_registry SET phone = NULL WHERE user_id = ?')
          .run(conflictRow.user_id);
      }
    }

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
        JSON.stringify(payload.profile || {}).slice(0, 32000),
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
          JSON.stringify(act).slice(0, 512_000),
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
    const cleanScope = String(scopeKey || '').trim().slice(0, 120);
    let row: Record<string, unknown> | undefined;

    if (cleanScope) {
      row = this.db
        .prepare('SELECT * FROM user_accounts_state WHERE account_scope_key = ?')
        .get(cleanScope) as Record<string, unknown> | undefined;
    }

    if (!row && hints?.phone) {
      const cleanPhone = String(hints.phone).trim().slice(0, 40);
      if (cleanPhone) {
        row = this.db
          .prepare('SELECT * FROM user_accounts_state WHERE phone = ? ORDER BY updated_at DESC LIMIT 1')
          .get(cleanPhone) as Record<string, unknown> | undefined;
      }
    }

    if (!row && hints?.identifierValue) {
      const cleanId = String(hints.identifierValue).trim().slice(0, 40);
      if (cleanId) {
        row = this.db
          .prepare(
            'SELECT * FROM user_accounts_state WHERE identifier_value = ? ORDER BY updated_at DESC LIMIT 1'
          )
          .get(cleanId) as Record<string, unknown> | undefined;
      }
    }

    if (!row) return null;
    return this.rowToAccountBundle(row);
  }

  public upsertAccountState(scopeKey: string, patch: AccountStatePatch): AccountStateBundle {
    const cleanScope = String(scopeKey || '').trim().slice(0, 120);
    if (!cleanScope || cleanScope === 'guest') {
      throw new Error('شناسه حساب کاربری برای ذخیره‌سازی نامعتبر است.');
    }

    const existingRow = this.db
      .prepare('SELECT * FROM user_accounts_state WHERE account_scope_key = ?')
      .get(cleanScope) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    const clearSet = new Set<string>(Array.isArray(patch.clearDomains) ? patch.clearDomains : []);

    const profileObj =
      patch.profile && typeof patch.profile === 'object'
        ? patch.profile
        : this.safeJsonParse<Record<string, unknown>>(existingRow?.profile_json);

    const userId = String(
      patch.userId ||
        profileObj?.id ||
        existingRow?.user_id ||
        `usr_${cleanScope}`
    )
      .trim()
      .slice(0, 100);

    const phone = String(
      patch.phone || profileObj?.phone || existingRow?.phone || ''
    )
      .trim()
      .slice(0, 40);

    const identifierValue = String(
      patch.identifierValue ||
        profileObj?.identifierValue ||
        existingRow?.identifier_value ||
        ''
    )
      .trim()
      .slice(0, 40);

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
        return JSON.stringify(incoming).slice(0, maxChars);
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
      const phone = String(p.phone || '').trim();
      const nationality = String(p.nationality || 'iranian');
      const identifierType = String(p.identifierType || 'national_code');
      const identifierValue = String(p.identifierValue || '').replace(/\D+/g, '');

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

  public listRegisteredUsers(): Array<{ profile: Record<string, unknown>; passwordMock: string }> {
    const rows = this.db
      .prepare(
        `SELECT account_scope_key, password_mock, profile_json
         FROM user_accounts_state
         WHERE profile_json IS NOT NULL AND profile_json != ''
         ORDER BY updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const seenScopes = new Set<string>();
    const results: Array<{ profile: Record<string, unknown>; passwordMock: string }> = [];

    for (const r of rows) {
      const profile = this.safeJsonParse<Record<string, unknown>>(r.profile_json);
      if (!profile || !profile.id) continue;
      seenScopes.add(String(r.account_scope_key || ''));
      results.push({
        profile,
        passwordMock: String(r.password_mock || 'eshragh1404'),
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
        passwordMock: 'eshragh1404',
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
        stmt.run(
          itemId.slice(0, 180),
          String(val.status || 'pending').slice(0, 40),
          String(val.latestNote || '').slice(0, 2000),
          JSON.stringify(Array.isArray(val.notesHistory) ? val.notesHistory.slice(0, 25) : []).slice(
            0,
            64_000
          ),
          actor.slice(0, 100),
          String(val.updatedAt || now).slice(0, 40)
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

  public getSkillEvaluations(): Record<string, Record<string, unknown>> {
    const rows = this.db
      .prepare('SELECT * FROM skill_evaluations_store ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    const store: Record<string, Record<string, unknown>> = {};
    for (const r of rows) {
      const itemId = String(r.item_id || '');
      if (!itemId) continue;
      store[itemId] = {
        itemId,
        userId: String(r.user_id || ''),
        userPhone: String(r.user_phone || ''),
        skillName: String(r.skill_name || ''),
        activityTitle: String(r.activity_title || ''),
        grade: String(r.grade || 'pending'),
        scorePercent:
          r.score_percent !== null && r.score_percent !== undefined
            ? Number(r.score_percent)
            : null,
        criteriaScores:
          this.safeJsonParse<Record<string, number>>(r.criteria_scores_json) || {
            outputQuality: 0,
            consistency: 0,
            audienceImpact: 0,
            evidenceDepth: 0,
          },
        evaluatorNote: String(r.evaluator_note || ''),
        evaluatedBy: String(r.evaluated_by || 'ارزیاب سامانه'),
        history: this.safeJsonParse<unknown[]>(r.history_json) || [],
        evaluatedAt: String(r.evaluated_at || ''),
        updatedAt: String(r.updated_at || ''),
      };
    }
    return store;
  }

  public upsertSkillEvaluation(
    itemId: string,
    payload: {
      userId?: string;
      userPhone?: string;
      skillName?: string;
      activityTitle?: string;
      grade: string;
      scorePercent?: number | null;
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
    const grade = validGrades.has(payload.grade) ? payload.grade : 'pending';
    const scorePercent =
      typeof payload.scorePercent === 'number' && Number.isFinite(payload.scorePercent)
        ? Math.max(0, Math.min(100, Math.round(payload.scorePercent)))
        : null;
    const evaluatorNote = String(payload.evaluatorNote || '').trim().slice(0, 2000);
    const evaluatedBy = String(payload.evaluatedBy || 'ارزیاب سامانه اشراق')
      .trim()
      .slice(0, 100);
    const now = new Date().toISOString();

    const existingRow = this.db
      .prepare('SELECT * FROM skill_evaluations_store WHERE item_id = ?')
      .get(cleanId) as Record<string, unknown> | undefined;

    const prevGrade = existingRow ? String(existingRow.grade || 'pending') : undefined;
    const prevHistory = existingRow
      ? this.safeJsonParse<Array<Record<string, unknown>>>(existingRow.history_json) || []
      : [];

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

    const newHistoryEntry = {
      id: `evh-${crypto.randomUUID().slice(0, 10)}`,
      fromGrade: prevGrade,
      toGrade: grade,
      scorePercent,
      note: evaluatorNote || `تعیین سطح مهارتی به «${gradeLabelFa}»`,
      evaluatedBy,
      createdAt: now,
    };
    const nextHistory = [newHistoryEntry, ...prevHistory].slice(0, 25);

    const criteria = payload.criteriaScores || {
      outputQuality: 0,
      consistency: 0,
      audienceImpact: 0,
      evidenceDepth: 0,
    };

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
            item_id, user_id, user_phone, skill_name, activity_title,
            grade, score_percent, criteria_scores_json, evaluator_note,
            evaluated_by, history_json, evaluated_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(item_id) DO UPDATE SET
            user_id = CASE WHEN excluded.user_id != '' THEN excluded.user_id ELSE skill_evaluations_store.user_id END,
            user_phone = CASE WHEN excluded.user_phone != '' THEN excluded.user_phone ELSE skill_evaluations_store.user_phone END,
            skill_name = CASE WHEN excluded.skill_name != '' THEN excluded.skill_name ELSE skill_evaluations_store.skill_name END,
            activity_title = CASE WHEN excluded.activity_title != '' THEN excluded.activity_title ELSE skill_evaluations_store.activity_title END,
            grade = excluded.grade,
            score_percent = excluded.score_percent,
            criteria_scores_json = excluded.criteria_scores_json,
            evaluator_note = excluded.evaluator_note,
            evaluated_by = excluded.evaluated_by,
            history_json = excluded.history_json,
            evaluated_at = excluded.evaluated_at,
            updated_at = excluded.updated_at`
        )
        .run(
          cleanId,
          userId,
          userPhone,
          skillName,
          activityTitle,
          grade,
          scorePercent,
          JSON.stringify(criteria),
          evaluatorNote,
          evaluatedBy,
          JSON.stringify(nextHistory).slice(0, 64_000),
          now,
          now
        );

      this.logAudit(
        'skill_evaluation',
        cleanId,
        'evaluated',
        evaluatedBy,
        `سطح‌بندی مهارت «${skillName || cleanId}» ← ${gradeLabelFa}`,
        { userId, userPhone, grade, scorePercent }
      );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getSkillEvaluations()[cleanId];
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
      .run(cleanKey, JSON.stringify(value ?? null).slice(0, 512_000), now);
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

    const seenUserIds = new Set<string>();
    const feed: Array<{
      userId: string;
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
        fullName,
        username,
        initials,
        province,
        groups,
        followersCount,
        avatarDataUrl,
        profileCards: cards,
      });
    }

    return feed;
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

  public getUnifiedDatabaseOverview(): UnifiedDatabaseOverview {
    const dbDefs: Array<{ file: string; label: string }> = [
      { file: 'eshragh-core.sqlite', label: 'هسته مرکزی، گزارش‌ها، صفحات و کاربران' },
      { file: 'ai-models.sqlite', label: 'تنظیمات مدل‌های هوش مصنوعی' },
      { file: 'role-skills.sqlite', label: 'بانک مرجع نقش و مهارت' },
      { file: 'gamification.sqlite', label: 'موتور گیمیفیکیشن و نقشه راه' },
    ];

    const tables: DatabaseTableOverview[] = [];
    let existingDbCount = 0;

    for (const def of dbDefs) {
      const fullPath = path.join(this.dataDir, def.file);
      if (!fs.existsSync(fullPath)) continue;
      existingDbCount += 1;

      const isSelf = def.file === 'eshragh-core.sqlite';
      let conn: DatabaseSync | null = null;
      try {
        conn = isSelf ? this.db : new DatabaseSync(fullPath);
        const tableRows = conn
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
          )
          .all() as Array<{ name: string }>;

        for (const t of tableRows) {
          const safeName = t.name.replace(/"/g, '""');
          const countRes = conn
            .prepare(`SELECT COUNT(*) as cnt FROM "${safeName}"`)
            .get() as { cnt?: number } | undefined;
          tables.push({
            databaseFile: def.file,
            databaseLabel: def.label,
            tableName: t.name,
            rowCount: Number(countRes?.cnt || 0),
          });
        }
      } catch {
        // ignore unreadable sqlite file
      } finally {
        if (conn && !isSelf) {
          try {
            conn.close();
          } catch {
            // ignore
          }
        }
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      totalDatabases: existingDbCount,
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
