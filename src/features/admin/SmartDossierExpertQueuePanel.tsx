import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { smartDossierService } from '../../services/smart-dossier.service';
import {
  calculateWeightedDossierScore,
  DEFAULT_SMART_DOSSIER_POLICY,
  resolveEffectiveWeights,
} from '../../lib/smart-dossier-engine';
import type {
  InitialVerificationStatus,
  SmartDossierPolicyConfig,
  SmartSkillCatalogEntry,
  SmartSkillDossierCase,
  SmartWeightedIndicatorScores,
  VerificationFieldDecision,
  VerificationQueueItem,
} from '../../types/smart-dossier';
import { FieldVerificationBadge } from '../../components/ui/FieldVerificationBadge';

interface SmartDossierExpertQueuePanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const STATUS_LABELS: Record<InitialVerificationStatus, { label: string; cls: string }> = {
  pending: { label: 'در انتظار بررسی', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  approved: { label: 'تأیید احراز اولیه', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  rejected: { label: 'رد شد', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  referred: { label: 'ارجاع برای بررسی بیشتر', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  needs_revision: { label: 'اصلاح و تکمیل مدارک', cls: 'bg-orange-50 text-orange-800 border-orange-200' },
};

export const SmartDossierExpertQueuePanel: React.FC<SmartDossierExpertQueuePanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [cases, setCases] = useState<SmartSkillDossierCase[]>([]);
  const [policy, setPolicy] = useState<SmartDossierPolicyConfig>(DEFAULT_SMART_DOSSIER_POLICY);
  const [catalog, setCatalog] = useState<SmartSkillCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'score_desc' | 'score_asc' | 'confidence_desc'>('newest');
  const [searchText, setSearchText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Stage 1 form state
  const [verifyStatus, setVerifyStatus] = useState<InitialVerificationStatus>('approved');
  const [missingNote, setMissingNote] = useState('');
  const [correctedSkillId, setCorrectedSkillId] = useState('');
  const [savingVerify, setSavingVerify] = useState(false);

  // Stage 2 form state
  const [scores, setScores] = useState<SmartWeightedIndicatorScores>({
    content: 75,
    medium: 75,
    quality: 75,
    impact: 75,
  });
  const [evaluatorNote, setEvaluatorNote] = useState('');
  const [savingEval, setSavingEval] = useState(false);

  // Per-field queue items for active case
  const [caseQueueItems, setCaseQueueItems] = useState<VerificationQueueItem[]>([]);
  const [fieldNoteDrafts, setFieldNoteDrafts] = useState<Record<string, string>>({});
  const [reviewingFieldId, setReviewingFieldId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [caseList, pol, cat] = await Promise.all([
        smartDossierService.listCases(),
        smartDossierService.getPolicy(),
        smartDossierService.listCatalog(),
      ]);
      setCases(caseList);
      setPolicy(pol);
      setCatalog(cat);
      if (caseList.length > 0 && !selectedId) {
        setSelectedId(caseList[0].id);
      }
    } catch (err) {
      onNotify(
        'error',
        'خطا در بارگذاری پرونده‌های هوشمند',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredCases = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== 'all' && c.initialVerificationStatus !== statusFilter) return false;
      if (roleFilter !== 'all' && c.role !== roleFilter) return false;
      if (q) {
        const hay = `${c.id} ${c.userFullName} ${c.userPhone} ${c.role} ${c.domain} ${c.specialty} ${c.tendency} ${c.userLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).slice().sort((a, b) => {
      const tA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const tB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      if (sortBy === 'oldest') return tA - tB;
      if (sortBy === 'score_desc') return (b.finalScore ?? -1) - (a.finalScore ?? -1);
      if (sortBy === 'score_asc') return (a.finalScore ?? 999) - (b.finalScore ?? 999);
      if (sortBy === 'confidence_desc') return (b.aiConfidence || 0) - (a.aiConfidence || 0);
      return tB - tA;
    });
  }, [cases, statusFilter, roleFilter, sortBy, searchText]);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === selectedId) || null,
    [cases, selectedId]
  );

  useEffect(() => {
    if (!activeCase) return;
    setVerifyStatus(
      activeCase.initialVerificationStatus === 'pending'
        ? 'approved'
        : activeCase.initialVerificationStatus
    );
    setMissingNote(activeCase.missingDocumentsNote || '');
    setCorrectedSkillId(activeCase.skillId || '');
    setScores(
      activeCase.indicatorScores || { content: 75, medium: 75, quality: 75, impact: 75 }
    );
    setEvaluatorNote(activeCase.evaluatorNote || '');
    void smartDossierService
      .listQueue({ caseId: activeCase.id })
      .then(setCaseQueueItems)
      .catch(() => setCaseQueueItems([]));
  }, [activeCase?.id]);

  const handleReviewFieldItem = async (
    item: VerificationQueueItem,
    decision: VerificationFieldDecision
  ) => {
    const note = (fieldNoteDrafts[item.fieldItemId] || '').trim();
    if (decision === 'rejected' && !note) {
      onNotify('error', 'دلیل رد الزامی است', 'لطفاً پیش از رد مؤلفه، توضیح خود را بنویسید.');
      return;
    }
    setReviewingFieldId(item.fieldItemId);
    try {
      const res = await smartDossierService.reviewFieldItem(item.fieldItemId, {
        reviewerName: reviewerName || 'کارشناس احراز',
        decision,
        reviewerNote: note,
        specialistType: decision === 'referred_to_specialist' ? 'کارشناس تخصصی حوزه' : undefined,
        referralReason: decision === 'referred_to_specialist' ? note || 'نیازمند نظر کارشناس تخصصی' : undefined,
      });
      setCaseQueueItems((prev) =>
        prev.map((q) => (q.fieldItemId === res.item.fieldItemId ? res.item : q))
      );
      setCases((prev) => prev.map((c) => (c.id === res.case.id ? res.case : c)));
      onNotify(
        'success',
        `وضعیت «${item.label}» ثبت شد`,
        res.pointsAwardedNow > 0
          ? `تأیید شد و +${res.pointsAwardedNow} امتیاز احراز برای کاربر ثبت گردید.`
          : 'تصمیم کارشناس و اعلان کاربر ثبت شد.'
      );
    } catch (err) {
      onNotify('error', 'خطا در ثبت تصمیم مؤلفه', err instanceof Error ? err.message : '');
    } finally {
      setReviewingFieldId(null);
    }
  };

  const effectiveWeightInfo = useMemo(() => {
    if (!activeCase) return null;
    return resolveEffectiveWeights(policy, activeCase.role, activeCase.skillId);
  }, [policy, activeCase]);

  const liveEvalPreview = useMemo(() => {
    if (!effectiveWeightInfo) return null;
    return calculateWeightedDossierScore(
      scores,
      effectiveWeightInfo.weights,
      policy.levelThresholds,
      effectiveWeightInfo.source
    );
  }, [scores, effectiveWeightInfo, policy.levelThresholds]);

  const handleSaveInitialVerification = async () => {
    if (!activeCase) return;
    if (verifyStatus === 'needs_revision' && !missingNote.trim()) {
      onNotify(
        'error',
        'توضیح مدرک ناقص الزامی است',
        'در وضعیت «اصلاح و تکمیل مدارک» باید دقیقاً اعلام کنید چه مدرکی کم است.'
      );
      return;
    }
    setSavingVerify(true);
    try {
      const updated = await smartDossierService.updateInitialVerification(activeCase.id, {
        status: verifyStatus,
        missingDocumentsNote: missingNote.trim(),
        verifierName: reviewerName || 'کارشناس احراز',
        correctedSkillId:
          correctedSkillId && correctedSkillId !== activeCase.skillId
            ? correctedSkillId
            : undefined,
      });
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onNotify(
        'success',
        'مرحله ۱ (احراز اولیه) ذخیره شد',
        correctedSkillId && correctedSkillId !== activeCase.skillId
          ? 'اصلاح مسیر مهارت نیز برای بهبود هوش مصنوعی ثبت شد.'
          : undefined
      );
    } catch (err) {
      onNotify('error', 'خطا در ذخیره احراز اولیه', err instanceof Error ? err.message : '');
    } finally {
      setSavingVerify(false);
    }
  };

  const handleSaveWeightedEval = async () => {
    if (!activeCase) return;
    setSavingEval(true);
    try {
      const updated = await smartDossierService.evaluateCase(activeCase.id, {
        scores,
        evaluatorName: reviewerName || 'کارشناس ارزیابی',
        evaluatorNote: evaluatorNote.trim(),
      });
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      onNotify(
        'success',
        `ارزیابی عملکرد وزن‌دار ثبت شد (${updated.finalScore} / ۱۰۰)`,
        `سطح: ${updated.levelLabel}`
      );
    } catch (err) {
      onNotify('error', 'خطا در ثبت ارزیابی عملکرد', err instanceof Error ? err.message : '');
    } finally {
      setSavingEval(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="h-4.5 w-4.5 text-indigo-600" />
            صف دو مرحله‌ای پرونده هوشمند (احراز اولیه ← ارزیابی عملکرد وزن‌دار)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            ابتدا احراز اولیه (تأیید / رد / ارجاع / اصلاح مدارک) و سپس ارزیابی ۴ شاخصه با وزن اختصاصی هر نقش/مهارت انجام می‌شود.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          بروزرسانی صف
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Cases List */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-2.5" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="جستجو شناسه، نام، مهارت..."
                className="w-full rounded-xl border border-slate-300 pr-8 pl-3 py-1.5 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="pending">در انتظار بررسی</option>
              <option value="approved">تأیید احراز اولیه</option>
              <option value="needs_revision">اصلاح و تکمیل مدارک</option>
              <option value="referred">ارجاع برای بررسی بیشتر</option>
              <option value="rejected">رد شد</option>
            </select>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="all">همه نقش‌ها</option>
              {Object.keys(policy.roleWeights).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'score_desc' | 'score_asc' | 'confidence_desc')}
              aria-label="مرتب‌سازی پرونده‌های هوشمند"
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="newest">مرتب‌سازی: جدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
              <option value="score_desc">بیشترین امتیاز عملکرد</option>
              <option value="score_asc">کمترین امتیاز عملکرد</option>
              <option value="confidence_desc">بیشترین اطمینان AI</option>
            </select>
          </div>

          <div className="space-y-2 max-h-[560px] overflow-y-auto pl-1">
            {filteredCases.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                هنوز پرونده هوشمندی با این فیلتر ثبت نشده است.
              </div>
            ) : (
              filteredCases.map((c) => {
                const st = STATUS_LABELS[c.initialVerificationStatus] || STATUS_LABELS.pending;
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-right rounded-xl border p-3 transition-colors space-y-1.5 ${
                      active
                        ? 'border-indigo-500 bg-indigo-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {c.id} · {c.userLabel}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {c.userFullName || c.userPhone || 'کاربر سامانه'} · نقش: <strong>{c.role}</strong>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{c.domain} ← {c.specialty}</span>
                      {c.finalScore !== null && (
                        <span className="font-bold text-emerald-700">
                          امتیاز: {c.finalScore} ({c.levelLabel})
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: 2-Stage Inspector */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
          {!activeCase ? (
            <div className="py-16 text-center text-xs text-slate-500">
              یک پرونده را از فهرست سمت راست انتخاب کنید تا مراحل احراز اولیه و ارزیابی وزن‌دار باز شود.
            </div>
          ) : (
            <>
              {/* Case Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-slate-900">
                    {activeCase.id} — {activeCase.userLabel} ({activeCase.skillId})
                  </div>
                  <span className="text-[11px] text-slate-600">
                    اطمینان AI: {Math.round((activeCase.aiConfidence || 0) * 100)}٪
                    {activeCase.skippedInitialVerification && ' · تمدید سریع (احراز قبلی)'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700">
                  مسیر کامل: <strong>{activeCase.role}</strong> ← {activeCase.domain} ← {activeCase.specialty} ← {activeCase.tendency}
                </div>
                {activeCase.userConfirmationNote && (
                  <div className="rounded-lg bg-white border border-slate-200 p-2 text-[11px] text-slate-700 whitespace-pre-wrap">
                    {activeCase.userConfirmationNote}
                  </div>
                )}
              </div>

              {/* STAGE 1: INITIAL VERIFICATION */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
                <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-amber-700" />
                  مرحله ۱: احراز اولیه (آیا فرد واقعاً این مهارت و شواهد کافی را دارد؟)
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      ['approved', 'تأیید'],
                      ['needs_revision', 'اصلاح و تکمیل مدارک'],
                      ['referred', 'ارجاع بررسی بیشتر'],
                      ['rejected', 'رد'],
                    ] as Array<[InitialVerificationStatus, string]>
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setVerifyStatus(st)}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                        verifyStatus === st
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-700">
                      اصلاح مسیر مهارت (در صورت خطای هوش مصنوعی — ثبت در بازخورد مدل)
                    </span>
                    <select
                      value={correctedSkillId}
                      onChange={(e) => setCorrectedSkillId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                    >
                      {catalog.map((sk) => (
                        <option key={sk.id} value={sk.id}>
                          {sk.id} · {sk.role} ← {sk.userLabel} ({sk.specialty})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="font-semibold text-slate-700">
                      اعلام دقیق مدرک ناقص / مورد اصلاح (نمایش به کاربر)
                    </span>
                    <input
                      type="text"
                      value={missingNote}
                      onChange={(e) => setMissingNote(e.target.value)}
                      placeholder="مثلاً: اسکرین‌شات آمار بازدید ۳۰ روز اخیر کانال پیوست نشده است"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveInitialVerification}
                    disabled={savingVerify}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingVerify ? 'در حال ثبت...' : 'ثبت نتیجه احراز اولیه'}
                  </button>
                </div>
              </div>

              {/* STAGE 2: WEIGHTED PERFORMANCE EVALUATION */}
              <div
                className={`rounded-xl border p-3.5 space-y-3 ${
                  activeCase.initialVerificationStatus === 'approved'
                    ? 'border-indigo-200 bg-indigo-50/30'
                    : 'border-slate-200 bg-slate-50 opacity-60 pointer-events-none'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <Sliders className="h-4 w-4 text-indigo-600" />
                    مرحله ۲: ارزیابی عملکرد ۴ شاخصه با وزن اختصاصی
                  </div>
                  {effectiveWeightInfo && (
                    <span className="rounded-full bg-white border border-indigo-200 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                      منبع وزن:{' '}
                      {effectiveWeightInfo.source === 'skill_override'
                        ? 'استثنای مهارت'
                        : effectiveWeightInfo.source === 'role'
                        ? `نقش ${activeCase.role}`
                        : 'وزن پایه سامانه'}
                    </span>
                  )}
                </div>

                {activeCase.initialVerificationStatus !== 'approved' && (
                  <p className="text-[11px] text-slate-600">
                    برای فعال‌شدن فرم ارزیابی عملکرد، ابتدا مرحله ۱ (احراز اولیه) باید در وضعیت «تأیید» ثبت شود.
                  </p>
                )}

                {effectiveWeightInfo && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {(
                      [
                        ['content', '۱. پیام و محتوا', effectiveWeightInfo.weights.content],
                        ['medium', '۲. اقتضائات مدیوم', effectiveWeightInfo.weights.medium],
                        ['quality', '۳. کیفیت و مهارت', effectiveWeightInfo.weights.quality],
                        ['impact', '۴. اثرگذاری و انتقال پیام', effectiveWeightInfo.weights.impact],
                      ] as Array<[keyof SmartWeightedIndicatorScores, string, number]>
                    ).map(([key, label, weight]) => (
                      <div key={key} className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">{label}</span>
                          <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                            وزن: {weight}٪
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={scores[key]}
                            onChange={(e) =>
                              setScores((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                            }
                            className="flex-1"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={scores[key]}
                            onChange={(e) =>
                              setScores((prev) => ({
                                ...prev,
                                [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {liveEvalPreview && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-emerald-700" />
                      <span>امتیاز نهایی وزن‌دار:</span>
                      <strong className="text-base text-emerald-900">
                        {liveEvalPreview.finalScore} / ۱۰۰
                      </strong>
                    </div>
                    <span className="rounded-full bg-white border border-emerald-300 px-3 py-1 font-extrabold text-emerald-800">
                      {liveEvalPreview.gradeLabel}
                    </span>
                  </div>
                )}

                <textarea
                  value={evaluatorNote}
                  onChange={(e) => setEvaluatorNote(e.target.value)}
                  rows={2}
                  placeholder="توضیح ارزیاب درباره نقاط قوت، ضعف و مستندات بررسی‌شده..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveWeightedEval}
                    disabled={savingEval || activeCase.initialVerificationStatus !== 'approved'}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingEval ? 'در حال ثبت...' : 'ثبت امتیاز عملکرد وزن‌دار'}
                  </button>
                </div>
              </div>

              {/* Per-Field Independent Specialist Review Queue */}
              {caseQueueItems.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-slate-900">
                      بررسی مستقل مؤلفه‌های کارت ({caseQueueItems.length} مؤلفه در صف)
                    </h4>
                    {activeCase.aminHistory && (
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10.5px] font-bold text-indigo-700">
                        {activeCase.aminHistory.summaryFa}
                      </span>
                    )}
                  </div>
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {caseQueueItems.map((qi) => (
                      <div
                        key={qi.fieldItemId}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <strong className="text-slate-900">{qi.label}: </strong>
                            <span className="text-slate-700">{qi.currentValue || 'ثبت نشده'}</span>
                          </div>
                          <FieldVerificationBadge
                            field={{
                              fieldKey: qi.fieldKey,
                              label: qi.label,
                              value: qi.currentValue,
                              status: qi.status,
                              origin: qi.reviewerId ? 'human' : 'ai',
                              evidenceIds: qi.evidenceIds,
                              confidencePercent: qi.aiConfidence,
                              reviewerName: qi.reviewerName,
                              reviewerNote: qi.reviewerNote,
                              reviewedAt: qi.reviewedAt || undefined,
                              pointsAwarded: qi.pointsAwarded,
                              actionUrl: qi.actionUrl,
                            }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={fieldNoteDrafts[qi.fieldItemId] ?? qi.reviewerNote ?? ''}
                            onChange={(e) =>
                              setFieldNoteDrafts((prev) => ({
                                ...prev,
                                [qi.fieldItemId]: e.target.value,
                              }))
                            }
                            placeholder="یادداشت کارشناس / دلیل رد / مدرک درخواستی..."
                            className="flex-1 min-w-[180px] h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px]"
                          />
                          {(
                            [
                              ['verified', 'تأیید', 'bg-emerald-600 text-white'],
                              ['needs_document', 'مدرک', 'bg-orange-500 text-white'],
                              ['needs_revision', 'اصلاح', 'bg-amber-500 text-white'],
                              ['referred_to_specialist', 'ارجاع', 'bg-blue-600 text-white'],
                              ['rejected', 'رد', 'bg-rose-600 text-white'],
                            ] as const
                          ).map(([dec, lbl, cls]) => (
                            <button
                              key={dec}
                              type="button"
                              disabled={reviewingFieldId === qi.fieldItemId}
                              onClick={() => void handleReviewFieldItem(qi, dec)}
                              className={`h-8 rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-50 ${cls}`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
