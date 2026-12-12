import {
  GamificationBadge,
  MultiRoleCollaborationMission,
  SkillRoadmap,
  UserGamificationProfile,
  UserSkillRoadmapSubmission,
} from './types';

// ============================================================================
// Experimental Dataset for the 16 Selected Skills (from نقش ها.xlsx)
// Strictly flagged `isExperimentalTestData: true` — NEVER alters official-roles.json.
// Includes:
// - 4 distinct skill-progression badges
// - 16 independent 3-stage Skill Roadmaps (25% + 35% + 40% = 100%)
// - 8 Role-Representative Experimental Users (2 skills each = all 16 covered!)
// - Realistic submissions (approved, pending_review, rejected/revision, verified)
// - 1 Multi-Role Experimental Collaborative Mission (4 roles, 6 stages each)
// ============================================================================

const SEED_TIME = '2026-12-10T08:00:00.000Z';

export function createSkillProgressionBadges(): GamificationBadge[] {
  return [
    {
      id: 'badge_skill_portfolio_submitted',
      code: 'skill_portfolio_submitted',
      title: 'نمونه کار ارائه کرده',
      description: 'ارائه و تأیید شواهد و نمونه‌کار اولیه مهارت در مرحله اول (به‌تنهایی به معنای احراز مهارت نیست)',
      purpose: 'تفکیک مرحله ارائه نمونه‌کار از احراز رسمی مهارت',
      icon: 'FileCheck2',
      color: '#3A81F6',
      category: 'skill',
      badgeGroup: 'identity_specialty',
      verificationKind: 'self_declared',
      issuanceMode: 'automatic',
      engine: 'badge',
      tier: 'bronze',
      tierRank: 1,
      chainId: null,
      chainOrder: null,
      audienceId: 'aud_all',
      isPermanent: true,
      validDays: null,
      visibility: 'public',
      isSecret: false,
      isMultiStage: false,
      stages: [],
      prerequisiteBadgeIds: [],
      conditionTree: null,
      attachedRewards: [],
      status: 'active',
      publishAt: null,
      campaignId: null,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'badge_skill_practical_done',
      code: 'skill_practical_done',
      title: 'فعالیت عملی انجام داده',
      description: 'انجام و تأیید مأموریت عملی متناسب با مهارت در مرحله دوم نقشه پیشرفت',
      purpose: 'اثبات اجرای عملی پروژه کوچک در مسیر مهارت',
      icon: 'Hammer',
      color: '#37BEC1',
      category: 'skill',
      badgeGroup: 'identity_specialty',
      verificationKind: 'behavioral',
      issuanceMode: 'automatic',
      engine: 'badge',
      tier: 'silver',
      tierRank: 2,
      chainId: null,
      chainOrder: null,
      audienceId: 'aud_all',
      isPermanent: true,
      validDays: null,
      visibility: 'public',
      isSecret: false,
      isMultiStage: false,
      stages: [],
      prerequisiteBadgeIds: [],
      conditionTree: null,
      attachedRewards: [],
      status: 'active',
      publishAt: null,
      campaignId: null,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
    {
      id: 'badge_skill_evaluated',
      code: 'skill_evaluated',
      title: 'مهارت ارزیابی شده',
      description: 'بررسی و ثبت نتیجه ارزیابی توسط ارزیاب تخصصی در مرحله سوم (مستقل از صدور نشان احرازشده)',
      purpose: 'ثبت رسمی انجام فرآیند ارزیابی حتی در صورت عدم احراز نهایی',
      icon: 'ClipboardCheck',
      color: '#080A4F',
      category: 'skill',
      badgeGroup: 'identity_specialty',
      verificationKind: 'evaluated',
      issuanceMode: 'automatic',
      engine: 'badge',
      tier: 'silver',
      tierRank: 3,
      chainId: null,
      chainOrder: null,
      audienceId: 'aud_all',
      isPermanent: true,
      validDays: null,
      visibility: 'public',
      isSecret: false,
      isMultiStage: false,
      stages: [],
      prerequisiteBadgeIds: [],
      conditionTree: null,
      attachedRewards: [],
      status: 'active',
      publishAt: null,
      campaignId: null,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    },
  ];
}

interface RawSkillSpec {
  num: number;
  code: string;
  roleId: string;
  roleTitle: string;
  domainTitle: string;
  specialtyTitle: string;
  skillTitle: string;
  skillId: string;
  isTopicLevelOnly?: boolean;
  specialGuardrailNote?: string;
  evaluator: string;
  criteria: string;
  m1: string;
  m2: string;
  m3: string;
  assignedUserId: string;
}

const SIXTEEN_SKILL_SPECS: RawSkillSpec[] = [
  // 1-2: آفرینشگر
  {
    num: 1,
    code: 'sr_01_essay',
    roleId: 'role-01',
    roleTitle: 'آفرینشگر',
    domainTitle: 'متون ادبی',
    specialtyTitle: 'نویسندگی ادبی',
    skillTitle: 'یادداشت / جستار',
    skillId: 'exp-sk-01-essay',
    evaluator: 'ارزیاب تحریریه و متون ادبی',
    criteria: 'کیفیت نگارش، ساختار، انسجام و تناسب با مخاطب.',
    m1: 'یک نمونه یادداشت یا جستار مرتبط با موضوع انتخابی ارائه کن.',
    m2: 'یک یادداشت یا جستار جدید با موضوع و مخاطب مشخص تولید کن.',
    m3: 'خروجی را برای ارزیابی ادبی، انسجام، استدلال و کیفیت نگارش ارائه کن.',
    assignedUserId: 'usr-role-1-creator',
  },
  {
    num: 2,
    code: 'sr_02_pottery',
    roleId: 'role-01',
    roleTitle: 'آفرینشگر',
    domainTitle: 'هنرهای تجسمی',
    specialtyTitle: 'هنرهای دستی',
    skillTitle: 'سفالگری',
    skillId: 'exp-sk-02-pottery',
    evaluator: 'استادکار ارزیاب هنرهای دستی',
    criteria: 'کیفیت ساخت، اجرای فنی، خلاقیت و تکمیل اثر.',
    m1: 'تصاویر نمونه آثار قبلی یا مستند تجربه سفالگری را ارائه کن.',
    m2: 'یک اثر سفالی با موضوع و ویژگی‌های مشخص تولید و مستند کن.',
    m3: 'اثر را برای ارزیابی کیفیت ساخت، ظرافت، خلاقیت و اجرای فنی ارائه کن.',
    assignedUserId: 'usr-role-1-creator',
  },
  // 3-4: تعاملگر (موضوع آزمایشی در سطح تخصص — ستون مهارت در منبع خالی است)
  {
    num: 3,
    code: 'sr_03_live_host',
    roleId: 'role-05',
    roleTitle: 'تعاملگر',
    domainTitle: 'فردی',
    specialtyTitle: 'گردانندگی گفتگوهای لایو',
    skillTitle: 'گردانندگی گفتگوهای لایو',
    skillId: 'exp-sk-03-live-host',
    isTopicLevelOnly: true,
    specialGuardrailNote:
      'در فایل منبع ستون گرایش/مهارت برای این مورد خالی است؛ صرفاً به‌عنوان موضوع آزمایشی (سطح تخصص) ثبت شده و در درختواره اصلی اضافه نشده است.',
    evaluator: 'ارزیاب اجرا و مدیریت گفتگو',
    criteria: 'مدیریت جریان گفتگو، تعامل مؤثر، مدیریت زمان و کیفیت جمع‌بندی.',
    m1: 'یک نمونه اجرای زنده یا برنامه ضبط‌شده ارائه کن.',
    m2: 'یک گفتگوی آزمایشی با حضور حداقل دو شرکت‌کننده برگزار و مستند کن.',
    m3: 'اجرای خود را از نظر مدیریت گفتگو، حفظ مشارکت، مدیریت زمان و جمع‌بندی ارزیابی کن.',
    assignedUserId: 'usr-role-2-interactor',
  },
  {
    num: 4,
    code: 'sr_04_influencers',
    roleId: 'role-05',
    roleTitle: 'تعاملگر',
    domainTitle: 'شبکه‌ای',
    specialtyTitle: 'ارتباط با موثرین',
    skillTitle: 'ارتباط با موثرین',
    skillId: 'exp-sk-04-influencers',
    isTopicLevelOnly: true,
    specialGuardrailNote:
      'در فایل منبع ستون گرایش/مهارت برای این مورد خالی است؛ صرفاً به‌عنوان موضوع آزمایشی (سطح تخصص) در نظر گرفته شده است.',
    evaluator: 'ارزیاب تعاملات شبکه‌ای',
    criteria: 'تناسب ارتباط، کیفیت تعامل، نتیجه و رعایت اصول حرفه‌ای.',
    m1: 'حوزه ارتباطی و فهرست اولیه افراد یا مجموعه‌های مرتبط را معرفی کن.',
    m2: 'یک ارتباط حرفه‌ای هدفمند و مستند با فرد یا مجموعه مرتبط برقرار کن.',
    m3: 'نتیجه ارتباط، میزان تحقق هدف و بازخورد طرف مقابل را ثبت کن.',
    assignedUserId: 'usr-role-2-interactor',
  },
  // 5-6: توزیعگر
  {
    num: 5,
    code: 'sr_05_campaigns',
    roleId: 'role-02',
    roleTitle: 'توزیعگر',
    domainTitle: 'عرضه و پخش',
    specialtyTitle: 'عرضه محتوای دیجیتال',
    skillTitle: 'کمپین و تبلیغات مجازی',
    skillId: 'exp-sk-05-campaigns',
    evaluator: 'ارزیاب کمپین و توزیع دیجیتال',
    criteria: 'کیفیت طراحی، شناخت مخاطب، تناسب پیام و تحلیل عملکرد.',
    m1: 'یک نمونه کمپین یا برنامه تبلیغاتی قبلی ارائه کن.',
    m2: 'برای یک موضوع فرضی، طرح کمپین شامل هدف، مخاطب، پیام و کانال توزیع طراحی کن.',
    m3: 'کمپین را در محیط آزمایشی اجرا یا شبیه‌سازی و نتایج آن را تحلیل کن.',
    assignedUserId: 'usr-role-3-distributor',
  },
  {
    num: 6,
    code: 'sr_06_telegram',
    roleId: 'role-02',
    roleTitle: 'توزیعگر',
    domainTitle: 'سکوهای مجازی',
    specialtyTitle: 'کانال پیام‌رسان',
    skillTitle: 'تلگرام',
    skillId: 'exp-sk-06-telegram',
    specialGuardrailNote:
      'مالکیت کانال باید مستقل از کیفیت فعالیت آن احراز شود. ثبت لینک یا انجام این مأموریت به معنای احراز مالکیت نیست.',
    evaluator: 'ارزیاب مدیریت سکوهای پیام‌رسان',
    criteria: 'کیفیت محتوا، نظم، مدیریت و عملکرد.',
    m1: 'لینک کانال یا نمونه محتوای مدیریت‌شده را ثبت کن و وضعیت مالکیت آن را مشخص کن.',
    m2: 'یک برنامه محتوایی کوتاه طراحی و چند محتوای نمونه منتشر کن.',
    m3: 'کیفیت مدیریت کانال، نظم انتشار، تناسب محتوا و شاخص‌های عملکرد را ارزیابی کن.',
    assignedUserId: 'usr-role-3-distributor',
  },
  // 7-8: سفیر
  {
    num: 7,
    code: 'sr_07_ido_relation',
    roleId: 'role-06',
    roleTitle: 'سفیر',
    domainTitle: 'رابط نهادهای رسمی',
    specialtyTitle: 'نهادهای فرهنگی',
    skillTitle: 'سازمان تبلیغات اسلامی',
    skillId: 'exp-sk-07-ido',
    specialGuardrailNote:
      'صرف ادعای ارتباط، نمایندگی یا وابستگی به سازمان تبلیغات اسلامی به معنای تأیید رسمی آن تلقی نمی‌شود.',
    evaluator: 'ارزیاب تعاملات نهادی',
    criteria: 'صحت اطلاعات، تناسب ارتباط، پیگیری و نتیجه تعامل.',
    m1: 'حوزه فعالیت و هدف ارتباط با سازمان را مشخص کن.',
    m2: 'یک ارتباط یا تعامل رسمی و مستند در چارچوب مجاز ایجاد کن.',
    m3: 'نتیجه تعامل، پیگیری‌ها و بازخورد طرف مقابل را ثبت کن.',
    assignedUserId: 'usr-role-4-ambassador',
  },
  {
    num: 8,
    code: 'sr_08_mosque_local',
    roleId: 'role-06',
    roleTitle: 'سفیر',
    domainTitle: 'رابط حلقه‌های جغرافیایی',
    specialtyTitle: 'فعالیت‌های بومی / محلی',
    skillTitle: 'محوریت مساجد',
    skillId: 'exp-sk-08-mosques',
    evaluator: 'ارزیاب فعالیت‌های محلی و مسجدی',
    criteria: 'کیفیت اجرا، تناسب با نیاز محلی، مشارکت و نتیجه فعالیت.',
    m1: 'مسجد یا محدوده جغرافیایی و موضوع فعالیت را معرفی کن.',
    m2: 'یک فعالیت محلی کوچک با هماهنگی مسئول مربوط برگزار و مستند کن.',
    m3: 'نتیجه فعالیت، مشارکت افراد و بازخورد مسئول یا مخاطبان را ثبت کن.',
    assignedUserId: 'usr-role-4-ambassador',
  },
  // 9-10: فناور
  {
    num: 9,
    code: 'sr_09_frontend',
    roleId: 'role-08',
    roleTitle: 'فناور',
    domainTitle: 'نرم‌افزار',
    specialtyTitle: 'توسعه نرم‌افزار',
    skillTitle: 'برنامه‌نویسی Front-end',
    skillId: 'exp-sk-09-frontend',
    evaluator: 'ارزیاب ارشد مهندسی نرم‌افزار',
    criteria: 'کیفیت کد، ساختار، تجربه کاربری و عملکرد.',
    m1: 'نمونه کد، پروژه یا مخزن مرتبط ارائه کن.',
    m2: 'یک رابط کاربری مشخص و قابل اجرا پیاده‌سازی کن.',
    m3: 'پروژه را از نظر کیفیت کد، واکنش‌گرایی، دسترس‌پذیری و عملکرد ارزیابی کن.',
    assignedUserId: 'usr-role-5-technologist',
  },
  {
    num: 10,
    code: 'sr_10_ai_agent',
    roleId: 'role-08',
    roleTitle: 'فناور',
    domainTitle: 'داده و هوش مصنوعی',
    specialtyTitle: 'هوش مصنوعی AI',
    skillTitle: 'توسعه عامل هوشمند و ربات AI Agent / Bot',
    skillId: 'exp-sk-10-ai-agent',
    evaluator: 'ارزیاب تخصصی هوش مصنوعی',
    criteria: 'درستی عملکرد، پایداری، مدیریت خطا و کیفیت پاسخ‌ها.',
    m1: 'نمونه پروژه یا تجربه مرتبط با عامل هوشمند ارائه کن.',
    m2: 'یک عامل هوشمند آزمایشی با هدف، ورودی، خروجی و ابزارهای مشخص بساز.',
    m3: 'عملکرد عامل را با سناریوهای مختلف آزمایش و نتایج، خطاها و محدودیت‌ها را مستند کن.',
    assignedUserId: 'usr-role-5-technologist',
  },
  // 11-12: متفکر رسانه
  {
    num: 11,
    code: 'sr_11_media_research',
    roleId: 'role-03',
    roleTitle: 'متفکر رسانه',
    domainTitle: 'پژوهشگر و مؤلف رسانه',
    specialtyTitle: 'پژوهش',
    skillTitle: 'پژوهش کاربردی رسانه',
    skillId: 'exp-sk-11-media-research',
    evaluator: 'هیئت ارزیابی پژوهش رسانه',
    criteria: 'روش پژوهش، اعتبار شواهد، کیفیت تحلیل و کاربرد نتایج.',
    m1: 'موضوع پژوهش، مسئله و پرسش اصلی را مشخص کن.',
    m2: 'یک پژوهش کوچک با روش مشخص و داده یا شواهد مرتبط انجام بده.',
    m3: 'گزارش پژوهش را از نظر روش، اعتبار شواهد، تحلیل و کاربردپذیری ارزیابی کن.',
    assignedUserId: 'usr-role-6-thinker',
  },
  {
    num: 12,
    code: 'sr_12_media_literacy',
    roleId: 'role-03',
    roleTitle: 'متفکر رسانه',
    domainTitle: 'مربی و منتور رسانه‌ای',
    specialtyTitle: 'ترویج رسانه',
    skillTitle: 'آموزش‌های پایه و ترویج بینش رسانه‌ای',
    skillId: 'exp-sk-12-media-literacy',
    evaluator: 'ارزیاب آموزش و ترویج رسانه',
    criteria: 'صحت محتوا، قابل فهم بودن، تناسب با مخاطب و اثربخشی.',
    m1: 'موضوع آموزشی و مخاطب هدف را مشخص کن.',
    m2: 'یک محتوای آموزشی کوتاه یا جلسه آموزشی طراحی و اجرا کن.',
    m3: 'با دریافت بازخورد یا ارزیابی یادگیری مخاطبان، اثربخشی آموزش را بررسی کن.',
    assignedUserId: 'usr-role-6-thinker',
  },
  // 13-14: مرجع پاسخ
  {
    num: 13,
    code: 'sr_13_fiqh_law',
    roleId: 'role-07',
    roleTitle: 'مرجع پاسخ',
    domainTitle: 'کنشگر علمی-تخصصی در رسانه',
    specialtyTitle: 'علوم و معارف اسلامی',
    skillTitle: 'فقه، حقوق، احکام و مسائل مستحدثه',
    skillId: 'exp-sk-13-fiqh',
    specialGuardrailNote:
      'ارزیابی محتوای علمی صرفاً توسط ارزیاب واجد صلاحیت انجام می‌شود. موتور گیمیفیکیشن به‌هیچ‌وجه خودش صحت فقهی یا حقوقی پاسخ را تأیید نمی‌کند.',
    evaluator: 'کارشناس واجد صلاحیت فقهی و حقوقی',
    criteria: 'اعتبار منابع، دقت استدلال، شفافیت و تناسب با مسئله.',
    m1: 'حوزه تخصصی و زمینه علمی مورد فعالیت را معرفی کن.',
    m2: 'یک پاسخ یا تحلیل مستند درباره یک مسئله مشخص ارائه کن.',
    m3: 'پاسخ را برای بررسی استنادها، دقت علمی، شفافیت و رعایت حدود تخصص ارزیابی کن.',
    assignedUserId: 'usr-role-7-authority',
  },
  {
    num: 14,
    code: 'sr_14_fact_check',
    roleId: 'role-07',
    roleTitle: 'مرجع پاسخ',
    domainTitle: 'ارزیاب و راستی‌آزمای علمی-تخصصی در رسانه',
    specialtyTitle: 'اعتبارسنجی محتوا',
    skillTitle: 'اعتبارسنجی محتوا',
    skillId: 'exp-sk-14-fact-check',
    isTopicLevelOnly: true,
    specialGuardrailNote:
      'در فایل منبع مقدار ستون مهارت برای این مورد «ندارد» است؛ صرفاً به‌عنوان موضوع آزمایشی ثبت شده است.',
    evaluator: 'ارزیاب تخصصی راستی‌آزمایی',
    criteria: 'اعتبار منابع، روش بررسی، دقت نتیجه و شفافیت گزارش.',
    m1: 'یک نمونه تحلیل یا گزارش راستی‌آزمایی قبلی ارائه کن.',
    m2: 'یک محتوای آزمایشی را با استفاده از منابع قابل استناد بررسی و گزارش کن.',
    m3: 'گزارش را از نظر دقت، کیفیت منابع، تفکیک واقعیت از ادعا و شفافیت نتیجه ارزیابی کن.',
    assignedUserId: 'usr-role-7-authority',
  },
  // 15-16: پیشران
  {
    num: 15,
    code: 'sr_15_prod_mgr',
    roleId: 'role-04',
    roleTitle: 'پیشران',
    domainTitle: 'مدیر تیم رسانه‌ای',
    specialtyTitle: 'مدیریت / مسئولیت',
    skillTitle: 'مدیر تولید',
    skillId: 'exp-sk-15-prod-mgr',
    evaluator: 'ارزیاب مدیریت تولید رسانه‌ای',
    criteria: 'برنامه‌ریزی، مدیریت منابع، هماهنگی تیم و تحقق خروجی.',
    m1: 'نمونه سابقه مدیریت تولید یا پروژه رسانه‌ای ارائه کن.',
    m2: 'برای یک پروژه فرضی، برنامه تولید شامل زمان‌بندی، منابع، مسئولیت‌ها و مراحل اجرا تهیه کن.',
    m3: 'یک پروژه آزمایشی را مدیریت یا شبیه‌سازی و عملکرد آن را ارزیابی کن.',
    assignedUserId: 'usr-role-8-driver',
  },
  {
    num: 16,
    code: 'sr_16_podcast_dir',
    roleId: 'role-04',
    roleTitle: 'پیشران',
    domainTitle: 'مدیر تیم رسانه‌ای',
    specialtyTitle: 'کارگردانی',
    skillTitle: 'پادکست',
    skillId: 'exp-sk-16-podcast-dir',
    evaluator: 'ارزیاب کارگردانی و تولید صوتی',
    criteria: 'کیفیت روایت، ساختار، هدایت اجرا و کیفیت خروجی.',
    m1: 'نمونه پادکست یا تجربه کارگردانی و تولید محتوای صوتی ارائه کن.',
    m2: 'یک قسمت آزمایشی با موضوع، ساختار، سناریو و عوامل مشخص تولید کن.',
    m3: 'خروجی را از نظر روایت، ریتم، کیفیت اجرا، ساختار و تجربه شنونده ارزیابی کن.',
    assignedUserId: 'usr-role-8-driver',
  },
];

export function createSixteenSkillRoadmaps(): SkillRoadmap[] {
  return SIXTEEN_SKILL_SPECS.map((spec) => {
    const m1Id = `${spec.code}_m1`;
    const m2Id = `${spec.code}_m2`;
    const m3Id = `${spec.code}_m3`;
    return {
      id: spec.code,
      code: spec.code,
      roleId: spec.roleId,
      roleTitle: spec.roleTitle,
      domainTitle: spec.domainTitle,
      specialtyTitle: spec.specialtyTitle,
      skillTitle: spec.skillTitle,
      skillId: spec.skillId,
      isTopicLevelOnly: Boolean(spec.isTopicLevelOnly),
      isExperimentalTestData: true,
      specialGuardrailNote: spec.specialGuardrailNote,
      evaluationCriteriaSummary: spec.criteria,
      verifiedSkillBadgeId: 'badge_skill_verified_single',
      assignedUserIds: [spec.assignedUserId],
      status: 'active',
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
      missions: [
        {
          id: m1Id,
          stageNumber: 1,
          code: `${spec.code}_stage1`,
          title: `مرحله ۱ · معرفی و ارائه شواهد: ${spec.skillTitle}`,
          description: spec.m1,
          stageEndLabel: 'شواهد اولیه ارائه شده',
          weight: 25,
          prerequisiteMissionIds: [],
          requiredDocumentHint: 'توضیح تجربه + حداقل یک نمونه‌کار، فایل، لینک یا سابقه مرتبط',
          evaluationCriteria: 'صحت و ارتباط شواهد اولیه با مهارت (به‌تنهایی احراز مهارت نیست)',
          verificationMethod: 'evaluator_review',
          assignedEvaluator: spec.evaluator,
          badgeId: 'badge_skill_portfolio_submitted',
          conditionTree: null,
          isActive: true,
        },
        {
          id: m2Id,
          stageNumber: 2,
          code: `${spec.code}_stage2`,
          title: `مرحله ۲ · مأموریت عملی: ${spec.skillTitle}`,
          description: spec.m2,
          stageEndLabel: 'فعالیت عملی انجام شده',
          weight: 35,
          prerequisiteMissionIds: [m1Id],
          requiredDocumentHint: 'گزارش اجرای فعالیت عملی + فایل یا لینک خروجی مستند',
          evaluationCriteria: spec.criteria,
          verificationMethod: 'evaluator_review',
          assignedEvaluator: spec.evaluator,
          badgeId: 'badge_skill_practical_done',
          conditionTree: null,
          isActive: true,
        },
        {
          id: m3Id,
          stageNumber: 3,
          code: `${spec.code}_stage3`,
          title: `مرحله ۳ · ارزیابی و تأیید توانمندی: ${spec.skillTitle}`,
          description: spec.m3,
          stageEndLabel: 'ارزیابی انجام شده',
          weight: 40,
          prerequisiteMissionIds: [m2Id],
          requiredDocumentHint: 'تحویل خروجی نهایی جهت ارزیابی رسمی و ثبت نتیجه توسط ارزیاب ذی‌صلاح',
          evaluationCriteria: spec.criteria,
          verificationMethod: spec.num === 13 ? 'expert_authority' : 'evaluator_review',
          assignedEvaluator: spec.evaluator,
          badgeId: 'badge_skill_evaluated',
          conditionTree: null,
          isActive: true,
        },
      ],
    };
  });
}

/** 8 Role-Representative Experimental Users (each owns 2 skills from their role = 16 total!) */
export function createEightRoleRepresentativeUsers(): UserGamificationProfile[] {
  const roleUsers: Array<{
    userId: string;
    fullName: string;
    username: string;
    province: string;
    roleId: string;
    specs: [RawSkillSpec, RawSkillSpec];
    firstSkillStatus: 'verified' | 'evaluated' | 'pending_evaluation';
    firstSkillLevel: 0 | 3 | 4;
  }> = [
    {
      userId: 'usr-role-1-creator',
      fullName: 'امیرحسین نجفی (نماینده نقش آفرینشگر)',
      username: 'exp_role_creator',
      province: 'قم',
      roleId: 'role-01',
      specs: [SIXTEEN_SKILL_SPECS[0], SIXTEEN_SKILL_SPECS[1]],
      firstSkillStatus: 'verified',
      firstSkillLevel: 4,
    },
    {
      userId: 'usr-role-2-interactor',
      fullName: 'فاطمه طاهری (نماینده نقش تعاملگر)',
      username: 'exp_role_interactor',
      province: 'تهران',
      roleId: 'role-05',
      specs: [SIXTEEN_SKILL_SPECS[2], SIXTEEN_SKILL_SPECS[3]],
      firstSkillStatus: 'verified',
      firstSkillLevel: 3,
    },
    {
      userId: 'usr-role-3-distributor',
      fullName: 'محمدجواد صادقی (نماینده نقش توزیعگر)',
      username: 'exp_role_distributor',
      province: 'اصفهان',
      roleId: 'role-02',
      specs: [SIXTEEN_SKILL_SPECS[4], SIXTEEN_SKILL_SPECS[5]],
      firstSkillStatus: 'verified',
      firstSkillLevel: 3,
    },
    {
      userId: 'usr-role-4-ambassador',
      fullName: 'مصطفی اکبری (نماینده نقش سفیر)',
      username: 'exp_role_ambassador',
      province: 'مشهد',
      roleId: 'role-06',
      specs: [SIXTEEN_SKILL_SPECS[6], SIXTEEN_SKILL_SPECS[7]],
      firstSkillStatus: 'evaluated', // 100% roadmap evaluated WITHOUT official verification badge!
      firstSkillLevel: 2 as unknown as 3,
    },
    {
      userId: 'usr-role-5-technologist',
      fullName: 'سجاد رضایی (نماینده نقش فناور)',
      username: 'exp_role_technologist',
      province: 'تهران',
      roleId: 'role-08',
      specs: [SIXTEEN_SKILL_SPECS[8], SIXTEEN_SKILL_SPECS[9]],
      firstSkillStatus: 'verified',
      firstSkillLevel: 4,
    },
    {
      userId: 'usr-role-6-thinker',
      fullName: 'مریم کاظمی (نماینده نقش متفکر رسانه)',
      username: 'exp_role_thinker',
      province: 'قم',
      roleId: 'role-03',
      specs: [SIXTEEN_SKILL_SPECS[10], SIXTEEN_SKILL_SPECS[11]],
      firstSkillStatus: 'verified',
      firstSkillLevel: 4,
    },
    {
      userId: 'usr-role-7-authority',
      fullName: 'حجت‌الاسلام مهدی شریفی (نماینده نقش مرجع پاسخ)',
      username: 'exp_role_authority',
      province: 'قم',
      roleId: 'role-07',
      specs: [SIXTEEN_SKILL_SPECS[12], SIXTEEN_SKILL_SPECS[13]],
      firstSkillStatus: 'pending_evaluation', // Stage 3 sent, awaiting qualified scholarly evaluator!
      firstSkillLevel: 0,
    },
    {
      userId: 'usr-role-8-driver',
      fullName: 'حامد جلالی (نماینده نقش پیشران)',
      username: 'exp_role_driver',
      province: 'شیراز',
      roleId: 'role-04',
      specs: [SIXTEEN_SKILL_SPECS[14], SIXTEEN_SKILL_SPECS[15]],
      firstSkillStatus: 'verified',
      firstSkillLevel: 3,
    },
  ];

  return roleUsers.map((ru) => {
    const [s1, s2] = ru.specs;
    return {
      userId: ru.userId,
      fullName: ru.fullName,
      username: ru.username,
      province: ru.province,
      isActive: true,
      registeredAt: '2026-11-20T09:00:00.000Z',
      lastActiveAt: SEED_TIME,
      cohortTags: [],
      personalIdentityStatus: 'verified',
      personalIdentityDocumentsCount: 1,
      shahkarVerified: true,
      nationalCodeMasked: '۰۰۹****۴۱۲',
      educationTrack: ru.roleId === 'role-07' ? 'seminary' : 'university',
      educationCenter: ru.roleId === 'role-07' ? 'حوزه علمیه قم' : 'دانشگاه تهران',
      educationLevel: ru.roleId === 'role-07' ? 'سطح سه' : 'کارشناسی ارشد',
      educationField: s1.specialtyTitle,
      educationStatus: 'submitted',
      educationDocumentsCount: 0,
      showEducationInPublicProfile: true,
      primaryRoleIds: [ru.roleId],
      skills: [
        {
          id: `usk-${s1.skillId}`,
          roleId: s1.roleId,
          roleTitle: s1.roleTitle,
          domainId: `dom-${s1.code}`,
          domainTitle: s1.domainTitle,
          specialtyId: `spec-${s1.code}`,
          specialtyTitle: s1.specialtyTitle,
          skillId: s1.skillId,
          skillTitle: s1.skillTitle,
          declaredLevel: 4,
          verifiedLevel: ru.firstSkillStatus === 'pending_evaluation' ? 0 : ru.firstSkillLevel,
          verificationStatus: ru.firstSkillStatus,
          verificationMethod: ru.firstSkillStatus === 'pending_evaluation' ? undefined : 'expert_review',
          evaluatorOrAuthority: ru.firstSkillStatus === 'pending_evaluation' ? undefined : s1.evaluator,
          lastEvaluatedAt: ru.firstSkillStatus === 'pending_evaluation' ? undefined : SEED_TIME,
          evidenceItems: [],
          updatedAt: SEED_TIME,
          verifiedAt: ru.firstSkillStatus === 'verified' ? SEED_TIME : undefined,
        },
        {
          // Second skill strictly stays self-declared!
          id: `usk-${s2.skillId}`,
          roleId: s2.roleId,
          roleTitle: s2.roleTitle,
          domainId: `dom-${s2.code}`,
          domainTitle: s2.domainTitle,
          specialtyId: `spec-${s2.code}`,
          specialtyTitle: s2.specialtyTitle,
          skillId: s2.skillId,
          skillTitle: s2.skillTitle,
          declaredLevel: 2,
          verifiedLevel: 0,
          verificationStatus: 'self_declared',
          evidenceItems: [],
          updatedAt: SEED_TIME,
        },
      ],
      environmentsTotal: ru.roleId === 'role-02' ? 1 : 0,
      environmentsVerified: 0,
      verifiedPlatformTypes: [],
      environmentLinks:
        ru.roleId === 'role-02'
          ? [
              {
                id: 'env-exp-tg-1',
                platform: 'telegram',
                platformLabel: 'تلگرام',
                title: 'کانال آزمایشی توزیع محتوا',
                url: 'https://t.me/eshragh_test_channel',
                ownershipStatus: 'unverified_self_declared',
                createdAt: SEED_TIME,
              },
            ]
          : [],
      activityIdentityMode: 'individual',
      activityProfileCompleted: true,
      organizations: [],
      discoveredProfilesCount: 2,
      feedbacksGiven: [],
      feedbacksReceived: [],
      collectiveActivitiesCount: 0,
      specialCallsParticipatedCount: 0,
      connections: [],
      referrals: [],
      introductionsCount: 0,
      collaborations: [],
      currentLevelId: null,
      unlockedCapabilities: [],
      specialTitles: [],
      eventInvitations: [],
      unlockedMissionIds: [],
    };
  });
}

/** Pre-seed realistic submissions across the 8 role representatives covering:
 *  approved (100% verified, 100% evaluated-not-verified, 60% practical, 25% portfolio),
 *  submitted_for_review (pending), and rejected/needs_revision (for revision testing)! */
export function createInitialSkillRoadmapSubmissions(): UserSkillRoadmapSubmission[] {
  const subs: UserSkillRoadmapSubmission[] = [];
  const mk = (
    userId: string,
    roadmapId: string,
    stage: 1 | 2 | 3,
    status: UserSkillRoadmapSubmission['status'],
    note: string,
    evalNote?: string,
    verDecision: UserSkillRoadmapSubmission['skillVerificationDecision'] = 'none',
    evalLevel?: 0 | 1 | 2 | 3 | 4
  ) => {
    subs.push({
      id: `srs-seed-${roadmapId}-m${stage}`,
      userId,
      roadmapId,
      missionId: `${roadmapId}_m${stage}`,
      status,
      submissionNote: note,
      attachments: [
        {
          id: `att-${roadmapId}-m${stage}`,
          type: 'link',
          title: `مستند مرحله ${stage}`,
          value: `https://eshragh.ir/samples/${roadmapId}/stage-${stage}`,
          createdAt: SEED_TIME,
        },
      ],
      submittedAt: SEED_TIME,
      evaluatorName: status === 'submitted_for_review' ? undefined : 'ارزیاب تخصصی اشراق',
      evaluatorNote: evalNote,
      evaluatedAt: status === 'submitted_for_review' ? undefined : SEED_TIME,
      revisionCount: status === 'rejected' ? 1 : 0,
      skillVerificationDecision: verDecision,
      evaluatedSkillLevel: evalLevel,
      updatedAt: SEED_TIME,
    });
  };

  // Role 1: Skill 1 (یادداشت/جستار) -> 100% Verified; Skill 2 (سفالگری) -> Stage 1 Pending Review (0%)
  mk('usr-role-1-creator', 'sr_01_essay', 1, 'approved', 'ارائه ۳ نمونه یادداشت منتشرشده', 'شواهد اولیه معتبر است.');
  mk('usr-role-1-creator', 'sr_01_essay', 2, 'approved', 'تولید جستار جدید درباره رسانه و خانواده', 'ساختار و انسجام عالی بود.');
  mk('usr-role-1-creator', 'sr_01_essay', 3, 'approved', 'ارسال خروجی جهت ارزیابی ادبی', 'کیفیت نگارش و استدلال تأیید و مهارت احراز شد.', 'verified', 4);
  mk('usr-role-1-creator', 'sr_02_pottery', 1, 'submitted_for_review', 'تصاویر ۵ اثر سفالی دست‌ساز ارسال شد');

  // Role 2: Skill 3 (گردانندگی لایو) -> 100% Verified; Skill 4 (ارتباط با موثرین) -> Stage 1 Approved, Stage 2 Rejected (قابل اصلاح!)
  mk('usr-role-2-interactor', 'sr_03_live_host', 1, 'approved', 'لینک ۲ لایو ضبط‌شده', 'نمونه اجرا بررسی شد.');
  mk('usr-role-2-interactor', 'sr_03_live_host', 2, 'approved', 'برگزاری گفتگوی لایو با ۳ مهمان', 'مدیریت زمان و تعامل مطلوب بود.');
  mk('usr-role-2-interactor', 'sr_03_live_host', 3, 'approved', 'گزارش ارزیابی گفتگو', 'تأیید و احراز رسمی.', 'verified', 3);
  mk('usr-role-2-interactor', 'sr_04_influencers', 1, 'approved', 'فهرست ۸ مجموعه و چهره فرهنگی مرتبط', 'تأیید مرحله اول.');
  mk('usr-role-2-interactor', 'sr_04_influencers', 2, 'rejected', 'ارسال پیام کوتاه بدون مستند نتیجه', 'مستند تعامل حرفه‌ای کامل نیست؛ لطفاً گزارش جلسه و توافق را ضمیمه و مجدداً ارسال کنید.', 'not_verified');

  // Role 3: Skill 5 (کمپین مجازی) -> 100% Verified; Skill 6 (تلگرام) -> Stage 1 Approved (25%, مالکیت احرازنشده)
  mk('usr-role-3-distributor', 'sr_05_campaigns', 1, 'approved', 'گزارش کمپین قبلی', 'تأیید شواهد.');
  mk('usr-role-3-distributor', 'sr_05_campaigns', 2, 'approved', 'طرح کامل کمپین تبلیغاتی', 'طراحی دقیق مخاطب و پیام.');
  mk('usr-role-3-distributor', 'sr_05_campaigns', 3, 'approved', 'تحلیل نتایج شبیه‌سازی کمپین', 'تحلیل عملکرد تأیید و مهارت احراز شد.', 'verified', 3);
  mk('usr-role-3-distributor', 'sr_06_telegram', 1, 'approved', 'ثبت لینک کانال آزمایشی (مالکیت خوداظهاری)', 'مستند نمونه محتوا تأیید شد؛ توجه: مالکیت کانال هنوز احراز نشده است.');

  // Role 4: Skill 7 (سازمان تبلیغات) -> 100% Evaluated WITHOUT official verification! Skill 8 (مساجد) -> Not started
  mk('usr-role-4-ambassador', 'sr_07_ido_relation', 1, 'approved', 'تعیین حوزه ارتباطی فرهنگی', 'تأیید مرحله ۱.');
  mk('usr-role-4-ambassador', 'sr_07_ido_relation', 2, 'approved', 'مستند مکاتبه تعاملی', 'تأیید مرحله ۲.');
  mk('usr-role-4-ambassador', 'sr_07_ido_relation', 3, 'approved', 'گزارش نتیجه تعامل', 'مسیر ۱۰۰٪ ارزیابی شد اما به دلیل نبود معرفی‌نامه رسمی، نشان احرازشده صادر نشد.', 'not_verified', 2);

  // Role 5: Skill 9 (Front-end) -> 100% Verified; Skill 10 (AI Agent) -> Stage 1+2 Approved (60%!)
  mk('usr-role-5-technologist', 'sr_09_frontend', 1, 'approved', 'مخزن گیت پروژه‌های React/TS', 'تأیید نمونه‌کار.');
  mk('usr-role-5-technologist', 'sr_09_frontend', 2, 'approved', 'پیاده‌سازی رابط کاربری واکنش‌گرا', 'کیفیت کد و دسترس‌پذیری عالی.');
  mk('usr-role-5-technologist', 'sr_09_frontend', 3, 'approved', 'گزارش تست عملکرد و Lighthouse', 'احراز رسمی سطح خیلی‌خوب.', 'verified', 4);
  mk('usr-role-5-technologist', 'sr_10_ai_agent', 1, 'approved', 'نمونه ربات پاسخگوی هوشمند', 'تأیید مرحله ۱.');
  mk('usr-role-5-technologist', 'sr_10_ai_agent', 2, 'approved', 'پیاده‌سازی AI Agent آزمایشی با ابزار جست‌وجو', 'تأیید فعالیت عملی (پیشرفت ۶۰٪).');

  // Role 6: Skill 11 (پژوهش کاربردی) -> 100% Verified; Skill 12 (ترویج بینش) -> Stage 1 Pending
  mk('usr-role-6-thinker', 'sr_11_media_research', 1, 'approved', 'تعریف مسئله پژوهش رسانه', 'تأیید.');
  mk('usr-role-6-thinker', 'sr_11_media_research', 2, 'approved', 'انجام پژوهش میدانی با ۵۰ نمونه', 'روش‌شناسی دقیق.');
  mk('usr-role-6-thinker', 'sr_11_media_research', 3, 'approved', 'تحویل گزارش نهایی پژوهش', 'احراز رسمی پژوهش کاربردی.', 'verified', 4);
  mk('usr-role-6-thinker', 'sr_12_media_literacy', 1, 'submitted_for_review', 'طرح موضوع آموزش سواد رسانه‌ای نوجوانان');

  // Role 7: Skill 13 (فقه و حقوق) -> Stage 1+2 Approved (60%), Stage 3 Submitted for Review (NOT 100%!)
  mk('usr-role-7-authority', 'sr_13_fiqh_law', 1, 'approved', 'معرفی حوزه فقه رسانه و فضای مجازی', 'تأیید معرفی اولیه.');
  mk('usr-role-7-authority', 'sr_13_fiqh_law', 2, 'approved', 'ارائه تحلیل مستند فقهی درباره مالکیت فکری دیجیتال', 'ارسال مستند تکمیل شد.');
  mk('usr-role-7-authority', 'sr_13_fiqh_law', 3, 'submitted_for_review', 'ارسال به کارشناس واجد صلاحیت فقهی جهت ارزیابی استنادها');

  // Role 8: Skill 15 (مدیر تولید) -> 100% Verified; Skill 16 (پادکست) -> Stage 1 Needs Revision
  mk('usr-role-8-driver', 'sr_15_prod_mgr', 1, 'approved', 'سابقه مدیریت تولید ۳ مستند کوتاه', 'تأیید.');
  mk('usr-role-8-driver', 'sr_15_prod_mgr', 2, 'approved', 'برنامه زمان‌بندی و منابع پروژه پویش', 'تأیید برنامه تولید.');
  mk('usr-role-8-driver', 'sr_15_prod_mgr', 3, 'approved', 'گزارش اجرای پروژه آزمایشی', 'احراز رسمی مدیر تولید.', 'verified', 3);
  mk('usr-role-8-driver', 'sr_16_podcast_dir', 1, 'needs_revision', 'ارسال لینک نمونه صوتی ناقص', 'فایل صوتی قابل پخش نبود؛ لطفاً لینک معتبر اپیزود نمونه را ارسال کنید.');

  return subs;
}

/** Multi-Role Experimental Collaborative Mission uniting 4 distinct roles (Section 7) */
export function createInitialMultiRoleCollaborations(): MultiRoleCollaborationMission[] {
  return [
    {
      id: 'mrc_media_campaign_01',
      code: 'collab_4roles_tabyin',
      title: 'پروژه مشترک تولید و انتشار بسته تحلیلی «بینش رسانه‌ای» (۴ نقش)',
      description:
        'سناریوی آزمایشی همکاری چندنقشی میان آفرینشگر، متفکر رسانه، توزیعگر و پیشران با ثبت مستقل مراحل ۶گانه و سهم هر مشارکت‌کننده.',
      successBadgeId: 'badge_collaborator',
      isExperimentalTestData: true,
      status: 'active',
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
      participants: [
        {
          userId: 'usr-role-1-creator',
          fullName: 'امیرحسین نجفی (نماینده نقش آفرینشگر)',
          roleTitle: 'آفرینشگر',
          skillTitle: 'یادداشت / جستار',
          assignedMissionTitle: 'نگارش متن اصلی یادداشت تحلیلی بسته محتوایی',
          sharePercent: 30,
          stage: 'delivered',
          deliverableNote: 'نسخه کامل یادداشت ۱۲۰۰ کلمه‌ای تحویل داده شد.',
          updatedAt: SEED_TIME,
        },
        {
          userId: 'usr-role-6-thinker',
          fullName: 'مریم کاظمی (نماینده نقش متفکر رسانه)',
          roleTitle: 'متفکر رسانه',
          skillTitle: 'پژوهش کاربردی رسانه',
          assignedMissionTitle: 'بررسی محتوایی، شواهد پژوهشی و دقت پیام',
          sharePercent: 25,
          stage: 'evaluated',
          deliverableNote: 'گزارش بررسی محتوایی و استنادها ثبت شد.',
          evaluatorNote: 'دقت علمی و انسجام تحلیل تأیید شد.',
          updatedAt: SEED_TIME,
        },
        {
          userId: 'usr-role-3-distributor',
          fullName: 'محمدجواد صادقی (نماینده نقش توزیعگر)',
          roleTitle: 'توزیعگر',
          skillTitle: 'کمپین و تبلیغات مجازی',
          assignedMissionTitle: 'طراحی نقشه توزیع و زمان‌بندی انتشار کمپین',
          sharePercent: 25,
          stage: 'in_progress',
          deliverableNote: 'در حال نهایی‌سازی تقویم انتشار کانال‌ها.',
          updatedAt: SEED_TIME,
        },
        {
          userId: 'usr-role-8-driver',
          fullName: 'حامد جلالی (نماینده نقش پیشران)',
          roleTitle: 'پیشران',
          skillTitle: 'مدیر تولید',
          assignedMissionTitle: 'مدیریت تولید، هماهنگی تیم و پیگیری تحویل خروجی',
          sharePercent: 20,
          stage: 'accepted',
          deliverableNote: 'برنامه زمان‌بندی و تقسیم وظایف تنظیم شد.',
          updatedAt: SEED_TIME,
        },
      ],
    },
  ];
}
