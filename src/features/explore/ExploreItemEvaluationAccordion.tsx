import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Loader2, Send } from 'lucide-react';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { toPersianDigits } from '../../lib/normalization';
import {
  ExplorePeerEvaluationRecord,
  submitExplorePeerEvaluation,
} from '../../services/state-sync.service';

export interface EvaluatorIdentity {
  scopeKey: string;
  userId?: string;
  fullName: string;
  username?: string;
}

interface ExploreItemEvaluationAccordionProps {
  targetType: 'product' | 'environment' | 'activity' | 'user';
  targetId: string;
  targetTitle: string;
  activityItemId?: string;
  ownerUsername?: string;
  evaluator: EvaluatorIdentity;
  evaluations: ExplorePeerEvaluationRecord[];
  isOpen: boolean;
  onToggle: () => void;
  onEvaluationsUpdated: (
    targetKey: string,
    updatedList: ExplorePeerEvaluationRecord[]
  ) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const CRITERIA_META = [
  {
    key: 'quantity' as const,
    label: 'کمیت',
    hint: 'حجم، تداوم و گستره اثر یا فعالیت',
  },
  {
    key: 'quality' as const,
    label: 'کیفیت',
    hint: 'مهارت فنی، اجرا و استاندارد تولید',
  },
  {
    key: 'content' as const,
    label: 'محتوا',
    hint: 'ارتباط با تبلیغ دینی، عمق و اثرگذاری فرهنگی',
  },
  {
    key: 'environment' as const,
    label: 'محیط',
    hint: 'تناسب با محیط، مخاطب و جامعه هدف',
  },
];

function getScoreTierLabel(total: number): { label: string; className: string } {
  if (total >= 80) {
    return {
      label: 'سطح الف (ممتاز)',
      className: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    };
  }
  if (total >= 60) {
    return {
      label: 'سطح ب (خوب)',
      className: 'border-sky-300 bg-sky-50 text-sky-800',
    };
  }
  if (total >= 40) {
    return {
      label: 'سطح ج (مقدماتی)',
      className: 'border-amber-300 bg-amber-50 text-amber-800',
    };
  }
  return {
    label: 'نیازمند ارتقا',
    className: 'border-ui-border bg-ui-subtle text-status-gray',
  };
}

function formatPersianDateTime(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export const ExploreItemEvaluationTrigger: React.FC<{
  evaluations: ExplorePeerEvaluationRecord[];
  evaluatorScopeKey: string;
  isOpen: boolean;
  onToggle: () => void;
}> = ({ evaluations, evaluatorScopeKey, isOpen, onToggle }) => {
  const hasOwn = evaluations.some((ev) => ev.evaluatorScopeKey === evaluatorScopeKey);
  const avgScore = useMemo(() => {
    if (evaluations.length === 0) return null;
    const sum = evaluations.reduce((acc, ev) => acc + ev.totalScore, 0);
    return Math.round(sum / evaluations.length);
  }, [evaluations]);

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      title="ارزیابی ۴ مولفه‌ای"
      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-bold transition-colors ${
        isOpen
          ? 'border-brand-primary bg-brand-primary text-brand-surface'
          : hasOwn
          ? 'border-brand-gold/50 bg-ui-gold-soft text-brand-gold'
          : 'border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-subtle'
      }`}
    >
      <AssessmentIcon className="h-4 w-4 shrink-0" />
      <span>ارزیابی</span>
      {avgScore !== null && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
            isOpen ? 'bg-white/20 text-brand-surface' : 'bg-ui-subtle text-brand-primary'
          }`}
        >
          {toPersianDigits(avgScore)}/۱۰۰ ({toPersianDigits(evaluations.length)})
        </span>
      )}
      <ChevronDown
        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
          isOpen ? 'rotate-180' : ''
        }`}
      />
    </button>
  );
};

export const ExploreItemEvaluationAccordion: React.FC<
  ExploreItemEvaluationAccordionProps
> = ({
  targetType,
  targetId,
  targetTitle,
  activityItemId,
  ownerUsername,
  evaluator,
  evaluations,
  isOpen,
  onEvaluationsUpdated,
  onNotify,
}) => {
  const existingOwn = useMemo(
    () => evaluations.find((ev) => ev.evaluatorScopeKey === evaluator.scopeKey) || null,
    [evaluations, evaluator.scopeKey]
  );

  const [scores, setScores] = useState({
    quantity: existingOwn?.scores.quantity ?? 18,
    quality: existingOwn?.scores.quality ?? 18,
    content: existingOwn?.scores.content ?? 18,
    environment: existingOwn?.scores.environment ?? 18,
  });
  const [note, setNote] = useState(existingOwn?.note ?? '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (existingOwn) {
      setScores({ ...existingOwn.scores });
      setNote(existingOwn.note || '');
    }
  }, [existingOwn?.id, existingOwn?.updatedAt]);

  if (!isOpen) return null;

  const totalScore = scores.quantity + scores.quality + scores.content + scores.environment;
  const tier = getScoreTierLabel(totalScore);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const result = await submitExplorePeerEvaluation({
      targetType,
      targetId,
      targetTitle,
      activityItemId,
      ownerUsername,
      evaluatorScopeKey: evaluator.scopeKey,
      evaluatorUserId: evaluator.userId,
      evaluatorName: evaluator.fullName,
      evaluatorUsername: evaluator.username,
      scores,
      note,
    });
    setSubmitting(false);

    if (!result.ok || !result.evaluation) {
      onNotify('error', 'ثبت ارزیابی ناموفق بود', result.error);
      return;
    }

    const targetKey = `${targetType}:${targetId}`;
    onEvaluationsUpdated(targetKey, result.evaluationsForTarget || [result.evaluation]);
    onNotify(
      'success',
      existingOwn ? 'ارزیابی شما به‌روزرسانی شد' : 'ارزیابی شما با موفقیت ثبت شد',
      `امتیاز کل: ${toPersianDigits(result.evaluation.totalScore)} از ۱۰۰ (${tier.label})`
    );
  };

  return (
    <div
      data-eshragh-section={`explore-eval-accordion-${targetType}`}
      className="mt-2.5 space-y-3 rounded-[14px] border border-ui-border-strong bg-ui-subtle/70 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border pb-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
          <AssessmentIcon className="h-4 w-4 text-brand-tertiary" />
          <span>
            فرم ارزیابی ۴ مولفه‌ای{' '}
            {targetType === 'product'
              ? 'محصول'
              : targetType === 'environment'
              ? 'محیط'
              : targetType === 'user'
              ? 'فرد / کنشگر'
              : 'فعالیت'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-extrabold text-brand-primary tabular-nums">
            {toPersianDigits(totalScore)} / ۱۰۰
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${tier.className}`}
          >
            {tier.label}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {CRITERIA_META.map((item) => {
            const val = scores[item.key];
            return (
              <div
                key={item.key}
                className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-brand-primary">{item.label}</span>
                    <p className="text-[10px] text-status-gray">{item.hint}</p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-ui-primary-soft px-2 py-0.5 text-xs font-extrabold text-brand-primary tabular-nums">
                    {toPersianDigits(val)} / ۲۵
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={1}
                  value={val}
                  aria-label={`امتیاز ${item.label}`}
                  onChange={(ev) =>
                    setScores((prev) => ({
                      ...prev,
                      [item.key]: Number(ev.target.value),
                    }))
                  }
                  className="w-full accent-brand-primary cursor-pointer"
                />
              </div>
            );
          })}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-brand-primary">
            توضیحات و تحلیل ارزیاب
          </span>
          <textarea
            rows={2}
            maxLength={1500}
            value={note}
            onChange={(ev) => setNote(ev.target.value)}
            placeholder="نقاط قوت، نکات فنی و پیشنهادهای خود برای ارتقای این مورد را بنویسید..."
            className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-2.5 text-xs leading-5 text-brand-text placeholder:text-status-gray/70"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-status-gray">
            ارزیاب: <strong className="text-brand-primary">{evaluator.fullName}</strong>
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : existingOwn ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>{existingOwn ? 'به‌روزرسانی ارزیابی' : 'ثبت ارزیابی'}</span>
          </button>
        </div>
      </form>

      {/* Recorded Evaluations History */}
      {evaluations.length > 0 && (
        <div className="space-y-2 border-t border-ui-border pt-2.5">
          <div className="text-[11px] font-bold text-brand-primary tabular-nums">
            ارزیابی‌های ثبت‌شده ({toPersianDigits(evaluations.length)} مورد)
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {evaluations.map((ev) => {
              const evTier = getScoreTierLabel(ev.totalScore);
              return (
                <div
                  key={ev.id}
                  className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-xs">
                      <strong className="font-bold text-brand-primary">{ev.evaluatorName}</strong>
                      {ev.evaluatorUsername && (
                        <bdi dir="ltr" className="text-[10px] text-status-gray">
                          @{ev.evaluatorUsername}
                        </bdi>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${evTier.className}`}
                      >
                        {toPersianDigits(ev.totalScore)} / ۱۰۰
                      </span>
                      {ev.updatedAt && (
                        <span className="text-[10px] text-status-gray">
                          {formatPersianDateTime(ev.updatedAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1 text-center text-[10px] tabular-nums">
                    <div className="rounded-md bg-ui-subtle px-1 py-1">
                      <span className="text-status-gray">کمیت: </span>
                      <strong className="text-brand-primary">
                        {toPersianDigits(ev.scores.quantity)}
                      </strong>
                    </div>
                    <div className="rounded-md bg-ui-subtle px-1 py-1">
                      <span className="text-status-gray">کیفیت: </span>
                      <strong className="text-brand-primary">
                        {toPersianDigits(ev.scores.quality)}
                      </strong>
                    </div>
                    <div className="rounded-md bg-ui-subtle px-1 py-1">
                      <span className="text-status-gray">محتوا: </span>
                      <strong className="text-brand-primary">
                        {toPersianDigits(ev.scores.content)}
                      </strong>
                    </div>
                    <div className="rounded-md bg-ui-subtle px-1 py-1">
                      <span className="text-status-gray">محیط: </span>
                      <strong className="text-brand-primary">
                        {toPersianDigits(ev.scores.environment)}
                      </strong>
                    </div>
                  </div>

                  {ev.note && (
                    <p className="text-[11px] leading-5 text-brand-text/90">{ev.note}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
