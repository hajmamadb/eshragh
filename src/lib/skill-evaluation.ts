import type {
  SkillEvaluationCriteriaScores,
  SkillEvaluationGrade,
  SkillEvaluationLifecycleStatus,
  SkillEvaluationRecord,
  SkillEvaluationRubricVersion,
  SkillEvaluationStore,
} from '../types/admin';
import type { ProfileActivityCard } from '../types/activity';
import type { ResolvedUserRoleSkill } from '../types/role';

export const SKILL_CRITERIA_DEFINITIONS: Array<{
  key: keyof SkillEvaluationCriteriaScores;
  label: string;
  shortLabel: string;
  maxPoints: number;
  hint: string;
}> = [
  {
    key: 'quantity',
    label: '۱- کمیت',
    shortLabel: 'کمیت',
    maxPoints: 25,
    hint: 'در نظر گرفتن مؤلفه‌های کمی در هر اثر، فعالیت، تولیدات، تعداد خروجی‌ها و استمرار انتشار',
  },
  {
    key: 'quality',
    label: '۲- کیفیت',
    shortLabel: 'کیفیت',
    maxPoints: 15,
    hint: 'امتیاز مرتبط با مهارت و تکنیک‌های مهارتی در هر اثر، فعالیت و تولیدات ارائه‌شده',
  },
  {
    key: 'content',
    label: '۳- محتوا',
    shortLabel: 'محتوا',
    maxPoints: 30,
    hint: 'ارتباط با تبلیغ دینی، اصالت پیام و موضوعات دینی و فرهنگی',
  },
  {
    key: 'environment',
    label: '۴- محیط',
    shortLabel: 'محیط',
    maxPoints: 30,
    hint: 'رعایت اقتضائات محیطی، رسانه، مخاطب و جامعه هدف',
  },
];

export const CURRENT_SKILL_EVALUATION_RUBRIC_VERSION: SkillEvaluationRubricVersion = 2;

const LEGACY_CRITERIA_MAX: SkillEvaluationCriteriaScores = {
  quantity: 25,
  quality: 25,
  content: 25,
  environment: 25,
};

const CURRENT_CRITERIA_MAX: SkillEvaluationCriteriaScores = {
  quantity: 25,
  quality: 15,
  content: 30,
  environment: 30,
};

export const DEFAULT_SKILL_CRITERIA: SkillEvaluationCriteriaScores = {
  quantity: 18,
  quality: 11,
  content: 22,
  environment: 19,
};

export const GRADE_DEFAULT_CRITERIA: Record<'A' | 'B' | 'C' | 'D', SkillEvaluationCriteriaScores> = {
  A: { quantity: 23, quality: 14, content: 28, environment: 25 },
  B: { quantity: 19, quality: 11, content: 22, environment: 18 },
  C: { quantity: 15, quality: 9, content: 16, environment: 10 },
  D: { quantity: 7, quality: 4, content: 8, environment: 6 },
};

/**
 * Normalize legacy or partial criteria JSON into the canonical 4 components:
 * quantity (کمیت), quality (کیفیت), content (محتوا), environment (محیط).
 */
export function normalizeSkillCriteria(
  raw?: Record<string, unknown> | null,
  rubricVersion: SkillEvaluationRubricVersion = 1
): SkillEvaluationCriteriaScores {
  if (!raw || typeof raw !== 'object') {
    return { quantity: 0, quality: 0, content: 0, environment: 0 };
  }
  const maxima =
    rubricVersion === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION
      ? CURRENT_CRITERIA_MAX
      : LEGACY_CRITERIA_MAX;
  const clamp = (val: unknown) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.round(n));
  };
  const clampCriterion = (key: keyof SkillEvaluationCriteriaScores, value: unknown) =>
    Math.min(maxima[key], clamp(value));

  const hasNewKeys =
    'quantity' in raw || 'quality' in raw || 'content' in raw || 'environment' in raw;

  if (hasNewKeys) {
    return {
      quantity: clampCriterion('quantity', raw.quantity),
      quality: clampCriterion('quality', raw.quality),
      content: clampCriterion('content', raw.content),
      environment: clampCriterion('environment', raw.environment),
    };
  }

  // Backward compatibility mapping from earlier field names
  return {
    quantity: clampCriterion('quantity', raw.consistency),
    quality: clampCriterion('quality', raw.outputQuality),
    content: clampCriterion('content', raw.evidenceDepth),
    environment: clampCriterion('environment', raw.audienceImpact),
  };
}

export function computeTotalCriteriaScore(
  criteria: SkillEvaluationCriteriaScores,
  rubricVersion: SkillEvaluationRubricVersion = CURRENT_SKILL_EVALUATION_RUBRIC_VERSION
): number {
  const maxima =
    rubricVersion === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION
      ? CURRENT_CRITERIA_MAX
      : LEGACY_CRITERIA_MAX;
  return (Object.keys(maxima) as Array<keyof SkillEvaluationCriteriaScores>).reduce(
    (total, key) => total + Math.max(0, Math.min(maxima[key], Math.round(criteria[key] || 0))),
    0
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

export interface GradeValidityFormulaConfigEntry {
  baseDays: number;
  minScore: number;
  bonusPerPoint: number;
  maxDays: number;
  reminderDaysBefore: number;
}

export type SkillValidityFormulaConfig = Record<'A' | 'B' | 'C' | 'D', GradeValidityFormulaConfigEntry>;

export const DEFAULT_VALIDITY_FORMULA_CONFIG: SkillValidityFormulaConfig = {
  A: { baseDays: 180, minScore: 85, bonusPerPoint: 2, maxDays: 210, reminderDaysBefore: 14 },
  B: { baseDays: 120, minScore: 70, bonusPerPoint: 2, maxDays: 148, reminderDaysBefore: 10 },
  C: { baseDays: 60, minScore: 50, bonusPerPoint: 1.5, maxDays: 89, reminderDaysBefore: 7 },
  D: { baseDays: 0, minScore: 0, bonusPerPoint: 0, maxDays: 0, reminderDaysBefore: 0 },
};

let activeValidityFormulaConfig: SkillValidityFormulaConfig = DEFAULT_VALIDITY_FORMULA_CONFIG;

export function setSkillValidityFormulaConfig(incoming: unknown): void {
  if (!incoming || typeof incoming !== 'object') return;
  const obj = incoming as Partial<SkillValidityFormulaConfig>;
  if (obj.A && obj.B && obj.C && obj.D) {
    activeValidityFormulaConfig = {
      A: { ...DEFAULT_VALIDITY_FORMULA_CONFIG.A, ...obj.A },
      B: { ...DEFAULT_VALIDITY_FORMULA_CONFIG.B, ...obj.B },
      C: { ...DEFAULT_VALIDITY_FORMULA_CONFIG.C, ...obj.C },
      D: { ...DEFAULT_VALIDITY_FORMULA_CONFIG.D, ...obj.D },
    };
  }
}

export interface ValidityFormulaResult {
  validityDays: number;
  reminderDaysBefore: number;
  formulaDescriptionFa: string;
}

/**
 * Deterministic grade + score validity formula (hydrated from SQLite reference_catalogs):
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

  if (grade === 'A' || grade === 'B' || grade === 'C') {
    const cfg = activeValidityFormulaConfig[grade];
    const upperCap = grade === 'A' ? 100 : grade === 'B' ? 84 : 69;
    const delta = Math.max(0, Math.min(upperCap - cfg.minScore, score - cfg.minScore));
    const bonus = Math.round(delta * cfg.bonusPerPoint);
    const validityDays = Math.min(cfg.maxDays, cfg.baseDays + bonus);
    const label = grade === 'A' ? 'سطح الف' : grade === 'B' ? 'سطح ب' : 'سطح ج';
    return {
      validityDays,
      reminderDaysBefore: cfg.reminderDaysBefore,
      formulaDescriptionFa: `${label}: پایه ${cfg.baseDays} روز + ضریب امتیاز (${bonus} روز) = ${validityDays} روز فعال · یادآوری ${cfg.reminderDaysBefore} روز قبل از اتمام`,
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
