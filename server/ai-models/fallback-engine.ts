interface NormalizedLinkInput {
  url: string;
  platform: string;
  platformLabel: string;
  handleOrDomain: string;
}

interface SanitizedAttachmentInput {
  id: string;
  name: string;
  mimeType: string;
  category: 'image' | 'video' | 'audio' | 'document' | 'other';
  sizeKb: number;
  durationLabel?: string;
  dimensionsLabel?: string;
  textExcerpt?: string;
}

interface ClarificationAnswerInput {
  questionId: string;
  question: string;
  targetField?: string;
  itemType?: 'role' | 'skill' | 'general';
  itemName?: string;
  itemDefinition?: string;
  claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
  selectedLabels: string[];
}

interface CrawlerMetricsInput {
  membersCount: string;
  avgViewsLast30Posts: string;
  avgPostsLastWeek: string;
  engagementRate?: string;
  activityPulse?: 'very_active' | 'active' | 'moderate' | 'low' | 'unknown';
  metricsNote: string;
}

interface RoleCatalogLike {
  id: string;
  title: string;
  domains: Array<{
    id: string;
    title: string;
    specialties: Array<{
      id: string;
      title: string;
      tendencies: Array<{ id: string; title: string }>;
    }>;
  }>;
}

const ROLE_DEFS: Record<string, string> = {
  آفرینشگر:
    'تولیدکننده مستقیم آثار رسانه‌ای (ویدئو، پادکست، گرافیک، موشن، متن یا روایت خلاقانه) که خلق و اجرای اثر را بر عهده دارد.',
  توزیعگر:
    'اداره‌کننده کانال، صفحه، گروه یا شبکه انتشار که مسئولیت بازنشر هدفمند، زمان‌بندی، رشد مخاطب و رساندن محتوا به جامعه هدف را بر عهده دارد.',
  'متفکر رسانه':
    'تحلیلگر، ایده‌پرداز و نظریه‌پرداز رسانه‌ای که راهبرد محتوایی، تحلیل گفتمان، جریان‌شناسی و مهندسی پیام را هدایت می‌کند.',
  پیشران:
    'راهبر تیم، مدیر مجموعه یا هدایت‌کننده پویش‌ها و کنشگران رسانه‌ای که شبکه‌سازی، هماهنگی گروه‌ها و پیشبرد پروژه‌های جمعی را مدیریت می‌کند.',
  تعاملگر:
    'کنشگر فعال در گفت‌وگوی مستقیم با مخاطبان، پاسخ‌گویی در بخش نظرات، مدیریت تعاملات اجتماعی و اقناع مخاطب در فضای عمومی.',
  سفیر:
    'معرفی‌کننده گفتمان و شبکه‌های کنشگری در محافل جدید، پل ارتباطی میان زیست‌بوم‌های مختلف و جذب ظرفیت‌های تازه.',
  'مرجع پاسخ':
    'پاسخ‌گوی تخصصی و مستند به شبهات، پرسش‌های دینی، فکری، تربیتی یا اجتماعی با تکیه بر دانش پژوهشی و حوزوی/تخصصی.',
  فناور:
    'طراح و توسعه‌دهنده ابزارهای دیجیتال، وب‌سایت، ربات، هوش مصنوعی یا زیرساخت‌های فنی برای تسهیل و ارتقای کنشگری رسانه‌ای.',
};

interface RoleRule {
  role: string;
  specialty: string;
  tendency: string;
  category: string;
  defaultSkills: string[];
  keywords: string[];
}

const ROLE_RULES: RoleRule[] = [
  {
    role: 'آفرینشگر',
    specialty: 'تولید محتوای چندرسانه‌ای',
    tendency: 'روایتگری و آثار رسانه‌ای نوین',
    category: 'media_content',
    defaultSkills: ['تولید محتوای رسانه‌ای', 'روایتگری و تدوین'],
    keywords: [
      'تولید محتوا', 'ویدئو', 'ویدیو', 'کلیپ', 'موشن', 'پادکست', 'پوستر', 'گرافیک',
      'تدوین', 'فیلم', 'مستند', 'انیمیشن', 'عکاسی', 'طراحی', 'نویسندگی', 'داستان',
      'متن', 'محتوا', 'صوت', 'گویندگی', 'شعر', 'هنر', 'خلاق', 'آفرینش', 'تیزر',
    ],
  },
  {
    role: 'توزیعگر',
    specialty: 'مدیریت کانال و شبکه انتشار',
    tendency: 'توزیع هدفمند در پیام‌رسان‌ها',
    category: 'social_media_mgmt',
    defaultSkills: ['مدیریت کانال و صفحه', 'برنامه‌ریزی انتشار'],
    keywords: [
      'کانال', 'ادمین', 'انتشار', 'توزیع', 'بازنشر', 'پیج', 'صفحه', 'ایتا', 'تلگرام',
      'بله', 'روبیکا', 'اینستاگرام', 'سروش', 'ویراستی', 'آپارات', 'یوتیوب', 'پخش',
      'رسانه', 'مدیریت شبکه', 'اکانت', 'توییت',
    ],
  },
  {
    role: 'مرجع پاسخ',
    specialty: 'پاسخ‌گویی به شبهات و مشاوره دینی',
    tendency: 'تبیین معارفی و فکری',
    category: 'religious_propagation',
    defaultSkills: ['پاسخ‌گویی به شبهات', 'تبیین معارف دینی'],
    keywords: [
      'شبهه', 'شبهات', 'پاسخ', 'احکام', 'دینی', 'معارف', 'تبلیغ', 'مشاوره', 'تربیتی',
      'قرآن', 'حدیث', 'فقه', 'کلام', 'اعتقادی', 'حوزه', 'طلبه', 'منبر', 'سخنرانی',
      'درس', 'آموزش دینی', 'استفتا',
    ],
  },
  {
    role: 'متفکر رسانه',
    specialty: 'پژوهش، تحلیل و راهبرد رسانه‌ای',
    tendency: 'جریان‌شناسی و مهندسی پیام',
    category: 'religious_research',
    defaultSkills: ['تحلیل جریان‌های رسانه‌ای', 'ایده‌پردازی و راهبرد محتوا'],
    keywords: [
      'پژوهش', 'تحلیل', 'رصد', 'راهبرد', 'استراتژی', 'ایده‌پردازی', 'ایده', 'تألیف',
      'مقاله', 'یادداشت', 'گفتمان', 'جریان‌شناسی', 'نظریه', 'مربی', 'آموزش', 'کارگاه',
      'سردبیر', 'طراحی کمپین',
    ],
  },
  {
    role: 'پیشران',
    specialty: 'راهبری تیم و مدیریت پویش رسانه‌ای',
    tendency: 'هدایت پروژه‌های جمعی و تشکلی',
    category: 'cultural_mgmt',
    defaultSkills: ['راهبری تیم و پروژه', 'مدیریت پویش رسانه‌ای'],
    keywords: [
      'مدیریت', 'مدیر', 'راهبر', 'تیم', 'گروه', 'تشکل', 'مجموعه', 'پویش', 'کمپین',
      'کارگردان', 'تهیه‌کننده', 'مسئول', 'هماهنگی', 'ستاد', 'هیئت', 'موسسه', 'کانون',
      'قرارگاه', 'جمعی',
    ],
  },
  {
    role: 'تعاملگر',
    specialty: 'گفت‌وگو و اقناع مخاطب در فضای مجازی',
    tendency: 'تعامل فعال در شبکه‌های اجتماعی',
    category: 'social_organizational',
    defaultSkills: ['تعامل و گفت‌وگو با مخاطب', 'مدیریت نظرات و اقناع'],
    keywords: [
      'تعامل', 'گفت‌وگو', 'گفتگو', 'کامنت', 'نظرات', 'مناظره', 'اقناع', 'پاسخگویی مخاطب',
      'توییتر', 'ایکس', 'انجمن', 'تایم‌لاین', 'بحث', 'روایت میدان',
    ],
  },
  {
    role: 'سفیر',
    specialty: 'شبکه‌سازی و ارتباط میان زیست‌بوم‌ها',
    tendency: 'نمایندگی و جذب ظرفیت‌های جدید',
    category: 'group_activity',
    defaultSkills: ['شبکه‌سازی و ارتباط‌گیری', 'معرفی گفتمان در محافل جدید'],
    keywords: [
      'سفیر', 'شبکه‌سازی', 'نماینده', 'نمایندگی', 'همایش', 'ارتباط با نهادها', 'هم‌افزایی',
      'جذب', 'معرفی', 'رویداد', 'نشست', 'محفل',
    ],
  },
  {
    role: 'فناور',
    specialty: 'توسعه ابزار دیجیتال و هوش مصنوعی',
    tendency: 'فناوری‌های نوین در خدمت رسانه',
    category: 'programming_tech',
    defaultSkills: ['توسعه وب و نرم‌افزار', 'هوش مصنوعی و ابزارهای دیجیتال'],
    keywords: [
      'برنامه‌نویسی', 'برنامه نویسی', 'سایت', 'وب‌سایت', 'وبسایت', 'ربات', 'بات',
      'هوش مصنوعی', 'نرم‌افزار', 'اپلیکیشن', 'فنی', 'کدنویسی', 'سرور', 'دیتابیس',
      'فناور', 'طراحی سایت', 'پایتون', 'جاوااسکریپت',
    ],
  },
];

function normText(raw: string): string {
  return raw
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .toLowerCase();
}

function toEnglishDigits(raw: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return raw.replace(/[۰-۹٠-٩]/g, (ch) => {
    const p = persian.indexOf(ch);
    if (p >= 0) return String(p);
    const a = arabic.indexOf(ch);
    if (a >= 0) return String(a);
    return ch;
  });
}

function detectExperienceFromText(text: string): { value: string; basis: string } {
  const en = toEnglishDigits(text);
  const yearMatch = en.match(/(\d+(?:\.\d+)?)\s*(?:سال|ساله|سابقه)/);
  if (yearMatch) {
    const yrs = Number(yearMatch[1]);
    if (yrs < 1) return { value: 'under_1', basis: 'بر اساس سابقه زیر ۱ سال در توضیحات کاربر' };
    if (yrs <= 3) return { value: '1_to_3', basis: `بر اساس اشاره به ${yearMatch[1]} سال سابقه` };
    if (yrs <= 5) return { value: '3_to_5', basis: `بر اساس اشاره به ${yearMatch[1]} سال سابقه` };
    if (yrs <= 10) return { value: '5_to_10', basis: `بر اساس اشاره به ${yearMatch[1]} سال سابقه` };
    return { value: 'over_10', basis: `بر اساس اشاره به ${yearMatch[1]} سال سابقه` };
  }
  if (/چند ماه|تازه‌کار|تازه کار|جدید|کمتر از یک سال/.test(text)) {
    return { value: 'under_1', basis: 'بر اساس اشاره به شروع جدید فعالیت در توضیحات' };
  }
  return { value: '', basis: '' };
}

function detectDatesFromText(text: string): { startDate: string; endDate: string } {
  const en = toEnglishDigits(text);
  const yearMatches = Array.from(en.matchAll(/\b(13[89]\d|140[0-6])(?:\/(\d{1,2}))?\b/g));
  const startDate = yearMatches.length > 0 ? yearMatches[0][0] : '';
  let endDate = '';
  if (yearMatches.length >= 2) {
    endDate = yearMatches[1][0];
  } else if (/ادامه دارد|تاکنون|تا کنون|فعال|جاری|در حال/.test(text) && startDate) {
    endDate = 'ادامه دارد';
  }
  return { startDate, endDate };
}

function detectAudiencesFromText(text: string): string[] {
  const found: string[] = [];
  if (/کودک|نوجوان|دانش‌آموز|دانش آموز|مدارس|مدرسه/.test(text)) found.push('children_teens');
  if (/جوان|دانشجو|دانشگاه/.test(text)) found.push('youth');
  if (/خانواده|والدین|مادر|پدر|همسر|ازدواج|تربیت فرزند/.test(text)) found.push('family');
  if (/طلبه|حوزه|حوزوی|پژوهشگر|روحانی/.test(text)) found.push('seminary_scholars');
  if (/فعالان|کنشگر|رسانه‌ای|فرهنگی|مربی/.test(text)) found.push('cultural_media_activists');
  if (/مدیر|مسئول|تصمیم‌گیر/.test(text)) found.push('managers_officials');
  if (/عموم|همگانی|مردم|مخاطبان عام/.test(text)) found.push('general_public');
  return Array.from(new Set(found));
}

function detectParticipationFromText(text: string): string[] {
  const found: string[] = [];
  if (/راهبر|مدیر تیم|مسئول گروه|سرپرست|موسس|بنیان‌گذار/.test(text)) found.push('group_leader');
  if (/تیم|گروه|تیمی|گروهی|تشکل|مجموعه|هیئت|کانون/.test(text)) found.push('group_member');
  if (/فردی|شخصی|مستقل|تنها|به‌تنهایی/.test(text)) found.push('individual');
  if (/پروژه|کمپین|پویش|مناسبتی/.test(text)) found.push('project_based');
  if (/داوطلب|جهادی|افتخاری/.test(text)) found.push('volunteer');
  return Array.from(new Set(found));
}

function detectOutputsAndSkills(
  text: string,
  attachments: SanitizedAttachmentInput[],
  links: NormalizedLinkInput[]
): { outputs: string[]; skills: string[] } {
  const outputs = new Set<string>();
  const skills = new Set<string>();

  if (/ویدئو|ویدیو|کلیپ|تیزر|فیلم|ریلز|مستند/.test(text) || attachments.some((a) => a.category === 'video')) {
    outputs.add('ویدئو و کلیپ کوتاه');
    skills.add('تولید و تدوین ویدئو');
  }
  if (/موشن|انیمیشن/.test(text)) {
    outputs.add('موشن‌گرافیک');
    skills.add('موشن‌گرافیک');
  }
  if (/پادکست|صوت|گویندگی|نریشن/.test(text) || attachments.some((a) => a.category === 'audio')) {
    outputs.add('پادکست و محتوای صوتی');
    skills.add('تولید پادکست و صوت');
  }
  if (/پوستر|گرافیک|اینفوگرافی|بنر|کاور|تصویر/.test(text) || attachments.some((a) => a.category === 'image')) {
    outputs.add('پوستر و گرافیک رسانه‌ای');
    skills.add('طراحی گرافیک و پوستر');
  }
  if (/متن|یادداشت|مقاله|نویسندگی|کتاب|سند|پاورپوینت|اسلاید/.test(text) || attachments.some((a) => a.category === 'document')) {
    outputs.add('متن، یادداشت و محتوای مکتوب');
    skills.add('نویسندگی و تولید محتوای متنی');
  }
  if (links.length > 0 || /کانال|صفحه|پیج|رسانه|انتشار/.test(text)) {
    outputs.add('کانال و صفحه رسانه‌ای');
    skills.add('مدیریت کانال و انتشار');
  }
  if (/سایت|وب‌سایت|ربات|هوش مصنوعی|اپلیکیشن|برنامه‌نویسی/.test(text)) {
    outputs.add('ابزار دیجیتال / وب‌سایت');
    skills.add('توسعه ابزار دیجیتال');
  }
  if (/آموزش|کارگاه|دوره|کلاس|تدریس/.test(text)) {
    outputs.add('دوره و کارگاه آموزشی');
    skills.add('آموزش و تسهیلگری');
  }

  return {
    outputs: Array.from(outputs).slice(0, 6),
    skills: Array.from(skills).slice(0, 6),
  };
}

export function buildDeterministicLinkAnalysis(params: {
  normalizedLinks: NormalizedLinkInput[];
  sanitizedAttachments: SanitizedAttachmentInput[];
  cleanDescription: string;
  fetchedPreviews: string[];
  crawlerTitleMap: Map<string, string>;
  crawlerMetricsMap: Map<string, CrawlerMetricsInput>;
  sanitizedClarificationAnswers: ClarificationAnswerInput[];
  isClarificationFinalPass: boolean;
  fallbackReason?: string;
}): Record<string, unknown> {
  const {
    normalizedLinks,
    sanitizedAttachments,
    cleanDescription,
    fetchedPreviews,
    crawlerTitleMap,
    crawlerMetricsMap,
    sanitizedClarificationAnswers,
    isClarificationFinalPass,
  } = params;

  const combinedText = normText(
    [
      cleanDescription,
      ...fetchedPreviews,
      ...sanitizedAttachments.map((a) => `${a.name} ${a.textExcerpt || ''}`),
      ...normalizedLinks.map((l) => `${l.platformLabel} ${l.handleOrDomain}`),
    ].join(' ')
  );

  // Score official roles
  const scoredRoles = ROLE_RULES.map((rule) => {
    let score = 0;
    for (const kw of rule.keywords) {
      if (combinedText.includes(normText(kw))) score += 1;
    }
    if (rule.role === 'توزیعگر' && normalizedLinks.length > 0) score += 1.5;
    if (
      rule.role === 'آفرینشگر' &&
      sanitizedAttachments.some((a) => ['video', 'audio', 'image'].includes(a.category))
    ) {
      score += 1.5;
    }
    return { rule, score };
  }).sort((a, b) => b.score - a.score);

  const matchedRules = scoredRoles.filter((r) => r.score > 0).slice(0, 3);
  const topRule = matchedRules[0]?.rule || ROLE_RULES[0];

  let detectedRoles = matchedRules.length > 0
    ? matchedRules.map((m) => m.rule.role)
    : [normalizedLinks.length > 0 ? 'توزیعگر' : 'آفرینشگر'];
  let detectedSpecialty = topRule.specialty;
  const detectedTendency = topRule.tendency;
  const categories = Array.from(
    new Set(
      (matchedRules.length > 0 ? matchedRules : [{ rule: topRule }]).map((m) => m.rule.category)
    )
  ).slice(0, 3);

  const { outputs, skills } = detectOutputsAndSkills(
    combinedText,
    sanitizedAttachments,
    normalizedLinks
  );
  let detectedSkills = Array.from(new Set([...skills, ...topRule.defaultSkills])).slice(0, 6);
  let detectedOutputs = outputs.length > 0 ? outputs : ['محتوای رسانه‌ای و فرهنگی'];

  let audiences = detectAudiencesFromText(combinedText);
  let participationTypes = detectParticipationFromText(combinedText);
  const expDetected = detectExperienceFromText(combinedText);
  let experience = expDetected.value;
  let experienceBasis = expDetected.basis;
  let { startDate, endDate } = detectDatesFromText(combinedText);

  const verdicts: Array<Record<string, unknown>> = [];

  // Apply Pass 2 user clarification answers deterministically!
  if (isClarificationFinalPass) {
    for (const ans of sanitizedClarificationAnswers) {
      const joined = normText(ans.selectedLabels.join(' '));
      const field = (ans.targetField || '').toLowerCase();

      if (field === 'role' || ans.itemType === 'role') {
        if (ans.claimAction === 'deny_claim' && ans.itemName) {
          detectedRoles = detectedRoles.filter((r) => r !== ans.itemName);
          verdicts.push({
            id: `v-sys-deny-${verdicts.length + 1}`,
            itemType: 'role',
            name: ans.itemName,
            definition: ROLE_DEFS[ans.itemName] || '',
            confidencePercent: 95,
            status: 'rejected_ai',
            reasoning: 'بر اساس پاسخ شفاف کاربر در مرحله رفع ابهام، این نقش از کارت حذف شد.',
            requiredDocumentHint: '',
          });
        } else {
          for (const rule of ROLE_RULES) {
            if (joined.includes(normText(rule.role))) {
              if (!detectedRoles.includes(rule.role)) {
                detectedRoles = [rule.role, ...detectedRoles];
              } else {
                detectedRoles = [rule.role, ...detectedRoles.filter((r) => r !== rule.role)];
              }
              detectedSpecialty = rule.specialty;
            }
          }
        }
      }

      if (field === 'participation' || /فردی|تیمی|گروهی|راهبر|پروژه‌ای|داوطلب/.test(joined)) {
        const nextP: string[] = [];
        if (/فردی|مستقل/.test(joined)) nextP.push('individual');
        if (/عضو تیم|گروهی/.test(joined)) nextP.push('group_member');
        if (/راهبر|مدیر تیم|مسئول/.test(joined)) nextP.push('group_leader');
        if (/پروژه/.test(joined)) nextP.push('project_based');
        if (/داوطلب|جهادی/.test(joined)) nextP.push('volunteer');
        if (nextP.length > 0) participationTypes = Array.from(new Set(nextP));
      }

      if (field === 'audience' || /نوجوان|کودک|جوان|خانواده|عموم|حوزوی|فعالان/.test(joined)) {
        const nextA = detectAudiencesFromText(joined);
        if (nextA.length > 0) audiences = nextA;
      }

      if (field === 'format' || field === 'skills') {
        const extra = detectOutputsAndSkills(joined, [], []);
        if (extra.outputs.length > 0) {
          detectedOutputs = Array.from(new Set([...extra.outputs, ...detectedOutputs])).slice(0, 6);
        }
        if (extra.skills.length > 0) {
          detectedSkills = Array.from(new Set([...extra.skills, ...detectedSkills])).slice(0, 6);
        }
      }

      if (field === 'dates' || /سابقه|زیر ۱|۱ تا ۳|۳ تا ۵|بیش از ۵|۱۴۰/.test(joined)) {
        if (/زیر ۱|کمتر از ۱|تازه/.test(joined)) {
          experience = 'under_1';
          startDate = startDate || '۱۴۰۴';
          endDate = endDate || 'ادامه دارد';
        } else if (/۱ تا ۳|1 تا 3/.test(joined)) {
          experience = '1_to_3';
          startDate = startDate || '۱۴۰۲';
          endDate = endDate || 'ادامه دارد';
        } else if (/۳ تا ۵|3 تا 5/.test(joined)) {
          experience = '3_to_5';
          startDate = startDate || '۱۴۰۰';
          endDate = endDate || 'ادامه دارد';
        } else if (/۵ تا ۱۰|بیش از ۵|بیش از 5/.test(joined)) {
          experience = '5_to_10';
          startDate = startDate || '۱۳۹۹';
          endDate = endDate || 'ادامه دارد';
        }
        experienceBasis = 'تکمیل‌شده بر اساس انتخاب مستقیم کاربر در پرسش‌های تکمیلی سامانه.';
      }
    }
  }

  if (detectedRoles.length === 0) {
    detectedRoles = ['آفرینشگر'];
  }
  const primaryRole = detectedRoles[0];

  // Build roleSkillVerdicts
  for (const rName of detectedRoles.slice(0, 2)) {
    const already = verdicts.some((v) => v.name === rName);
    if (!already) {
      verdicts.push({
        id: `v-sys-role-${verdicts.length + 1}`,
        itemType: 'role',
        name: rName,
        definition: ROLE_DEFS[rName] || `نقش تخصصی «${rName}» در سامانه اشراق.`,
        confidencePercent: isClarificationFinalPass ? 92 : 76,
        status: isClarificationFinalPass ? 'confirmed_ai' : 'uncertain',
        reasoning: isClarificationFinalPass
          ? 'بر اساس شواهد واردشده و پاسخ‌های تکمیلی شما در پرسش و پاسخ سامانه تأیید و ثبت شد.'
          : 'بر اساس بررسی خودکار سامانه روی لینک‌ها، فایل‌ها و توضیحات شما پیشنهاد شده است.',
        requiredDocumentHint: 'در صورت تمایل، لینک کانال یا نمونه اثر در داشبورد قابل تکمیل است.',
      });
    }
  }

  if (detectedSkills[0]) {
    verdicts.push({
      id: `v-sys-skill-1`,
      itemType: 'skill',
      name: detectedSkills[0],
      definition: `مهارت تخصصی «${detectedSkills[0]}» مرتبط با نقش ${primaryRole}.`,
      confidencePercent: isClarificationFinalPass ? 91 : 78,
      status: isClarificationFinalPass ? 'confirmed_ai' : 'uncertain',
      reasoning: 'استخراج‌شده از قالب فعالیت، فایل‌ها و توضیحات کاربر.',
      requiredDocumentHint: '',
    });
  }

  // Build interactive clarification questions for Pass 1 (guided by system when AI is offline)
  const clarificationQuestions: Array<Record<string, unknown>> = [];
  if (!isClarificationFinalPass) {
    // Q1: Confirm or pick primary role
    const altRole = primaryRole === 'آفرینشگر' ? 'توزیعگر' : 'آفرینشگر';
    clarificationQuestions.push({
      id: 'sys-q-role',
      question: `نقش اصلی شما در این فعالیت کدام مورد است؟ (پیشنهاد سامانه: ${primaryRole})`,
      reason: 'برای ثبت دقیق نقش اصلی روی کارت فعالیت و اتصال به مسیر رشد مهارتی شما.',
      targetField: 'role',
      itemType: 'role',
      itemName: primaryRole,
      itemDefinition: ROLE_DEFS[primaryRole] || '',
      currentConfidencePercent: 76,
      multiSelect: false,
      options: [
        {
          id: 'opt-role-confirm',
          label: `بله، نقش اصلی من «${primaryRole}» است`,
          hint: (ROLE_DEFS[primaryRole] || '').slice(0, 90),
          claimAction: 'confirm_claim',
        },
        {
          id: 'opt-role-alt',
          label: `نقش اصلی من «${altRole}» است`,
          hint: (ROLE_DEFS[altRole] || '').slice(0, 90),
          claimAction: 'clarify',
        },
        {
          id: 'opt-role-leader',
          label: 'نقش اصلی من «پیشران» (مدیریت تیم/پویش) است',
          hint: (ROLE_DEFS['پیشران'] || '').slice(0, 90),
          claimAction: 'clarify',
        },
        {
          id: 'opt-role-answer',
          label: 'نقش اصلی من «مرجع پاسخگو» یا «متفکر رسانه» است',
          hint: 'پاسخ‌گویی تخصصی به شبهات، پژوهش یا راهبرد محتوایی',
          claimAction: 'clarify',
        },
      ],
    });

    // Q2: Participation type if ambiguous
    if (participationTypes.length === 0) {
      clarificationQuestions.push({
        id: 'sys-q-participation',
        question: 'این فعالیت را به‌صورت فردی انجام می‌دهید یا در قالب تیم و تشکل؟',
        reason: 'مشخص کردن نوع مشارکت برای تکمیل کارت استاندارد فعالیت لازم است.',
        targetField: 'participation',
        itemType: 'general',
        currentConfidencePercent: 65,
        multiSelect: false,
        options: [
          {
            id: 'opt-part-ind',
            label: 'فعالیت فردی و مستقل',
            hint: 'تولید یا مدیریت مستقیم توسط شخص شما',
            claimAction: 'clarify',
          },
          {
            id: 'opt-part-member',
            label: 'عضو تیم یا گروه رسانه‌ای',
            hint: 'همکاری در کنار سایر اعضای یک مجموعه یا تشکل',
            claimAction: 'clarify',
          },
          {
            id: 'opt-part-leader',
            label: 'راهبر و مدیر تیم / مجموعه',
            hint: 'هدایت و هماهنگی چند کنشگر یا پروژه جمعی',
            claimAction: 'clarify',
          },
          {
            id: 'opt-part-vol',
            label: 'پروژه‌ای یا داوطلبانه (پویش‌های مناسبتی)',
            hint: 'مشارکت در کمپین‌ها و پروژه‌های دوره‌ای',
            claimAction: 'clarify',
          },
        ],
      });
    }

    // Q3: Target audience if not explicitly detected
    if (audiences.length === 0) {
      clarificationQuestions.push({
        id: 'sys-q-audience',
        question: 'مخاطبان اصلی این فعالیت کدام گروه هستند؟',
        reason: 'انتخاب جامعه هدف باعث نمایش دقیق‌تر کارت فعالیت شما در سامانه می‌شود.',
        targetField: 'audience',
        itemType: 'general',
        currentConfidencePercent: 68,
        multiSelect: true,
        options: [
          {
            id: 'opt-aud-general',
            label: 'عموم مخاطبان فضای مجازی',
            hint: 'محتوای عمومی و همگانی',
            claimAction: 'clarify',
          },
          {
            id: 'opt-aud-youth',
            label: 'نوجوانان و جوانان (دانش‌آموز و دانشجو)',
            hint: 'نسل جوان و محیط‌های علمی/تربیتی',
            claimAction: 'clarify',
          },
          {
            id: 'opt-aud-family',
            label: 'خانواده‌ها و والدین',
            hint: 'موضوعات سبک زندگی و تربیت خانواده',
            claimAction: 'clarify',
          },
          {
            id: 'opt-aud-activists',
            label: 'فعالان فرهنگی، حوزوی و رسانه‌ای',
            hint: 'محتوای تخصصی، پژوهشی یا شبکه‌سازی',
            claimAction: 'clarify',
          },
        ],
      });
    }

    // Q4: Experience & timeline if missing
    if (!experience && !startDate) {
      clarificationQuestions.push({
        id: 'sys-q-dates',
        question: 'سابقه و بازه زمانی تقریبی این فعالیت چقدر است؟',
        reason: 'برای تکمیل سابقه و تاریخ شروع فعالیت در کارت استاندارد.',
        targetField: 'dates',
        itemType: 'general',
        currentConfidencePercent: 65,
        multiSelect: false,
        options: [
          {
            id: 'opt-exp-1',
            label: 'کمتر از ۱ سال (تازه شروع شده و ادامه دارد)',
            hint: 'شروع در سال جاری یا چند ماه اخیر',
            claimAction: 'clarify',
          },
          {
            id: 'opt-exp-2',
            label: '۱ تا ۳ سال سابقه مستمر',
            hint: 'فعالیت پیوسته از حدود ۱۴۰۲ تاکنون',
            claimAction: 'clarify',
          },
          {
            id: 'opt-exp-3',
            label: '۳ تا ۵ سال سابقه تخصصی',
            hint: 'فعالیت تثبیت‌شده در سال‌های اخیر',
            claimAction: 'clarify',
          },
          {
            id: 'opt-exp-4',
            label: 'بیش از ۵ سال سابقه حرفه‌ای',
            hint: 'تجربه طولانی‌مدت در این حوزه',
            claimAction: 'clarify',
          },
        ],
      });
    }
  }

  // Pick best title from crawler or description
  const firstCrawledTitle = normalizedLinks
    .map((l) => crawlerTitleMap.get(l.url))
    .find((t) => Boolean(t && t.trim()));

  const derivedTitle = firstCrawledTitle
    ? firstCrawledTitle.slice(0, 90)
    : cleanDescription.length >= 12
    ? `${primaryRole} در حوزه ${detectedSpecialty}`.slice(0, 90)
    : normalizedLinks.length > 0
    ? `فعالیت رسانه‌ای در ${normalizedLinks[0].platformLabel}`
    : `فعالیت ${primaryRole} (${detectedSpecialty})`;

  const derivedSummary = cleanDescription
    ? cleanDescription.slice(0, 500)
    : normalizedLinks.length > 0
    ? `فعالیت رسانه‌ای در بستر ${normalizedLinks.map((l) => l.platformLabel).join(' و ')} با محوریت ${detectedSpecialty}.`
    : `فعالیت ${primaryRole} در حوزه ${detectedSpecialty} همراه با ${sanitizedAttachments.length} فایل رسانه‌ای پیوست.`;

  // Aggregate crawler metrics if any
  const firstMetric = normalizedLinks
    .map((l) => crawlerMetricsMap.get(l.url))
    .find((m) => Boolean(m));

  const environmentTitles = normalizedLinks.map((l) => ({
    url: l.url,
    title: crawlerTitleMap.get(l.url) || `${l.platformLabel} (${l.handleOrDomain})`,
  }));

  const environmentMetrics = normalizedLinks
    .map((l) => {
      const m = crawlerMetricsMap.get(l.url);
      if (!m) return null;
      return {
        url: l.url,
        membersCount: m.membersCount || '',
        avgViewsLast30Posts: m.avgViewsLast30Posts || '',
        avgPostsLastWeek: m.avgPostsLastWeek || '',
        metricsNote: m.metricsNote || '',
      };
    })
    .filter(Boolean);

  const audienceLabelMap: Record<string, string> = {
    children_teens: 'کودکان و نوجوانان',
    youth: 'جوانان و دانشجویان',
    family: 'خانواده‌ها',
    general_public: 'عموم مخاطبان',
    seminary_scholars: 'طلاب و پژوهشگران',
    cultural_media_activists: 'فعالان فرهنگی و رسانه‌ای',
    managers_officials: 'مدیران و تصمیم‌گیران',
  };

  const primaryAudienceLabel =
    audiences.length > 0 ? audienceLabelMap[audiences[0]] || 'عموم مخاطبان' : 'عموم مخاطبان';

  const needsClarification = !isClarificationFinalPass && clarificationQuestions.length > 0;

  return {
    title: derivedTitle,
    summary: derivedSummary,
    roleHint: `${primaryRole} · ${detectedSpecialty}`,
    detectedRole: primaryRole,
    detectedRoles,
    detectedSpecialty,
    detectedTendency,
    detectedSkills,
    contentTopics: ['تولید و تبیین محتوای رسانه‌ای', detectedSpecialty],
    startDate,
    endDate,
    roleSkillVerdicts: verdicts,
    demographicInsights: {
      primaryAudience: primaryAudienceLabel,
      ageRange: audiences.includes('children_teens')
        ? '۱۲ تا ۱۸ سال'
        : audiences.includes('youth')
        ? '۱۸ تا ۳۰ سال'
        : 'گروه سنی عمومی',
      geographyScope: 'سراسری (فضای مجازی)',
      genderBalance: 'عمومی (بانوان و آقایان)',
      activityPulseLabel: firstMetric?.avgPostsLastWeek
        ? `${firstMetric.avgPostsLastWeek} انتشار در هفته`
        : 'بررسی خودکار سامانه',
      summaryNote:
        'تحلیل اولیه توسط موتور هوشمند داخلی سامانه (بدون وابستگی به مدل خارجی) انجام شد و تمام فیلدها قابل ویرایش و ثبت هستند.',
    },
    categories,
    experience,
    experienceBasis:
      experienceBasis ||
      'بر اساس اطلاعات واردشده و انتخاب‌های شما در سامانه پیشنهاد شده است.',
    participationTypes: participationTypes.length > 0 ? participationTypes : ['individual'],
    participationBasis:
      'بر اساس توضیحات و پاسخ‌های شما در موتور بررسی خودکار سامانه تنظیم شده است.',
    audiences: audiences.length > 0 ? audiences : ['general_public'],
    outputs: detectedOutputs,
    channelMetrics: firstMetric
      ? {
          membersCount: firstMetric.membersCount || '',
          avgViewsLast30Posts: firstMetric.avgViewsLast30Posts || '',
          avgPostsLastWeek: firstMetric.avgPostsLastWeek || '',
          metricsNote: firstMetric.metricsNote || 'استخراج‌شده از داده‌های عمومی کانال.',
        }
      : {
          membersCount: '',
          avgViewsLast30Posts: '',
          avgPostsLastWeek: '',
          metricsNote:
            'در حالت بررسی آفلاین سامانه، می‌توانید آمار کانال را در صورت تمایل به‌صورت دستی وارد کنید.',
        },
    environmentTitles,
    environmentMetrics,
    needsClarification,
    ambiguitySummary: needsClarification
      ? 'سرویس مدل هوش مصنوعی خارجی در دسترس نیست؛ موتور داخلی سامانه بررسی اولیه را انجام داد. لطفاً به چند پرسش کوتاه زیر پاسخ دهید تا کارت فعالیت شما دقیق و کامل ثبت شود.'
      : '',
    clarificationQuestions: clarificationQuestions.slice(0, 4),
    aiConfidencePercent: isClarificationFinalPass ? 92 : 76,
    aiConfidence: isClarificationFinalPass ? 'high' : 'medium',
    aiReasoning: isClarificationFinalPass
      ? 'کارت فعالیت شما با ترکیب داده‌های ورودی و پاسخ‌های تکمیلی توسط موتور هوشمند داخلی سامانه نهایی شد و آماده ثبت است.'
      : 'تحلیل اولیه توسط موتور قواعد داخلی سامانه (در نبود مدل هوش مصنوعی فعال) انجام شد تا بدون توقف بتوانید پرسش‌های تکمیلی را پاسخ داده و کارت فعالیت خود را ثبت کنید.',
  };
}

export function buildDeterministicInteractiveQaTurn(params: {
  focusRoleName: string;
  focusRoleDef: string;
  ctxRoles: string[];
  ctxSpecialty: string;
  ctxTendency: string;
  ctxSkills: string[];
  initialConfidence: number;
  cleanTurn: number;
  mustForceResolve: boolean;
  sanitizedHistory: Array<{
    sender: 'ai' | 'user';
    text: string;
    selectedOptionLabel?: string;
    claimAction?: string;
    extraNote?: string;
  }>;
}): Record<string, unknown> {
  const {
    focusRoleName,
    focusRoleDef,
    ctxRoles,
    ctxSpecialty,
    ctxTendency,
    ctxSkills,
    initialConfidence,
    cleanTurn,
    mustForceResolve,
    sanitizedHistory,
  } = params;

  const userTurns = sanitizedHistory.filter((h) => h.sender === 'user');
  const lastUserTurn = userTurns[userTurns.length - 1];
  const lastClaimAction = lastUserTurn?.claimAction || '';

  const resolvedRoles = Array.from(
    new Set(ctxRoles.length > 0 ? ctxRoles : [focusRoleName])
  );
  const resolvedSkills =
    ctxSkills.length > 0 ? ctxSkills : [`مهارت تخصصی ${focusRoleName}`];

  if (lastClaimAction === 'deny_claim') {
    const remaining = resolvedRoles.filter((r) => r !== focusRoleName);
    return {
      sessionStatus: 'resolved',
      aiMessage: `سپاس از شفافیت شما؛ عنوان «${focusRoleName}» از پیشنهادهای این کارت حذف و پرونده به‌روزرسانی شد.`,
      currentConfidencePercent: 95,
      targetItemType: 'role',
      targetItemName: focusRoleName,
      targetItemDefinition: focusRoleDef,
      uncertaintyReason: '',
      resolution: {
        detectedRoles: remaining.length > 0 ? remaining : ['آفرینشگر'],
        detectedSpecialty: ctxSpecialty || 'فعالیت رسانه‌ای و فرهنگی',
        detectedTendency: ctxTendency || 'تولید و انتشار محتوا',
        detectedSkills: resolvedSkills,
        finalConfidencePercent: 95,
        summary: `بر اساس پاسخ مستقیم شما در پرسش و پاسخ سامانه، نقش «${focusRoleName}» حذف گردید.`,
        verdicts: [
          {
            id: 'v-sys-qa-deny',
            itemType: 'role',
            name: focusRoleName,
            definition: focusRoleDef,
            confidencePercent: 95,
            status: 'rejected_ai',
            reasoning: 'کاربر در پرسش و پاسخ تعاملی عدم انطباق این نقش را اعلام کرد.',
            requiredDocumentHint: '',
          },
        ],
      },
    };
  }

  if (lastClaimAction === 'confirm_claim' || mustForceResolve || cleanTurn >= 2) {
    const isClaimOnly = lastClaimAction === 'confirm_claim' && userTurns.length <= 1;
    const verdictStatus = isClaimOnly ? 'user_claimed_needs_docs' : 'confirmed_ai';
    return {
      sessionStatus: 'resolved',
      aiMessage: `پاسخ شما ثبت شد و وضعیت نقش «${focusRoleName}» در کارت فعالیت به جمع‌بندی نهایی رسید.`,
      currentConfidencePercent: 92,
      targetItemType: 'role',
      targetItemName: focusRoleName,
      targetItemDefinition: focusRoleDef,
      uncertaintyReason: '',
      resolution: {
        detectedRoles: resolvedRoles.includes(focusRoleName)
          ? resolvedRoles
          : [focusRoleName, ...resolvedRoles],
        detectedSpecialty: ctxSpecialty || `تخصص مرتبط با ${focusRoleName}`,
        detectedTendency: ctxTendency || 'کنشگری رسانه‌ای نوین',
        detectedSkills: resolvedSkills,
        finalConfidencePercent: 92,
        summary: `جمع‌بندی نهایی توسط موتور پرسش و پاسخ داخلی سامانه برای نقش «${focusRoleName}» انجام شد.`,
        verdicts: [
          {
            id: 'v-sys-qa-ok',
            itemType: 'role',
            name: focusRoleName,
            definition: focusRoleDef,
            confidencePercent: 92,
            status: verdictStatus,
            reasoning:
              'بر اساس پاسخ‌های کاربر در جلسه پرسش و پاسخ سامانه، انطباق فعالیت با این نقش تثبیت شد.',
            requiredDocumentHint: isClaimOnly
              ? 'در صورت نیاز، لینک صفحه یا نمونه اثر را از داشبورد اضافه کنید.'
              : '',
          },
        ],
      },
    };
  }

  if (cleanTurn === 0) {
    return {
      sessionStatus: 'asking',
      aiMessage: `موتور پرسش و پاسخ داخلی سامانه فعال است. برای تثبیت نقش «${focusRoleName}»، لطفاً میزان مسئولیت مستقیم خود را مشخص کنید:`,
      currentConfidencePercent: Math.min(84, Math.max(72, initialConfidence)),
      targetItemType: 'role',
      targetItemName: focusRoleName,
      targetItemDefinition: focusRoleDef,
      uncertaintyReason: `برای رسیدن اطمینان نقش «${focusRoleName}» به آستانه ۹۰٪، نیاز به مشخص شدن سطح مشارکت مستقیم شماست.`,
      nextQuestion: {
        id: 'sys-qa-q1',
        question: `در فعالیت فعلی، سطح اجرای مستقیم شما در نقش «${focusRoleName}» کدام مورد است؟`,
        multiSelect: false,
        options: [
          {
            id: 'sys-opt-1',
            label: 'به‌طور مستقیم و مستمر خروجی این نقش را تولید یا اجرا می‌کنم',
            hint: 'مسئولیت اصلی و مداوم در این بخش',
            claimAction: 'clarify',
          },
          {
            id: 'sys-opt-2',
            label: 'در کنار اعضای تیم، بخش مشخصی از این نقش را بر عهده دارم',
            hint: 'مشارکت تیمی و منظم',
            claimAction: 'clarify',
          },
          {
            id: 'sys-opt-3',
            label: `تأیید می‌کنم نقش «${focusRoleName}» را دارم و مستندات آن را ارائه می‌دهم`,
            hint: 'تثبیت مستقیم نقش در کارت فعالیت',
            claimAction: 'confirm_claim',
          },
          {
            id: 'sys-opt-4',
            label: `خیر، «${focusRoleName}» نقش اصلی من در این فعالیت نیست`,
            hint: 'حذف این عنوان از کارت فعالیت',
            claimAction: 'deny_claim',
          },
        ],
      },
    };
  }

  return {
    sessionStatus: 'asking',
    aiMessage: 'پاسخ اول شما ثبت شد. یک پرسش کوتاه پایانی برای تکمیل ارزیابی:',
    currentConfidencePercent: 86,
    targetItemType: 'role',
    targetItemName: focusRoleName,
    targetItemDefinition: focusRoleDef,
    uncertaintyReason: 'تأیید استمرار فعالیت و نمونه خروجی برای تثبیت نهایی نقش.',
    nextQuestion: {
      id: 'sys-qa-q2',
      question: `آیا در ۶ ماه اخیر حداقل چند نمونه خروجی یا اقدام مستمر در حوزه «${focusRoleName}» داشته‌اید؟`,
      multiSelect: false,
      options: [
        {
          id: 'sys-opt-2-1',
          label: 'بله، خروجی‌های متعدد و مستمر در این حوزه دارم',
          hint: 'تأیید قطعی نقش با اطمینان بالا',
          claimAction: 'clarify',
        },
        {
          id: 'sys-opt-2-2',
          label: 'بله، به‌صورت پروژه‌ای یا مناسبتی اجرا کرده‌ام',
          hint: 'ثبت نقش در کارت فعالیت با امکان تکمیل مستندات',
          claimAction: 'confirm_claim',
        },
        {
          id: 'sys-opt-2-3',
          label: `خیر، این نقش با فعالیت فعلی من منطبق نیست`,
          hint: 'حذف این نقش از کارت',
          claimAction: 'deny_claim',
        },
      ],
    },
  };
}

export function buildDeterministicMetricsResult(params: {
  firstCrawlerMetrics?: CrawlerMetricsInput;
  cleanDescription: string;
}): Record<string, unknown> {
  if (params.firstCrawlerMetrics) {
    return {
      ...params.firstCrawlerMetrics,
      detectionSource: 'web_and_url',
      confidence: 'high',
    };
  }

  const en = toEnglishDigits(params.cleanDescription || '').replace(/[,٬]/g, '');
  const memMatch = en.match(/(\d+(?:\.\d+)?)\s*(k|m|هزار|میلیون)?\s*(?:ممبر|عضو|دنبال|فالوور|مشترک)/i);
  const viewMatch = en.match(/(\d+(?:\.\d+)?)\s*(k|m|هزار|میلیون)?\s*(?:بازدید|ویو|view)/i);
  const postMatch = en.match(/(\d+)\s*(?:پست|مطلب|انتشار)\s*(?:در هفته|هفتگی)/i);

  const scaleVal = (m: RegExpMatchArray | null): string => {
    if (!m) return '';
    let n = Number(m[1]);
    if (!Number.isFinite(n)) return '';
    const unit = (m[2] || '').toLowerCase();
    if (unit === 'k' || unit === 'هزار') n *= 1000;
    if (unit === 'm' || unit === 'میلیون') n *= 1000000;
    return String(Math.round(n));
  };

  const membersCount = scaleVal(memMatch);
  const avgViewsLast30Posts = scaleVal(viewMatch);
  const avgPostsLastWeek = postMatch ? postMatch[1] : '';
  const hasAny = Boolean(membersCount || avgViewsLast30Posts || avgPostsLastWeek);

  return {
    membersCount,
    avgViewsLast30Posts,
    avgPostsLastWeek,
    activityPulse: avgPostsLastWeek ? 'active' : 'unknown',
    detectionSource: hasAny ? 'description' : 'unavailable',
    confidence: hasAny ? 'medium' : 'low',
    metricsNote: hasAny
      ? 'آمار موجود در توضیحات به‌صورت خودکار توسط سامانه استخراج شد.'
      : 'مدل هوش مصنوعی خارجی فعال نیست و آمار عمومی این صفحه در دسترس نبود؛ می‌توانید اعداد را مستقیماً در کادرها وارد کنید و ادامه دهید.',
  };
}

export function buildDeterministicRoleDiagnosis(params: {
  activity: Record<string, unknown>;
  roleCatalog: RoleCatalogLike[];
  followUpAnswers?: Array<{ question: string; answer: string }>;
}): Record<string, unknown> {
  const { activity, roleCatalog, followUpAnswers } = params;
  const textBlob = normText(
    [
      JSON.stringify(activity || {}),
      ...(followUpAnswers || []).map((f) => `${f.question} ${f.answer}`),
    ].join(' ')
  );

  const scored = roleCatalog
    .map((role) => {
      const rule = ROLE_RULES.find((r) => normText(role.title).includes(normText(r.role)));
      let score = 0;
      if (textBlob.includes(normText(role.title))) score += 4;
      if (rule) {
        for (const kw of rule.keywords) {
          if (textBlob.includes(normText(kw))) score += 1;
        }
      }
      const matchedDomains: string[] = [];
      const matchedSpecs: string[] = [];
      const matchedTends: string[] = [];
      for (const d of role.domains) {
        if (textBlob.includes(normText(d.title))) {
          score += 2;
          matchedDomains.push(d.id);
        }
        for (const s of d.specialties) {
          if (textBlob.includes(normText(s.title))) {
            score += 2;
            if (!matchedDomains.includes(d.id)) matchedDomains.push(d.id);
            matchedSpecs.push(s.id);
          }
          for (const t of s.tendencies) {
            if (textBlob.includes(normText(t.title))) {
              score += 1;
              matchedTends.push(t.id);
            }
          }
        }
      }
      if (matchedDomains.length === 0 && role.domains[0]) {
        matchedDomains.push(role.domains[0].id);
        if (role.domains[0].specialties[0]) {
          matchedSpecs.push(role.domains[0].specialties[0].id);
          if (role.domains[0].specialties[0].tendencies[0]) {
            matchedTends.push(role.domains[0].specialties[0].tendencies[0].id);
          }
        }
      }
      return { role, rule, score, matchedDomains, matchedSpecs, matchedTends };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored.slice(0, 3);
  const maxScore = Math.max(1, top[0]?.score || 1);

  const suggested_roles = top.map((item, idx) => ({
    role_id: item.role.id,
    match_percentage: Math.max(48, Math.min(92, Math.round(62 + (item.score / maxScore) * 28 - idx * 8))),
    confidence_level: idx === 0 && item.score >= 3 ? 'strong' : 'medium',
    domain_ids: item.matchedDomains.slice(0, 2),
    specialty_ids: item.matchedSpecs.slice(0, 2),
    tendency_ids: item.matchedTends.slice(0, 2),
    matching_reasons: [
      `تطبیق کلیدواژه‌ها و شرح فعالیت شما با الگوی رسمی نقش «${item.role.title}» در بانک نقش‌های اشراق.`,
    ],
  }));

  const detected_skills = top.slice(0, 2).flatMap((item) =>
    (item.rule?.defaultSkills || [`مهارت مرتبط با ${item.role.title}`]).map((sk) => ({
      name: sk,
      role_id: item.role.id,
      specialty_id: item.matchedSpecs[0],
      suggested_level: 'intermediate',
      reason: `پیشنهاد خودکار موتور داخلی بر اساس شرح فعالیت و نقش «${item.role.title}».`,
      evidence_source: 'موتور تحلیل داخلی سامانه',
    }))
  );

  return {
    activity_summary:
      'تحلیل اولیه توسط موتور قواعد داخلی سامانه اشراق (در حالت غیرفعال بودن مدل هوش مصنوعی خارجی) انجام شد و نقش‌ها و مهارت‌های متناسب پیشنهاد گردید.',
    extracted_topics: top.map((t) => t.role.title),
    confidence_level: top[0] && top[0].score >= 3 ? 'medium' : 'needs_more_info',
    suggested_roles,
    detected_skills,
    matching_reasons: [
      'بررسی خودکار کلیدواژه‌ها، محیط‌های فعالیت و بانک رسمی نقش‌های اشراق انجام شد.',
    ],
    missing_information:
      top[0] && top[0].score >= 3
        ? []
        : ['توضیح بیشتر درباره قالب خروجی اصلی و میزان مسئولیت شما دقت پیشنهاد را بالاتر می‌برد.'],
    follow_up_questions:
      followUpAnswers && followUpAnswers.length > 0
        ? []
        : [
            {
              id: 'sys-diag-q1',
              question: 'عمده تمرکز شما در این فعالیت تولید اثر مستقیم است یا مدیریت و انتشار؟',
              hint: 'انتخاب یکی از گزینه‌ها به دقیق‌تر شدن پیشنهاد نقش کمک می‌کند.',
              quick_options: [
                'تولید مستقیم محتوا (ویدئو، صوت، گرافیک، متن)',
                'مدیریت کانال و انتشار در پیام‌رسان‌ها',
                'راهبری تیم و مدیریت پویش‌های جمعی',
              ],
            },
          ],
  };
}
