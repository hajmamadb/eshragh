import {
  ACTIVITY_CATEGORIES,
  AUDIENCE_OPTIONS,
  ENVIRONMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  PARTICIPATION_OPTIONS,
} from '../data/activity-catalog';
import { normalizePersianText } from '../lib/normalization';
import { readScopedStorage, STORAGE_KEYS, writeScopedStorage } from '../lib/storage';
import { ActivityCategoryId, ActivityRecord } from '../types/activity';
import {
  ConfidenceLevel,
  DetectedSkill,
  DiagnosisEngineMode,
  DiagnosisResult,
  FollowUpAnswer,
  FollowUpQuestion,
  SkillLevel,
  SuggestedRoleDetail,
} from '../types/diagnosis';
import { OfficialRole, RoleBankDataset } from '../types/role';
import { buildRoleBankIndex } from './role.service';

export interface RoleDiagnosisRequest {
  activity: ActivityRecord;
  roleBank: RoleBankDataset;
  mode: DiagnosisEngineMode;
  followUpAnswers?: FollowUpAnswer[];
}

export interface RoleDiagnosisServiceInterface {
  checkAiAvailability(): Promise<boolean>;
  diagnose(request: RoleDiagnosisRequest): Promise<DiagnosisResult>;
}

export function loadCachedDiagnosis(scopeKey?: string): DiagnosisResult | null {
  return readScopedStorage<DiagnosisResult | null>(
    STORAGE_KEYS.DIAGNOSIS_RESULT,
    null,
    scopeKey
  );
}

export function saveCachedDiagnosis(result: DiagnosisResult, scopeKey?: string): void {
  writeScopedStorage(STORAGE_KEYS.DIAGNOSIS_RESULT, result, scopeKey);
}

export function loadFollowUpAnswers(scopeKey?: string): FollowUpAnswer[] {
  return readScopedStorage<FollowUpAnswer[]>(
    STORAGE_KEYS.FOLLOW_UP_ANSWERS,
    [],
    scopeKey
  );
}

export function saveFollowUpAnswers(answers: FollowUpAnswer[], scopeKey?: string): void {
  writeScopedStorage(STORAGE_KEYS.FOLLOW_UP_ANSWERS, answers, scopeKey);
}

export interface AiProvidersStatus {
  geminiConfigured: boolean;
  ismcConfigured: boolean;
  ismcModel: string;
  activeModel: string | null;
  activeProvider: string | null;
}

export async function checkAiProviders(): Promise<AiProvidersStatus> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) {
      return {
        geminiConfigured: false,
        ismcConfigured: false,
        ismcModel: '',
        activeModel: null,
        activeProvider: null,
      };
    }
    const data = (await res.json()) as {
      aiConfigured?: boolean;
      geminiConfigured?: boolean;
      ismcConfigured?: boolean;
      ismcModel?: string;
      activeModel?: string | null;
      activeProvider?: string | null;
    };
    return {
      geminiConfigured: Boolean(data.geminiConfigured),
      ismcConfigured: Boolean(data.ismcConfigured ?? data.aiConfigured),
      ismcModel: data.activeModel || data.ismcModel || '',
      activeModel: data.activeModel || null,
      activeProvider: data.activeProvider || null,
    };
  } catch {
    return {
      geminiConfigured: false,
      ismcConfigured: false,
      ismcModel: '',
      activeModel: null,
      activeProvider: null,
    };
  }
}

export async function checkAiAvailability(): Promise<boolean> {
  const status = await checkAiProviders();
  return status.geminiConfigured || status.ismcConfigured;
}

// Keyword priors mapping official Eshragh Role titles to Persian semantic clusters
const ROLE_KEYWORD_CLUSTERS: Record<
  string,
  {
    categories: ActivityCategoryId[];
    keywords: string[];
    skillTemplates: Array<{ keyword: string; skillName: string }>;
  }
> = {
  آفرینشگر: {
    categories: ['media_content', 'art_production', 'film_documentary', 'graphic_design'],
    keywords: [
      'تولید محتوا',
      'ویدئو',
      'ویدیو',
      'کلیپ',
      'تدوین',
      'موشن',
      'انیمیشن',
      'گرافیک',
      'پوستر',
      'طراحی',
      'عکاسی',
      'نویسنده',
      'شاعر',
      'شعر',
      'داستان',
      'فیلم',
      'مستند',
      'سناریو',
      'فیلمنامه',
      'پادکست',
      'گویندگی',
      'صدا',
      'موسیقی',
      'نوا',
      'خوشنویسی',
      'نقاشی',
      'ویراستار',
      'کپشن',
      'کپی رایتینگ',
      'مجری',
      'بازیگر',
      'پرامپت',
      'هوش مصنوعی',
      'خبر',
      'گزارش',
    ],
    skillTemplates: [
      { keyword: 'تدوین', skillName: 'تدوین ویدئو و محتوای تصویری' },
      { keyword: 'مستند', skillName: 'مستندسازی و روایت تصویری' },
      { keyword: 'موشن', skillName: 'طراحی موشن‌گرافیک و انیمیشن' },
      { keyword: 'گرافیک', skillName: 'طراحی گرافیک و هویت بصری' },
      { keyword: 'پوستر', skillName: 'طراحی پوستر و اقلام تبلیغی' },
      { keyword: 'نویسند', skillName: 'نویسندگی و تولید متن رسانه‌ای' },
      { keyword: 'سناریو', skillName: 'سناریونویسی و فیلمنامه‌نویسی' },
      { keyword: 'پادکست', skillName: 'تولید محتوای صوتی و پادکست' },
      { keyword: 'گویند', skillName: 'گویندگی و اجرای صوتی' },
      { keyword: 'عکاس', skillName: 'عکاسی خبری و هنری' },
      { keyword: 'پرامپت', skillName: 'مهندسی پرامپت و تولید محتوا با هوش مصنوعی' },
      { keyword: 'ویراستار', skillName: 'ویراستاری ادبی و محتوایی' },
    ],
  },
  توزیعگر: {
    categories: ['social_media_mgmt', 'media_content'],
    keywords: [
      'ادمین',
      'مدیریت صفحه',
      'مدیریت کانال',
      'کانال',
      'صفحه',
      'پیام رسان',
      'ایتا',
      'بله',
      'سروش',
      'روبیکا',
      'تلگرام',
      'اینستاگرام',
      'شبکه اجتماعی',
      'انتشار',
      'نشر',
      'توزیع',
      'پخش',
      'وبمستر',
      'سایت',
      'وبلاگ',
      'بازدید',
      'مخاطب',
    ],
    skillTemplates: [
      { keyword: 'کانال', skillName: 'مدیریت و راهبری کانال در پیام‌رسان‌ها' },
      { keyword: 'صفحه', skillName: 'اداره صفحات شبکه‌های اجتماعی' },
      { keyword: 'انتشار', skillName: 'برنامه‌ریزی نشر و توزیع محتوای دیجیتال' },
      { keyword: 'سایت', skillName: 'مدیریت وب‌سایت و محتوای وب' },
      { keyword: 'ادمین', skillName: 'ادمینی و تقویم انتشار رسانه' },
    ],
  },
  'متفکر رسانه': {
    categories: ['teaching_training', 'religious_research'],
    keywords: [
      'پژوهش',
      'تحقیق',
      'تالیف',
      'مولف',
      'مقاله',
      'کتاب',
      'رصد',
      'پایش',
      'تحلیل',
      'تحلیلگر',
      'ایده پرداز',
      'تدریس',
      'آموزش',
      'کارگاه',
      'دوره',
      'مربی',
      'منتور',
      'تربیت مربی',
      'سواد رسانه',
      'استاد',
    ],
    skillTemplates: [
      { keyword: 'پژوهش', skillName: 'پژوهش و مطالعات تخصصی رسانه' },
      { keyword: 'تحلیل', skillName: 'رصد و تحلیل جریان‌های رسانه‌ای' },
      { keyword: 'تدریس', skillName: 'تدریس و انتقال مفاهیم مهارتی' },
      { keyword: 'کارگاه', skillName: 'طراحی و اجرای کارگاه‌های آموزشی' },
      { keyword: 'منتور', skillName: 'منتورینگ و هدایت کنشگران رسانه‌ای' },
      { keyword: 'ایده', skillName: 'ایده‌پردازی و طراحی مفهومی رسانه' },
    ],
  },
  پیشران: {
    categories: ['cultural_mgmt', 'executive_support', 'group_activity'],
    keywords: [
      'مدیر',
      'مسئول',
      'مدیریت',
      'راهبری',
      'سردبیر',
      'کارگردان',
      'تهیه کننده',
      'مدیرعامل',
      'مدیر فنی',
      'مدیر اجرایی',
      'مدیر محصول',
      'شورای تبلیغی',
      'گروه تبلیغی',
      'کارگروه',
      'پروژه فرهنگی',
      'تیم رسانه',
      'هدایت تیم',
      'نوآوری فرهنگی',
      'بازاریابی',
    ],
    skillTemplates: [
      { keyword: 'تیم', skillName: 'مدیریت و هماهنگی تیم رسانه‌ای' },
      { keyword: 'پروژه', skillName: 'طراحی و راهبری پروژه‌های فرهنگی' },
      { keyword: 'سردبیر', skillName: 'سردبیری و هدایت خط محتوایی' },
      { keyword: 'کارگردان', skillName: 'کارگردانی و هدایت تولید آثار' },
      { keyword: 'اجرایی', skillName: 'مدیریت اجرایی و عملیاتی مجموعه' },
      { keyword: 'محصول', skillName: 'مدیریت محصول و فرایندهای فرهنگی' },
    ],
  },
  تعاملگر: {
    categories: ['group_activity', 'social_media_mgmt', 'religious_propagation'],
    keywords: [
      'گفتگو',
      'گفت و گو',
      'لایو',
      'پخش زنده',
      'تعامل',
      'روایت',
      'راوی',
      'ولاک',
      'ولاگر',
      'ویلاگر',
      'روایت میدان',
      'محفل',
      'تسهیلگر',
      'استعدادیاب',
      'رابط خبری',
      'نظرات',
      'کامنت',
      'گروه مجازی',
      'هیئت',
    ],
    skillTemplates: [
      { keyword: 'لایو', skillName: 'اجرا و گرداندن گفت‌وگوهای زنده (لایو)' },
      { keyword: 'روایت', skillName: 'روایتگری میدانی و ارتباط مستقیم با مخاطب' },
      { keyword: 'گفت', skillName: 'تعامل سازنده و گفت‌وگو در بسترهای مجازی' },
      { keyword: 'محفل', skillName: 'تسهیلگری محفل‌ها و گروه‌های هنری و رسانه‌ای' },
    ],
  },
  سفیر: {
    categories: ['social_organizational', 'cultural_mgmt', 'group_activity'],
    keywords: [
      'رابط',
      'نهاد',
      'سازمان',
      'تشکل',
      'تشکیلاتی',
      'شبکه سازی',
      'هم افزایی',
      'حلقه',
      'استانی',
      'شهرستانی',
      'محلی',
      'بین المللی',
      'فراملی',
      'ارگان',
      'نهاد فرهنگی',
      'نهاد آموزشی',
      'حاکمیتی',
    ],
    skillTemplates: [
      { keyword: 'شبکه', skillName: 'شبکه‌سازی و هم‌افزایی میان کنشگران' },
      { keyword: 'رابط', skillName: 'ارتباط‌گیری و هماهنگی بین‌نهادی' },
      { keyword: 'تشکیلات', skillName: 'سازماندهی حلقه‌های موضوعی و استانی' },
    ],
  },
  'مرجع پاسخ': {
    categories: ['religious_propagation', 'religious_research'],
    keywords: [
      'شبهه',
      'شبهات',
      'پاسخگویی',
      'پاسخ به شبهات',
      'پرسش و پاسخ',
      'معارف',
      'دینی',
      'اعتقادی',
      'فقه',
      'احکام',
      'طلبه',
      'حوزوی',
      'تبلیغ',
      'تبیین',
      'فکت چک',
      'راستی آزمایی',
      'شایعه',
      'شایعات',
      'اعتبارسنجی',
      'اندیشه',
      'علوم اسلامی',
      'علوم انسانی',
    ],
    skillTemplates: [
      { keyword: 'شبه', skillName: 'پاسخگویی علمی و مستند به پرسش‌ها و شبهات' },
      { keyword: 'فکت', skillName: 'راستی‌آزمایی اخبار و مقابله با شایعات' },
      { keyword: 'راستی', skillName: 'اعتبارسنجی محتوا و فکت‌چک رسانه‌ای' },
      { keyword: 'معارف', skillName: 'تبیین و فرآوری رسانه‌ای معارف اسلامی' },
      { keyword: 'تبلیغ', skillName: 'تبلیغ و ترویج اندیشه دینی در فضای نوین' },
    ],
  },
  فناور: {
    categories: ['programming_tech'],
    keywords: [
      'برنامه نویسی',
      'کدنویسی',
      'نرم افزار',
      'توسعه وب',
      'وب',
      'اپلیکیشن',
      'موبایل',
      'سامانه',
      'ربات',
      'بات',
      'بازی',
      'گیم',
      'بازی وارسازی',
      'داده',
      'تحلیل داده',
      'هوش مصنوعی',
      'ai',
      'یادگیری ماشین',
      'امنیت',
      'سایبری',
      'زیرساخت',
      'سرور',
      'پشتیبان فنی',
      'فنی',
    ],
    skillTemplates: [
      { keyword: 'نرم افزار', skillName: 'طراحی و توسعه نرم‌افزار و سامانه‌های وب' },
      { keyword: 'برنامه', skillName: 'برنامه‌نویسی و پیاده‌سازی ابزارهای دیجیتال' },
      { keyword: 'هوش مصنوعی', skillName: 'توسعه و به‌کارگیری ابزارهای هوش مصنوعی' },
      { keyword: 'داده', skillName: 'مهندسی و تحلیل داده‌های رسانه‌ای' },
      { keyword: 'امنیت', skillName: 'امنیت سایبری و صیانت از زیرساخت رسانه' },
      { keyword: 'بازی', skillName: 'توسعه بازی و بازی‌وارسازی فرهنگی' },
    ],
  },
};

function inferBaseSkillLevel(experience: ActivityRecord['experience'], hasSamples: boolean): SkillLevel {
  if (experience === 'over_10') return 'professional';
  if (experience === '5_to_10') return hasSamples ? 'professional' : 'advanced';
  if (experience === '3_to_5') return hasSamples ? 'advanced' : 'intermediate';
  if (experience === '1_to_3') return 'intermediate';
  if (experience === 'under_1') return 'beginner';
  return 'familiar';
}

function scoreRoleMatch(
  role: OfficialRole,
  activity: ActivityRecord,
  normalizedCorpus: string
): {
  score: number;
  domainIds: string[];
  specialtyIds: string[];
  tendencyIds: string[];
  reasons: string[];
  matchedKeywords: string[];
} {
  let score = 0;
  const reasons: string[] = [];
  const matchedKeywords: string[] = [];
  const domainScores = new Map<string, number>();
  const specialtyScores = new Map<string, number>();
  const tendencyScores = new Map<string, number>();

  const cluster = ROLE_KEYWORD_CLUSTERS[role.title];

  // 1. Category matches
  if (cluster) {
    const matchedCats = activity.categories.filter((c) => cluster.categories.includes(c));
    if (matchedCats.length > 0) {
      score += matchedCats.length * 16;
      const catTitles = matchedCats
        .map((id) => ACTIVITY_CATEGORIES.find((c) => c.id === id)?.title)
        .filter(Boolean);
      reasons.push(`انتخاب زمینه فعالیت «${catTitles.join(' و ')}»`);
    }

    // 2. Semantic keyword matches
    for (const kw of cluster.keywords) {
      const normKw = normalizePersianText(kw);
      if (normKw && normalizedCorpus.includes(normKw)) {
        score += 7;
        if (!matchedKeywords.includes(kw)) matchedKeywords.push(kw);
      }
    }
    if (matchedKeywords.length > 0) {
      reasons.push(
        `اشاره مستقیم در شرح فعالیت به کلیدواژه‌های «${matchedKeywords.slice(0, 4).join('، ')}»`
      );
    }
  }

  // 3. Direct hierarchical title matching across Domains, Specialties & Tendencies
  const corpusTokens = new Set(
    normalizedCorpus.split(' ').filter((t) => t.length >= 3)
  );

  const countTokenOverlap = (title: string): number => {
    const normTitle = normalizePersianText(title);
    if (!normTitle || normTitle === 'سایر' || normTitle === 'عمومی') return 0;
    if (normalizedCorpus.includes(normTitle)) return 4;
    const parts = normTitle.split(' ').filter((p) => p.length >= 3);
    let hits = 0;
    for (const p of parts) {
      for (const ct of corpusTokens) {
        if (ct.includes(p) || p.includes(ct)) {
          hits++;
          break;
        }
      }
    }
    return hits;
  };

  for (const domain of role.domains) {
    let dScore = countTokenOverlap(domain.title) * 3;
    for (const specialty of domain.specialties) {
      let sScore = countTokenOverlap(specialty.title) * 4;
      for (const tendency of specialty.tendencies) {
        const tScore = countTokenOverlap(tendency.title) * 4;
        if (tScore > 0) {
          tendencyScores.set(tendency.id, tScore);
          sScore += Math.min(tScore, 5);
        }
      }
      if (sScore > 0) {
        specialtyScores.set(specialty.id, sScore);
        dScore += Math.min(sScore, 6);
      }
    }
    if (dScore > 0) {
      domainScores.set(domain.id, dScore);
      score += Math.min(dScore, 14);
    }
  }

  // 4. Contextual participation/environment/audience boosts
  if (role.title === 'پیشران' && activity.participationTypes.includes('group_leader')) {
    score += 18;
    reasons.push('ثبت سابقه «مدیر یا مسئول مجموعه» در نوع مشارکت');
  }
  if (
    role.title === 'توزیعگر' &&
    activity.environments.includes('cyberspace') &&
    activity.categories.includes('social_media_mgmt')
  ) {
    score += 10;
    reasons.push('فعالیت مستمر در محیط «فضای مجازی» و مدیریت رسانه');
  }
  if (
    role.title === 'مرجع پاسخ' &&
    (activity.audiences.includes('seminary_scholars') ||
      activity.categories.includes('religious_propagation'))
  ) {
    score += 10;
    reasons.push('تمرکز بر مخاطبان و موضوعات معارفی و تبلیغ دینی');
  }
  if (
    role.title === 'متفکر رسانه' &&
    activity.environments.includes('educational_centers')
  ) {
    score += 10;
    reasons.push('سابقه فعالیت در «مراکز آموزشی»');
  }
  if (
    role.title === 'تعاملگر' &&
    activity.environments.includes('religious_gatherings')
  ) {
    score += 8;
    reasons.push('کنشگری تعاملی در «هیئت و مجموعه‌های دینی»');
  }

  // 5. Samples confidence boost
  if (activity.samples.length > 0 && score > 12) {
    score += Math.min(10, activity.samples.length * 5);
    reasons.push(`وجود ${activity.samples.length} نمونه یا مستند ثبت‌شده برای افزایش اطمینان تطبیق`);
  }

  // Select top domains, specialties, tendencies (fallback to first relevant non-'سایر' branch if score > 0)
  let topDomains = [...domainScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([id]) => id);

  let topSpecialties = [...specialtyScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);

  let topTendencies = [...tendencyScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => id);

  if (topDomains.length === 0 && score > 0) {
    const firstNonOther = role.domains.find((d) => d.title !== 'سایر') || role.domains[0];
    if (firstNonOther) {
      topDomains = [firstNonOther.id];
      if (topSpecialties.length === 0 && firstNonOther.specialties.length > 0) {
        topSpecialties = firstNonOther.specialties.slice(0, 2).map((s) => s.id);
      }
    }
  }

  if (topSpecialties.length === 0 && topDomains.length > 0) {
    const firstDom = role.domains.find((d) => d.id === topDomains[0]);
    if (firstDom && firstDom.specialties.length > 0) {
      topSpecialties = firstDom.specialties.slice(0, 2).map((s) => s.id);
    }
  }

  if (topTendencies.length === 0 && topSpecialties.length > 0) {
    for (const dom of role.domains) {
      const sp = dom.specialties.find((s) => s.id === topSpecialties[0]);
      if (sp && sp.tendencies.length > 0) {
        topTendencies = sp.tendencies.slice(0, 2).map((t) => t.id);
        break;
      }
    }
  }

  return {
    score,
    domainIds: topDomains,
    specialtyIds: topSpecialties,
    tendencyIds: topTendencies,
    reasons: reasons.slice(0, 4),
    matchedKeywords,
  };
}

function buildContextFollowUpQuestions(
  activity: ActivityRecord,
  topRoleTitles: string[]
): FollowUpQuestion[] {
  const questions: FollowUpQuestion[] = [];

  if (
    topRoleTitles.includes('آفرینشگر') ||
    activity.categories.includes('media_content') ||
    activity.categories.includes('film_documentary')
  ) {
    questions.push(
      {
        id: 'fq-creator-format',
        question: 'بیشتر چه قالب محتوایی تولید می‌کنید؟',
        hint: 'تعیین قالب اصلی به انتخاب دقیق‌تر تخصص و گرایش کمک می‌کند.',
        quick_options: [
          'ویدئو و تدوین کلیپ',
          'متن، یادداشت و سناریو',
          'گرافیک و موشن‌گرافیک',
          'صوت، پادکست و گویندگی',
        ],
      },
      {
        id: 'fq-creator-scope',
        question: 'مسئولیت شما بیشتر در طراحی و ایده‌پردازی است یا اجرای تولید و مدیریت رسانه؟',
        quick_options: [
          'اجرای فنی و تولید مستقیم',
          'طراحی ایده و سناریو',
          'هم تولید و هم مدیریت صفحه/کانال',
        ],
      }
    );
  }

  if (
    topRoleTitles.includes('متفکر رسانه') ||
    activity.categories.includes('teaching_training') ||
    activity.categories.includes('religious_research')
  ) {
    questions.push(
      {
        id: 'fq-thinker-focus',
        question: 'تمرکز اصلی شما در پژوهش یا آموزش روی چه موضوعی است؟',
        quick_options: [
          'معارف و مطالعات دینی',
          'سواد رسانه و تحلیل جریان‌ها',
          'آموزش مهارت‌های فنی تولید محتوا',
          'تربیت مربی و منتورینگ تیم‌ها',
        ],
      },
      {
        id: 'fq-thinker-output',
        question: 'آیا تاکنون دوره آموزشی برگزار کرده یا مقاله و کتابی منتشر کرده‌اید؟',
        quick_options: [
          'بله، سابقه برگزاری دوره و کارگاه دارم',
          'بله، مقاله یا کتاب منتشر کرده‌ام',
          'در حال آماده کردن نخستین اثر یا دوره هستم',
        ],
      }
    );
  }

  if (
    topRoleTitles.includes('پیشران') ||
    activity.categories.includes('cultural_mgmt')
  ) {
    questions.push({
      id: 'fq-leader-team',
      question: 'تیم یا مجموعه‌ای که هدایت می‌کنید چه ماهیتی دارد؟',
      quick_options: [
        'گروه تبلیغی و فرهنگی مستقل',
        'تیم تولید رسانه‌ای (سردبیری / کارگردانی)',
        'تیم نوآوری و محصول فرهنگی',
      ],
    });
  }

  if (
    topRoleTitles.includes('مرجع پاسخ') ||
    activity.categories.includes('religious_propagation')
  ) {
    questions.push({
      id: 'fq-ref-mode',
      question: 'پاسخگویی و تبیین شما بیشتر در چه ساختاری انجام می‌شود؟',
      quick_options: [
        'پاسخگویی فردی در شبکه‌های اجتماعی',
        'همکاری با سامانه‌های پرسش و پاسخ',
        'راستی‌آزمایی و مقابله با شایعات (فکت‌چک)',
      ],
    });
  }

  if (activity.samples.length === 0) {
    questions.push({
      id: 'fq-sample-availability',
      question: 'آیا نمونه اثر، لینک صفحه یا تجربه شاخصی برای معرفی دقیق‌تر دارید؟',
      hint: 'ثبت حتی یک لینک یا توضیح پروژه، سطح اطمینان پیشنهاد نقش را بالاتر می‌برد.',
      quick_options: [
        'بله، لینک کانال یا صفحه عمومی دارم',
        'بله، فایل نمونه کار روی دستگاه دارم',
        'در حال حاضر نمونه عمومی ندارم',
      ],
    });
  }

  return questions.slice(0, 3);
}

export function runDemoDiagnosis(
  activity: ActivityRecord,
  roleBank: RoleBankDataset,
  followUpAnswers: FollowUpAnswer[] = []
): DiagnosisResult {
  const index = buildRoleBankIndex(roleBank);

  const followUpText = followUpAnswers.map((f) => `${f.question} ${f.answer}`).join(' ');
  const sampleText = activity.samples
    .map((s) => `${s.title} ${s.description}`)
    .join(' ');
  const fullText = [
    activity.description,
    activity.selectedOutputs.join(' '),
    activity.customOutputs,
    activity.capacities,
    activity.needs,
    sampleText,
    followUpText,
  ].join(' ');

  const normalizedCorpus = normalizePersianText(fullText);

  const scored = roleBank.roles
    .map((role) => ({
      role,
      ...scoreRoleMatch(role, activity, normalizedCorpus),
    }))
    .sort((a, b) => b.score - a.score);

  const positiveMatches = scored.filter((item) => item.score > 0);
  const chosen = (positiveMatches.length > 0 ? positiveMatches : scored).slice(0, 3);

  const maxRawScore = Math.max(chosen[0]?.score ?? 0, 1);
  const descLen = activity.description.trim().length + followUpText.trim().length;
  const hasRichInfo =
    descLen >= 100 &&
    activity.categories.length > 0 &&
    Boolean(activity.experience) &&
    activity.samples.length > 0;
  const hasModerateInfo = descLen >= 45 || activity.categories.length >= 2;

  const suggestedRoles: SuggestedRoleDetail[] = chosen.map((item, idx) => {
    const relativeRatio = item.score / maxRawScore;
    const rawPct =
      item.score <= 0
        ? 38
        : Math.round(
            Math.min(
              92,
              Math.max(
                42,
                (hasRichInfo ? 72 : hasModerateInfo ? 62 : 48) +
                  relativeRatio * 20 -
                  idx * 8
              )
            )
          );

    const roleConfidence: ConfidenceLevel =
      rawPct >= 78 && descLen >= 60
        ? 'strong'
        : rawPct >= 56
        ? 'medium'
        : 'needs_more_info';

    const fallbackReasons =
      item.reasons.length > 0
        ? item.reasons
        : [
            `انطباق عمومی ساختار فعالیت ثبت‌شده با حوزه «${item.role.title}» در بانک رسمی نقش‌ها`,
          ];

    return {
      role_id: item.role.id,
      match_percentage: rawPct,
      confidence_level: roleConfidence,
      domain_ids: item.domainIds,
      specialty_ids: item.specialtyIds,
      tendency_ids: item.tendencyIds,
      matching_reasons: fallbackReasons,
    };
  });

  // Extract detected skills strictly grounded in user inputs
  const baseLevel = inferBaseSkillLevel(activity.experience, activity.samples.length > 0);
  const detectedSkills: DetectedSkill[] = [];
  const seenSkillNames = new Set<string>();

  for (const sr of suggestedRoles) {
    const roleObj = index.roleById.get(sr.role_id);
    if (!roleObj) continue;
    const cluster = ROLE_KEYWORD_CLUSTERS[roleObj.title];
    if (cluster) {
      for (const tmpl of cluster.skillTemplates) {
        if (
          normalizedCorpus.includes(normalizePersianText(tmpl.keyword)) &&
          !seenSkillNames.has(tmpl.skillName)
        ) {
          seenSkillNames.add(tmpl.skillName);
          detectedSkills.push({
            id: `demo-skill-${detectedSkills.length + 1}`,
            name: tmpl.skillName,
            role_id: roleObj.id,
            specialty_id: sr.specialty_ids[0],
            suggested_level: baseLevel,
            reason: `تشخیص داده‌شده بر اساس اشاره شما به «${tmpl.keyword}» در شرح فعالیت و سوابق`,
            evidence_source:
              activity.samples.length > 0
                ? 'شرح فعالیت و مستندات ثبت‌شده'
                : 'شرح فعالیت و ظرفیت‌های معرفی‌شده',
            status: 'suggested',
          });
        }
      }
    }
  }

  // Ensure at least 2–3 clear skills from matched specialties if description was brief
  if (detectedSkills.length < 3) {
    for (const sr of suggestedRoles) {
      for (const specId of sr.specialty_ids) {
        const entry = index.specialtyById.get(specId);
        if (!entry) continue;
        const skillTitle = `توانمندی در حوزه ${entry.specialty.title}`;
        if (!seenSkillNames.has(skillTitle) && detectedSkills.length < 5) {
          seenSkillNames.add(skillTitle);
          detectedSkills.push({
            id: `demo-skill-${detectedSkills.length + 1}`,
            name: skillTitle,
            role_id: entry.role.id,
            specialty_id: entry.specialty.id,
            suggested_level: baseLevel,
            reason: `پیشنهاد اولیه متناسب با زیرمجموعه «${entry.domain.title}» در نقش «${entry.role.title}»`,
            evidence_source: 'دسته‌بندی‌های انتخاب‌شده در فرم فعالیت',
            status: 'suggested',
          });
        }
      }
    }
  }

  // Build readable Persian summary
  const catNames = activity.categories
    .map((id) => ACTIVITY_CATEGORIES.find((c) => c.id === id)?.title)
    .filter(Boolean) as string[];
  const expLabel = EXPERIENCE_OPTIONS.find((e) => e.id === activity.experience)?.label;
  const envLabels = activity.environments
    .map((id) => ENVIRONMENT_OPTIONS.find((e) => e.id === id)?.label)
    .filter(Boolean) as string[];
  const audLabels = activity.audiences
    .map((id) => AUDIENCE_OPTIONS.find((a) => a.id === id)?.label)
    .filter(Boolean) as string[];
  const partLabels = activity.participationTypes
    .map((id) => PARTICIPATION_OPTIONS.find((p) => p.id === id)?.label)
    .filter(Boolean) as string[];

  const topRoleNames = suggestedRoles
    .map((r) => index.roleById.get(r.role_id)?.title)
    .filter(Boolean) as string[];

  const summaryParts: string[] = [];
  if (catNames.length > 0) {
    summaryParts.push(`فعالیت اصلی شما در حوزه «${catNames.slice(0, 3).join('، ')}» تعریف شده است`);
  } else {
    summaryParts.push('توضیحات ثبت‌شده شما با الگوهای کنشگری دینی و رسانه‌ای تطبیق داده شد');
  }
  if (expLabel) summaryParts.push(`با سابقه «${expLabel}»`);
  if (envLabels.length > 0) summaryParts.push(`در بستر «${envLabels.slice(0, 2).join(' و ')}»`);
  if (audLabels.length > 0) summaryParts.push(`برای مخاطبان «${audLabels.slice(0, 2).join(' و ')}»`);

  const activitySummary = `${summaryParts.join(' ')}. بر اساس شواهد موجود، بیشترین همپوشانی شما با نقش‌های «${topRoleNames.join('» و «')}» در بانک رسمی اشراق شناسایی شد.`;

  const extractedTopics = Array.from(
    new Set([
      ...catNames.slice(0, 3),
      ...chosen.flatMap((c) => c.matchedKeywords).slice(0, 4),
      ...partLabels.slice(0, 1),
    ])
  ).slice(0, 6);

  const missingInformation: string[] = [];
  if (activity.description.trim().length < 60) {
    missingInformation.push('توضیح تکمیلی بیشتر درباره روند کار و مسئولیت دقیق شما در فعالیت');
  }
  if (activity.samples.length === 0) {
    missingInformation.push('ثبت حداقل یک نمونه اثر، لینک رسانه یا شرح پروژه شاخص');
  }
  if (!activity.experience) {
    missingInformation.push('مشخص کردن سابقه فعالیت برای برآورد دقیق‌تر سطح مهارت پیشنهادی');
  }
  if (activity.audiences.length === 0) {
    missingInformation.push('تعیین گروه‌های مخاطب اصلی فعالیت');
  }

  const overallConfidence: ConfidenceLevel =
    hasRichInfo && (suggestedRoles[0]?.match_percentage ?? 0) >= 75
      ? 'strong'
      : hasModerateInfo
      ? 'medium'
      : 'needs_more_info';

  const followUpQuestions = buildContextFollowUpQuestions(activity, topRoleNames);

  const globalReasons = Array.from(
    new Set(suggestedRoles.flatMap((r) => r.matching_reasons))
  ).slice(0, 6);

  return {
    mode: 'demo',
    activity_summary: activitySummary,
    extracted_topics: extractedTopics,
    detected_skills: detectedSkills.slice(0, 7),
    suggested_roles: suggestedRoles,
    suggested_role_ids: suggestedRoles.map((r) => r.role_id),
    suggested_domain_ids: Array.from(
      new Set(suggestedRoles.flatMap((r) => r.domain_ids))
    ),
    suggested_specialty_ids: Array.from(
      new Set(suggestedRoles.flatMap((r) => r.specialty_ids))
    ),
    suggested_tendency_ids: Array.from(
      new Set(suggestedRoles.flatMap((r) => r.tendency_ids))
    ),
    matching_reasons: globalReasons,
    confidence_level: overallConfidence,
    missing_information: missingInformation,
    follow_up_questions: followUpQuestions,
    generated_at: new Date().toISOString(),
  };
}

export async function runRoleDiagnosis(
  request: RoleDiagnosisRequest
): Promise<DiagnosisResult> {
  if (request.mode === 'demo') {
    const result = runDemoDiagnosis(
      request.activity,
      request.roleBank,
      request.followUpAnswers
    );
    saveCachedDiagnosis(result);
    return result;
  }

  // AI Mode: invoke secure server-side endpoint using the active configured AI model (e.g. GapGPT)
  const response = await fetch('/api/diagnose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'auto',
      activity: request.activity,
      followUpAnswers: request.followUpAnswers || [],
      roleCatalog: request.roleBank.roles.map((r) => ({
        id: r.id,
        title: r.title,
        domains: r.domains.map((d) => ({
          id: d.id,
          title: d.title,
          specialties: d.specialties.map((s) => ({
            id: s.id,
            title: s.title,
            tendencies: s.tendencies.map((t) => ({ id: t.id, title: t.title })),
          })),
        })),
      })),
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data?.message || 'خطا در برقراری ارتباط با موتور تحلیل هوشمند.'
    );
  }

  const aiResult = data as DiagnosisResult;
  saveCachedDiagnosis(aiResult);
  return aiResult;
}
