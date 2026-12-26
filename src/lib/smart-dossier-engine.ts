import type {
  AiSmartSkillAlternative,
  AiSmartSkillOutput,
  RoleReportTemplate,
  SmartDossierEvaluationResult,
  SmartDossierLevelThresholds,
  SmartDossierPolicyConfig,
  SmartSkillCatalogEntry,
  SmartWeightedIndicatorScores,
  WeightedCriteriaWeights,
} from '../types/smart-dossier';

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
};

export function normalizeRoleNameCanonical(role: string): string {
  const cleaned = String(role || '').trim();
  if (cleaned === 'مرجع پاسخ') return 'مرجع پاسخگو';
  return cleaned;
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
