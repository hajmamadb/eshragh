import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { APP_PAGES_CATALOG, AppPageDefinition } from '../../src/lib/routes';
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
        JSON.stringify(payload.profile || {}).slice(0, 16000),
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
          JSON.stringify(act).slice(0, 64000),
          now
        );
    }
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
