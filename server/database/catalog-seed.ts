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
  {
    key: 'direct_quick_replies',
    titleFa: 'پاسخ‌های سریع گفتگوهای دایرکت',
    items: [
      'سلام، وقت بخیر',
      'پیشنهاد هم‌افزایی دارم',
      'ممنون از همراهی شما',
      'لطفاً جزئیات پویش را بفرستید',
      'آماده همکاری مشترک هستیم',
    ],
  },
  {
    key: 'direct_reactions',
    titleFa: 'واکنش‌های سریع پیام‌های دایرکت',
    items: ['❤️', '👍', '🤲', '👏'],
  },
  {
    key: 'direct_synergy_quick_cards',
    titleFa: 'کارت‌های پیشنهادی هم‌افزایی در دایرکت',
    items: [
      {
        title: 'پیشنهاد هم‌افزایی: تولید محتوای مشترک',
        subtitle: 'همکاری در سناریو، تصویرسازی و انتشار هم‌زمان در پیام‌رسان‌ها',
        tag: 'هم‌افزایی محتوایی',
      },
      {
        title: 'دعوت به پویش رسانه‌ای مشترک',
        subtitle: 'تبادل مخاطب و هم‌پوشانی کانال‌های مرتبط در بازه هفتگی',
        tag: 'پویش و شبکه',
      },
      {
        title: 'اشتراک تجربه و مشاوره تخصصی',
        subtitle: 'نشست کوتاه هم‌فکری پیرامون رشد و پایداری فعالیت رسانه‌ای',
        tag: 'هم‌فکری تخصصی',
      },
    ],
  },
  {
    key: 'explore_evaluation_criteria',
    titleFa: 'معیارهای امتیازدهی کاربران در اکسپلور',
    items: [
      'محتوای اثرگذار و دقیق',
      'تداوم و نظم در انتشار',
      'خلاقیت در قالب رسانه‌ای',
      'پاسخگویی و تعامل سازنده',
    ],
  },
  {
    key: 'collaboration_types',
    titleFa: 'انواع پیشنهاد همکاری روی کارت فعالیت',
    items: [
      'تولید محتوای مشترک',
      'توزیع و بازنشر متقابل',
      'اجرای پویش و رویداد مشترک',
      'مشاوره و آموزش تخصصی',
      'حمایت فنی و رسانه‌ای',
    ],
  },
  {
    key: 'eshragh_core_roles',
    titleFa: 'فهرست ۸ نقش کلان شبکه اشراق',
    items: [
      { name: 'آفرینشگر', shortDesc: 'تولید محتوا، نویسندگی، گرافیک، ویدئو، پادکست و اثر هنری' },
      { name: 'توزیعگر', shortDesc: 'مدیریت کانال و صفحه، انتشار هدفمند، کمپین و شبکه‌سازی توزیع' },
      { name: 'متفکر رسانه', shortDesc: 'ایده‌پردازی، تحلیل محتوا، پژوهش و راهبرد رسانه‌ای' },
      { name: 'پیشران', shortDesc: 'هماهنگی، راهبری پروژه، مدیریت تولید و سازماندهی تیم‌ها' },
      { name: 'تعاملگر', shortDesc: 'گفتگو، اجرا، لایو، ارتباط با مخاطب و تعامل اجتماعی' },
      { name: 'سفیر', shortDesc: 'نمایندگی، ارتباطات بین‌نهادی، معرفی و پیوند با مجموعه‌ها' },
      { name: 'مرجع پاسخ', shortDesc: 'پاسخ به شبهات، مشاوره دینی، تبیین علمی و کارشناسی' },
      { name: 'فناور', shortDesc: 'توسعه نرم‌افزار، وب، ربات، هوش مصنوعی و ابزارهای دیجیتال' },
    ],
  },
  {
    key: 'skill_grade_note_templates',
    titleFa: 'الگوهای آماده یادداشت ارزیاب برای سطوح مهارتی',
    items: {
      A: [
        'بر اساس ۴ مؤلفه کمیت، کیفیت، محتوای دینی-فرهنگی و اقتضائات محیط و مخاطب، مهارت کاربر در سطح الف (ممتاز) ارزیابی و ثبت شد.',
        'تولیدات منظم، کیفیت فنی بالا، عمق محتوای تبلیغی و تناسب دقیق با جامعه هدف، سطح الف را تأیید می‌کند.',
      ],
      B: [
        'کیفیت مهارتی، حجم تولیدات و ارتباط محتوا با تبلیغ دینی در حد مطلوب و توانمند است؛ سطح ب ثبت گردید.',
        'عملکرد کاربر در ۴ مؤلفه ارزیابی قابل اتکا است و با تقویت استمرار کمی امکان ارتقا به سطح الف وجود دارد (سطح ب).',
      ],
      C: [
        'حداقل‌های کمی و کیفی و تناسب محتوایی بر اساس مستندات فعلی قابل قبول است؛ سطح ج (پایه) ثبت شد.',
        'مهارت در سطح پایه ارزیابی شد؛ برای ارتقای سطح، تقویت تکنیک‌های مهارتی و رعایت بیشتر اقتضائات مخاطب توصیه می‌شود (سطح ج).',
      ],
      D: [
        'مستندات، کیفیت مهارتی یا ارتباط محتوایی ارائه‌شده کفایت لازم برای کسب سطح را ندارد؛ در ارزیابی رد شد (سطح د).',
        'بر اساس بررسی ۴ مؤلفه کمیت، کیفیت، محتوا و محیط، شرایط لازم احراز نشد و سطح د (رد شده) ثبت گردید.',
      ],
    },
  },
  {
    key: 'skill_validity_formula_config',
    titleFa: 'تنظیمات فرمول مدت اعتبار و یادآوری مهارت‌ها',
    items: {
      A: { baseDays: 180, minScore: 85, bonusPerPoint: 2, maxDays: 210, reminderDaysBefore: 14 },
      B: { baseDays: 120, minScore: 70, bonusPerPoint: 2, maxDays: 148, reminderDaysBefore: 10 },
      C: { baseDays: 60, minScore: 50, bonusPerPoint: 1.5, maxDays: 89, reminderDaysBefore: 7 },
      D: { baseDays: 0, minScore: 0, bonusPerPoint: 0, maxDays: 0, reminderDaysBefore: 0 },
    },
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
