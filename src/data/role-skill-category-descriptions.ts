import roleSkillCategoryRows from './role-skill-category-descriptions.json';
import { normalizePersianText } from '../lib/normalization';
import { RoleSkillEntry } from '../types/role';

export interface RoleSkillCategoryDescription {
  sourceRole: string;
  category: string;
  description: string;
}

type CatalogTarget = {
  role: string;
  category: string;
  field: 'role' | 'domain' | 'specialty';
  value: string;
};

const ROLE_ALIASES: Record<string, string> = {
  [normalizePersianText('تولیدگر')]: normalizePersianText('آفرینشگر'),
  [normalizePersianText('مرجع پاسخگو')]: normalizePersianText('مرجع پاسخ'),
};

const CATALOG_TARGETS: CatalogTarget[] = [
  { role: 'آفرینشگر', category: 'تولید محتوا در فضای مجازی', field: 'role', value: 'آفرینشگر' },
  { role: 'آفرینشگر', category: 'محتوای ادبی', field: 'domain', value: 'متون ادبی' },
  { role: 'آفرینشگر', category: 'هنرهای نمایشی', field: 'domain', value: 'هنرهای نمایشی و تصویری' },
  { role: 'آفرینشگر', category: 'محتوای صوتی', field: 'domain', value: 'هنرهای شنیداری' },
  { role: 'آفرینشگر', category: 'محتوای تصویری', field: 'domain', value: 'هنرهای نمایشی و تصویری' },
  { role: 'توزیعگر', category: 'توزیع فضای مجازی', field: 'domain', value: 'سکوهای مجازی' },
  { role: 'توزیعگر', category: 'بازاریاب', field: 'domain', value: 'عرضه و پخش' },
  { role: 'توزیعگر', category: 'تبلیغات', field: 'domain', value: 'عرضه و پخش' },
  { role: 'تعاملگر', category: 'تعاملگر فرد به فرد', field: 'domain', value: 'فردی' },
  { role: 'تعاملگر', category: 'تعاملگر گروهی', field: 'domain', value: 'گروهی' },
  { role: 'تعاملگر', category: 'شبکه ساز', field: 'domain', value: 'شبکه‌ای' },
  { role: 'تعاملگر', category: 'راوی برندها و مساله ها', field: 'domain', value: 'راوی' },
  { role: 'متفکر رسانه', category: 'رصد گر و تحلیل گر رسانه', field: 'domain', value: 'رصدگر و تحلیلگر رسانه' },
  { role: 'متفکر رسانه', category: 'پژوهش گر و مؤلف رسانه', field: 'domain', value: 'پژوهشگر و مولف رسانه' },
  { role: 'متفکر رسانه', category: 'طراح و ایده پرداز خلاق', field: 'domain', value: 'طراح و ایده پرداز' },
  { role: 'فناور', category: 'توسعه دهنده وب', field: 'specialty', value: 'توسعه نرم افزار' },
  { role: 'فناور', category: 'توسعه دهنده اپلیکشن', field: 'specialty', value: 'توسعه نرم افزار' },
  { role: 'فناور', category: 'بازی ساز و طراح گیمیفیکشن', field: 'specialty', value: 'توسعه بازی دیجیتال' },
  { role: 'فناور', category: 'توسعه دهنده ai و ابزارهای خلاقانه', field: 'specialty', value: 'هوش مصنوعی AI' },
  { role: 'مرجع پاسخ', category: 'صاحب برندهای مرجع علمی -تخصصی', field: 'domain', value: 'صاحب نمانام مرجع علمی - تخصصی در رسانه' },
  { role: 'مرجع پاسخ', category: 'ارزیاب و راستی آزمای علمی- تخصصی', field: 'domain', value: 'ارزیاب و راستی آزمای علمی - تخصصی در رسانه' },
  { role: 'پیشران', category: 'مدیر استارتاپ فرهنگی- اقتصادی', field: 'domain', value: 'مدیر گروه‌های نوآوری فرهنگی' },
  { role: 'پیشران', category: 'مدیر پروژه محصولات فرهنگی هنری', field: 'domain', value: 'مدیر خدمات و محصولات فرهنگی' },
  { role: 'سفیر', category: 'رابط اجتماعات کاربری با نهادهای رسمی', field: 'domain', value: 'رابط نهادهای رسمی' },
  { role: 'سفیر', category: 'رابط میان حلقه های موضوعی', field: 'domain', value: 'رابط حلقه‌های موضوعی' },
  { role: 'سفیر', category: 'رابط میان حلقه های جغرافیایی', field: 'domain', value: 'رابط حلقه‌های جغرافیایی' },
  { role: 'سفیر', category: 'رابط میان حلقه های مهارتی', field: 'domain', value: 'رابط حلقه‌های مهارتی' },
];

const targetByCategory = new Map(
  CATALOG_TARGETS.map((target) => [
    `${normalizePersianText(target.role)}|${normalizePersianText(target.category)}`,
    target,
  ])
);

function canonicalRole(role: string): string {
  const normalizedRole = normalizePersianText(role);
  return ROLE_ALIASES[normalizedRole] || normalizedRole;
}

export function getRoleSkillCategoryDescriptions(
  entry: Pick<RoleSkillEntry, 'role' | 'domain' | 'specialty' | 'tendency'>
): RoleSkillCategoryDescription[] {
  const role = canonicalRole(entry.role);

  return (roleSkillCategoryRows as RoleSkillCategoryDescription[]).filter((row) => {
    if (canonicalRole(row.sourceRole) !== role) return false;

    const target = targetByCategory.get(
      `${role}|${normalizePersianText(row.category)}`
    );
    if (target) {
      const actualValue =
        target.field === 'role' ? canonicalRole(entry.role) : entry[target.field];
      return normalizePersianText(actualValue) === normalizePersianText(target.value);
    }

    const category = normalizePersianText(row.category);
    return [entry.domain, entry.specialty, entry.tendency].some(
      (value) => normalizePersianText(value) === category
    );
  });
}
