import {
  DistributorEnvType,
  DistributorEvalConfig,
  DistributorEvaluationComputation,
  DistributorEvaluationInput,
  EvaluationPolicyConfig,
  MonthlyHourAllocation,
  StatScoreTier,
} from '../types/evaluation-policy';

export const DEFAULT_EVALUATION_POLICY_CONFIG: EvaluationPolicyConfig = {
  version: 1,
  updatedAt: '2026-08-01T00:00:00.000Z',
  updatedBy: 'سند مصوب سطح‌بندی و اتصال به امین ۱۴۰۵',
  gradeThresholds: {
    rejectMax: 40,
    cMin: 41,
    cMax: 60,
    bMin: 61,
    bMax: 80,
    aMin: 81,
    aMax: 100,
  },
  // ماده ۱۰ ـ جدول رده‌های زمانی (ساعت استاندارد)
  timeTiers: [
    { tier: 1, gradeA: 9, gradeB: 5, gradeC: 3 },
    { tier: 2, gradeA: 18, gradeB: 11, gradeC: 6 },
    { tier: 3, gradeA: 36, gradeB: 22, gradeC: 12 },
    { tier: 4, gradeA: 72, gradeB: 43, gradeC: 24 },
    { tier: 5, gradeA: 141, gradeB: 85, gradeC: 47 },
    { tier: 6, gradeA: 279, gradeB: 167, gradeC: 93 },
    { tier: 7, gradeA: 558, gradeB: 335, gradeC: 186 },
    { tier: 8, gradeA: 1107, gradeB: 664, gradeC: 369 },
    { tier: 9, gradeA: 2202, gradeB: 1321, gradeC: 734 },
    { tier: 10, gradeA: 4380, gradeB: 2628, gradeC: 1460 },
  ],
  monthlyMinHours: 60,
  monthlyCapHours: 180,
  enableCarryOver: true,
  rollingMonthsWindow: 3,
  generalUserHoursPerActivity: 1,
  // ماده ۱۵ ـ مدت اعتبار جاری هر نقش (به روز)
  roleValidityDays: {
    تولیدگر: 180,
    آفرینشگر: 180,
    توزیع‌گر: 90,
    توزیعگر: 90,
    فناور: 180,
    تعامل‌گر: 120,
    تعاملگر: 120,
    'متفکر رسانه': 180,
    پیشران: 180,
    سفیر: 120,
    'مرجع پاسخ': 180,
    'کاربر پویا': 90,
  },
  // نگاشت پیش‌فرض گرایش/مهارت به رده زمانی (۱ تا ۱۰) — قابل ویرایش توسط سوپرادمین
  skillTimeTierMap: {
    'طراحی عکس‌نوشته': 2,
    'طراحی گرافیک و پوستر': 3,
    'تولید محتوای متنی و کپشن‌نویسی': 2,
    'تولید و تدوین کلیپ تصویری': 4,
    'موشن‌گرافی': 5,
    'تولید انیمیشن دوبعدی و سه‌بعدی': 7,
    'تولید و مستندسازی تلویزیونی': 8,
    'مدیریت کانال و انتشار': 3,
    'شبکه‌سازی رسانه‌ای': 4,
    'راهبری تیم رسانه‌ای': 5,
    'مدیریت استارتاپ فرهنگی و اقتصادی': 6,
    'توسعه ابزار دیجیتال': 6,
  },
};

export const DEFAULT_DISTRIBUTOR_EVAL_CONFIG: DistributorEvalConfig = {
  version: 1,
  updatedAt: '2026-08-01T00:00:00.000Z',
  updatedBy: 'سند نهایی ارزیابی توزیع‌گران',
  categories: [
    { id: 'vital', label: 'حیاتی (ضروری برای موفقیت)', weightPercent: 30 },
    { id: 'very_important', label: 'خیلی مهم', weightPercent: 25 },
    { id: 'important', label: 'مهم', weightPercent: 20 },
    { id: 'medium', label: 'متوسط', weightPercent: 15 },
    { id: 'low', label: 'کم‌اهمیت یا متغیر', weightPercent: 10 },
  ],
  parameters: [
    // حیاتی (۳۰٪)
    {
      key: 'regular_activity',
      label: 'فعالیت منظم و مستمر',
      categoryId: 'vital',
      min: 0,
      max: 10,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'template_uniform',
      label: 'قالب / یونیفرم',
      categoryId: 'vital',
      min: -10,
      max: 10,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'content_quality',
      label: 'کیفیت محتوا',
      categoryId: 'vital',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'content_appeal',
      label: 'جذابیت محتوا',
      categoryId: 'vital',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },

    // خیلی مهم (۲۵٪)
    {
      key: 'comment_reply',
      label: 'پاسخ کامنت',
      categoryId: 'very_important',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: false, social: true, software: false },
    },
    {
      key: 'direct_reply',
      label: 'پاسخ دایرکت',
      categoryId: 'very_important',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'retweet_forward',
      label: 'میزان ریتوییت / فوروارد',
      categoryId: 'very_important',
      min: 0,
      max: 7,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: false, messenger: true, social: true, software: false },
      labelByEnvType: { messenger: 'میزان فوروارد', social: 'میزان ریتوییت' },
    },
    {
      key: 'live',
      label: 'لایو',
      categoryId: 'very_important',
      min: 0,
      max: 6,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'chat_room',
      label: 'اتاق گفتگو',
      categoryId: 'very_important',
      min: 0,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },

    // مهم (۲۰٪)
    {
      key: 'member_count',
      label: 'تعداد عضو',
      categoryId: 'important',
      min: 0,
      max: 100,
      isStatistical: true,
      isStrengthWeaknessEligible: false,
      enabledByEnvType: { website: false, messenger: true, social: true, software: true },
    },
    {
      key: 'avg_views',
      label: 'میانگین مشاهده',
      categoryId: 'important',
      min: 0,
      max: 100,
      isStatistical: true,
      isStrengthWeaknessEligible: false,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'avg_likes',
      label: 'میانگین لایک',
      categoryId: 'important',
      min: 0,
      max: 100,
      isStatistical: true,
      isStrengthWeaknessEligible: false,
      enabledByEnvType: { website: false, messenger: false, social: true, software: false },
    },
    {
      key: 'avg_comments',
      label: 'میانگین کامنت',
      categoryId: 'important',
      min: 0,
      max: 100,
      isStatistical: true,
      isStrengthWeaknessEligible: false,
      enabledByEnvType: { website: true, messenger: false, social: true, software: false },
    },
    {
      key: 'story',
      label: 'استوری',
      categoryId: 'important',
      min: -5,
      max: 10,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: false, messenger: true, social: true, software: false },
    },
    {
      key: 'highlight_pin',
      label: 'هایلایت / پین',
      categoryId: 'important',
      min: 0,
      max: 3,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'original_content',
      label: 'تولیدی بودن محتوا',
      categoryId: 'important',
      min: 0,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'timeliness',
      label: 'تناسب با اقتضائات روز',
      categoryId: 'important',
      min: 0,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'teamwork',
      label: 'کار تیمی',
      categoryId: 'important',
      min: 0,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },

    // متوسط (۱۵٪)
    {
      key: 'avatar_design',
      label: 'آواتار / نشان',
      categoryId: 'medium',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'bio_intro',
      label: 'بایو / معرفی — درباره ما',
      categoryId: 'medium',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'hashtags_categories',
      label: 'هشتگ و دسته‌بندی',
      categoryId: 'medium',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'seo_optimization',
      label: 'سئو و بهینه‌سازی',
      categoryId: 'medium',
      min: -3,
      max: 3,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: false },
    },
    {
      key: 'paragraphing',
      label: 'پاراگراف‌بندی',
      categoryId: 'medium',
      min: -3,
      max: 3,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'load_speed',
      label: 'سرعت لود',
      categoryId: 'medium',
      min: -3,
      max: 3,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: false, social: false, software: true },
    },

    // کم‌اهمیت یا متغیر (۱۰٪)
    {
      key: 'advertising',
      label: 'تبلیغات',
      categoryId: 'low',
      min: -5,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'copyright',
      label: 'مراعات حق نشر',
      categoryId: 'low',
      min: -2,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
    {
      key: 'backup_env',
      label: 'محیط پشتیبان',
      categoryId: 'low',
      min: 0,
      max: 5,
      isStrengthWeaknessEligible: true,
      enabledByEnvType: { website: true, messenger: true, social: true, software: true },
    },
  ],
  memberTiers: [
    { min: 50000, max: null, score: 100, label: 'عالی' },
    { min: 25000, max: 49999, score: 80, label: 'خوب' },
    { min: 1000, max: 24999, score: 60, label: 'متوسط' },
    { min: 200, max: 999, score: 40, label: 'ضعیف' },
    { min: 0, max: 199, score: 0, label: 'عدم تأیید' },
  ],
  viewTiers: [
    { min: 20001, max: null, score: 100, label: 'عالی' },
    { min: 15000, max: 20000, score: 70, label: 'خیلی خوب' },
    { min: 10000, max: 14999, score: 40, label: 'خوب' },
    { min: 1000, max: 9999, score: 30, label: 'متوسط بالا' },
    { min: 400, max: 999, score: 20, label: 'متوسط پایین' },
    { min: 20, max: 399, score: 10, label: 'ضعیف' },
    { min: 0, max: 19, score: 0, label: 'عدم تأیید' },
  ],
  platformMultipliers: [
    {
      id: 'low',
      label: 'پلتفرم کم‌مخاطب (+۲۰٪)',
      bonusPercent: 20,
      items: ['بله', 'سروش', 'گپ', 'آی‌گپ', 'ویراستی', 'ویسگون', 'پینترست', 'لینکدین', 'ساندکلود', 'تیک‌تاک'],
    },
    {
      id: 'medium',
      label: 'پلتفرم مخاطب میانه (+۱۵٪)',
      bonusPercent: 15,
      items: ['واتساپ', 'روبیکا', 'فیسبوک', 'کلاب‌هاوس', 'سایت و وبلاگ'],
    },
    {
      id: 'high',
      label: 'پلتفرم پرمخاطب (۰٪)',
      bonusPercent: 0,
      items: ['ایتا', 'تلگرام', 'توییتر', 'اینستاگرام', 'سایر'],
    },
  ],
  topicMultipliers: [
    {
      id: 'low',
      label: 'موضوعات کم‌مخاطب (+۲۰٪)',
      bonusPercent: 20,
      items: [
        'تمدن اسلامی و نظام سیاسی',
        'عرفان‌های کاذب',
        'علوم قرآن و حدیث',
        'فلسفه و کلام',
        'فرق انحرافی',
        'نقد مسیحیت',
        'نقد وهابیت',
        'زرتشت و باستان‌گرایی',
      ],
    },
    {
      id: 'medium',
      label: 'موضوعات مخاطب میانه (+۱۵٪)',
      bonusPercent: 15,
      items: ['اخلاق و تربیت', 'احکام شرعی', 'سواد رسانه‌ای و فضای مجازی', 'سایر'],
    },
    {
      id: 'high',
      label: 'موضوعات پرمخاطب (۰٪)',
      bonusPercent: 0,
      items: ['مشاوره و سبک زندگی', 'مناسبت‌ها و مسائل روز'],
    },
  ],
  maxFinalScore: 100,
  evaluationCycleMonths: 3,
  aminMaxDaysPerActivity: 90,
  aminDaysPerReportByGrade: {
    A: 5,
    B: 3,
    C: 1,
  },
  levelThresholds: {
    weakMax: 40,
    mediumMax: 60,
    goodMax: 80,
    excellentMax: 100,
  },
};

/* ============================================================================
   ENGINE 1: AMIN 1405 SKILL GRADING, TIME TIERS, CARRY-OVER & ROLLING AVERAGE
   ============================================================================ */

export function computeSkillGradeFromPolicy(
  score: number,
  policy: EvaluationPolicyConfig = DEFAULT_EVALUATION_POLICY_CONFIG
): 'A' | 'B' | 'C' | 'D' {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  if (s <= policy.gradeThresholds.rejectMax) return 'D';
  if (s >= policy.gradeThresholds.aMin) return 'A';
  if (s >= policy.gradeThresholds.bMin) return 'B';
  return 'C';
}

export function computeStandardHours(
  tier: number,
  grade: 'A' | 'B' | 'C' | 'D',
  policy: EvaluationPolicyConfig = DEFAULT_EVALUATION_POLICY_CONFIG
): number {
  if (grade === 'D') return 0;
  const clampedTier = Math.max(1, Math.min(10, Math.round(tier)));
  const row =
    policy.timeTiers.find((r) => r.tier === clampedTier) ||
    DEFAULT_EVALUATION_POLICY_CONFIG.timeTiers[clampedTier - 1];
  if (!row) return 0;
  if (grade === 'A') return row.gradeA;
  if (grade === 'B') return row.gradeB;
  return row.gradeC;
}

export function allocateMonthlyStandardHours(
  totalStandardHours: number,
  policy: EvaluationPolicyConfig = DEFAULT_EVALUATION_POLICY_CONFIG
): MonthlyHourAllocation[] {
  const safeTotal = Math.max(0, Math.round(totalStandardHours));
  if (safeTotal === 0) return [];
  const cap = Math.max(1, policy.monthlyCapHours || 180);
  const minH = Math.max(0, policy.monthlyMinHours || 60);

  if (!policy.enableCarryOver) {
    const capped = Math.min(cap, safeTotal);
    return [
      {
        monthIndex: 1,
        monthLabel: 'ماه ۱',
        allocatedHours: capped,
        meetsMinimum: capped >= minH,
      },
    ];
  }

  const allocations: MonthlyHourAllocation[] = [];
  let remaining = safeTotal;
  let idx = 1;
  while (remaining > 0 && idx <= 60) {
    const chunk = Math.min(cap, remaining);
    allocations.push({
      monthIndex: idx,
      monthLabel: `ماه ${idx}`,
      allocatedHours: chunk,
      meetsMinimum: chunk >= minH,
    });
    remaining -= chunk;
    idx += 1;
  }
  return allocations;
}

/**
 * ماده ۸ و ۱۴: میانگین متحرک ۳ ماه دارای فعالیت اخیر
 * ماه‌های فاقد فعالیت از مخرج میانگین حذف می‌شوند.
 */
export function computeRollingAverage(
  monthlyRecords: Array<{ monthKey: string; scores: number[] }>,
  windowSize = 3
): { averageScore: number | null; activeMonthsUsed: number } {
  const activeMonths = monthlyRecords
    .filter((m) => Array.isArray(m.scores) && m.scores.length > 0)
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    .slice(0, Math.max(1, windowSize));

  if (activeMonths.length === 0) {
    return { averageScore: null, activeMonthsUsed: 0 };
  }

  const monthAvgs = activeMonths.map(
    (m) => m.scores.reduce((s, n) => s + n, 0) / m.scores.length
  );
  const avg = monthAvgs.reduce((s, n) => s + n, 0) / monthAvgs.length;
  return {
    averageScore: Math.round(avg * 10) / 10,
    activeMonthsUsed: activeMonths.length,
  };
}

/* ============================================================================
   ENGINE 2: DISTRIBUTOR ENVIRONMENT EVALUATION (PDF DOC)
   ============================================================================ */

export function lookupStatTierScore(value: number, tiers: StatScoreTier[]): number {
  const n = Math.max(0, Number(value) || 0);
  for (const t of tiers) {
    const meetsMin = n >= t.min;
    const meetsMax = t.max === null || n <= t.max;
    if (meetsMin && meetsMax) return t.score;
  }
  return 0;
}

export function inferDistributorEnvType(platform: string): DistributorEnvType {
  const p = (platform || '').toLowerCase();
  if (['eitaa', 'bale', 'rubika', 'soroush', 'telegram'].includes(p)) return 'messenger';
  if (['instagram', 'x_twitter', 'linkedin', 'aparat', 'youtube'].includes(p)) return 'social';
  if (p === 'software' || p === 'app') return 'software';
  return 'website';
}

export function computeDistributorEnvironmentScore(
  input: DistributorEvaluationInput,
  config: DistributorEvalConfig = DEFAULT_DISTRIBUTOR_EVAL_CONFIG
): DistributorEvaluationComputation {
  const envType = input.environmentType;
  const members = Math.max(0, Number(input.memberCount) || 0);
  const avgViews = Math.max(0, Number(input.avgViews) || 0);
  const avgLikes = Math.max(0, Number(input.avgLikes) || 0);
  const avgComments = Math.max(0, Number(input.avgComments) || 0);

  const memberTierScore = lookupStatTierScore(members, config.memberTiers);
  const viewTierScore = lookupStatTierScore(avgViews, config.viewTiers);
  const likePercent = members > 0 ? Math.min(100, (avgLikes * 100) / members) : 0;
  const commentPercent = members > 0 ? Math.min(100, (avgComments * 100) / members) : 0;
  const viewPercent = members > 0 ? Math.min(100, (avgViews * 100) / members) : Math.min(100, avgViews);
  const avgImpactPercent = (commentPercent + likePercent + viewPercent) / 3;
  const qualitativeAudience = Math.round((avgImpactPercent * members) / 100);

  const statValues: Record<string, number> = {
    member_count: memberTierScore,
    avg_views: viewTierScore,
    avg_likes: likePercent,
    avg_comments: commentPercent,
  };

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const categoryBreakdown: DistributorEvaluationComputation['categoryBreakdown'] = [];
  let rawWeightedScore = 0;

  for (const cat of config.categories) {
    const activeParams = config.parameters.filter(
      (p) => p.categoryId === cat.id && Boolean(p.enabledByEnvType[envType])
    );
    if (activeParams.length === 0) {
      categoryBreakdown.push({
        categoryId: cat.id,
        label: cat.label,
        weightPercent: cat.weightPercent,
        earnedPercent: 0,
        activeParamsCount: 0,
      });
      continue;
    }

    // Dynamic redistribution of category weight across active (non-removed) fields (PDF p. 5)
    let ratioSum = 0;
    for (const param of activeParams) {
      let val: number;
      if (param.isStatistical) {
        val = statValues[param.key] ?? 0;
      } else {
        const rawInput = Number(input.parameterScores?.[param.key] ?? 0);
        val = Math.max(param.min, Math.min(param.max, rawInput));
        // PDF p. 9: fields > 0 are strengths, fields < 0 are weaknesses (excluding statistical fields)
        if (param.isStrengthWeaknessEligible) {
          const displayLabel = param.labelByEnvType?.[envType] || param.label;
          if (val > 0) strengths.push(displayLabel);
          else if (val < 0) weaknesses.push(displayLabel);
        }
      }

      // Normalize value to 0..1 relative to [min, max] (or 0..max for positive-only ranges)
      const normalized =
        param.max > 0
          ? param.min < 0
            ? Math.max(0, Math.min(1, (val - param.min) / (param.max - param.min)))
            : Math.max(0, Math.min(1, val / param.max))
          : 0;
      ratioSum += normalized;
    }

    const categoryRatio = ratioSum / activeParams.length;
    const earnedPercent = categoryRatio * cat.weightPercent;
    rawWeightedScore += earnedPercent;

    categoryBreakdown.push({
      categoryId: cat.id,
      label: cat.label,
      weightPercent: cat.weightPercent,
      earnedPercent: Math.round(earnedPercent * 10) / 10,
      activeParamsCount: activeParams.length,
    });
  }

  rawWeightedScore = Math.round(rawWeightedScore * 10) / 10;

  const platformGroup = config.platformMultipliers.find((m) => m.id === input.platformGroupId);
  const topicGroup = config.topicMultipliers.find((m) => m.id === input.topicGroupId);
  // PDF p. 5: platform multipliers apply to social & messenger; topic multipliers apply to all
  const platformBonusPercent =
    envType === 'messenger' || envType === 'social' ? platformGroup?.bonusPercent || 0 : 0;
  const topicBonusPercent = topicGroup?.bonusPercent || 0;
  const totalBonusPercent = platformBonusPercent + topicBonusPercent;

  // PDF p. 8: e.g. 50 + 40% of 50 = 70, capped at maxFinalScore (100)
  const finalScore = Math.min(
    config.maxFinalScore || 100,
    Math.round(rawWeightedScore * (1 + totalBonusPercent / 100))
  );

  let levelKey: DistributorEvaluationComputation['levelKey'];
  let levelLabel: string;
  let qualityGrade: 'A' | 'B' | 'C' | 'D';

  if (finalScore <= config.levelThresholds.weakMax) {
    levelKey = 'weak';
    levelLabel = 'ضعیف';
    qualityGrade = 'D';
  } else if (finalScore <= config.levelThresholds.mediumMax) {
    levelKey = 'medium';
    levelLabel = 'متوسط';
    qualityGrade = 'C';
  } else if (finalScore <= config.levelThresholds.goodMax) {
    levelKey = 'good';
    levelLabel = 'خوب';
    qualityGrade = 'B';
  } else {
    levelKey = 'excellent';
    levelLabel = 'خیلی خوب';
    qualityGrade = 'A';
  }

  // PDF p. 10: Amin days = min(aminMaxDaysPerActivity, aminReportCount * daysPerReportByGrade[grade])
  const reportsCount = Math.max(0, Math.round(Number(input.aminReportCount) || 0));
  const daysPerReport =
    qualityGrade === 'A'
      ? config.aminDaysPerReportByGrade.A
      : qualityGrade === 'B'
      ? config.aminDaysPerReportByGrade.B
      : qualityGrade === 'C'
      ? config.aminDaysPerReportByGrade.C
      : 0;
  const aminDaysAwarded = Math.min(
    config.aminMaxDaysPerActivity || 90,
    reportsCount * daysPerReport
  );

  return {
    rawWeightedScore,
    platformBonusPercent,
    topicBonusPercent,
    totalBonusPercent,
    finalScore,
    levelKey,
    levelLabel,
    qualityGrade,
    categoryBreakdown,
    memberTierScore,
    viewTierScore,
    likePercent: Math.round(likePercent * 10) / 10,
    commentPercent: Math.round(commentPercent * 10) / 10,
    viewPercent: Math.round(viewPercent * 10) / 10,
    avgImpactPercent: Math.round(avgImpactPercent * 10) / 10,
    qualitativeAudience,
    strengths,
    weaknesses,
    aminDaysAwarded,
  };
}
