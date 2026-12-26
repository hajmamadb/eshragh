import {
  ActivityCardFieldKey,
  AminVerifiedHistoryRecord,
  FieldAssessmentRecord,
  HumanReviewFieldDecision,
  MANDATORY_CARD_FIELD_LABELS,
  SmartWeightedIndicatorScores,
} from '../../src/types/smart-dossier';

export const OFFICIAL_FIELD_KEY_SET = new Set<string>(Object.keys(MANDATORY_CARD_FIELD_LABELS));

export function isOfficialFieldKey(key: string): key is ActivityCardFieldKey {
  return OFFICIAL_FIELD_KEY_SET.has(key);
}

export function resolveVerificationPointEvent(fieldKey: ActivityCardFieldKey): {
  eventType:
    | 'VerificationRoleApproved'
    | 'VerificationSkillApproved'
    | 'VerificationEnvironmentApproved'
    | 'VerificationEvidenceApproved'
    | 'VerificationItemApproved';
  points: number;
} {
  switch (fieldKey) {
    case 'roles':
      return { eventType: 'VerificationRoleApproved', points: 15 };
    case 'skills':
    case 'specialty':
    case 'tendency':
    case 'domain':
      return { eventType: 'VerificationSkillApproved', points: 20 };
    case 'environments':
    case 'environment_ownership':
    case 'environment_platform':
      return { eventType: 'VerificationEnvironmentApproved', points: 15 };
    case 'attachments':
    case 'screenshots':
    case 'media_samples':
    case 'real_outputs':
    case 'sample_user_role':
    case 'document_field_mapping':
      return { eventType: 'VerificationEvidenceApproved', points: 10 };
    default:
      return { eventType: 'VerificationItemApproved', points: 5 };
  }
}

export function validateFinalApprovalReadiness(params: {
  existingFields: FieldAssessmentRecord[];
  reviewedFields: HumanReviewFieldDecision[];
  scores?: SmartWeightedIndicatorScores;
}): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(params.reviewedFields) || params.reviewedFields.length === 0) {
    return {
      ok: false,
      error: 'تأیید نهایی پرونده بدون بررسی و ثبت تصمیم فیلدها (reviewedFields) مجاز نیست.',
    };
  }

  for (const rf of params.reviewedFields) {
    if (!isOfficialFieldKey(rf.fieldKey)) {
      return {
        ok: false,
        error: `شناسه فیلد «${rf.fieldKey}» در فهرست رسمی فیلدهای کارت فعالیت وجود ندارد.`,
      };
    }
  }

  if (!params.scores) {
    return {
      ok: false,
      error: 'برای صدور تأیید نهایی، ثبت امتیاز چهار شاخص ارزیابی (محتوا، مدیوم، کیفیت، اثرگذاری) الزامی است.',
    };
  }

  const reviewedMap = new Map(params.reviewedFields.map((r) => [r.fieldKey, r.decision]));
  const blockingStatuses = new Set([
    'ai_inferred',
    'user_declared',
    'supported_by_evidence',
    'pending_human_review',
    'needs_clarification',
    'needs_document',
    'needs_revision',
    'conflicting',
  ]);

  for (const field of params.existingFields) {
    if (field.status === 'not_applicable' || field.status === 'closed_by_user') continue;
    const incomingDecision = reviewedMap.get(field.fieldKey);
    const effectiveStatus =
      incomingDecision === 'verified'
        ? 'verified_by_human'
        : incomingDecision === 'rejected'
        ? 'rejected_by_human'
        : incomingDecision === 'needs_document'
        ? 'needs_document'
        : incomingDecision === 'needs_revision'
        ? 'needs_revision'
        : field.status;

    if (blockingStatuses.has(effectiveStatus)) {
      return {
        ok: false,
        error: `پیش از تأیید نهایی پرونده، فیلد «${field.label}» باید توسط کارشناس تعیین تکلیف شود (وضعیت فعلی: ${effectiveStatus}).`,
      };
    }
  }

  return { ok: true };
}

function parseVerifiedMonthsFromText(value: string): number {
  const normalized = value
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
  if (!normalized || normalized === 'ثبت نشده') return 0;

  if (/over_10|بیش از\s*10/i.test(normalized)) return 120;
  if (/5_to_10|5\s*تا\s*10/i.test(normalized)) return 72;
  if (/3_to_5|3\s*تا\s*5/i.test(normalized)) return 48;
  if (/1_to_3|1\s*تا\s*3/i.test(normalized)) return 24;
  if (/under_1|کمتر از\s*1/i.test(normalized)) return 6;

  const yearMatch = normalized.match(/(\d{1,2})\s*سال/);
  if (yearMatch) return Math.min(240, Number(yearMatch[1]) * 12);
  const monthMatch = normalized.match(/(\d{1,3})\s*ماه/);
  if (monthMatch) return Math.min(240, Number(monthMatch[1]));

  // Jalali year e.g. 1401 -> approx months until 1405
  const jalaliYear = normalized.match(/\b(13\d{2}|140[0-5])\b/);
  if (jalaliYear) {
    const diffYears = Math.max(0, 1405 - Number(jalaliYear[1]));
    return Math.min(240, diffYears * 12);
  }
  return 0;
}

/**
 * Calculates Amin Verified History strictly from HUMAN-VERIFIED fields only.
 * Unverified / self-declared dates or experience values are NEVER counted.
 */
export function calculateAminVerifiedHistory(params: {
  fieldAssessments: FieldAssessmentRecord[];
  performanceScore: number | null;
  policyVersion: number;
}): AminVerifiedHistoryRecord {
  const now = new Date().toISOString();
  const verifiedStart = params.fieldAssessments.find(
    (f) => f.fieldKey === 'start_date' && f.status === 'verified_by_human'
  );
  const verifiedExp = params.fieldAssessments.find(
    (f) => f.fieldKey === 'experience_duration' && f.status === 'verified_by_human'
  );

  const monthsFromStart = verifiedStart ? parseVerifiedMonthsFromText(verifiedStart.value) : 0;
  const monthsFromExp = verifiedExp ? parseVerifiedMonthsFromText(verifiedExp.value) : 0;
  const verifiedMonths = Math.max(monthsFromStart, monthsFromExp);
  const verifiedYears = Number((verifiedMonths / 12).toFixed(1));

  // Amin score combines verified tenure weight (up to 30) + verified performance (up to 70)
  const tenurePoints = Math.min(30, Math.round((verifiedMonths / 60) * 30));
  const perfComponent =
    params.performanceScore !== null ? Math.round(params.performanceScore * 0.7) : 0;
  const aminScore = verifiedMonths > 0 || params.performanceScore !== null
    ? Math.min(100, tenurePoints + perfComponent)
    : 0;
  const aminBonusPoints = verifiedMonths > 0 ? Math.min(50, Math.round(verifiedMonths * 0.5)) : 0;

  const summaryFa =
    verifiedMonths > 0
      ? `سابقه تأییدشده امین: ${verifiedYears} سال (${verifiedMonths} ماه) · امتیاز امین: ${aminScore}/100 (+${aminBonusPoints} امتیاز سابقه)`
      : 'هنوز تاریخ شروع یا سابقه فعالیت توسط کارشناس احراز نشده است؛ سابقه خوداظهاری در محاسبه امین لحاظ نمی‌شود.';

  return {
    calculatedFromVerifiedOnly: true,
    verifiedStartDate: verifiedStart ? verifiedStart.value : null,
    verifiedMonths,
    verifiedYears,
    aminScore,
    aminBonusPoints,
    policyVersion: params.policyVersion,
    calculatedAt: now,
    summaryFa,
  };
}
