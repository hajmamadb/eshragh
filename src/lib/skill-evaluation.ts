import type {
  SkillEvaluationCriteriaScores,
  SkillEvaluationGrade,
  SkillEvaluationLifecycleStatus,
  SkillEvaluationRecord,
  SkillEvaluationStore,
} from '../types/admin';
import type { ProfileActivityCard } from '../types/activity';
import type { ResolvedUserRoleSkill } from '../types/role';

export const SKILL_CRITERIA_DEFINITIONS: Array<{
  key: keyof SkillEvaluationCriteriaScores;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    key: 'quantity',
    label: '۱- کمیت',
    shortLabel: 'کمیت',
    hint: 'در نظر گرفتن مؤلفه‌های کمی در هر اثر، فعالیت، تولیدات، تعداد خروجی‌ها و استمرار انتشار',
  },
  {
    key: 'quality',
    label: '۲- کیفیت',
    shortLabel: 'کیفیت',
    hint: 'امتیاز مرتبط با مهارت و تکنیک‌های مهارتی در هر اثر، فعالیت و تولیدات ارائه‌شده',
  },
  {
    key: 'content',
    label: '۳- محتوا',
    shortLabel: 'محتوا',
    hint: 'ارتباط با تبلیغ دینی، اصالت پیام و موضوعات دینی و فرهنگی',
  },
  {
    key: 'environment',
    label: '۴- محیط',
    shortLabel: 'محیط',
    hint: 'رعایت اقتضائات محیطی، رسانه، مخاطب و جامعه هدف',
  },
];

export const DEFAULT_SKILL_CRITERIA: SkillEvaluationCriteriaScores = {
  quantity: 18,
  quality: 18,
  content: 18,
  environment: 17,
};

export const GRADE_DEFAULT_CRITERIA: Record<'A' | 'B' | 'C' | 'D', SkillEvaluationCriteriaScores> = {
  A: { quantity: 23, quality: 23, content: 23, environment: 22 },
  B: { quantity: 19, quality: 19, content: 19, environment: 19 },
  C: { quantity: 15, quality: 15, content: 15, environment: 14 },
  D: { quantity: 8, quality: 8, content: 8, environment: 7 },
};

/**
 * Normalize legacy or partial criteria JSON into the canonical 4 components:
 * quantity (کمیت), quality (کیفیت), content (محتوا), environment (محیط).
 */
export function normalizeSkillCriteria(
  raw?: Record<string, unknown> | null
): SkillEvaluationCriteriaScores {
  if (!raw || typeof raw !== 'object') {
    return { quantity: 0, quality: 0, content: 0, environment: 0 };
  }
  const clamp = (val: unknown) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(25, Math.round(n)));
  };

  const hasNewKeys =
    'quantity' in raw || 'quality' in raw || 'content' in raw || 'environment' in raw;

  if (hasNewKeys) {
    return {
      quantity: clamp(raw.quantity),
      quality: clamp(raw.quality),
      content: clamp(raw.content),
      environment: clamp(raw.environment),
    };
  }

  // Backward compatibility mapping from earlier field names
  return {
    quantity: clamp(raw.consistency),
    quality: clamp(raw.outputQuality),
    content: clamp(raw.evidenceDepth),
    environment: clamp(raw.audienceImpact),
  };
}

export function computeTotalCriteriaScore(criteria: SkillEvaluationCriteriaScores): number {
  return (
    Math.max(0, Math.min(25, Math.round(criteria.quantity || 0))) +
    Math.max(0, Math.min(25, Math.round(criteria.quality || 0))) +
    Math.max(0, Math.min(25, Math.round(criteria.content || 0))) +
    Math.max(0, Math.min(25, Math.round(criteria.environment || 0)))
  );
}

export function suggestGradeFromScore(score: number): 'A' | 'B' | 'C' | 'D' {
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 50) return 'C';
  return 'D';
}

export function getGradeShortFa(grade: SkillEvaluationGrade): string {
  if (grade === 'A') return 'سطح الف';
  if (grade === 'B') return 'سطح ب';
  if (grade === 'C') return 'سطح ج';
  if (grade === 'D') return 'سطح د (رد شده)';
  return 'در انتظار سطح‌بندی';
}

export function getGradeLetterFa(grade: SkillEvaluationGrade): string {
  if (grade === 'A') return 'الف';
  if (grade === 'B') return 'ب';
  if (grade === 'C') return 'ج';
  if (grade === 'D') return 'د';
  return '؟';
}

export interface ValidityFormulaResult {
  validityDays: number;
  reminderDaysBefore: number;
  formulaDescriptionFa: string;
}

/**
 * Deterministic grade + score validity formula:
 * - Grade A (سطح الف): Base 180 days + 2 days per point above 85 (180..210 days), reminder 14 days before expiry
 * - Grade B (سطح ب): Base 120 days + 2 days per point above 70 (120..148 days), reminder 10 days before expiry
 * - Grade C (سطح ج): Base 60 days + 1.5 days per point above 50 (60..89 days), reminder 7 days before expiry
 * - Grade D (سطح د — رد شده) / pending: 0 days (inactive)
 */
export function calculateSkillValidityFormula(
  grade: SkillEvaluationGrade,
  scorePercent?: number | null
): ValidityFormulaResult {
  const score =
    typeof scorePercent === 'number' && Number.isFinite(scorePercent)
      ? Math.max(0, Math.min(100, Math.round(scorePercent)))
      : grade === 'A'
      ? 90
      : grade === 'B'
      ? 76
      : grade === 'C'
      ? 60
      : 0;

  if (grade === 'A') {
    const bonus = Math.max(0, score - 85) * 2;
    const validityDays = Math.min(210, 180 + bonus);
    return {
      validityDays,
      reminderDaysBefore: 14,
      formulaDescriptionFa: `سطح الف: پایه ۱۸۰ روز + ضریب امتیاز (${bonus} روز) = ${validityDays} روز فعال · یادآوری ۱۴ روز قبل از اتمام`,
    };
  }
  if (grade === 'B') {
    const bonus = Math.max(0, Math.min(14, score - 70)) * 2;
    const validityDays = Math.min(148, 120 + bonus);
    return {
      validityDays,
      reminderDaysBefore: 10,
      formulaDescriptionFa: `سطح ب: پایه ۱۲۰ روز + ضریب امتیاز (${bonus} روز) = ${validityDays} روز فعال · یادآوری ۱۰ روز قبل از اتمام`,
    };
  }
  if (grade === 'C') {
    const bonus = Math.round(Math.max(0, Math.min(19, score - 50)) * 1.5);
    const validityDays = Math.min(89, 60 + bonus);
    return {
      validityDays,
      reminderDaysBefore: 7,
      formulaDescriptionFa: `سطح ج: پایه ۶۰ روز + ضریب امتیاز (${bonus} روز) = ${validityDays} روز فعال · یادآوری ۷ روز قبل از اتمام`,
    };
  }

  return {
    validityDays: 0,
    reminderDaysBefore: 0,
    formulaDescriptionFa:
      grade === 'D'
        ? 'سطح د (رد شده): اعتبار فعال برای این مهارت صادر نمی‌شود.'
        : 'پس از ثبت سطح ارزیابی، مدت اعتبار فعال به‌صورت خودکار محاسبه می‌شود.',
  };
}

export interface ComputedLifecycleState {
  effectiveStatus: SkillEvaluationLifecycleStatus;
  validityDays: number;
  remainingDays: number;
  reminderDaysBefore: number;
  progressPercent: number;
  validUntilIso: string;
  needsRenewalAction: boolean;
  isStagnantClosed: boolean;
}

export function computeEvaluationLifecycle(
  record: SkillEvaluationRecord,
  nowMs = Date.now()
): ComputedLifecycleState {
  if (record.grade === 'D') {
    return {
      effectiveStatus: 'rejected',
      validityDays: 0,
      remainingDays: 0,
      reminderDaysBefore: 0,
      progressPercent: 0,
      validUntilIso: '',
      needsRenewalAction: false,
      isStagnantClosed: false,
    };
  }

  if (record.grade === 'pending') {
    return {
      effectiveStatus: 'pending',
      validityDays: 0,
      remainingDays: 0,
      reminderDaysBefore: 0,
      progressPercent: 0,
      validUntilIso: '',
      needsRenewalAction: false,
      isStagnantClosed: false,
    };
  }

  const formula = calculateSkillValidityFormula(record.grade, record.scorePercent);
  const validityDays = record.validityDays > 0 ? record.validityDays : formula.validityDays;
  const reminderDaysBefore =
    record.reminderDaysBefore > 0 ? record.reminderDaysBefore : formula.reminderDaysBefore;

  if (record.lifecycleStatus === 'stagnant_closed' || record.reminderResponse === 'no') {
    return {
      effectiveStatus: 'stagnant_closed',
      validityDays,
      remainingDays: 0,
      reminderDaysBefore,
      progressPercent: 0,
      validUntilIso: record.validUntil || '',
      needsRenewalAction: false,
      isStagnantClosed: true,
    };
  }

  const baseStartMs = Date.parse(record.lastRenewedAt || record.evaluatedAt || record.updatedAt || '');
  const validUntilMs = record.validUntil
    ? Date.parse(record.validUntil)
    : Number.isFinite(baseStartMs)
    ? baseStartMs + validityDays * 86_400_000
    : nowMs + validityDays * 86_400_000;

  const validUntilIso = Number.isFinite(validUntilMs)
    ? new Date(validUntilMs).toISOString()
    : '';

  const diffMs = validUntilMs - nowMs;
  const remainingDays = Math.max(0, Math.ceil(diffMs / 86_400_000));
  const progressPercent =
    validityDays > 0 ? Math.max(0, Math.min(100, Math.round((remainingDays / validityDays) * 100))) : 0;

  const hasUnansweredReminder = Boolean(record.reminderSentAt) && record.reminderResponse === '';

  let effectiveStatus: SkillEvaluationLifecycleStatus = 'active';
  if (remainingDays <= 0) {
    effectiveStatus = 'expired';
  } else if (remainingDays <= reminderDaysBefore || hasUnansweredReminder) {
    effectiveStatus = 'expiring_soon';
  }

  const needsRenewalAction =
    effectiveStatus === 'expiring_soon' || effectiveStatus === 'expired' || hasUnansweredReminder;

  return {
    effectiveStatus,
    validityDays,
    remainingDays,
    reminderDaysBefore,
    progressPercent,
    validUntilIso,
    needsRenewalAction,
    isStagnantClosed: false,
  };
}

const GRADE_RANK: Record<SkillEvaluationGrade, number> = {
  A: 4,
  B: 3,
  C: 2,
  D: 1,
  pending: 0,
};

export function findEvaluationForRoleSkill(
  roleSkill: ResolvedUserRoleSkill,
  store: SkillEvaluationStore
): SkillEvaluationRecord | null {
  const candidates = [
    roleSkill.displayName,
    roleSkill.catalogEntry.tendency,
    roleSkill.catalogEntry.specialty,
  ]
    .map((s) => (s || '').trim().toLowerCase())
    .filter(Boolean);

  const relatedCardIds = new Set(roleSkill.relatedActivities.map((a) => a.cardId).filter(Boolean));
  const relatedTitles = new Set(
    roleSkill.relatedActivities.map((a) => a.title.trim().toLowerCase()).filter(Boolean)
  );

  const matches = Object.values(store).filter((rec) => {
    if (!rec || rec.grade === 'pending') return false;
    const recSkill = (rec.skillName || '').trim().toLowerCase();
    if (!recSkill || !candidates.includes(recSkill)) return false;

    if (rec.cardId && relatedCardIds.size > 0) {
      if (relatedCardIds.has(rec.cardId)) return true;
    }
    if (relatedTitles.size > 0 && rec.activityTitle) {
      return relatedTitles.has(rec.activityTitle.trim().toLowerCase());
    }
    return true;
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const rankDiff = GRADE_RANK[b.grade] - GRADE_RANK[a.grade];
    if (rankDiff !== 0) return rankDiff;
    return Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '');
  });
  return matches[0];
}

export function findEvaluationsForCard(
  card: ProfileActivityCard,
  store: SkillEvaluationStore
): SkillEvaluationRecord[] {
  const cardTitleLower = (card.title || '').trim().toLowerCase();
  const cardSkillsLower = new Set(
    (card.detectedSkills || []).map((s) => s.trim().toLowerCase()).filter(Boolean)
  );

  return Object.values(store)
    .filter((rec) => {
      if (!rec || rec.grade === 'pending') return false;
      if (rec.cardId && rec.cardId === card.id) return true;
      const titleMatch =
        cardTitleLower && (rec.activityTitle || '').trim().toLowerCase() === cardTitleLower;
      if (titleMatch) return true;
      if (!rec.cardId && !rec.activityTitle && cardSkillsLower.has((rec.skillName || '').trim().toLowerCase())) {
        return true;
      }
      return false;
    })
    .sort((a, b) => GRADE_RANK[b.grade] - GRADE_RANK[a.grade]);
}
