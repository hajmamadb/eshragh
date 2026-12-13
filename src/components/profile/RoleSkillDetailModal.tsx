import React, { useMemo } from 'react';
import {
  Award,
  BarChart3,
  CalendarClock,
  ChevronLeft,
  FileText,
  Info,
  Layers,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { D4StatusChip, D4StatusVariant } from '../ui/StatusBadge';
import { toPersianDigits } from '../../lib/normalization';
import {
  computeEvaluationLifecycle,
  findEvaluationForRoleSkill,
  normalizeSkillCriteria,
  SKILL_CRITERIA_DEFINITIONS,
} from '../../lib/skill-evaluation';
import { getCachedSkillEvaluations } from '../../services/state-sync.service';
import { SkillEvaluationRecord } from '../../types/admin';
import {
  ResolvedUserRoleSkill,
  RoleSkillProficiencyTier,
  RoleSkillRelatedActivity,
  RoleSkillVerificationStatus,
} from '../../types/role';

interface RoleSkillDetailModalProps {
  roleSkill: ResolvedUserRoleSkill;
  onClose: () => void;
  onSelectActivity: (activity: RoleSkillRelatedActivity) => void;
}

const VERIFICATION_TO_D4: Record<RoleSkillVerificationStatus, D4StatusVariant> = {
  verified: 'green',
  rejected: 'red',
  pending: 'yellow',
  unverified: 'gray',
};

const PROFICIENCY_STEPS: Array<{
  tier: RoleSkillProficiencyTier;
  levelNumber: 1 | 2 | 3 | 4;
  label: 'ضعیف' | 'متوسط' | 'خوب' | 'خیلی خوب';
  barClass: string;
  badgeClass: string;
}> = [
  {
    tier: 'weak',
    levelNumber: 1,
    label: 'ضعیف',
    barClass: 'bg-status-red/80',
    badgeClass: 'border-status-red/25 bg-ui-red-soft text-status-red',
  },
  {
    tier: 'average',
    levelNumber: 2,
    label: 'متوسط',
    barClass: 'bg-brand-gold',
    badgeClass: 'border-status-yellow/60 bg-ui-yellow-soft text-brand-text',
  },
  {
    tier: 'good',
    levelNumber: 3,
    label: 'خوب',
    barClass: 'bg-brand-tertiary',
    badgeClass: 'border-brand-tertiary/30 bg-ui-primary-soft text-brand-primary',
  },
  {
    tier: 'very_good',
    levelNumber: 4,
    label: 'خیلی خوب',
    barClass: 'bg-status-green',
    badgeClass: 'border-status-green/30 bg-ui-green-soft text-status-green',
  },
];

export const RoleSkillDetailModal: React.FC<RoleSkillDetailModalProps> = ({
  roleSkill,
  onClose,
  onSelectActivity,
}) => {
  const { catalogEntry } = roleSkill;
  const chipVariant = VERIFICATION_TO_D4[roleSkill.verificationStatus];

  const officialEvaluation = useMemo<SkillEvaluationRecord | null>(() => {
    return findEvaluationForRoleSkill(roleSkill, getCachedSkillEvaluations());
  }, [roleSkill]);

  const officialLifecycle = useMemo(
    () => (officialEvaluation ? computeEvaluationLifecycle(officialEvaluation) : null),
    [officialEvaluation]
  );

  const officialCriteria = useMemo(
    () =>
      officialEvaluation
        ? normalizeSkillCriteria(
            officialEvaluation.criteriaScores as unknown as Record<string, unknown>,
            officialEvaluation.rubricVersion ?? 1
          )
        : null,
    [officialEvaluation]
  );

  const gradeDisplay = useMemo(() => {
    if (!officialEvaluation || officialEvaluation.grade === 'pending') return null;
    const map: Record<
      'A' | 'B' | 'C' | 'D',
      { label: string; short: string; cls: string; barLevel: number }
    > = {
      A: {
        label: 'سطح الف (ممتاز)',
        short: 'الف',
        cls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
        barLevel: 4,
      },
      B: {
        label: 'سطح ب (پیشرفته)',
        short: 'ب',
        cls: 'border-sky-300 bg-sky-50 text-sky-800',
        barLevel: 3,
      },
      C: {
        label: 'سطح ج (پایه)',
        short: 'ج',
        cls: 'border-amber-300 bg-amber-50 text-amber-900',
        barLevel: 2,
      },
      D: {
        label: 'سطح د (رد شده در ارزیابی)',
        short: 'د',
        cls: 'border-rose-300 bg-rose-50 text-rose-800',
        barLevel: 1,
      },
    };
    return map[officialEvaluation.grade];
  }, [officialEvaluation]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-brand-primary/45 p-3 backdrop-blur-xs sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`جزئیات نقش مهارت ${roleSkill.displayName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="motion-modal w-full max-w-[440px] max-h-[88dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-4 shadow-xl">
        {/* Header: Role-Skill Name + 4-State Verification Badge */}
        <div className="flex items-start justify-between gap-2 border-b border-ui-border pb-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-status-gray">
              <Award className="h-3.5 w-3.5 text-brand-gold" />
              <span>جزئیات نقش مهارت</span>
            </div>
            <h3 className="text-base font-bold text-brand-primary leading-snug">
              {roleSkill.displayName}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <D4StatusChip status={chipVariant} label={roleSkill.verificationLabel} compact />
              {gradeDisplay && (
                <span
                  className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-0.5 text-[11px] font-extrabold ${gradeDisplay.cls}`}
                >
                  {officialEvaluation?.grade === 'D' ? (
                    <XCircle className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>ارزیابی رسمی: {gradeDisplay.label}</span>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-status-gray hover:bg-ui-subtle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Full 4-Column Hierarchy Row from Database */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
            <Layers className="h-4 w-4 text-brand-tertiary" />
            <span>ردیف کامل در جدول نقش-مهارت</span>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs">
            <div className="space-y-0.5">
              <div className="text-[10px] font-medium text-status-gray">نقش</div>
              <div className="font-bold text-brand-primary">{catalogEntry.role || '—'}</div>
            </div>
            <div className="space-y-0.5">
              <div className="text-[10px] font-medium text-status-gray">حوزه تخصصی</div>
              <div className="font-bold text-brand-text">{catalogEntry.domain || '—'}</div>
            </div>
            <div className="space-y-0.5 border-t border-ui-border pt-2">
              <div className="text-[10px] font-medium text-status-gray">تخصص</div>
              <div className="font-bold text-brand-text">{catalogEntry.specialty || '—'}</div>
            </div>
            <div className="space-y-0.5 border-t border-ui-border pt-2">
              <div className="text-[10px] font-medium text-status-gray">گرایش / مهارت</div>
              <div className="font-bold text-brand-text">{catalogEntry.tendency || '—'}</div>
            </div>
          </div>
        </div>

        {/* User Proficiency Level (4-Tier Scale synced with official SQLite evaluation when available) */}
        {(() => {
          const gradeToStep: Record<'A' | 'B' | 'C' | 'D', (typeof PROFICIENCY_STEPS)[number]> = {
            A: PROFICIENCY_STEPS[3], // خیلی خوب (۴ از ۴)
            B: PROFICIENCY_STEPS[2], // خوب (۳ از ۴)
            C: PROFICIENCY_STEPS[1], // متوسط (۲ از ۴)
            D: PROFICIENCY_STEPS[0], // ضعیف / رد شده (۱ از ۴)
          };
          const activeStep =
            officialEvaluation && officialEvaluation.grade !== 'pending'
              ? gradeToStep[officialEvaluation.grade]
              : PROFICIENCY_STEPS.find((s) => s.tier === roleSkill.proficiencyLevel.tier) ||
                PROFICIENCY_STEPS[2];
          const currentLevel =
            officialEvaluation && officialEvaluation.grade !== 'pending'
              ? {
                  tier: activeStep.tier,
                  levelNumber: activeStep.levelNumber,
                  label:
                    officialEvaluation.grade === 'D' ? 'رد شده (سطح د)' : activeStep.label,
                  isDefaultEstimate: false,
                }
              : roleSkill.proficiencyLevel;

          return (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <BarChart3 className="h-4 w-4 text-brand-tertiary" />
                  <span>سطح کاربر در این نقش-مهارت</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center rounded-[8px] border px-2 py-0.5 text-[11px] font-bold ${activeStep.badgeClass}`}
                  >
                    {currentLevel.label} ({toPersianDigits(currentLevel.levelNumber)} از ۴)
                  </span>
                </div>
              </div>

              <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2">
                <div className="grid grid-cols-4 gap-1.5" aria-label="نوار ۴ سطحی مهارت">
                  {PROFICIENCY_STEPS.map((step) => {
                    const isFilled = step.levelNumber <= currentLevel.levelNumber;
                    const isCurrent = step.tier === currentLevel.tier;
                    return (
                      <div key={step.tier} className="space-y-1 text-center">
                        <div
                          className={`h-2 w-full rounded-full transition-colors ${
                            isFilled ? activeStep.barClass : 'bg-ui-border'
                          }`}
                        />
                        <div
                          className={`text-[10px] leading-tight ${
                            isCurrent
                              ? 'font-bold text-brand-primary'
                              : 'font-normal text-status-gray'
                          }`}
                        >
                          {step.label}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {officialEvaluation && gradeDisplay ? (
                  <div className={`rounded-[10px] border p-2.5 text-[11px] space-y-2 ${gradeDisplay.cls}`}>
                    <div className="flex items-center justify-between gap-2 font-extrabold">
                      <span>سطح رسمی ثبت‌شده در میز ارزیابی: {gradeDisplay.label}</span>
                      {officialEvaluation.scorePercent !== null &&
                        officialEvaluation.scorePercent !== undefined && (
                          <span className="tabular-nums">
                            امتیاز: {toPersianDigits(officialEvaluation.scorePercent)} / ۱۰۰
                          </span>
                        )}
                    </div>

                    {officialCriteria && (
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        {SKILL_CRITERIA_DEFINITIONS.map((c) => (
                          <div
                            key={c.key}
                            className="flex items-center justify-between rounded-[7px] bg-white/75 px-2 py-1 text-[10px] text-brand-text"
                          >
                            <span className="font-bold">{c.shortLabel}</span>
                            <span className="font-extrabold text-brand-primary tabular-nums">
                              {toPersianDigits(officialCriteria[c.key])} /{' '}
                              {toPersianDigits(
                                (officialEvaluation?.rubricVersion ?? 1) === 2
                                  ? c.maxPoints
                                  : 25
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {officialLifecycle && ['A', 'B', 'C'].includes(officialEvaluation.grade) && (
                      <div className="rounded-[8px] bg-white/80 p-2 text-[10.5px] text-brand-primary space-y-1">
                        <div className="flex items-center justify-between gap-1 font-bold">
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                            {officialLifecycle.isStagnantClosed ? (
                              <span className="text-rose-700">فعالیت راکد و بسته‌شده</span>
                            ) : (
                              <span>
                                این نقش-مهارت در این فعالیت تا{' '}
                                {toPersianDigits(officialLifecycle.remainingDays)} روز دیگر فعال است
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] text-status-gray tabular-nums">
                            اعتبار کل: {toPersianDigits(officialLifecycle.validityDays)} روز
                          </span>
                        </div>
                        {!officialLifecycle.isStagnantClosed && (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ui-border">
                            <div
                              className="h-full rounded-full bg-brand-primary"
                              style={{ width: `${officialLifecycle.progressPercent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {officialEvaluation.evaluatorNote && (
                      <p className="leading-5 opacity-95">{officialEvaluation.evaluatorNote}</p>
                    )}
                  </div>
                ) : (
                  currentLevel.isDefaultEstimate && (
                    <div className="text-[10px] font-normal text-status-gray">
                      سطح‌بندی پیش‌فرض (پس از ارزیابی رسمی در میز ارزیابی، سطح الف/ب/ج ثبت می‌شود)
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })()}

        {/* Granting / Attribution Reason + Official Evaluator Note from Evaluation Desk */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
            <Info className="h-4 w-4 text-brand-tertiary" />
            <span>دلیل اعطای این نقش-مهارت به کاربر</span>
          </div>
          <div className="rounded-[12px] border border-brand-primary/15 bg-ui-primary-soft/55 p-3 text-xs font-normal leading-6 text-brand-text space-y-2">
            <p>{roleSkill.reasonText}</p>
            {officialEvaluation?.evaluatorNote && (
              <div className="border-t border-brand-primary/15 pt-2 space-y-1">
                <div className="text-[11px] font-bold text-brand-primary">
                  نظر ارزیاب (ثبت‌شده در میز ارزیابی)
                  {officialEvaluation.evaluatedBy ? ` · ${officialEvaluation.evaluatedBy}` : ''}:
                </div>
                <p className="text-brand-text leading-6">{officialEvaluation.evaluatorNote}</p>
              </div>
            )}
          </div>
        </div>

        {/* Related Clickable Activity Cards */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-brand-primary">
            <span className="inline-flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-brand-tertiary" />
              <span>کارت‌های فعالیت مرتبط</span>
            </span>
            <span className="text-[11px] font-medium text-status-gray tabular-nums">
              {toPersianDigits(roleSkill.relatedActivities.length)} مورد
            </span>
          </div>

          <div className="space-y-2">
            {roleSkill.relatedActivities.map((act) => (
              <button
                key={act.cardId}
                type="button"
                onClick={() => {
                  onClose();
                  onSelectActivity(act);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-[12px] border border-ui-border bg-brand-surface p-3 text-right hover:border-brand-primary/40 hover:bg-ui-primary-soft/40 transition-colors duration-200 cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-xs font-bold text-brand-primary leading-5">
                    {act.title}
                  </div>
                  {act.detectedRole && (
                    <div className="text-[11px] font-normal text-status-gray truncate">
                      {act.detectedRole}
                    </div>
                  )}
                </div>
                <ChevronLeft className="h-4 w-4 shrink-0 text-status-gray" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
