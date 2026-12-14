import { openDatabase } from '../database/unified';
import { DatabaseSync } from 'node:sqlite';
import {
  buildInitialRoleSkillEntries,
  parseRoleSkillCsv,
} from '../../src/data/role-skill-seed';
import {
  OfficialRole,
  RoleBankDataset,
  RoleDomain,
  RoleSkillCatalogStats,
  RoleSkillEntry,
  RoleSpecialty,
} from '../../src/types/role';

const ROLE_DESCRIPTIONS: Record<string, string> = {
  آفرینشگر:
    'تولید و خلق آثار اصیل ادبی، نمایشی، تصویری، تجسمی، شنیداری و تولیدات مبتنی بر هوش مصنوعی برای انتقال مفاهیم دینی و فرهنگی.',
  توزیعگر:
    'عرضه، پخش، انتشار هدفمند و مدیریت سکوهای مجازی، کانال‌ها، وب‌سایت‌ها و شبکه‌های توزیع محتوای دینی و فرهنگی.',
  'متفکر رسانه':
    'پژوهش، تألیف، رصد، تحلیل جریان‌های رسانه‌ای، ایده‌پردازی، مربیگری و طراحی مسیر رشد در اکوسیستم رسانه.',
  پیشران:
    'مدیریت، راهبری، کارگردانی، سردبیری، تهیه‌کنندگی و هدایت تیم‌ها، گروه‌ها و محصولات رسانه‌ای و فرهنگی.',
  تعاملگر:
    'تعامل فعال فردی، گروهی و شبکه‌ای در بسترهای مجازی، روایتگری میدان و تسهیل پویایی مخاطبان.',
  سفیر:
    'ایجاد پیوند و نمایندگی میان شبکه کنشگران با نهادهای رسمی، حلقه‌های موضوعی، جغرافیایی و مهارتی.',
  'مرجع پاسخ':
    'پاسخگویی علمی و تخصصی، ترویج اندیشه، راستی‌آزمایی و مرجعیت محتوایی در علوم اسلامی و انسانی.',
  فناور:
    'توسعه نرم‌افزار، هوش مصنوعی، تحلیل داده، زیرساخت و امنیت سایبری در خدمت رسانه‌های نوین.',
};

export class RoleSkillsSqliteRepository {
  private db: DatabaseSync;

  constructor(dbFilePath?: string) {
    this.db = openDatabase(dbFilePath);
    this.initSchema();
    this.ensureSeeded();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS role_skill_meta (
        meta_key TEXT PRIMARY KEY,
        meta_value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_skill_entries (
        id TEXT PRIMARY KEY,
        row_index INTEGER NOT NULL,
        role TEXT NOT NULL,
        domain TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        tendency TEXT NOT NULL DEFAULT '',
        role_skill_title TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_role_skill_row_index
        ON role_skill_entries (row_index ASC);
      CREATE INDEX IF NOT EXISTS idx_role_skill_role
        ON role_skill_entries (role);
    `);
  }

  private ensureSeeded(): void {
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM role_skill_entries')
      .get() as { cnt?: number } | undefined;
    const initialized = this.db
      .prepare('SELECT meta_value FROM role_skill_meta WHERE meta_key = ?')
      .get('seeded_v1');

    if (!initialized || !countRow || Number(countRow.cnt || 0) === 0) {
      this.seedFromExcel();
    }
  }

  public seedFromExcel(): RoleSkillEntry[] {
    const entries = buildInitialRoleSkillEntries();
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM role_skill_entries');
      const stmt = this.db.prepare(`
        INSERT INTO role_skill_entries
          (id, row_index, role, domain, specialty, tendency, role_skill_title, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const entry of entries) {
        stmt.run(
          entry.id,
          entry.rowIndex,
          entry.role,
          entry.domain,
          entry.specialty,
          entry.tendency,
          entry.roleSkillTitle,
          entry.updatedAt || now
        );
      }
      this.db
        .prepare(
          'INSERT INTO role_skill_meta (meta_key, meta_value) VALUES (?, ?) ON CONFLICT(meta_key) DO UPDATE SET meta_value = excluded.meta_value'
        )
        .run('seeded_v1', now);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.listEntries();
  }

  public listEntries(): RoleSkillEntry[] {
    const rows = this.db
      .prepare(
        `SELECT id, row_index, role, domain, specialty, tendency, role_skill_title, updated_at
         FROM role_skill_entries
         ORDER BY row_index ASC, id ASC`
      )
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      rowIndex: Number(r.row_index),
      role: String(r.role ?? ''),
      domain: String(r.domain ?? ''),
      specialty: String(r.specialty ?? ''),
      tendency: String(r.tendency ?? ''),
      roleSkillTitle: String(r.role_skill_title ?? ''),
      updatedAt: String(r.updated_at ?? ''),
    }));
  }

  public getStats(entries?: RoleSkillEntry[]): RoleSkillCatalogStats {
    const list = entries || this.listEntries();
    const rolesSet = new Set<string>();
    let filledColumnE = 0;
    for (const item of list) {
      if (item.role.trim()) rolesSet.add(item.role.trim());
      if (item.roleSkillTitle.trim()) filledColumnE += 1;
    }
    return {
      total: list.length,
      filledColumnE,
      emptyColumnE: list.length - filledColumnE,
      rolesCount: rolesSet.size,
    };
  }

  public createEntry(input: {
    role: string;
    domain?: string;
    specialty?: string;
    tendency?: string;
    roleSkillTitle?: string;
  }): RoleSkillEntry {
    const role = input.role.trim();
    if (!role) {
      throw new Error('ستون نقش الزامی است.');
    }
    const maxRow = this.db
      .prepare('SELECT MAX(row_index) as maxIdx FROM role_skill_entries')
      .get() as { maxIdx?: number | null } | undefined;
    const nextIdx = Number(maxRow?.maxIdx || 0) + 1;
    const now = new Date().toISOString();
    const id = `rs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    this.db
      .prepare(
        `INSERT INTO role_skill_entries
          (id, row_index, role, domain, specialty, tendency, role_skill_title, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        nextIdx,
        role,
        (input.domain || '').trim(),
        (input.specialty || '').trim(),
        (input.tendency || '').trim(),
        (input.roleSkillTitle || '').trim(),
        now
      );

    return {
      id,
      rowIndex: nextIdx,
      role,
      domain: (input.domain || '').trim(),
      specialty: (input.specialty || '').trim(),
      tendency: (input.tendency || '').trim(),
      roleSkillTitle: (input.roleSkillTitle || '').trim(),
      updatedAt: now,
    };
  }

  public updateEntry(
    id: string,
    patch: Partial<
      Pick<RoleSkillEntry, 'rowIndex' | 'role' | 'domain' | 'specialty' | 'tendency' | 'roleSkillTitle'>
    >
  ): RoleSkillEntry | null {
    const existing = this.db
      .prepare(
        `SELECT id, row_index, role, domain, specialty, tendency, role_skill_title, updated_at
         FROM role_skill_entries WHERE id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!existing) return null;

    const nextRowIndex =
      patch.rowIndex === undefined ? Number(existing.row_index) : patch.rowIndex;
    if (!Number.isSafeInteger(nextRowIndex) || nextRowIndex < 1) {
      throw new Error('شماره ردیف باید یک عدد صحیح مثبت باشد.');
    }
    if (patch.rowIndex !== undefined) {
      const duplicateRow = this.db
        .prepare('SELECT 1 FROM role_skill_entries WHERE row_index = ? AND id != ?')
        .get(nextRowIndex, id);
      if (duplicateRow) {
        throw new Error('این شماره ردیف برای یک ردیف دیگر ثبت شده است.');
      }
    }

    const nextRole =
      typeof patch.role === 'string' && patch.role.trim()
        ? patch.role.trim()
        : String(existing.role);
    const nextDomain =
      typeof patch.domain === 'string' ? patch.domain.trim() : String(existing.domain ?? '');
    const nextSpecialty =
      typeof patch.specialty === 'string'
        ? patch.specialty.trim()
        : String(existing.specialty ?? '');
    const nextTendency =
      typeof patch.tendency === 'string'
        ? patch.tendency.trim()
        : String(existing.tendency ?? '');
    const nextTitle =
      typeof patch.roleSkillTitle === 'string'
        ? patch.roleSkillTitle.trim()
        : String(existing.role_skill_title ?? '');
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE role_skill_entries
         SET row_index = ?, role = ?, domain = ?, specialty = ?, tendency = ?, role_skill_title = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextRowIndex, nextRole, nextDomain, nextSpecialty, nextTendency, nextTitle, now, id);

    return {
      id: String(existing.id),
      rowIndex: nextRowIndex,
      role: nextRole,
      domain: nextDomain,
      specialty: nextSpecialty,
      tendency: nextTendency,
      roleSkillTitle: nextTitle,
      updatedAt: now,
    };
  }

  public bulkUpdateEntries(
    updates: Array<{
      id: string;
      role?: string;
      domain?: string;
      specialty?: string;
      tendency?: string;
      roleSkillTitle?: string;
    }>
  ): number {
    let updatedCount = 0;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const u of updates) {
        if (!u?.id) continue;
        const res = this.updateEntry(u.id, u);
        if (res) updatedCount += 1;
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return updatedCount;
  }

  public importCsv(csvText: string, replaceAll = true): RoleSkillEntry[] {
    const parsed = parseRoleSkillCsv(csvText);
    if (parsed.length === 0) {
      throw new Error('هیچ ردیف معتبری در فایل CSV یافت نشد.');
    }
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let startIdx = 1;
      if (replaceAll) {
        this.db.exec('DELETE FROM role_skill_entries');
      } else {
        const maxRow = this.db
          .prepare('SELECT MAX(row_index) as maxIdx FROM role_skill_entries')
          .get() as { maxIdx?: number | null } | undefined;
        startIdx = Number(maxRow?.maxIdx || 0) + 1;
      }

      const stmt = this.db.prepare(`
        INSERT INTO role_skill_entries
          (id, row_index, role, domain, specialty, tendency, role_skill_title, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (let i = 0; i < parsed.length; i++) {
        const r = parsed[i];
        const rowIndex = startIdx + i;
        const id = replaceAll
          ? `rs-${String(rowIndex).padStart(4, '0')}`
          : `rs-imp-${Date.now().toString(36)}-${i}`;
        stmt.run(id, rowIndex, r.role, r.domain, r.specialty, r.tendency, r.roleSkillTitle, now);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.listEntries();
  }

  public deleteEntry(id: string): boolean {
    const info = this.db
      .prepare('DELETE FROM role_skill_entries WHERE id = ?')
      .run(id) as { changes?: number };
    return Number(info?.changes || 0) > 0;
  }

  /**
   * Builds the hierarchical RoleBankDataset dynamically from the live SQLite rows
   * so all legacy & AI diagnosis consumers read directly from the database.
   */
  public toRoleBankDataset(entries?: RoleSkillEntry[]): RoleBankDataset {
    const list = entries || this.listEntries();
    const roleMap = new Map<
      string,
      {
        title: string;
        domains: Map<
          string,
          {
            title: string;
            specialties: Map<
              string,
              {
                title: string;
                tendencies: Array<{ id: string; title: string; roleSkillTitle: string }>;
              }
            >;
          }
        >;
      }
    >();

    for (const row of list) {
      const roleTitle = row.role.trim();
      if (!roleTitle) continue;
      let roleNode = roleMap.get(roleTitle);
      if (!roleNode) {
        roleNode = { title: roleTitle, domains: new Map() };
        roleMap.set(roleTitle, roleNode);
      }

      const domainTitle = row.domain.trim() || 'سایر';
      let domainNode = roleNode.domains.get(domainTitle);
      if (!domainNode) {
        domainNode = { title: domainTitle, specialties: new Map() };
        roleNode.domains.set(domainTitle, domainNode);
      }

      const specialtyTitle = row.specialty.trim();
      if (specialtyTitle) {
        let specNode = domainNode.specialties.get(specialtyTitle);
        if (!specNode) {
          specNode = { title: specialtyTitle, tendencies: [] };
          domainNode.specialties.set(specialtyTitle, specNode);
        }
        const tendTitle = row.tendency.trim();
        if (tendTitle && tendTitle !== 'ندارد') {
          specNode.tendencies.push({
            id: row.id,
            title: tendTitle,
            roleSkillTitle: row.roleSkillTitle,
          });
        }
      }
    }

    const roles: OfficialRole[] = [];
    let rIdx = 0;
    for (const [, rNode] of roleMap.entries()) {
      rIdx += 1;
      const roleId = `role-${String(rIdx).padStart(2, '0')}`;
      const roleCode = `R${String(rIdx).padStart(2, '0')}`;

      const domains: RoleDomain[] = [];
      let dIdx = 0;
      for (const [, dNode] of rNode.domains.entries()) {
        dIdx += 1;
        const domainId = `${roleId}-d${String(dIdx).padStart(2, '0')}`;
        const domainCode = `${roleCode}.D${dIdx}`;

        const specialties: RoleSpecialty[] = [];
        let sIdx = 0;
        for (const [, sNode] of dNode.specialties.entries()) {
          sIdx += 1;
          const specId = `${domainId}-s${String(sIdx).padStart(2, '0')}`;
          const specCode = `${domainCode}.S${sIdx}`;

          specialties.push({
            id: specId,
            code: specCode,
            title: sNode.title,
            gradeCount: null,
            tendencies: sNode.tendencies.map((t, tIdx) => ({
              id: t.id,
              code: `${specCode}.T${tIdx + 1}`,
              title: t.title,
              roleSkillTitle: t.roleSkillTitle || undefined,
              gradeCount: null,
            })),
          });
        }

        domains.push({
          id: domainId,
          code: domainCode,
          title: dNode.title,
          gradeCount: null,
          specialties,
        });
      }

      roles.push({
        id: roleId,
        code: roleCode,
        title: rNode.title,
        description:
          ROLE_DESCRIPTIONS[rNode.title] ||
          `مجموعه حوزه‌ها، تخصص‌ها و مهارت‌های زیرمجموعه نقش ${rNode.title}.`,
        domains,
      });
    }

    return {
      version: 'db-live',
      sourceName: 'پایگاه داده رسمی جدول نقش-مهارت سامانه اشراق',
      sourceUrl: '/api/role-skills',
      isOfficialSource: true,
      extractedAt: new Date().toISOString().slice(0, 10),
      totalRows: list.length,
      levels: ['نقش', 'حوزه تخصصی', 'تخصص', 'گرایش / مهارت'],
      roles,
    };
  }
}

let sharedRepo: RoleSkillsSqliteRepository | null = null;

export function getRoleSkillsRepository(): RoleSkillsSqliteRepository {
  if (!sharedRepo) {
    sharedRepo = new RoleSkillsSqliteRepository();
  }
  return sharedRepo;
}
