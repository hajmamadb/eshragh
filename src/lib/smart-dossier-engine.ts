import type {
  AiSmartSkillAlternative,
  AiSmartSkillOutput,
  CardPreviewParameterPolicy,
  CertaintyQuestionRule,
  CertaintyRuleScopeType,
  RoleReportTemplate,
  SmartClarificationPlaybook,
  SmartDossierEvaluationResult,
  SmartDossierLevelThresholds,
  SmartDossierPolicyConfig,
  SmartSkillCatalogEntry,
  SmartWeightedIndicatorScores,
  WeightedCriteriaWeights,
} from '../types/smart-dossier';

export const DEFAULT_CARD_PREVIEW_PARAMETERS: CardPreviewParameterPolicy[] = [
  {
    key: 'role_skill',
    label: 'نقش، تخصص، گرایش و مهارت',
    enabled: true,
    requiredForPreview: true,
    extractionMode: 'auto_then_ask',
    minConfidencePercent: 85,
    fallbackQuestionText: 'در این فعالیت، کار اصلی خود شما دقیقاً کدام است؟',
    aiExtractionHint: 'از توضیح فعالیت، لینک‌ها و پیوست‌ها نقش اصلی و نزدیک‌ترین مهارت‌های کاتالوگ ۳۰۱ را استخراج کن.',
    defaultOptions: ['تولید یا اجرای مستقیم اثر', 'انتشار و مدیریت کانال/صفحه', 'پاسخ‌گویی و پژوهش', 'راهبری تیم و هماهنگی'],
  },
  {
    key: 'environment',
    label: 'محیط فعالیت و پلتفرم‌ها',
    enabled: true,
    requiredForPreview: true,
    extractionMode: 'auto_then_ask',
    minConfidencePercent: 80,
    fallbackQuestionText: 'این فعالیت بیشتر در چه محیطی (پیام‌رسان، شبکه اجتماعی، سایت یا میدانی) انجام می‌شود؟',
    aiExtractionHint: 'پلتفرم، شناسه کانال/صفحه، دامنه سایت یا محیط میدانی/هیئت/مسجد را استخراج کن و در صورت وجود لینک، کرال انجام بده.',
    defaultOptions: ['پیام‌رسان‌های داخلی (ایتا/بله/روبیکا)', 'وب‌سایت یا سامانه آنلاین', 'رسانه ملی / تلوبیون', 'محیط میدانی (مسجد/هیئت/مدرسه)'],
  },
  {
    key: 'date_experience',
    label: 'تاریخ شروع، پایان و سابقه فعالیت',
    enabled: true,
    requiredForPreview: false,
    extractionMode: 'auto_then_ask',
    minConfidencePercent: 75,
    fallbackQuestionText: 'این فعالیت از چه تاریخی شروع شده و آیا همچنان ادامه دارد؟',
    aiExtractionHint: 'تاریخ شروع، تاریخ پایان (یا در حال استمرار بودن) و سابقه تقریبی را از متن کاربر یا تاریخ اولین پست کرال‌شده استخراج کن.',
    defaultOptions: ['تازه شروع شده و ادامه دارد (کمتر از ۱ سال)', '۱ تا ۳ سال سابقه مستمر', '۳ تا ۵ سال سابقه تخصصی', 'مناسبتی / دوره‌ای (دارای تاریخ پایان)'],
  },
  {
    key: 'audience',
    label: 'مخاطب هدف و گستره جغرافیایی',
    enabled: true,
    requiredForPreview: false,
    extractionMode: 'auto_then_ask',
    minConfidencePercent: 75,
    fallbackQuestionText: 'مخاطب اصلی این فعالیت چه کسانی هستند و گستره آن چقدر است؟',
    aiExtractionHint: 'گروه مخاطبان (جوانان، خانواده، نوجوانان، طلاب، عموم مردم) و گستره جغرافیایی (محلی، شهری، استانی، سراسری، بین‌المللی) را مشخص کن.',
    defaultOptions: ['جوانان و دانشجویان', 'خانواده و والدین', 'طلاب و روحانیون', 'عموم مردم (سراسری / فضای مجازی)'],
  },
  {
    key: 'format',
    label: 'قالب تولید و خروجی‌ها',
    enabled: true,
    requiredForPreview: true,
    extractionMode: 'auto_only',
    minConfidencePercent: 80,
    fallbackQuestionText: 'خروجی ملموس این فعالیت معمولاً در چه قالبی ارائه می‌شود؟',
    aiExtractionHint: 'قالب‌های خروجی (ویدئو، کلیپ کوتاه، پادکست و صوت، پوستر و گرافیک، یادداشت و متن، کتاب، نرم‌افزار، رویداد) را دقیق استخراج کن.',
    defaultOptions: ['ویدئو و کلیپ کوتاه', 'صوت و پادکست', 'پوستر و گرافیک', 'متن، یادداشت و کتاب'],
  },
  {
    key: 'participation',
    label: 'نوع مشارکت (فردی / گروهی / تشکل)',
    enabled: true,
    requiredForPreview: false,
    extractionMode: 'auto_then_ask',
    minConfidencePercent: 75,
    fallbackQuestionText: 'این فعالیت را به‌صورت فردی انجام می‌دهید یا در قالب تیم و مجموعه؟',
    aiExtractionHint: 'تشخیص بده فعالیت فردی است، عضو یک مجموعه است، یا کاربر مدیر/سرگروه تیم است و نام تشکل یا تعداد اعضا را در صورت ذکر ثبت کن.',
    defaultOptions: ['فعالیت فردی مستقل', 'عضو یک تیم یا مجموعه', 'سرگروه یا مسئول مجموعه/هیئت'],
  },
  {
    key: 'topic',
    label: 'موضوع محتوایی فعالیت',
    enabled: true,
    requiredForPreview: true,
    extractionMode: 'auto_only',
    minConfidencePercent: 80,
    fallbackQuestionText: 'محور اصلی محتوای این فعالیت در چه موضوعی است؟',
    aiExtractionHint: 'موضوع محتوایی اصلی (فرهنگ دینی و مناسبت‌ها، پاسخ به شبهات، خانواده و تربیت، علمی و فناوری، جهاد تبیین، اجتماعی) را تشخیص بده.',
    defaultOptions: ['فرهنگ دینی و مناسبت‌ها', 'تبیین و پاسخ به شبهات', 'خانواده، کودک و نوجوان', 'اجتماعی، علمی و رسانه‌ای'],
  },
  {
    key: 'evidence',
    label: 'پیوست‌ها، نمونه‌کار و مستندات',
    enabled: true,
    requiredForPreview: false,
    extractionMode: 'auto_then_ask',
    minConfidencePercent: 70,
    fallbackQuestionText: 'آیا لینک یا فایل نمونه‌کاری برای تأیید سریع‌تر این فعالیت دارید؟',
    aiExtractionHint: 'فایل‌های پیوست‌شده و لینک‌های شواهد را به نقش‌ها و مهارت‌های پیشنهادی متصل کن.',
    defaultOptions: ['ارسال لینک کانال/صفحه/سایت', 'بارگذاری فایل نمونه اثر (تصویر/ویدئو/صوت/PDF)', 'ارسال مستندات در میزکار پس از ثبت'],
  },
  {
    key: 'metrics',
    label: 'آمار مخاطب، بازدید و نرخ انتشار',
    enabled: true,
    requiredForPreview: false,
    extractionMode: 'auto_only',
    minConfidencePercent: 70,
    fallbackQuestionText: 'تعداد تقریبی مخاطبان و نظم انتشار این محیط چقدر است؟',
    aiExtractionHint: 'تعداد اعضا/دنبال‌کنندگان، میانگین بازدید و نرخ پست هفتگی را از کرالر لینک یا متن کاربر استخراج کن.',
    defaultOptions: ['استخراج خودکار از طریق کرالر لینک', 'ثبت تقریبی توسط کاربر در صورت نبود کرالر'],
  },
];

export function getCardPreviewParameters(
  policy: SmartDossierPolicyConfig
): CardPreviewParameterPolicy[] {
  const existing = policy.clarificationPlaybook?.cardPreviewParameters;
  if (!Array.isArray(existing) || existing.length === 0) {
    return DEFAULT_CARD_PREVIEW_PARAMETERS.map((p) => ({
      ...p,
      defaultOptions: [...p.defaultOptions],
    }));
  }
  const byKey = new Map(existing.map((item) => [item.key, item]));
  return DEFAULT_CARD_PREVIEW_PARAMETERS.map((def) => {
    const saved = byKey.get(def.key);
    return saved
      ? {
          ...def,
          ...saved,
          defaultOptions: Array.isArray(saved.defaultOptions)
            ? saved.defaultOptions
            : [...def.defaultOptions],
        }
      : { ...def, defaultOptions: [...def.defaultOptions] };
  });
}

export const DEFAULT_SMART_CLARIFICATION_PLAYBOOK: SmartClarificationPlaybook = {
  maxQuestions: 2,
  forbidRoleNameQuestions: true,
  forbidExperienceQuestions: true,
  preferLinkOverPlatformQuestion: true,
  autoCrawlSubmittedLinks: true,
  forbidFabricatedExperience: true,
  stripEnglishEnumLeaks: true,
  requireExplicitOwnershipDisclaimer: true,
  showVerificationChecklistInPreview: true,
  minChannelMembersForDistributorRole: 500,
  minWeeklyPostsForDistributorRole: 3,
  systemPromptPass1: [
    'شما «همیار هوشمند کاربر» برای ساخت «کارت استاندارد فعالیت» در سامانه «اشراق» هستید.',
    'تمام مقادیر قابل نمایش برای کاربر (title, summary, detectedSpecialty, detectedTendency, detectedSkills, outputs, primaryAudience, geographyScope, aiReasoning) باید ۱۰۰٪ فارسی روان باشند؛ هرگز کلیدهای انگلیسی (مثل art_production، audio_content، general_public، iran) یا کدهای داخلی کاتالوگ (مثل SK-096) را در فیلدهای نمایشی ننویسید.',
    'مسیر ۴ سطحی کاتالوگ ۳۰۱ را دقیق رعایت کنید: detectedRole = نقش، detectedSpecialty = حوزه تخصصی یا تخصص، detectedTendency = گرایش/مهارت رسمی.',
    'قاعده سخت‌گیرانه ضدتورم نقش: هرگز بدون شاهد مستقیم نقش اضافه ندهید! صرف مذهبی بودن موضوع (مثل مداحی یا هیئت) به‌هیچ‌وجه دلیل دادن نقش «مرجع پاسخگو» نیست؛ «مرجع پاسخگو» فقط با شاهد صریح پاسخ‌گویی به شبهات و پرسش‌های تخصصی مجاز است.',
    'قاعده تفکیک آفرینشگر از گردآوری صرف: صرف انتشار محتوا در یک کانال ثابت نمی‌کند کاربر «آفرینشگر» و تولیدکننده اصیل اثر است (ممکن است فقط آثار دیگران را گردآوری و بازنشر کرده باشد). بنابراین آفرینشگر را بدون مدرک اصالت (فایل خام/پروژه یا صدای/نام خود فرد) قطعی نکنید.',
    'قاعده تفکیک مالک محیط از ادمین برای «توزیعگر»: خواندن لینک عمومی کانال توسط کرالر فقط وجود کانال و آمار عمومی را نشان می‌دهد و مالکیت یا ادمینی کاربر را اثبات نمی‌کند؛ احراز مالکیت (کد در بیو/اسکرین‌شات مالکیت) و احراز ادمین غیرمالک (اسکرین‌شات لیست ادمین‌ها و دسترسی انتشار) هر دو در میزکار بررسی می‌شوند.',
    'اگر تاریخ شروع/پایان یا سابقه فعالیت در متن یا داده‌های کرالر وجود ندارد، هرگز سابقه جعلی (مثل «کمتر از یک سال» یا under_1) حدس نزنید و مقدار "" برگردانید.',
  ].join('\n'),
  systemPromptPass2: [
    'پاسخ‌های رفتاری کاربر و داده‌های کرالر لینک‌های جدید را در تمام فیلدهای کارت اعمال کنید و مسیر ۴ سطحی کاتالوگ ۳۰۱ را قطعی نمایید.',
    'تمام فیلدهای نمایشی باید کاملاً فارسی بدون کد انگلیسی یا کد SK-xxx باشند.',
    'در این مرحله needsClarification باید false و clarificationQuestions آرایه خالی [] باشد.',
  ].join('\n'),
  processPromptRules: [
    'هرگز از کاربر نپرسید «نقش شما چیست؟» یا «آیا نقش/مهارت X از کاتالوگ ۳۰۱ را دارید؟». کاربر نیازی به دانستن نام رسمی نقش‌ها ندارد.',
    'بر اساس توضیح ولو کوتاه و مبهم کاربر و نزدیک‌ترین مهارت‌های کاتالوگ ۳۰۱، فرضیه‌های محتمل را در ذهن حدس بزنید و فقط با ۱ تا ۲ سؤال رفتاری و روزمره درباره کار واقعی و خروجی ملموس کاربر، حدس را به یقین تبدیل کنید.',
    'به‌جای سؤال چندگزینه‌ای درباره پلتفرم (ایتا/اینستاگرام/سایت...)، در صورت نبود لینک، لینک محیط فعالیت را مستقیماً دریافت کنید تا کرالر به‌صورت خودکار پلتفرم، تعداد مخاطبان، نرخ انتشار و بازه زمانی را استخراج کند.',
    'سوالات کلیشه‌ای مثل مدت سابقه فعالیت نپرسید و بدون تأیید کارشناس مهارت جدید خارج از کاتالوگ ۳۰۱ نسازید.',
  ].join('\n'),
  defaultEvidencePrompt:
    'با دریافت لینک محیط فعالیت، همیار هوشمند به‌طور خودکار پلتفرم، تعداد مخاطبان، نرخ انتشار و بازه زمانی فعالیت شما را بررسی و استخراج می‌کند.',
  cardPreviewParameters: DEFAULT_CARD_PREVIEW_PARAMETERS,
  rules: [
    {
      id: 'rule-skill-maddah',
      scopeType: 'skill',
      targetName: 'مداح و سراینده',
      questionText: 'در فعالیت مداحی، کار اصلی خود شما دقیقاً کدام است؟',
      reasonHint: 'با انتخاب کار واقعی خود، همیار هوشمند مسیر دقیق مهارت شما را قطعی می‌کند.',
      multiSelect: true,
      options: [
        { id: 'm1', label: 'خودم مداحی، نوحه‌خوانی یا سرودن شعر آیینی انجام می‌دهم', hint: 'اجرا یا سرایش مستقیم اثر', mapsToRole: 'آفرینشگر', mapsToSkill: 'مداح و سراینده' },
        { id: 'm2', label: 'صوت و کلیپ مداحی را در کانال یا صفحه منتشر و مدیریت می‌کنم', hint: 'نشر و رساندن محتوا به مخاطب', mapsToRole: 'توزیعگر' },
        { id: 'm3', label: 'ضبط، میکس، تدوین یا طراحی پوستر و محتوای مراسم را انجام می‌دهم', hint: 'تولید فنی و گرافیکی آثار', mapsToRole: 'آفرینشگر' },
        { id: 'm4', label: 'برنامه‌ریزی، هماهنگی هیئت و مدیریت برگزاری مراسم را بر عهده دارم', hint: 'راهبری و سازمان‌دهی هیئت', mapsToRole: 'پیشران' },
      ],
      evidencePrompt: 'لینک کانال/صفحه هیئت یا یک نمونه صوت/ویدئو/پوستر از اجرا را وارد کنید تا همیار هوشمند پلتفرم، مخاطبان و بازه فعالیت را خودکار استخراج کند.',
      enabled: true,
    },
    {
      id: 'rule-domain-audio',
      scopeType: 'domain',
      targetName: 'هنرهای شنیداری',
      questionText: 'در این فعالیت صوتی، بخش اصلی کار خود شما کدام است؟',
      reasonHint: 'انتخاب خروجی واقعی شما به تشخیص دقیق‌تر تخصص کمک می‌کند.',
      multiSelect: true,
      options: [
        { id: 'au1', label: 'اجرا، گویندگی، روایتگری یا خوانش اثر صوتی', hint: 'تولید مستقیم صوت و اجرا', mapsToRole: 'آفرینشگر' },
        { id: 'au2', label: 'ضبط، صدابرداری، میکس، مسترینگ یا تدوین صوت', hint: 'آماده‌سازی فنی اثر صوتی', mapsToRole: 'آفرینشگر' },
        { id: 'au3', label: 'انتشار و مدیریت کانال یا پادگیر برای شنیده‌شدن آثار', hint: 'توزیع و جذب مخاطب', mapsToRole: 'توزیعگر' },
      ],
      evidencePrompt: 'لینک کانال/پادگیر یا یک فایل کوتاه نمونه صوت را اضافه کنید تا جزئیات انتشار و مخاطبان خودکار بررسی شود.',
      enabled: true,
    },
    {
      id: 'rule-domain-literature',
      scopeType: 'domain',
      targetName: 'متون ادبی',
      questionText: 'خروجی اصلی نوشتاری شما معمولاً در چه قالبی است؟',
      reasonHint: 'مشخص‌کردن قالب نوشته باعث ثبت دقیق مهارت در شناسنامه شما می‌شود.',
      multiSelect: true,
      options: [
        { id: 'lit1', label: 'شعر، داستان، خاطره یا یادداشت ادبی', hint: 'تولید متن ادبی و داستانی', mapsToRole: 'آفرینشگر' },
        { id: 'lit2', label: 'فیلمنامه، نمایشنامه یا سناریوی پادکست و کلیپ', hint: 'نگارش متن نمایشی و رسانه‌ای', mapsToRole: 'آفرینشگر' },
        { id: 'lit3', label: 'خبر، گزارش، مصاحبه یا یادداشت تحلیلی', hint: 'تولید محتوای خبری و تحلیلی', mapsToRole: 'آفرینشگر' },
        { id: 'lit4', label: 'پژوهش، مقاله راهبردی یا ایده‌پردازی کمپین', hint: 'تولید سند تحلیلی و راهبردی', mapsToRole: 'متفکر رسانه' },
      ],
      evidencePrompt: 'لینک صفحه/کانال انتشار یا یک فایل PDF/متن از نمونه نوشته را اضافه کنید تا آمار و سابقه انتشار بررسی شود.',
      enabled: true,
    },
    {
      id: 'rule-role-creator',
      scopeType: 'role',
      targetName: 'آفرینشگر',
      questionText: 'در این فعالیت، خروجی اصلی که خودتان تولید یا اجرا می‌کنید چیست؟',
      reasonHint: 'پاسخ شما به تفکیک دقیق تولید اثر از نشر یا مدیریت کمک می‌کند.',
      multiSelect: true,
      options: [
        { id: 'cr1', label: 'خودم اثر را خلق، اجرا، طراحی یا تدوین می‌کنم', hint: 'متن، صوت، تصویر، ویدئو، پوستر یا اجرا', mapsToRole: 'آفرینشگر' },
        { id: 'cr2', label: 'علاوه بر تولید، کانال یا صفحه انتشار را هم مدیریت می‌کنم', hint: 'تولید + انتشار و جذب مخاطب', mapsToRole: 'توزیعگر' },
        { id: 'cr3', label: 'ایده‌پردازی، طراحی مفهومی یا مدیریت تیم تولید بر عهده من است', hint: 'راهبری یا طراحی راهبردی اثر', mapsToRole: 'پیشران' },
      ],
      evidencePrompt: 'لینک انتشار اثر یا یک نمونه کوتاه فایل (تصویر، صوت، ویدئو یا PDF) را وارد کنید تا جزئیات فعالیت خودکار استخراج شود.',
      enabled: true,
    },
    {
      id: 'rule-role-distributor',
      scopeType: 'role',
      targetName: 'توزیعگر',
      questionText: 'در این کانال یا صفحه، جایگاه و کار اصلی خود شما دقیقاً کدام است؟',
      reasonHint: 'تفکیک مالکیت محیط، ادمینی و تولید اصیل باعث تعیین دقیق مدارک احراز می‌شود.',
      multiSelect: true,
      options: [
        { id: 'ds1', label: 'مالک کانال/صفحه هستم و محتوای دیگران را گردآوری و منتشر می‌کنم', hint: 'توزیعگر (مالک محیط — نیازمند احراز مالکیت)', mapsToRole: 'توزیعگر' },
        { id: 'ds2', label: 'ادمین یا همکار انتشار هستم (مالک اصلی کانال نیستم)', hint: 'توزیعگر (ادمین — نیازمند اسکرین‌شات لیست ادمین‌ها)', mapsToRole: 'توزیعگر' },
        { id: 'ds3', label: 'علاوه بر انتشار، آثار اختصاصی را هم خودم تولید و خلق می‌کنم', hint: 'تولید اصیل اثر (نیازمند اثبات اصالت اثر) + انتشار', mapsToRole: 'آفرینشگر' },
      ],
      evidencePrompt: 'لینک کانال/صفحه را وارد کنید؛ برای احراز قطعی در میزکار: مالک (کد تأیید در بیو یا اسکرین‌شات مالکیت) و ادمین غیرمالک (اسکرین‌شات لیست ادمین‌ها و دسترسی انتشار).',
      enabled: true,
    },
    {
      id: 'rule-role-tech',
      scopeType: 'role',
      targetName: 'فناور',
      questionText: 'در این فعالیت فنی، خروجی ملموس خود شما چیست؟',
      reasonHint: 'مشخص‌کردن نوع خروجی فنی، مهارت دقیق شما را ثبت می‌کند.',
      multiSelect: true,
      options: [
        { id: 'tc1', label: 'توسعه وب‌سایت، اپلیکیشن، نرم‌افزار یا ربات و هوش مصنوعی', hint: 'کدنویسی و ساخت محصول فنی', mapsToRole: 'فناور' },
        { id: 'tc2', label: 'زیرساخت، سرور، امنیت، دیتا یا پشتیبانی فنی سامانه‌ها', hint: 'عملیات و نگهداری فنی', mapsToRole: 'فناور' },
        { id: 'tc3', label: 'طراحی رابط کاربری (UI/UX) یا مدیریت محصول و تیم فنی', hint: 'طراحی محصول یا راهبری تیم', mapsToRole: 'پیشران' },
      ],
      evidencePrompt: 'لینک محصول، سایت، مخزن کد (گیت‌هاب) یا یک اسکرین‌شات از محیط کار را وارد کنید تا مشخصات پروژه بررسی شود.',
      enabled: true,
    },
    {
      id: 'rule-role-thinker',
      scopeType: 'role',
      targetName: 'متفکر رسانه',
      questionText: 'خروجی اصلی فعالیت فکری یا پژوهشی شما کدام است؟',
      reasonHint: 'انتخاب نوع خروجی، مسیر دقیق پژوهش یا راهبرد رسانه را مشخص می‌کند.',
      multiSelect: true,
      options: [
        { id: 'th1', label: 'تحلیل، پژوهش، مقاله یا گزارش راهبردی رسانه‌ای', hint: 'تولید سند تحلیلی و پژوهشی', mapsToRole: 'متفکر رسانه' },
        { id: 'th2', label: 'ایده‌پردازی، طراحی کمپین یا نقشه اقدام محتوایی', hint: 'طراحی خط‌مشی و سناریوی کلان', mapsToRole: 'متفکر رسانه' },
        { id: 'th3', label: 'آموزش، تدریس یا ترویج سواد و بینش رسانه‌ای', hint: 'برگزاری دوره یا تولید محتوای آموزشی', mapsToRole: 'متفکر رسانه' },
      ],
      evidencePrompt: 'لینک انتشار تحلیل/پژوهش یا یک فایل PDF نمونه را وارد کنید تا موضوع و بازه فعالیت خودکار استخراج شود.',
      enabled: true,
    },
    {
      id: 'rule-role-responder',
      scopeType: 'role',
      targetName: 'مرجع پاسخگو',
      questionText: 'پاسخ‌گویی شما بیشتر به چه شکلی انجام می‌شود؟',
      reasonHint: 'مشخص‌کردن شیوه پاسخ‌گویی به تشخیص دقیق مهارت کمک می‌کند.',
      multiSelect: true,
      options: [
        { id: 'rs1', label: 'پاسخ‌گویی مستقیم به پرسش‌ها و شبهات مخاطبان در گفت‌وگو و پیام', hint: 'دایرکت، سامانه پاسخگویی یا گروه', mapsToRole: 'مرجع پاسخگو' },
        { id: 'rs2', label: 'تولید محتوای پاسخ به شبهات (متن، ویدئو یا صوت)', hint: 'تولید محتوای تخصصی پاسخ‌محور', mapsToRole: 'آفرینشگر' },
        { id: 'rs3', label: 'مناظره، لایو پرسش و پاسخ یا گفت‌وگوی تعاملی زنده', hint: 'تعامل زنده با مخاطبان', mapsToRole: 'تعاملگر' },
      ],
      evidencePrompt: 'لینک صفحه/کانال پاسخ‌گویی یا یک اسکرین‌شات (با پوشاندن نام و شماره مخاطب) اضافه کنید تا حوزه پاسخ‌ها دقیق ثبت شود.',
      enabled: true,
    },
    {
      id: 'rule-role-interactor',
      scopeType: 'role',
      targetName: 'تعاملگر',
      questionText: 'شیوه اصلی تعامل شما با مخاطبان در این فعالیت چیست؟',
      reasonHint: 'این انتخاب نوع تعامل و مهارت دقیق شما را مشخص می‌کند.',
      multiSelect: true,
      options: [
        { id: 'in1', label: 'گفت‌وگوی فردبه‌فرد، دایرکت و همراهی با مخاطبان', hint: 'ارتباط مستقیم و اقناعی', mapsToRole: 'تعاملگر' },
        { id: 'in2', label: 'مدیریت گروه، گردانندگی لایو یا گفت‌وگوی جمعی', hint: 'هدایت فضای گفت‌وگو و اجتماع', mapsToRole: 'تعاملگر' },
        { id: 'in3', label: 'اتصال افراد و مجموعه‌ها به یکدیگر و شبکه‌سازی', hint: 'ارتباط‌سازی میان کنشگران', mapsToRole: 'سفیر' },
      ],
      evidencePrompt: 'لینک گروه/صفحه یا یک اسکرین‌شات (بدون اطلاعات خصوصی مخاطبان) وارد کنید تا جزئیات فعالیت بررسی شود.',
      enabled: true,
    },
    {
      id: 'rule-role-ambassador',
      scopeType: 'role',
      targetName: 'سفیر',
      questionText: 'در این فعالیت ارتباطی، اقدام اصلی شما کدام است؟',
      reasonHint: 'مشخص‌کردن نوع شبکه‌سازی، مسیر دقیق مهارت شما را ثبت می‌کند.',
      multiSelect: true,
      options: [
        { id: 'am1', label: 'ایجاد ارتباط و هماهنگی میان مجموعه‌ها، مساجد، تشکل‌ها یا افراد مؤثر', hint: 'شبکه‌سازی و اتصال نهادی/مردمی', mapsToRole: 'سفیر' },
        { id: 'am2', label: 'نمایندگی، ترویج و معرفی یک جریان یا حرکت فرهنگی در فضاهای جدید', hint: 'سفارت و گسترش شبکه', mapsToRole: 'سفیر' },
        { id: 'am3', label: 'مدیریت مستقیم پروژه و هماهنگی تیم اجرایی', hint: 'راهبری عملیات و تیم', mapsToRole: 'پیشران' },
      ],
      evidencePrompt: 'لینک خبر/گزارش یا توضیح کوتاه یکی از ارتباطات و نتایج قابل مشاهده را وارد کنید.',
      enabled: true,
    },
    {
      id: 'rule-role-leader',
      scopeType: 'role',
      targetName: 'پیشران',
      questionText: 'در این پروژه یا مجموعه، مسئولیت اصلی خود شما چیست؟',
      reasonHint: 'انتخاب نقش اجرایی واقعی شما، مهارت مدیریتی دقیق را مشخص می‌کند.',
      multiSelect: true,
      options: [
        { id: 'ld1', label: 'مدیریت پروژه، زمان‌بندی، تقسیم وظایف و هماهنگی اعضای تیم', hint: 'راهبری پروژه و تیم اجرایی', mapsToRole: 'پیشران' },
        { id: 'ld2', label: 'تهیه‌کنندگی، مدیریت تولید یا راه‌اندازی جریان رسانه‌ای', hint: 'مدیریت تولید و عملیات رسانه‌ای', mapsToRole: 'پیشران' },
        { id: 'ld3', label: 'علاوه بر مدیریت، خودم مستقیماً اثر تولید یا کانال را اداره می‌کنم', hint: 'راهبری همراه با تولید یا انتشار', mapsToRole: 'آفرینشگر' },
      ],
      evidencePrompt: 'لینک خروجی پروژه، کانال/سایت مجموعه یا یک گزارش کوتاه از تیم و نتیجه پروژه را وارد کنید.',
      enabled: true,
    },
    {
      id: 'rule-env-general',
      scopeType: 'environment',
      targetName: 'محیط فعالیت (عمومی)',
      questionText: 'محیط اصلی انجام یا انتشار این فعالیت کجاست؟',
      reasonHint: 'برای ثبت دقیق محیط فعالیت و انتخاب روش احراز مالکیت در پیش‌نمایش کارت.',
      multiSelect: true,
      options: [
        { id: 'env1', label: 'کانال یا صفحه در پیام‌رسان‌های داخلی (ایتا، بله، روبیکا، سروش)', hint: 'قابل احراز با کد بیو یا پست تأیید', mapsToFieldValue: 'messenger' },
        { id: 'env2', label: 'وب‌سایت، اپلیکیشن یا سامانه اختصاصی', hint: 'قابل احراز با متاتگ یا فایل دامنه', mapsToFieldValue: 'website' },
        { id: 'env3', label: 'شبکه‌های اجتماعی (اینستاگرام، تلگرام، آپارات، یوتیوب)', hint: 'قابل احراز با کد در بیوگرافی', mapsToFieldValue: 'social' },
        { id: 'env4', label: 'محیط میدانی، مسجد، هیئت، مدرسه یا دانشگاه', hint: 'مستندسازی با گزارش، پوستر یا تأییدیه', mapsToFieldValue: 'field' },
      ],
      evidencePrompt: 'در صورت آنلاین بودن محیط، لینک مستقیم کانال/صفحه/سایت را وارد کنید تا آمار آن خودکار خوانده شود.',
      enabled: true,
    },
    {
      id: 'rule-date-experience',
      scopeType: 'date_experience',
      targetName: 'تاریخ و بازه فعالیت',
      questionText: 'بازه زمانی و وضعیت فعلی این فعالیت چگونه است؟',
      reasonHint: 'برای ثبت دقیق تاریخ شروع، پایان و سابقه در پیش‌نمایش کارت فعالیت.',
      multiSelect: false,
      options: [
        { id: 'dt1', label: 'تازه شروع شده (کمتر از ۱ سال) و همچنان ادامه دارد', hint: 'فعالیت مستمر جدید', mapsToFieldValue: 'less_than_1y_ongoing' },
        { id: 'dt2', label: '۱ تا ۳ سال سابقه مستمر و فعال', hint: 'فعالیت پیوسته میان‌مدت', mapsToFieldValue: '1_to_3y_ongoing' },
        { id: 'dt3', label: 'بیش از ۳ سال سابقه تثبیت‌شده', hint: 'فعالیت باسابقه و مستمر', mapsToFieldValue: 'over_3y_ongoing' },
        { id: 'dt4', label: 'فعالیت مناسبتی یا پروژه‌ای با تاریخ پایان مشخص', hint: 'دارای تاریخ شروع و پایان', mapsToFieldValue: 'seasonal_or_finished' },
      ],
      evidencePrompt: 'اگر تاریخ دقیق شروع/پایان یا گزارش دوره دارید، در توضیحات یا پیوست ثبت کنید.',
      enabled: true,
    },
    {
      id: 'rule-audience-general',
      scopeType: 'audience',
      targetName: 'مخاطب و گستره جغرافیایی',
      questionText: 'مخاطب اصلی این فعالیت کدام گروه است و در چه گستره‌ای اثرگذاری دارد؟',
      reasonHint: 'برای نمایش دقیق بخش مخاطبان و گستره جغرافیایی روی کارت فعالیت.',
      multiSelect: true,
      options: [
        { id: 'aud1', label: 'جوانان، نوجوانان و دانشجویان', hint: 'نسل جوان و محیط‌های آموزشی', mapsToFieldValue: 'جوانان و دانشجویان' },
        { id: 'aud2', label: 'خانواده‌ها، والدین و کودکان', hint: 'محتوای تربیتی و خانوادگی', mapsToFieldValue: 'خانواده' },
        { id: 'aud3', label: 'طلاب، روحانیون و کنشگران فرهنگی', hint: 'مخاطب تخصصی و حوزوی', mapsToFieldValue: 'طلاب و کنشگران' },
        { id: 'aud4', label: 'عموم مردم (سراسری در فضای مجازی یا محلی/استانی)', hint: 'گستره عمومی', mapsToFieldValue: 'عموم مردم' },
      ],
      evidencePrompt: 'در صورت داشتن آمار مخاطب یا گزارش تفکیک جغرافیایی، در پیوست اضافه کنید.',
      enabled: true,
    },
    {
      id: 'rule-participation-general',
      scopeType: 'participation',
      targetName: 'نوع مشارکت (فردی / گروهی)',
      questionText: 'این فعالیت را به‌صورت فردی انجام می‌دهید یا در قالب تیم و تشکل؟',
      reasonHint: 'برای ثبت دقیق نوع مشارکت و اتصال به پروفایل تشکل/گروه در کارت فعالیت.',
      multiSelect: false,
      options: [
        { id: 'prt1', label: 'به‌صورت فردی و مستقل انجام می‌دهم', hint: 'کنشگر مستقل', mapsToFieldValue: 'individual' },
        { id: 'prt2', label: 'عضو یک تیم، هیئت یا مجموعه رسانه‌ای هستم', hint: 'مشارکت گروهی', mapsToFieldValue: 'team_member' },
        { id: 'prt3', label: 'مسئول، سرگروه یا مدیر مجموعه/تشکل هستم', hint: 'راهبر مجموعه', mapsToFieldValue: 'team_lead' },
      ],
      evidencePrompt: 'در صورت فعالیت گروهی، نام مجموعه یا تشکل و تعداد تقریبی اعضا را ذکر کنید.',
      enabled: true,
    },
  ],
};

export const DEFAULT_SMART_DOSSIER_POLICY: SmartDossierPolicyConfig = {
  version: 1,
  updatedAt: '2026-12-24T00:00:00.000Z',
  updatedBy: 'سیستم (سند پرونده هوشمند احراز نقش و مهارت)',
  baseWeights: {
    content: 25,
    medium: 15,
    quality: 30,
    impact: 30,
  },
  roleWeights: {
    'آفرینشگر': { content: 25, medium: 15, quality: 35, impact: 25 },
    'توزیعگر': { content: 15, medium: 25, quality: 25, impact: 35 },
    'فناور': { content: 15, medium: 30, quality: 35, impact: 20 },
    'متفکر رسانه': { content: 30, medium: 20, quality: 30, impact: 20 },
    'مرجع پاسخگو': { content: 35, medium: 15, quality: 30, impact: 20 },
    'تعاملگر': { content: 25, medium: 20, quality: 25, impact: 30 },
    'سفیر': { content: 20, medium: 20, quality: 25, impact: 35 },
    'پیشران': { content: 20, medium: 20, quality: 30, impact: 30 },
  },
  skillWeightOverrides: [],
  weightHistory: [],
  levelThresholds: {
    rejectMax: 40,
    mediumMax: 60,
    goodMax: 80,
    excellentMax: 100,
  },
  aiMatching: {
    minConfidence: 0.72,
    ambiguityMargin: 0.12,
    allowAiNewSkills: false,
    searchWeights: {
      officialTitle: 100,
      userLabel: 90,
      keyword: 80,
      synonym: 70,
      descriptive: 55,
      similar: 40,
      related: 30,
    },
  },
  roleReportTemplates: [
    {
      role: 'آفرینشگر',
      mainReportTitle: 'گزارش تولیدات',
      requiredDocuments: [
        'اصل تولیدات (متن، شعر، پوستر، صوت، فیلم، موشن، سناریو و...)',
        'توضیح هر فایل (عنوان اثر، نوع اثر، تاریخ یا بازه تولید، نقش فرد)',
        'لینک انتشار یک اثر یا لینک مجموعه آثار (در صورت وجود)',
      ],
      verificationNote: 'کیفیت، اصالت و ارتباط تولیدات با مهارت بررسی می‌شود.',
      minDocuments: 1,
    },
    {
      role: 'توزیعگر',
      mainReportTitle: 'گزارش نشر و توزیع',
      requiredDocuments: [
        'لینک محیط یا محیط‌های انتشار (کانال، صفحه، سایت یا پلتفرم)',
        'اسکرین‌شات نمونه محتوا و اسکرین‌شات آمار (بازدید، میانگین بازدید، تعامل)',
        'PDF گزارش نشر و توضیح بازه فعالیت و نقش فرد در انتشار',
      ],
      verificationNote: 'فعلاً اسکرین‌شات آمار مدرک اصلی است؛ امکان اتصال Crawl در نسخه بعدی پیش‌بینی شده است.',
      minDocuments: 1,
      supportsCrawlFuture: true,
    },
    {
      role: 'فناور',
      mainReportTitle: 'گزارش پروژه فنی',
      requiredDocuments: [
        'لینک قابل مشاهده پروژه، محصول یا مخزن کد',
        'اسکرین‌شات محیط کد، محصول، محیط اجرا یا محیط انتشار (یا ویدئوی عملکرد)',
        'فایل یا لینک مستند فنی، فناوری‌های استفاده‌شده، میزان مشارکت و نتیجه پروژه',
      ],
      verificationNote: 'دمو و شواهد نقش واقعی فرد در پروژه فنی بررسی می‌شود.',
      minDocuments: 1,
    },
    {
      role: 'متفکر رسانه',
      mainReportTitle: 'گزارش فکری، تحلیلی یا راهبردی',
      requiredDocuments: [
        'سند مکتوب یا PDF (تحلیل، پژوهش، مقاله، سناریو، نقشه اقدام یا برنامه رسانه‌ای)',
        'لینک نتیجه اجرا، محصول ساخته‌شده یا پروژه‌ای که ایده در آن به کار رفته (در صورت وجود)',
      ],
      verificationNote: 'سند مکتوب یا PDF مدرک اصلی احراز است.',
      minDocuments: 1,
    },
    {
      role: 'مرجع پاسخگو',
      mainReportTitle: 'گزارش پاسخ‌گویی واقعی',
      requiredDocuments: [
        'چند اسکرین‌شات بلند از گفت‌وگوهای واقعی (از ابتدا تا انتهای پرسش و پاسخ)',
        'توضیح محیط پاسخ‌گویی، موضوع پاسخ‌ها و تعداد تقریبی کاربران پاسخ‌داده‌شده',
        'PDF گفت‌وگو (در صورت نیاز) و توضیح نقش فرد',
      ],
      verificationNote: 'سطح علمی/تخصصی، دقت، لحن و توان پاسخ‌گویی در گفت‌وگوی کامل بررسی می‌شود.',
      minDocuments: 1,
    },
    {
      role: 'تعاملگر',
      mainReportTitle: 'گزارش تعامل',
      requiredDocuments: [
        'اسکرین‌شات گفت‌وگوها از تعامل فردی، مدیریت گروه، دایرکت یا ارتباط‌سازی',
        'توضیح کلی فعالیت و انتخاب نوع تعامل مطابق با مهارت',
      ],
      verificationNote: 'نوع و کیفیت تعامل بر اساس مهارت تشخیص‌داده‌شده بررسی می‌شود.',
      minDocuments: 1,
    },
    {
      role: 'سفیر',
      mainReportTitle: 'گزارش شبکه‌سازی و اتصال',
      requiredDocuments: [
        'فهرست ارتباطات مهم، نوع اتصال و افراد یا مجموعه‌های مرتبط',
        'شرح اقدام و نتیجه قابل مشاهده شبکه‌سازی',
      ],
      verificationNote: 'تأیید طرف مقابل الزامی نیست؛ اصل مدرک، شرح فعالیت و نتیجه قابل مشاهده است.',
      minDocuments: 1,
    },
    {
      role: 'پیشران',
      mainReportTitle: 'گزارش مدیریتی',
      requiredDocuments: [
        'توضیح نوع پروژه یا فعالیت، محصول، اعضای تیم و وظایف',
        'گزارش هماهنگی‌ها، جلسات، زمان‌بندی، مشکلات، راه‌حل‌ها و نتیجه نهایی',
      ],
      verificationNote: 'توان راهبری، هماهنگی تیمی و نتیجه اجرای کار بررسی می‌شود.',
      minDocuments: 1,
    },
  ],
  generalEvidenceRules: [
    {
      id: 'rule-format',
      topic: 'فرمت مدرک',
      rule: 'اسکرین‌شات و PDF برای احراز کافی هستند؛ لینک و فایل اصلی در صورت وجود اضافه می‌شود.',
    },
    {
      id: 'rule-privacy',
      topic: 'حریم خصوصی',
      rule: 'اطلاعات خصوصی مخاطبان، شماره تلفن و نام‌های حساس باید قبل از ارسال پوشانده شود.',
    },
    {
      id: 'rule-contribution',
      topic: 'توضیح نقش و مشارکت',
      rule: 'کاربر باید نقش و میزان مشارکت خود را برای هر مدرک به‌روشنی توضیح دهد.',
    },
    {
      id: 'rule-shared',
      topic: 'گزارش مشترک چند مهارت',
      rule: 'برای چند مهارت مرتبط یک گزارش مشترک مجاز است، به شرط اینکه پیوست هر مهارت قابل تشخیص باشد.',
    },
    {
      id: 'rule-prior',
      topic: 'احراز قبلی و تمدید',
      rule: 'فرد احرازشده برای گزارش‌های دوره‌ای و تمدید از احراز اولیه مجدد عبور نمی‌کند، مگر مهارت جدید ثبت شود.',
    },
    {
      id: 'rule-missing',
      topic: 'مدرک ناقص',
      rule: 'در صورت نقص مدرک، کارشناس و سامانه باید دقیقاً اعلام کنند چه مدرکی کم است.',
    },
  ],
  privacyNoticeText:
    'توجه: پیش از بارگذاری اسکرین‌شات یا فایل، نام‌های حساس، شماره تماس و اطلاعات خصوصی مخاطبان را بپوشانید.',
  allowSharedMultiSkillReport: true,
  skipInitialVerificationOnRenewal: true,
  clarificationPlaybook: DEFAULT_SMART_CLARIFICATION_PLAYBOOK,
};

export function resolveCertaintyQuestionRule(
  policy: SmartDossierPolicyConfig,
  context: {
    role?: string;
    domain?: string;
    skill?: string;
    scopeType?: CertaintyRuleScopeType;
    targetName?: string;
  }
): CertaintyQuestionRule | null {
  const playbook = policy.clarificationPlaybook || DEFAULT_SMART_CLARIFICATION_PLAYBOOK;
  const enabledRules = (playbook.rules || []).filter((r) => r.enabled);
  if (enabledRules.length === 0) return null;

  const norm = (v?: string) => normalizePersianSearchText(v || '');
  if (context.scopeType) {
    const targetNorm = norm(context.targetName);
    if (targetNorm) {
      const exact = enabledRules.find(
        (r) => r.scopeType === context.scopeType && norm(r.targetName) === targetNorm
      );
      if (exact) return exact;
    }
    const firstOfScope = enabledRules.find((r) => r.scopeType === context.scopeType);
    if (firstOfScope) return firstOfScope;
  }

  const skillNorm = norm(context.skill);
  const domainNorm = norm(context.domain);
  const roleNorm = norm(normalizeRoleNameCanonical(context.role || ''));

  if (skillNorm) {
    const bySkill = enabledRules.find(
      (r) => r.scopeType === 'skill' && norm(r.targetName) === skillNorm
    );
    if (bySkill) return bySkill;
  }
  if (domainNorm) {
    const byDomain = enabledRules.find(
      (r) => r.scopeType === 'domain' && norm(r.targetName) === domainNorm
    );
    if (byDomain) return byDomain;
  }
  if (roleNorm) {
    const byRole = enabledRules.find(
      (r) => r.scopeType === 'role' && norm(normalizeRoleNameCanonical(r.targetName)) === roleNorm
    );
    if (byRole) return byRole;
  }
  return null;
}

export function normalizeRoleNameCanonical(role: string): string {
  const cleaned = String(role || '').trim();
  if (cleaned === 'مرجع پاسخ') return 'مرجع پاسخگو';
  return cleaned;
}

const ENGLISH_ENUM_TO_PERSIAN: Record<string, string> = {
  art_production: 'تولید اثر هنری',
  media_content: 'تولید محتوای رسانه‌ای',
  social_media_mgmt: 'مدیریت شبکه اجتماعی و کانال',
  religious_propagation: 'تبلیغ و معارف دینی',
  teaching_training: 'آموزش و تربیت',
  religious_research: 'پژوهش دینی و فرهنگی',
  film_documentary: 'فیلم و مستند',
  graphic_design: 'طراحی گرافیک',
  programming_tech: 'فناوری و برنامه‌نویسی',
  cultural_mgmt: 'مدیریت فرهنگی',
  social_organizational: 'فعالیت اجتماعی و تشکلی',
  executive_support: 'پشتیبانی اجرایی',
  group_activity: 'فعالیت گروهی و هیئتی',
  other_activity: 'سایر فعالیت‌های فرهنگی',
  audio_content: 'محتوای صوتی',
  video_content: 'محتوای ویدئویی',
  text_content: 'محتوای متنی',
  visual_content: 'محتوای تصویری و گرافیکی',
  religious_content: 'محتوای دینی و آیینی',
  educational_content: 'محتوای آموزشی',
  news_content: 'محتوای خبری و تحلیلی',
  podcast: 'پادکست',
  short_video: 'ویدئوی کوتاه و کلیپ',
  poster: 'پوستر و گرافیک',
  channel: 'کانال و صفحه رسانه‌ای',
  website: 'وب‌سایت',
  general_public: 'عموم مردم',
  children_teens: 'کودکان و نوجوانان',
  youth: 'جوانان و دانشجویان',
  family: 'خانواده',
  seminary_scholars: 'طلاب و پژوهشگران حوزوی',
  cultural_media_activists: 'کنشگران فرهنگی و رسانه‌ای',
  managers_officials: 'مدیران و مسئولان',
  other_groups: 'سایر مخاطبان',
  iran: 'سراسر ایران',
  national: 'سراسر کشور',
  international: 'بین‌المللی',
  local: 'محلی و استانی',
  regional: 'منطقه‌ای',
  global: 'بین‌المللی',
};

export function humanizePersianDisplayToken(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  // Strip raw catalog skill IDs like SK-096
  if (/^SK-\d+$/i.test(trimmed)) return '';
  const lower = trimmed.toLowerCase();
  if (ENGLISH_ENUM_TO_PERSIAN[lower]) {
    return ENGLISH_ENUM_TO_PERSIAN[lower];
  }
  // If string is purely snake_case/ASCII enum code without Persian letters, drop it
  if (/^[a-z0-9_/-]+$/i.test(trimmed) && !/[آ-ی]/.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function normalizePersianSearchText(value: string): string {
  return String(value || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/ۀ/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/\u200c/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function stemPersianWord(word: string): string {
  const w = normalizePersianSearchText(word);
  if (w.length <= 3) return w;
  if (w.endsWith('های') && w.length >= 6) return w.slice(0, -3);
  if (w.endsWith('ها') && w.length >= 5) return w.slice(0, -2);
  if (w.endsWith('گری') && w.length >= 6) return w.slice(0, -3);
  if (w.endsWith('گی') && w.length >= 5) return `${w.slice(0, -2)}ه`;
  if (w.endsWith('ی') && w.length >= 4) return w.slice(0, -1);
  return w;
}

function wordsMatchPersian(queryWord: string, targetWord: string): boolean {
  if (queryWord === targetWord) return true;
  if (queryWord.length < 3 || targetWord.length < 3) return false;
  const qStem = stemPersianWord(queryWord);
  const tStem = stemPersianWord(targetWord);
  return qStem.length >= 3 && (qStem === tStem || qStem === targetWord || queryWord === tStem);
}

export function validateWeightsSum100(weights: WeightedCriteriaWeights): boolean {
  const sum =
    Number(weights.content || 0) +
    Number(weights.medium || 0) +
    Number(weights.quality || 0) +
    Number(weights.impact || 0);
  return Math.abs(sum - 100) < 0.01;
}

export function resolveEffectiveWeights(
  policy: SmartDossierPolicyConfig,
  role: string,
  skillId?: string
): { weights: WeightedCriteriaWeights; source: 'skill_override' | 'role' | 'base' } {
  const canonicalRole = normalizeRoleNameCanonical(role);
  if (skillId) {
    const override = (policy.skillWeightOverrides || []).find(
      (item) => item.skillId === skillId
    );
    if (override && validateWeightsSum100(override.weights)) {
      return { weights: override.weights, source: 'skill_override' };
    }
  }
  const roleWeight = policy.roleWeights?.[canonicalRole];
  if (roleWeight && validateWeightsSum100(roleWeight)) {
    return { weights: roleWeight, source: 'role' };
  }
  return { weights: policy.baseWeights, source: 'base' };
}

export function getRoleReportTemplate(
  policy: SmartDossierPolicyConfig,
  role: string
): RoleReportTemplate {
  const canonical = normalizeRoleNameCanonical(role);
  const found = (policy.roleReportTemplates || []).find(
    (item) => normalizeRoleNameCanonical(item.role) === canonical
  );
  if (found) return found;
  return (
    policy.roleReportTemplates[0] || DEFAULT_SMART_DOSSIER_POLICY.roleReportTemplates[0]
  );
}

export function calculateWeightedDossierScore(
  scores: SmartWeightedIndicatorScores,
  weights: WeightedCriteriaWeights,
  thresholds: SmartDossierLevelThresholds = DEFAULT_SMART_DOSSIER_POLICY.levelThresholds,
  weightSource: 'skill_override' | 'role' | 'base' = 'role'
): SmartDossierEvaluationResult {
  const clamp = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));
  const c = clamp(scores.content);
  const m = clamp(scores.medium);
  const q = clamp(scores.quality);
  const i = clamp(scores.impact);

  const raw =
    (c * weights.content +
      m * weights.medium +
      q * weights.quality +
      i * weights.impact) /
    100;
  const finalScore = Math.round(raw * 100) / 100;

  let levelLabel: SmartDossierEvaluationResult['levelLabel'] = 'احراز نشد';
  let grade: 'A' | 'B' | 'C' | 'D' = 'D';
  let gradeLabel = 'سطح د (احراز نشد)';

  if (finalScore > thresholds.goodMax) {
    levelLabel = 'عالی';
    grade = 'A';
    gradeLabel = 'سطح الف (عالی)';
  } else if (finalScore > thresholds.mediumMax) {
    levelLabel = 'خوب';
    grade = 'B';
    gradeLabel = 'سطح ب (خوب)';
  } else if (finalScore > thresholds.rejectMax) {
    levelLabel = 'متوسط';
    grade = 'C';
    gradeLabel = 'سطح ج (متوسط)';
  }

  return {
    finalScore,
    levelLabel,
    grade,
    gradeLabel,
    weightsUsed: weights,
    weightSource,
  };
}

export interface SmartSkillSearchHit {
  entry: SmartSkillCatalogEntry;
  rawScore: number;
  confidence: number;
  matchedEvidence: string[];
}

function splitFieldTokens(field: string): string[] {
  return String(field || '')
    .split(/[؛;،,\n|/]+/)
    .map((item) => normalizePersianSearchText(item))
    .filter((item) => item.length >= 2);
}

/**
 * Deterministic weighted search engine over the 301-skill catalog
 * following Sheet 8 weights: official=100, userLabel=90, keyword=80,
 * synonym=70, descriptive=55, similar=40, related=30.
 */
export function searchSmartSkillCatalog(
  query: string,
  entries: SmartSkillCatalogEntry[],
  policy: SmartDossierPolicyConfig = DEFAULT_SMART_DOSSIER_POLICY,
  limit = 5
): SmartSkillSearchHit[] {
  const normalizedQuery = normalizePersianSearchText(query);
  if (!normalizedQuery || entries.length === 0) return [];

  const queryWords = Array.from(
    new Set(normalizedQuery.split(' ').filter((w) => w.length >= 2))
  );
  const w = policy.aiMatching.searchWeights;

  const hits: SmartSkillSearchHit[] = [];

  for (const entry of entries) {
    let score = 0;
    const evidence = new Set<string>();

    const officialNorm = normalizePersianSearchText(entry.officialTitle);
    const labelNorm = normalizePersianSearchText(entry.userLabel);
    const specialtyNorm = normalizePersianSearchText(entry.specialty);
    const domainNorm = normalizePersianSearchText(entry.domain);

    // 1. Official title & user label exact/substring match
    if (officialNorm && normalizedQuery.includes(officialNorm)) {
      score += w.officialTitle;
      evidence.add(entry.officialTitle);
    }
    if (labelNorm && labelNorm !== officialNorm && normalizedQuery.includes(labelNorm)) {
      score += w.userLabel;
      evidence.add(entry.userLabel);
    }

    // 2. Keywords
    const keywords = splitFieldTokens(entry.searchKeywords);
    for (const kw of keywords) {
      if (normalizedQuery.includes(kw)) {
        score += w.keyword * 0.45;
        evidence.add(kw);
      } else {
        const kwWords = kw.split(' ').filter((x) => x.length >= 2);
        const overlap = kwWords.filter((kwWord) =>
          queryWords.some((qw) => wordsMatchPersian(qw, kwWord))
        );
        if (overlap.length > 0 && overlap.length === kwWords.length) {
          score += w.keyword * 0.35;
          evidence.add(kw);
        }
      }
    }

    // 3. Synonyms, colloquial names, common typos
    const synTokens = [
      ...splitFieldTokens(entry.synonyms),
      ...splitFieldTokens(entry.colloquialNames),
      ...splitFieldTokens(entry.commonTypos),
    ];
    for (const tok of synTokens) {
      if (normalizedQuery.includes(tok)) {
        score += w.synonym * 0.7;
        evidence.add(tok);
      }
    }

    // 4. Descriptive phrases & user phrases
    const descTokens = [
      ...splitFieldTokens(entry.descriptivePhrases),
      ...splitFieldTokens(entry.userPhrases),
    ];
    for (const tok of descTokens) {
      if (normalizedQuery.includes(tok)) {
        score += w.descriptive * 0.5;
        evidence.add(tok);
      }
    }

    // 5. Specialty & domain & similar phrases
    if (specialtyNorm && normalizedQuery.includes(specialtyNorm)) {
      score += w.similar;
      evidence.add(entry.specialty);
    }
    if (domainNorm && normalizedQuery.includes(domainNorm)) {
      score += w.related;
      evidence.add(entry.domain);
    }

    // 6. Word-level partial bonus for specialty/tendency/officialTitle (with Persian stemming)
    const coreWords = Array.from(
      new Set(
        `${officialNorm} ${labelNorm} ${specialtyNorm}`
          .split(' ')
          .filter((x) => x.length >= 2 && x !== 'در' && x !== 'با' && x !== 'از' && x !== 'به')
      )
    );
    let coreWordMatches = 0;
    for (const cw of coreWords) {
      if (queryWords.some((qw) => wordsMatchPersian(qw, cw))) {
        coreWordMatches += 1;
        evidence.add(cw);
      }
    }
    if (coreWordMatches > 0) {
      score += coreWordMatches * 22;
    }

    if (score > 0) {
      const priorityFactor = Math.max(0.5, Math.min(1.5, (entry.searchPriority || 100) / 100));
      const weightedScore = score * priorityFactor;
      hits.push({
        entry,
        rawScore: weightedScore,
        confidence: 0,
        matchedEvidence: Array.from(evidence).slice(0, 6),
      });
    }
  }

  if (hits.length === 0) return [];

  hits.sort((a, b) => b.rawScore - a.rawScore);
  const topHits = hits.slice(0, Math.max(1, limit));
  const maxRaw = topHits[0].rawScore;

  // Normalize confidence into [0.35, 0.96] based on absolute strength and separation
  return topHits.map((hit) => {
    const absStrength = Math.min(1, hit.rawScore / 180);
    const relativeRatio = maxRaw > 0 ? hit.rawScore / maxRaw : 0;
    const conf = Math.max(
      0.35,
      Math.min(0.96, Number((0.35 + absStrength * 0.45 + relativeRatio * 0.16).toFixed(2)))
    );
    return {
      ...hit,
      confidence: conf,
    };
  });
}

/**
 * Produces the exact 11-field JSON output from Sheet 7 (قالب خروجی هوش مصنوعی)
 */
export function buildAiSmartSkillOutput(
  query: string,
  entries: SmartSkillCatalogEntry[],
  policy: SmartDossierPolicyConfig = DEFAULT_SMART_DOSSIER_POLICY
): AiSmartSkillOutput | null {
  const hits = searchSmartSkillCatalog(query, entries, policy, 5);
  if (hits.length === 0) return null;

  const top = hits[0];
  const second = hits[1];
  const isLowConfidence = top.confidence < policy.aiMatching.minConfidence;
  const isAmbiguous =
    second !== undefined &&
    top.confidence - second.confidence < policy.aiMatching.ambiguityMargin;

  const template = getRoleReportTemplate(policy, top.entry.role);
  const requiredReport = [
    ...template.requiredDocuments,
    ...(top.entry.requiredPortfolio ? [`نمونه‌کار پیشنهادی: ${top.entry.requiredPortfolio}`] : []),
  ];

  let followUpQuestion: string | null = null;
  if (isLowConfidence || isAmbiguous) {
    if (second && isAmbiguous) {
      followUpQuestion = `فعالیت شما به «${top.entry.userLabel} (${top.entry.role})» و «${second.entry.userLabel} (${second.entry.role})» نزدیک است. ${top.entry.followUpQuestion || 'لطفاً دقیق‌تر مشخص کنید خروجی اصلی شما کدام است؟'}`;
    } else {
      followUpQuestion =
        top.entry.followUpQuestion ||
        `آیا منظور شما مهارت «${top.entry.userLabel}» در نقش «${top.entry.role}» است؟`;
    }
  }

  const alternatives: AiSmartSkillAlternative[] = hits.slice(1, 4).map((h) => ({
    skillId: h.entry.id,
    role: h.entry.role,
    domain: h.entry.domain,
    specialty: h.entry.specialty,
    tendency: h.entry.tendency,
    label: h.entry.userLabel,
    confidence: h.confidence,
  }));

  return {
    skillId: top.entry.id,
    role: normalizeRoleNameCanonical(top.entry.role),
    domain: top.entry.domain,
    specialty: top.entry.specialty,
    tendency: top.entry.tendency,
    label: top.entry.userLabel || top.entry.officialTitle,
    confidence: top.confidence,
    evidence: top.matchedEvidence,
    required_report: requiredReport,
    follow_up_question: followUpQuestion,
    user_confirmation: 'در انتظار تأیید کاربر',
    review_status: 'ارسال پس از تأیید کاربر',
    alternatives,
  };
}
