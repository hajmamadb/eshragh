import {
  ACTIVITY_CATEGORIES,
  AUDIENCE_OPTIONS,
  ENVIRONMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  IRAN_PROVINCES,
  NON_SEMINARY_EDUCATION,
  OUTPUT_PRESETS,
  PARTICIPATION_OPTIONS,
  SEMINARY_DEGREE_STATUSES,
  SEMINARY_LEVELS,
  WRITING_PROMPTS,
} from '../../src/data/activity-catalog';
import { EXPLORE_FILTERS } from '../../src/data/explore-activities';

export interface ReferenceCatalogSeed {
  key: string;
  titleFa: string;
  items: unknown;
}

export const INITIAL_REFERENCE_CATALOGS: ReferenceCatalogSeed[] = [
  { key: 'iran_provinces', titleFa: 'استان‌های کشور', items: IRAN_PROVINCES },
  { key: 'seminary_levels', titleFa: 'مقاطع تحصیلی حوزوی', items: SEMINARY_LEVELS },
  {
    key: 'seminary_degree_statuses',
    titleFa: 'وضعیت مدرک حوزوی',
    items: SEMINARY_DEGREE_STATUSES,
  },
  {
    key: 'non_seminary_education',
    titleFa: 'تحصیلات غیرحوزوی',
    items: NON_SEMINARY_EDUCATION,
  },
  { key: 'activity_categories', titleFa: 'دسته‌بندی‌های فعالیت', items: ACTIVITY_CATEGORIES },
  { key: 'experience_options', titleFa: 'بازه سابقه فعالیت', items: EXPERIENCE_OPTIONS },
  { key: 'participation_options', titleFa: 'نوع مشارکت در فعالیت', items: PARTICIPATION_OPTIONS },
  { key: 'environment_options', titleFa: 'بستر و محیط فعالیت', items: ENVIRONMENT_OPTIONS },
  { key: 'audience_options', titleFa: 'گروه‌های مخاطب', items: AUDIENCE_OPTIONS },
  { key: 'output_presets', titleFa: 'خروجی‌های رایج فعالیت', items: OUTPUT_PRESETS },
  { key: 'writing_prompts', titleFa: 'پیشنهادهای نوشتن شرح فعالیت', items: WRITING_PROMPTS },
  { key: 'explore_filters', titleFa: 'فیلترهای صفحه اکسپلور', items: EXPLORE_FILTERS },
  {
    key: 'synergy_topics',
    titleFa: 'محورهای پیشنهاد هم‌افزایی',
    items: [
      'تولید و انتشار پویش رسانه‌ای مشترک',
      'تبادل مخاطب و هم‌افزایی کانال‌ها',
      'تشکیل کارگروه تخصصی محتوا و پژوهش',
      'اشتراک‌گذاری تجهیزات، استودیو یا توان فنی',
    ],
  },
  {
    key: 'group_synergy_topics',
    titleFa: 'محورهای هم‌افزایی گروهی',
    items: [
      'مشارکت در پویش‌های رسانه‌ای تشکل',
      'تولید محتوای مشترک (ویدئو، گرافیک، متن)',
      'تبادل مخاطب و هم‌رسانی کانال‌ها',
      'برگزاری کارگاه یا نشست تخصصی مشترک',
    ],
  },
  {
    key: 'report_reasons',
    titleFa: 'علل گزارش تخلف صفحه',
    items: [
      'اطلاعات نادرست یا انتساب غیرواقعی محیط فعالیت',
      'محتوای مغایر با اخلاق و چارچوب رسانه‌ای شبکه اشراق',
      'ارسال پیام‌های مزاحم یا سوءاستفاده از صفحه',
      'نقض حقوق پدیدآورندگان و مالکیت معنوی آثار',
    ],
  },
  {
    key: 'quick_groups_suggestions',
    titleFa: 'گروه‌ها و تشکل‌های پیشنهادی عضویت',
    items: [
      'شبکه کنشگری رسانه‌ای اشراق',
      'مجمع فعالان فضای مجازی',
      'نهضت تولید محتوای دیجیتال',
      'گروه رسانه‌ای تبیین',
      'اتحادیه انجمن‌های فرهنگی و هنری',
    ],
  },
];

export interface GroupRegistrySeed {
  id: string;
  name: string;
  handle: string;
  entityKind: 'group' | 'official_org';
  typeLabel: string;
  initials: string;
  tagline: string;
  description: string;
  province: string;
  city: string;
  establishedYear: string;
  verified: boolean;
  focusAreas: string[];
  officialChannels: Array<{
    id: string;
    platform: string;
    platformLabel: string;
    title: string;
    url: string;
    handleOrDomain: string;
  }>;
  initiatives: Array<{
    id: string;
    title: string;
    status: 'active' | 'recruiting' | 'completed';
    statusLabel: string;
    summary: string;
    participantsCount: number;
  }>;
}

export const INITIAL_GROUPS_REGISTRY: GroupRegistrySeed[] = [
  {
    id: 'grp-eshragh-network',
    name: 'شبکه کنشگری رسانه‌ای اشراق',
    handle: 'eshragh_network',
    entityKind: 'official_org',
    typeLabel: 'تشکل رسمی · شبکه سراسری کنشگری',
    initials: 'شا',
    tagline: 'هم‌افزایی کنشگران دینی، تولیدکنندگان محتوا و رسانه‌های نوین',
    description:
      'شبکه کنشگری رسانه‌ای اشراق بستر رسمی هم‌افزایی، توانمندسازی، احراز هویت حرفه‌ای و اجرای پویش‌های مشترک رسانه‌ای میان فعالان دینی و فرهنگی سراسر کشور است.',
    province: 'قم',
    city: 'قم',
    establishedYear: '۱۴۰۰',
    verified: true,
    focusAreas: ['هم‌افزایی رسانه‌ای', 'تبیین معارف', 'سواد رسانه', 'پویش‌های مناسبتی'],
    officialChannels: [],
    initiatives: [],
  },
  {
    id: 'grp-cyberspace-assembly',
    name: 'مجمع فعالان فضای مجازی',
    handle: 'majma_faza',
    entityKind: 'group',
    typeLabel: 'گروه · مجمع تخصصی',
    initials: 'مف',
    tagline: 'گردهمایی مدیران کانال‌ها، ادمین‌ها و کنشگران فضای مجازی',
    description:
      'مجمع فعالان فضای مجازی با هدف هماهنگی جریان‌های رسانه‌ای مردمی، آموزش مهارت‌های رشد کانال و پشتیبانی فنی و محتوایی از مدیران رسانه‌های اجتماعی فعالیت می‌کند.',
    province: 'تهران',
    city: 'تهران',
    establishedYear: '۱۳۹۸',
    verified: true,
    focusAreas: ['مدیریت کانال و شبکه', 'رشد مخاطب', 'سواد رسانه', 'هم‌رسانی'],
    officialChannels: [],
    initiatives: [],
  },
  {
    id: 'grp-digital-content-movement',
    name: 'نهضت تولید محتوای دیجیتال',
    handle: 'nahzat_digital',
    entityKind: 'official_org',
    typeLabel: 'تشکل رسمی · نهضت تولید محتوا',
    initials: 'نت',
    tagline: 'توانمندسازی تیم‌های تولید محتوا، گرافیک، موشن و پادکست',
    description:
      'نهضت تولید محتوای دیجیتال با برگزاری رویدادهای استانی و کارگاه‌های تخصصی، تیم‌های خلاق تولید محتوای دیجیتال را شبکه‌سازی و پشتیبانی می‌کند.',
    province: 'سراسری',
    city: 'سراسری',
    establishedYear: '۱۳۹۹',
    verified: true,
    focusAreas: ['گرافیک و موشن', 'پادکست و ویدئو', 'رویداد تولید محتوا'],
    officialChannels: [],
    initiatives: [],
  },
  {
    id: 'grp-tabyin-media',
    name: 'گروه رسانه‌ای تبیین',
    handle: 'tabyin_media',
    entityKind: 'group',
    typeLabel: 'گروه · تولید محتوای تبیینی',
    initials: 'گت',
    tagline: 'پاسخگویی مستند، گفتمان‌سازی و تبیین معارف در رسانه‌های نوین',
    description:
      'گروه رسانه‌ای تبیین بر تولید محتوای تحلیلی، رشته‌پست‌های مستند و روایت ساده معارف اسلامی برای نسل جوان تمرکز دارد.',
    province: 'قم',
    city: 'قم',
    establishedYear: '۱۴۰۱',
    verified: false,
    focusAreas: ['پاسخ به شبهات', 'نویسندگی رسانه‌ای', 'محتوای دانشجویی'],
    officialChannels: [],
    initiatives: [],
  },
  {
    id: 'grp-cultural-art-union',
    name: 'اتحادیه انجمن‌های فرهنگی و هنری',
    handle: 'cultural_art_union',
    entityKind: 'official_org',
    typeLabel: 'تشکل رسمی · اتحادیه فرهنگی و هنری',
    initials: 'اف',
    tagline: 'شبکه‌سازی انجمن‌های ادبی، هنری و رسانه‌ای سراسر کشور',
    description:
      'اتحادیه انجمن‌های فرهنگی و هنری بستر همکاری میان هنرمندان، نویسندگان و تولیدکنندگان آثار فرهنگی و رسانه‌ای است.',
    province: 'سراسری',
    city: 'سراسری',
    establishedYear: '۱۳۹۷',
    verified: true,
    focusAreas: ['هنر و ادبیات', 'فیلم و مستند', 'نشست‌های فرهنگی'],
    officialChannels: [],
    initiatives: [],
  },
];
