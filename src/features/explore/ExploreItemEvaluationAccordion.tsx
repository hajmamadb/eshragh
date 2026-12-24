import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Ban,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  Users,
} from 'lucide-react';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { toPersianDigits } from '../../lib/normalization';
import {
  addPeerReviewCommentInDb,
  auditPeerEvaluationInDb,
  ExplorePeerEvaluationRecord,
  fetchUserPeerStandingFromDb,
  submitExplorePeerEvaluation,
  vetoPeerEvaluationInDb,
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
  { key: 'quantity' as const, label: 'کمیت', hint: 'حجم، تداوم و گستره اثر یا فعالیت' },
  { key: 'quality' as const, label: 'کیفیت', hint: 'مهارت فنی، اجرا و استاندارد تولید' },
  { key: 'content' as const, label: 'محتوا', hint: 'ارتباط با تبلیغ دینی، عمق و اثرگذاری فرهنگی' },
  { key: 'environment' as const, label: 'محیط', hint: 'تناسب با محیط، مخاطب و جامعه هدف' },
];

const TIER_BADGE: Record<
  'A' | 'B' | 'C' | 'public',
  { label: string; cls: string; weightFallback: number }
> = {
  A: {
    label: 'ارزیاب سطح الف',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    weightFallback: 3,
  },
  B: {
    label: 'ارزیاب سطح ب',
    cls: 'border-sky-300 bg-sky-50 text-sky-800',
    weightFallback: 2,
  },
  C: {
    label: 'ارزیاب سطح ج',
    cls: 'border-amber-300 bg-amber-50 text-amber-800',
    weightFallback: 1.5,
  },
  public: {
    label: 'کاربر عمومی',
    cls: 'border-slate-200 bg-slate-100 text-slate-700',
    weightFallback: 1,
  },
};

export function computeWeightedCardScore(evaluations: ExplorePeerEvaluationRecord[]): {
  weightedAverage: number | null;
  activeCount: number;
  evaluatorCount: number;
  publicCount: number;
  vetoedCount: number;
} {
  const active = evaluations.filter((e) => !e.vetoed);
  const vetoedCount = evaluations.length - active.length;
  const evaluatorCount = active.filter((e) => e.reviewBox === 'evaluator').length;
  const publicCount = active.length - evaluatorCount;
  if (active.length === 0) {
    return { weightedAverage: null, activeCount: 0, evaluatorCount: 0, publicCount: 0, vetoedCount };
  }
  let wSum = 0;
  let wTotal = 0;
  for (const ev of active) {
    const w = Number(ev.weight || 1);
    wSum += Number(ev.totalScore || 0) * w;
    wTotal += w;
  }
  const weightedAverage = wTotal > 0 ? Math.round((wSum / wTotal) * 10) / 10 : null;
  return {
    weightedAverage,
    activeCount: active.length,
    evaluatorCount,
    publicCount,
    vetoedCount,
  };
}

function getScoreTierLabel(total: number): { label: string; className: string } {
  if (total >= 81) {
    return { label: 'سطح الف (ممتاز)', className: 'border-emerald-300 bg-emerald-50 text-emerald-800' };
  }
  if (total >= 61) {
    return { label: 'سطح ب (خوب)', className: 'border-sky-300 bg-sky-50 text-sky-800' };
  }
  if (total >= 41) {
    return { label: 'سطح ج (متوسط)', className: 'border-amber-300 bg-amber-50 text-amber-800' };
  }
  return { label: 'نیازمند ارتقا', className: 'border-ui-border bg-ui-subtle text-status-gray' };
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
  const summary = useMemo(() => computeWeightedCardScore(evaluations), [evaluations]);

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      title="ارزیابی وزنی، نقد ارزیابان و نظرات عمومی"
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
      {summary.weightedAverage !== null && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
            isOpen ? 'bg-white/20 text-brand-surface' : 'bg-ui-subtle text-brand-primary'
          }`}
        >
          {toPersianDigits(summary.weightedAverage)}/۱۰۰ ({toPersianDigits(summary.activeCount)})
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
  const [activeBoxTab, setActiveBoxTab] = useState<'evaluator' | 'public'>('evaluator');
  const [myTier, setMyTier] = useState<'A' | 'B' | 'C' | 'public'>('public');
  const [myEntityRoleLabel, setMyEntityRoleLabel] = useState('کنشگر');
  const [canEvaluateInBox, setCanEvaluateInBox] = useState(false);
  const [canVetoPublic, setCanVetoPublic] = useState(false);
  const [canAuditAny, setCanAuditAny] = useState(false);
  const [auditOpenId, setAuditOpenId] = useState<string | null>(null);
  const [auditScore, setAuditScore] = useState<number>(85);
  const [auditVerdict, setAuditVerdict] = useState<
    'endorsed' | 'needs_revision' | 'vetoed_from_avg' | 'rejected'
  >('endorsed');
  const [auditNote, setAuditNote] = useState('');
  const [auditingId, setAuditingId] = useState<string | null>(null);
  const [roleTagOptions, setRoleTagOptions] = useState<string[]>([
    'آفرینشگر و طراح گرافیک',
    'توزیع‌گر و مدیر رسانه',
    'مستندساز و تدوین‌گر',
    'نویسنده و روایتگر',
    'توسعه‌دهنده ابزار دیجیتال',
    'پژوهشگر و محتواساز دینی',
    'پیشران و راهبر پویش',
  ]);
  const [dailyCapInfo, setDailyCapInfo] = useState({ used: 0, cap: 25 });
  const [weightsInfo, setWeightsInfo] = useState({ A: 3, B: 2, C: 1.5, public: 1 });

  // Form states
  const [scores, setScores] = useState({ quantity: 18, quality: 18, content: 18, environment: 18 });
  const [publicStars, setPublicStars] = useState<number>(4);
  const [hoverStars, setHoverStars] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [selectedRoleTag, setSelectedRoleTag] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Comment input per evaluator review
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentingId, setCommentingId] = useState<string | null>(null);
  const [vetoingId, setVetoingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    void fetchUserPeerStandingFromDb({
      userKey: evaluator.username || evaluator.scopeKey,
      scopeKey: evaluator.scopeKey,
      userId: evaluator.userId,
    }).then((res) => {
      if (!mounted || !res) return;
      setMyTier(res.standing.evaluatorTier);
      setMyEntityRoleLabel(res.standing.entityRoleLabel || 'کنشگر');
      setCanEvaluateInBox(Boolean(res.standing.canEvaluateInEvaluatorBox));
      setCanVetoPublic(Boolean(res.standing.canVetoPublicComments));
      setCanAuditAny(Boolean(res.standing.canAuditAndVetoAnyEvaluation));
      setDailyCapInfo({
        used: res.standing.dailyCommentPointsUsed,
        cap: res.standing.dailyCommentPointsCap,
      });
      if (res.config?.specialistRoleTagOptions?.length) {
        setRoleTagOptions(res.config.specialistRoleTagOptions);
      }
      if (res.config?.weights) {
        setWeightsInfo(res.config.weights);
      }
      if (!res.standing.canEvaluateInEvaluatorBox) {
        setActiveBoxTab('public');
      }
    });
    return () => {
      mounted = false;
    };
  }, [isOpen, evaluator.scopeKey, evaluator.userId, evaluator.username]);

  const summary = useMemo(() => computeWeightedCardScore(evaluations), [evaluations]);
  const evaluatorReviews = useMemo(
    () => evaluations.filter((e) => e.reviewBox === 'evaluator'),
    [evaluations]
  );
  const publicReviews = useMemo(
    () => evaluations.filter((e) => e.reviewBox !== 'evaluator'),
    [evaluations]
  );

  if (!isOpen) return null;

  const isOfficialEvaluator = canEvaluateInBox;
  const isGradeA = canVetoPublic;
  const formTotal = scores.quantity + scores.quality + scores.content + scores.environment;
  const formTier = getScoreTierLabel(formTotal);
  const targetKey = `${targetType}:${targetId}`;

  const handleSubmitMetaAudit = async (reviewId: string) => {
    setAuditingId(reviewId);
    const res = await auditPeerEvaluationInDb(reviewId, {
      auditorScopeKey: evaluator.scopeKey,
      auditorUserId: evaluator.userId,
      auditorName: evaluator.fullName,
      accuracyScore: auditScore,
      verdict: auditVerdict,
      note: auditNote,
    });
    setAuditingId(null);
    if (!res.ok) {
      onNotify('error', 'خطا در ثبت ارزیابیِ ارزیابی', res.error);
      return;
    }
    if (res.evaluationsForTarget) {
      onEvaluationsUpdated(targetKey, res.evaluationsForTarget);
    }
    setAuditOpenId(null);
    setAuditNote('');
    onNotify(
      'success',
      auditVerdict === 'rejected'
        ? 'ارزیابی به‌طور کامل رد و از معدل حذف شد'
        : auditVerdict === 'vetoed_from_avg'
        ? 'ارزیابی وتو شد و در متوسط امتیاز لحاظ نمی‌شود'
        : 'ارزیابیِ کارشناس رسمی ثبت شد'
    );
  };

  const handleSubmitReview = async (e: React.FormEvent, box: 'evaluator' | 'public') => {
    e.preventDefault();
    setSubmitting(true);
    const effectiveScores =
      box === 'public'
        ? {
            quantity: publicStars * 5,
            quality: publicStars * 5,
            content: publicStars * 5,
            environment: publicStars * 5,
          }
        : scores;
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
      reviewBox: box,
      roleTag: box === 'evaluator' ? selectedRoleTag : undefined,
      scores: effectiveScores,
      note,
    });
    setSubmitting(false);

    if (!result.ok || !result.evaluation) {
      onNotify('error', 'ثبت ارزیابی ناموفق بود', result.error);
      return;
    }

    onEvaluationsUpdated(targetKey, result.evaluationsForTarget || [result.evaluation]);
    setNote('');
    setSelectedRoleTag('');

    const extras: string[] = [];
    if (result.evaluation.reviewerPointsDelta) {
      extras.push(`+${toPersianDigits(result.evaluation.reviewerPointsDelta)} امتیاز برای شما`);
    }
    if (result.evaluation.badgeGranted?.granted) {
      extras.push(`نشان تخصصی «${result.evaluation.badgeGranted.roleTag}» اعطا شد!`);
    }
    onNotify(
      'success',
      box === 'evaluator' ? 'نقد و بررسی ارزیاب ثبت شد' : 'نظر و امتیاز عمومی شما ثبت شد',
      `نمره ثبت‌شده: ${toPersianDigits(result.evaluation.totalScore)}/۱۰۰ (ضریب ×${toPersianDigits(
        result.evaluation.weight || 1
      )})${extras.length ? ` · ${extras.join(' · ')}` : ''}`
    );
  };

  const handleAddComment = async (reviewId: string) => {
    const body = (commentDrafts[reviewId] || '').trim();
    if (!body) return;
    setCommentingId(reviewId);
    const res = await addPeerReviewCommentInDb(reviewId, {
      authorScopeKey: evaluator.scopeKey,
      authorUserId: evaluator.userId,
      authorName: evaluator.fullName,
      body,
    });
    setCommentingId(null);
    if (!res.ok || !res.comment) {
      onNotify('error', 'خطا در ثبت دیدگاه', res.error);
      return;
    }
    const nextList = evaluations.map((ev) =>
      ev.id === reviewId
        ? { ...ev, comments: [...(ev.comments || []), res.comment!] }
        : ev
    );
    onEvaluationsUpdated(targetKey, nextList);
    setCommentDrafts((prev) => ({ ...prev, [reviewId]: '' }));
    onNotify(
      'success',
      'دیدگاه شما زیر نقد ثبت شد',
      res.pointsAwarded ? `+${toPersianDigits(res.pointsAwarded)} امتیاز دریافت کردید` : undefined
    );
  };

  const handleToggleVeto = async (rev: ExplorePeerEvaluationRecord) => {
    setVetoingId(rev.id);
    const nextVeto = !rev.vetoed;
    const res = await vetoPeerEvaluationInDb(rev.id, {
      vetoed: nextVeto,
      actorScopeKey: evaluator.scopeKey,
      actorUserId: evaluator.userId,
      actorName: evaluator.fullName,
      reason: nextVeto ? 'وتو توسط ارزیاب سطح الف' : '',
    });
    setVetoingId(null);
    if (!res.ok) {
      onNotify('error', 'خطا در اعمال وتو', res.error);
      return;
    }
    if (res.evaluationsForTarget) {
      onEvaluationsUpdated(targetKey, res.evaluationsForTarget);
    }
    onNotify(
      'info',
      nextVeto ? 'این نظر عمومی وتو شد و از معدل کارت حذف گردید' : 'وتوی این نظر لغو شد'
    );
  };

  return (
    <div
      data-eshragh-section={`explore-eval-accordion-${targetType}`}
      className="mt-2.5 space-y-3 rounded-[14px] border border-ui-border-strong bg-ui-subtle/70 p-3.5"
      dir="rtl"
    >
      {/* Weighted Score Summary Banner */}
      <div className="rounded-[12px] border border-indigo-200 bg-white p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-brand-primary">
            <AssessmentIcon className="h-4 w-4 text-brand-tertiary" />
            <span>
              میانگین وزنی امتیازات کارت:{' '}
              {summary.weightedAverage !== null
                ? `${toPersianDigits(summary.weightedAverage)} از ۱۰۰`
                : 'هنوز ثبت نشده'}
            </span>
          </div>
          {summary.weightedAverage !== null && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                getScoreTierLabel(summary.weightedAverage).className
              }`}
            >
              {getScoreTierLabel(summary.weightedAverage).label}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2 text-[10.5px] text-slate-600">
          <span>
            نقد ارزیابان: <strong>{toPersianDigits(summary.evaluatorCount)}</strong> (ضرایب الف ×
            {toPersianDigits(weightsInfo.A)} · ب ×{toPersianDigits(weightsInfo.B)} · ج ×
            {toPersianDigits(weightsInfo.C)})
          </span>
          <span>·</span>
          <span>
            نظرات عمومی: <strong>{toPersianDigits(summary.publicCount)}</strong> (ضریب ×
            {toPersianDigits(weightsInfo.public)})
          </span>
          {summary.vetoedCount > 0 && (
            <>
              <span>·</span>
              <span className="text-rose-600 font-semibold">
                وتوشده: {toPersianDigits(summary.vetoedCount)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Box Switcher Tabs */}
      <div className="grid grid-cols-2 gap-1.5 rounded-[11px] bg-white p-1 border border-ui-border">
        <button
          type="button"
          onClick={() => setActiveBoxTab('evaluator')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-[9px] py-2 text-xs font-bold transition ${
            activeBoxTab === 'evaluator'
              ? 'bg-indigo-700 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Award className="h-3.5 w-3.5" />
          <span>نقد ارزیابان ({toPersianDigits(evaluatorReviews.length)})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveBoxTab('public')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-[9px] py-2 text-xs font-bold transition ${
            activeBoxTab === 'public'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>نظرات عمومی ({toPersianDigits(publicReviews.length)})</span>
        </button>
      </div>

      {/* BOX 1: EVALUATORS ONLY CRITIQUE BOX */}
      {activeBoxTab === 'evaluator' && (
        <div className="space-y-3">
          {/* Existing Evaluator Critiques + Threaded Comments */}
          {evaluatorReviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-3 text-center text-[11px] text-slate-500">
              هنوز نقدی در باکس ارزیابان سامانه ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-2.5">
              {evaluatorReviews.map((rev) => {
                const tKey = rev.evaluatorTier || 'C';
                const tMeta = TIER_BADGE[tKey];
                return (
                  <div
                    key={rev.id}
                    className={`rounded-xl border p-3 space-y-2 text-xs ${
                      rev.vetoed
                        ? 'border-rose-300 bg-rose-50/50 opacity-85'
                        : 'border-indigo-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className={rev.vetoed ? 'line-through text-slate-500' : 'text-slate-900'}>
                          {rev.evaluatorName}
                        </strong>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${tMeta.cls}`}
                        >
                          {tMeta.label} (×{toPersianDigits(rev.weight || tMeta.weightFallback)})
                        </span>
                        {rev.vetoed && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            <ShieldAlert className="h-3 w-3" />
                            {rev.vetoMode === 'rejected'
                              ? `رد کامل‌شده (${rev.vetoedBy})`
                              : `وتو از معدل (${rev.vetoedBy})`}
                          </span>
                        )}
                        {rev.roleTag && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            <Tag className="h-2.5 w-2.5" />
                            تگ نقش: {rev.roleTag}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-lg px-2 py-0.5 text-xs font-black tabular-nums ${
                            rev.vetoed
                              ? 'bg-rose-100 text-rose-700 line-through'
                              : 'bg-indigo-50 text-indigo-800'
                          }`}
                        >
                          {toPersianDigits(rev.totalScore)} / ۱۰۰
                        </span>
                        {canAuditAny && (
                          <button
                            type="button"
                            onClick={() => {
                              setAuditOpenId(auditOpenId === rev.id ? null : rev.id);
                              setAuditVerdict(rev.vetoed ? 'endorsed' : 'vetoed_from_avg');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-purple-300 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800 hover:bg-purple-100"
                          >
                            <ShieldAlert className="h-3 w-3" />
                            ارزیابیِ ارزیابی / وتو
                          </button>
                        )}
                      </div>
                    </div>

                    {rev.note && (
                      <p className={`leading-5 ${rev.vetoed ? 'line-through text-slate-500' : 'text-slate-700'}`}>
                        {rev.note}
                      </p>
                    )}

                    {/* Official Expert Meta-Audits History */}
                    {rev.metaAudits && rev.metaAudits.length > 0 && (
                      <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-2 space-y-1 text-[11px]">
                        {rev.metaAudits.map((aud) => (
                          <div key={aud.id} className="flex flex-wrap items-center justify-between gap-1 text-purple-900">
                            <span>
                              <strong>{aud.auditorName}</strong> (دقت: {toPersianDigits(aud.accuracyScore)}/۱۰۰ ·{' '}
                              {aud.verdict === 'rejected'
                                ? 'رد کامل'
                                : aud.verdict === 'vetoed_from_avg'
                                ? 'وتو از معدل'
                                : aud.verdict === 'needs_revision'
                                ? 'نیازمند اصلاح'
                                : 'تأیید کارشناس رسمی'}
                              ){aud.note ? `: ${aud.note}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Official Expert / GM / Developer Meta-Audit Inline Panel */}
                    {canAuditAny && auditOpenId === rev.id && (
                      <div className="rounded-xl border border-purple-300 bg-purple-50/70 p-2.5 space-y-2 text-[11px]">
                        <div className="font-bold text-purple-900">
                          ارزیابیِ ارزیابی توسط {myEntityRoleLabel} (تأیید، وتو از معدل یا رد کامل):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="space-y-0.5">
                            <span className="text-slate-600">امتیاز دقت ارزیاب (۰ تا ۱۰۰)</span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={auditScore}
                              onChange={(e) => setAuditScore(Number(e.target.value))}
                              className="w-full rounded-lg border border-purple-200 bg-white px-2.5 py-1 font-bold"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-slate-600">تصمیم نهایی روی این ارزیابی</span>
                            <select
                              value={auditVerdict}
                              onChange={(e) =>
                                setAuditVerdict(
                                  e.target.value as
                                    | 'endorsed'
                                    | 'needs_revision'
                                    | 'vetoed_from_avg'
                                    | 'rejected'
                                )
                              }
                              className="w-full rounded-lg border border-purple-200 bg-white px-2.5 py-1 font-bold"
                            >
                              <option value="endorsed">تأیید ارزیابی (لحاظ در معدل)</option>
                              <option value="needs_revision">نیازمند اصلاح</option>
                              <option value="vetoed_from_avg">وتو (حذف از متوسط امتیاز کارت)</option>
                              <option value="rejected">رد کامل ارزیابی</option>
                            </select>
                          </label>
                        </div>
                        <input
                          type="text"
                          placeholder="توضیح یا دلیل کارشناس رسمی..."
                          value={auditNote}
                          onChange={(e) => setAuditNote(e.target.value)}
                          className="w-full rounded-lg border border-purple-200 bg-white px-2.5 py-1.5"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAuditOpenId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-600"
                          >
                            انصراف
                          </button>
                          <button
                            type="button"
                            disabled={auditingId === rev.id}
                            onClick={() => void handleSubmitMetaAudit(rev.id)}
                            className="rounded-lg bg-purple-700 px-3 py-1 font-bold text-white hover:bg-purple-800 disabled:opacity-50"
                          >
                            {auditingId === rev.id ? 'در حال ثبت...' : 'ثبت تصمیم کارشناس رسمی'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 text-[10px] text-slate-400">
                      <span>کمیت: {toPersianDigits(rev.scores.quantity)}</span>
                      <span>کیفیت: {toPersianDigits(rev.scores.quality)}</span>
                      <span>محتوا: {toPersianDigits(rev.scores.content)}</span>
                      <span>محیط: {toPersianDigits(rev.scores.environment)}</span>
                      <span>· {formatPersianDateTime(rev.createdAt)}</span>
                    </div>

                    {/* Threaded Comments under this critique */}
                    <div className="border-t border-slate-100 pt-2 space-y-1.5">
                      {(rev.comments || []).map((cm) => (
                        <div
                          key={cm.id}
                          className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700"
                        >
                          <strong className="text-slate-900">{cm.authorName}: </strong>
                          <span>{cm.body}</span>
                        </div>
                      ))}
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={commentDrafts[rev.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                          }
                          placeholder="ثبت دیدگاه روی این نقد و بررسی..."
                          className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={commentingId === rev.id || !(commentDrafts[rev.id] || '').trim()}
                          onClick={() => void handleAddComment(rev.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-900 disabled:opacity-40"
                        >
                          <MessageSquare className="h-3 w-3" />
                          ارسال
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Evaluator Submit Form (Only A/B/C Evaluators, supports 2nd/multiple critiques!) */}
          {isOfficialEvaluator ? (
            <form
              onSubmit={(e) => void handleSubmitReview(e, 'evaluator')}
              className="rounded-xl border border-indigo-200 bg-white p-3 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-indigo-800 flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" />
                  ثبت نقد و بررسی جدید ({TIER_BADGE[myTier].label} · ضریب ×
                  {toPersianDigits(weightsInfo[myTier])})
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${formTier.className}`}>
                  {toPersianDigits(formTotal)}/۱۰۰ · {formTier.label}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CRITERIA_META.map((item) => (
                  <div key={item.key} className="rounded-lg border border-slate-200 p-2 space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-bold text-slate-800">{item.label}</span>
                      <span className="font-extrabold text-indigo-700">
                        {toPersianDigits(scores[item.key])}/۲۵
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      value={scores[item.key]}
                      onChange={(e) =>
                        setScores((p) => ({ ...p, [item.key]: Number(e.target.value) }))
                      }
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                ))}
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-slate-700 flex items-center gap-1">
                  <Tag className="h-3.5 w-3.5 text-amber-600" />
                  تگ کردن نشان نقش تخصصی روی این کارت (۵ کارت مختلف = اخذ نشان تخصصی)
                </span>
                <select
                  value={selectedRoleTag}
                  onChange={(e) => setSelectedRoleTag(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold"
                >
                  <option value="">— بدون تگ نقش تخصصی (اختیاری) —</option>
                  {roleTagOptions.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </label>

              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="متن نقد و بررسی تخصصی شما (ثبت نقد دوم نیز مجاز است)..."
                className="w-full rounded-lg border border-slate-300 p-2 text-xs"
              />

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-4 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                <span>ثبت نقد و نمره ارزیاب</span>
              </button>
            </form>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
              نقش فعلی شما: <strong>{myEntityRoleLabel}</strong> — ثبت ارزیابی تخصصی مخصوص کارشناسان رسمی، مدیران و کنشگران سطح الف و ب (برای ارزیابی سطوح پایین‌تر) است. کنشگران سطح ج و د و سایر کاربران می‌توانند در تب «نظرات عمومی» امتیاز ستاره‌ای (۱ تا ۵) و دیدگاه ثبت کنند.
            </div>
          )}
        </div>
      )}

      {/* BOX 2: PUBLIC USERS EVALUATION & COMMENTS BOX (WEIGHT 1 + GRADE-A VETO) */}
      {activeBoxTab === 'public' && (
        <div className="space-y-3">
          {publicReviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-3 text-center text-[11px] text-slate-500">
              هنوز نظر عمومی توسط کاربران ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-2">
              {publicReviews.map((rev) => (
                <div
                  key={rev.id}
                  className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                    rev.vetoed
                      ? 'border-rose-200 bg-rose-50/60 opacity-80'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className={rev.vetoed ? 'line-through text-slate-500' : 'text-slate-900'}>
                        {rev.evaluatorName}
                      </strong>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        کاربر عمومی (×{toPersianDigits(rev.weight || 1)})
                      </span>
                      {rev.vetoed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          <ShieldAlert className="h-3 w-3" />
                          وتوشده توسط ارزیاب الف ({rev.vetoedBy})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(() => {
                        const starsCount = Math.max(1, Math.min(5, Math.round((rev.totalScore || 0) / 20)));
                        return (
                          <span
                            title={`${toPersianDigits(starsCount)} از ۵ ستاره (${toPersianDigits(rev.totalScore)}/۱۰۰)`}
                            className={`inline-flex items-center gap-0.5 rounded-lg px-2 py-0.5 text-xs font-black tabular-nums ${
                              rev.vetoed
                                ? 'bg-rose-100 text-rose-700 line-through opacity-60'
                                : 'bg-amber-50 border border-amber-200 text-amber-600'
                            }`}
                          >
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`h-3 w-3 ${
                                  s <= starsCount
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-300'
                                }`}
                              />
                            ))}
                            <span className="ms-1 text-[10px] text-slate-700">
                              {toPersianDigits(starsCount)}/۵
                            </span>
                          </span>
                        );
                      })()}
                      {isGradeA && (
                        <button
                          type="button"
                          disabled={vetoingId === rev.id}
                          onClick={() => void handleToggleVeto(rev)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                            rev.vetoed
                              ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                          }`}
                        >
                          {rev.vetoed ? (
                            <>
                              <RotateCcw className="h-3 w-3" /> لغو وتو
                            </>
                          ) : (
                            <>
                              <Ban className="h-3 w-3" /> وتو (سطح الف)
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  {rev.note && (
                    <p className={`leading-5 ${rev.vetoed ? 'line-through text-slate-500' : 'text-slate-700'}`}>
                      {rev.note}
                    </p>
                  )}
                  <div className="text-[10px] text-slate-400">
                    {formatPersianDateTime(rev.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Public User Submit Form */}
          <form
            onSubmit={(e) => void handleSubmitReview(e, 'public')}
            className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800">
                ثبت نظر و امتیاز عمومی (ضریب ×{toPersianDigits(weightsInfo.public)})
              </span>
              <span className="text-[10px] text-slate-500">
                سقف امتیاز روزانه نظردهی: {toPersianDigits(dailyCapInfo.used)} از{' '}
                {toPersianDigits(dailyCapInfo.cap)}
              </span>
            </div>

            {/* 1 to 5 Star Rating Picker for Public Users */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800">
                امتیاز ستاره‌ای شما (۱ تا ۵ ستاره):
              </div>
              <div className="flex items-center gap-1" dir="ltr">
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const active = (hoverStars ?? publicStars) >= starVal;
                  return (
                    <button
                      key={starVal}
                      type="button"
                      onMouseEnter={() => setHoverStars(starVal)}
                      onMouseLeave={() => setHoverStars(null)}
                      onClick={() => setPublicStars(starVal)}
                      aria-label={`${toPersianDigits(starVal)} ستاره`}
                      className="p-1 transition-transform hover:scale-110 cursor-pointer"
                    >
                      <Star
                        className={`h-6 w-6 transition-colors ${
                          active
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-300 hover:text-amber-300'
                        }`}
                      />
                    </button>
                  );
                })}
                <span className="ms-2 rounded-lg bg-white border border-amber-200 px-2 py-0.5 text-xs font-extrabold text-amber-800" dir="rtl">
                  {toPersianDigits(publicStars)} از ۵ ستاره ({toPersianDigits(publicStars * 20)}/۱۰۰)
                </span>
              </div>
            </div>

            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="دیدگاه و ارزیابی خود را درباره این کارت بنویسید..."
              className="w-full rounded-lg border border-slate-300 p-2 text-xs"
            />

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              <span>ثبت نظر و امتیاز عمومی ({toPersianDigits(publicStars)} ستاره)</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
