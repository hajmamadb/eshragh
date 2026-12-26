import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../database/unified';
import type {
  HubServiceCategoryKey,
  HubServiceItem,
  HubServiceKind,
  HubServiceRequest,
  HubServiceRequestStatus,
  HubServiceStatus,
} from '../../src/types/hub-services';

const SEED_TIME = '2026-12-26T00:00:00.000Z';

export function createInitialEshraghHubServices(): HubServiceItem[] {
  return [
    {
      id: 'srv_space_meeting_room',
      title: 'اتاق گفتگو',
      kind: 'space',
      category: 'spaces',
      description:
        'اتاق گفتگوی فشرده و کارآمد مناسب نشست‌های تخصصی و مذاکرات محدود. این اتاق با مساحتی بالغ بر ۱۵ متر مربع، فضایی آرام برای جلسات گفتگو، مشاوره و تبادل نظر فراهم می‌کند.',
      costPoints: 1,
      costPrefix: '',
      capacityLabel: '۱۳ نفر',
      tags: ['جلسه همفکری', 'جلسه گروهی', 'بحث و تبادل نظر'],
      equipmentOptions: ['پذیرایی (چای)'],
      deliveryEstimate: 'تأیید هماهنگی در همان روز',
      status: 'active',
      sortOrder: 10,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_space_studio',
      title: 'استودیو اشراق',
      kind: 'space',
      category: 'spaces',
      description:
        'مجهز به تجهیزات حرفه‌ای برای تولید محتوای ویدیویی، ضبط برنامه، پادکست و دوره‌های آموزشی. در بخش تصویر، پرده‌های رنگی کروماکی در ابعاد و رنگ‌های متنوع نصب و راه‌اندازی شده است.',
      costPoints: 2,
      costPrefix: '',
      capacityLabel: '۱ نفر',
      tags: ['ضبط تصویری', 'ضبط صوتی'],
      equipmentOptions: [
        'پذیرایی (چای)',
        'میکروفون هاش اف کد (42556) اشراق',
        'نورپردازی استودیویی و پرده کروماکی',
      ],
      deliveryEstimate: 'تأیید هماهنگی در همان روز',
      status: 'active',
      sortOrder: 20,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_space_cinema',
      title: 'سالن سینما اشراق',
      kind: 'space',
      category: 'spaces',
      description:
        'سالن سینما با تجهیزات صوتی و تصویری استاندارد، فضای قابل قبول برای نمایش فیلم، برگزاری نشست‌های تخصصی، ارائه، تدریس و مراسم فرهنگی فراهم آورده است.',
      costPoints: 5,
      costPrefix: '',
      capacityLabel: '۴۲ نفر',
      tags: ['پخش فیلم', 'جلسات با قابلیت ارائه', 'تدریس', 'همایش'],
      equipmentOptions: [
        'پذیرایی (چای)',
        'میکروفون هاش اف کد (42556) اشراق',
        'ویدئو پروژکتور و سیستم صوت سالن',
      ],
      deliveryEstimate: 'تأیید هماهنگی تا ۱ روز کاری',
      status: 'active',
      sortOrder: 30,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_space_editing_brothers',
      title: 'سیستم تدوین برادران',
      kind: 'space',
      category: 'spaces',
      description:
        'سیستم تخصصی تدوین و گرافیک ویژه برادران با مشخصات فنی بالا و نرم‌افزارهای حرفه‌ای، جهت تدوین، ویرایش و تولید محتوای تصویری با تمرکز بالا آماده بهره‌برداری است.',
      costPoints: 2,
      costPrefix: '',
      capacityLabel: '۱ نفر',
      tags: ['مخصوص برادران'],
      equipmentOptions: ['پذیرایی (چای)'],
      deliveryEstimate: 'تأیید هماهنگی در همان روز',
      status: 'active',
      sortOrder: 40,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_space_editing_sisters',
      title: 'سیستم تدوین خواهران',
      kind: 'space',
      category: 'spaces',
      description:
        'سیستم تخصصی تدوین و گرافیک واحد خواهران با مشخصات فنی به‌روزشده و نرم‌افزارهای مورد نیاز جهت تدوین، ویرایش و تولید محتوای تصویری با تمرکز بالا.',
      costPoints: 2,
      costPrefix: '',
      capacityLabel: '۱ نفر',
      tags: ['مخصوص خواهران'],
      equipmentOptions: ['پذیرایی (چای)'],
      deliveryEstimate: 'تأیید هماهنگی در همان روز',
      status: 'active',
      sortOrder: 50,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_space_coworking',
      title: 'فضای کار اشتراکی اشراق',
      kind: 'space',
      category: 'spaces',
      description:
        'سالن جلسات و کار اشتراکی اختصاصی مجموعه با ظرفیت استاندارد ۲۷ نفر و میز مرکزی بزرگ، طراحی‌شده برای تعامل بی‌واسطه حاضران، کار گروهی، مطالعه، پژوهش و فعالیت‌های مشترک.',
      costPoints: 1,
      costPrefix: '',
      capacityLabel: '۲۷ نفر',
      tags: ['ارائه', 'جلسه', 'کاراشتراکی'],
      equipmentOptions: ['پذیرایی (چای)'],
      deliveryEstimate: 'تأیید هماهنگی در همان روز',
      status: 'active',
      sortOrder: 60,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_shekan_bronze',
      title: 'دسترسی به سرویس «شکن برنزی»',
      kind: 'service',
      category: 'other',
      description:
        'درخواست دسترسی به اشتراک سالانه «شکن برنزی» برای کنشگران دینی فعال در رسانه‌های نوین تهیه شده است. مناسب برای تولید محتوا، پژوهش یا توسعه ابزارهای دیجیتال.',
      costPoints: 10,
      costPrefix: 'از ',
      tags: ['اشتراک سالانه', 'ابزار دیجیتال'],
      equipmentOptions: ['فعالسازی روی دستگاه دوم'],
      deliveryEstimate: 'حدود ۵ روز کاری',
      addonNote: 'دارای ۱ گزینه و افزونه تکمیلی',
      status: 'full',
      sortOrder: 70,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_ai_account',
      title: 'اکانت هوش مصنوعی',
      kind: 'service',
      category: 'other',
      description:
        'اکانت ۴ ماهه (گپ‌جی‌پی‌تی پرو) با قابلیت اتصال به انواع مدل‌های هوش مصنوعی. در راستای حمایت از تولید محتوای تخصصی، سامانه اشراق امکان استفاده از اکانت هوش مصنوعی را برای اعضا فراهم کرده است.',
      costPoints: 10,
      costPrefix: 'از ',
      tags: ['اکانت ۴ ماهه', 'تولید محتوا'],
      equipmentOptions: [],
      deliveryEstimate: 'حدود ۱ روز کاری',
      status: 'active',
      sortOrder: 80,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'srv_directadmin_host',
      title: 'هاست دایرکت ادمین',
      kind: 'service',
      category: 'hosting',
      description:
        'خدمات میزبانی وب اشراق برای پشتیبانی از فعالیت‌های تبلیغی و تخصصی کنشگران سامانه. نوع هاست ارائه‌شده هاست لینوکسی دایرکت ادمین است و درخواست‌ها با توجه به ماهیت پروژه بررسی می‌شوند.',
      costPoints: 15,
      costPrefix: 'از ',
      tags: ['هاست لینوکسی', 'دایرکت ادمین'],
      equipmentOptions: ['تنظیم گواهی SSL رایگان', 'اتصال دامنه اختصاصی'],
      deliveryEstimate: 'حدود ۱ روز کاری',
      status: 'active',
      sortOrder: 90,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
  ];
}

function safeParseArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export class HubServicesSqliteRepository {
  private db: DatabaseSync;

  constructor(dbFilePath?: string) {
    this.db = openDatabase(dbFilePath);
    this.initSchema();
    this.seedIfEmpty();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hub_services (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        kind TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        cost_points INTEGER NOT NULL DEFAULT 0,
        cost_prefix TEXT NOT NULL DEFAULT '',
        capacity_label TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        equipment_json TEXT NOT NULL DEFAULT '[]',
        delivery_estimate TEXT NOT NULL DEFAULT '',
        addon_note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        sort_order INTEGER NOT NULL DEFAULT 100,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hub_service_requests (
        id TEXT PRIMARY KEY,
        service_id TEXT NOT NULL,
        service_title TEXT NOT NULL,
        service_kind TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_full_name TEXT NOT NULL,
        user_phone TEXT NOT NULL DEFAULT '',
        selected_options_json TEXT NOT NULL DEFAULT '[]',
        preferred_schedule TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        admin_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_hub_services_sort
        ON hub_services(sort_order ASC, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_hub_service_requests_user
        ON hub_service_requests(user_id, created_at DESC);
    `);
  }

  private seedIfEmpty(): void {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM hub_services').get() as
      | { cnt: number }
      | undefined;
    if (row && Number(row.cnt) > 0) return;

    const defaults = createInitialEshraghHubServices();
    const stmt = this.db.prepare(`
      INSERT INTO hub_services (
        id, title, kind, category, description, cost_points, cost_prefix,
        capacity_label, tags_json, equipment_json, delivery_estimate, addon_note,
        status, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of defaults) {
      stmt.run(
        item.id,
        item.title,
        item.kind,
        item.category,
        item.description,
        item.costPoints,
        item.costPrefix || '',
        item.capacityLabel || '',
        JSON.stringify(item.tags || []),
        JSON.stringify(item.equipmentOptions || []),
        item.deliveryEstimate || '',
        item.addonNote || '',
        item.status,
        item.sortOrder,
        item.createdAt,
        item.updatedAt
      );
    }
  }

  private mapServiceRow(row: Record<string, unknown>): HubServiceItem {
    return {
      id: String(row.id),
      title: String(row.title),
      kind: (String(row.kind) === 'space' ? 'space' : 'service') as HubServiceKind,
      category: String(row.category) as HubServiceCategoryKey,
      description: String(row.description || ''),
      costPoints: Number(row.cost_points || 0),
      costPrefix: String(row.cost_prefix || ''),
      capacityLabel: String(row.capacity_label || ''),
      tags: safeParseArray(row.tags_json),
      equipmentOptions: safeParseArray(row.equipment_json),
      deliveryEstimate: String(row.delivery_estimate || ''),
      addonNote: String(row.addon_note || ''),
      status: (['active', 'full', 'inactive'].includes(String(row.status))
        ? String(row.status)
        : 'active') as HubServiceStatus,
      sortOrder: Number(row.sort_order ?? 100),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapRequestRow(row: Record<string, unknown>): HubServiceRequest {
    return {
      id: String(row.id),
      serviceId: String(row.service_id),
      serviceTitle: String(row.service_title),
      serviceKind: (String(row.service_kind) === 'space' ? 'space' : 'service') as HubServiceKind,
      userId: String(row.user_id),
      userFullName: String(row.user_full_name),
      userPhone: String(row.user_phone || ''),
      selectedOptions: safeParseArray(row.selected_options_json),
      preferredSchedule: String(row.preferred_schedule || ''),
      notes: String(row.notes || ''),
      status: (['pending', 'approved', 'rejected'].includes(String(row.status))
        ? String(row.status)
        : 'pending') as HubServiceRequestStatus,
      adminNote: String(row.admin_note || ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public listServices(includeInactive = false): HubServiceItem[] {
    const sql = includeInactive
      ? 'SELECT * FROM hub_services ORDER BY sort_order ASC, created_at DESC'
      : "SELECT * FROM hub_services WHERE status != 'inactive' ORDER BY sort_order ASC, created_at DESC";
    const rows = this.db.prepare(sql).all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapServiceRow(r));
  }

  public getServiceById(id: string): HubServiceItem | null {
    const row = this.db
      .prepare('SELECT * FROM hub_services WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapServiceRow(row) : null;
  }

  public upsertService(
    input: Omit<HubServiceItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): HubServiceItem {
    const now = new Date().toISOString();
    const existing = input.id ? this.getServiceById(input.id) : null;
    const id = existing ? existing.id : input.id?.trim() || `srv_${crypto.randomUUID().slice(0, 12)}`;
    const createdAt = existing ? existing.createdAt : now;

    this.db
      .prepare(
        `INSERT INTO hub_services (
          id, title, kind, category, description, cost_points, cost_prefix,
          capacity_label, tags_json, equipment_json, delivery_estimate, addon_note,
          status, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          kind = excluded.kind,
          category = excluded.category,
          description = excluded.description,
          cost_points = excluded.cost_points,
          cost_prefix = excluded.cost_prefix,
          capacity_label = excluded.capacity_label,
          tags_json = excluded.tags_json,
          equipment_json = excluded.equipment_json,
          delivery_estimate = excluded.delivery_estimate,
          addon_note = excluded.addon_note,
          status = excluded.status,
          sort_order = excluded.sort_order,
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        input.title.trim(),
        input.kind,
        input.category,
        input.description.trim(),
        Math.max(0, Math.round(Number(input.costPoints) || 0)),
        (input.costPrefix || '').trim(),
        (input.capacityLabel || '').trim(),
        JSON.stringify((input.tags || []).map((t) => t.trim()).filter(Boolean)),
        JSON.stringify((input.equipmentOptions || []).map((e) => e.trim()).filter(Boolean)),
        (input.deliveryEstimate || '').trim(),
        (input.addonNote || '').trim(),
        input.status,
        Number.isFinite(Number(input.sortOrder)) ? Math.round(Number(input.sortOrder)) : 100,
        createdAt,
        now
      );

    return this.getServiceById(id)!;
  }

  public deleteService(id: string): boolean {
    const res = this.db.prepare('DELETE FROM hub_services WHERE id = ?').run(id);
    return Number(res.changes || 0) > 0;
  }

  public listRequests(userId?: string): HubServiceRequest[] {
    const rows = userId
      ? (this.db
          .prepare('SELECT * FROM hub_service_requests WHERE user_id = ? ORDER BY created_at DESC')
          .all(userId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM hub_service_requests ORDER BY created_at DESC')
          .all() as Array<Record<string, unknown>>);
    return rows.map((r) => this.mapRequestRow(r));
  }

  public createRequest(params: {
    serviceId: string;
    userId: string;
    userFullName: string;
    userPhone?: string;
    selectedOptions?: string[];
    preferredSchedule?: string;
    notes?: string;
  }): HubServiceRequest | null {
    const service = this.getServiceById(params.serviceId);
    if (!service || service.status !== 'active') return null;

    const now = new Date().toISOString();
    const id = `sreq_${crypto.randomUUID().slice(0, 12)}`;
    this.db
      .prepare(
        `INSERT INTO hub_service_requests (
          id, service_id, service_title, service_kind, user_id, user_full_name, user_phone,
          selected_options_json, preferred_schedule, notes, status, admin_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)`
      )
      .run(
        id,
        service.id,
        service.title,
        service.kind,
        params.userId.trim(),
        params.userFullName.trim() || 'کاربر اشراق',
        (params.userPhone || '').trim(),
        JSON.stringify((params.selectedOptions || []).map((x) => x.trim()).filter(Boolean)),
        (params.preferredSchedule || '').trim(),
        (params.notes || '').trim(),
        now,
        now
      );

    const row = this.db
      .prepare('SELECT * FROM hub_service_requests WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return this.mapRequestRow(row);
  }

  public updateRequestStatus(
    id: string,
    status: HubServiceRequestStatus,
    adminNote = ''
  ): HubServiceRequest | null {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        'UPDATE hub_service_requests SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?'
      )
      .run(status, adminNote.trim(), now, id);
    if (Number(res.changes || 0) === 0) return null;
    const row = this.db
      .prepare('SELECT * FROM hub_service_requests WHERE id = ?')
      .get(id) as Record<string, unknown>;
    return this.mapRequestRow(row);
  }

  public close(): void {
    this.db.close();
  }
}

let singleton: HubServicesSqliteRepository | null = null;

export function getHubServicesRepository(): HubServicesSqliteRepository {
  if (!singleton) {
    singleton = new HubServicesSqliteRepository();
  }
  return singleton;
}
