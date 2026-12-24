import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  Filter,
  Globe,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  computeDistributorEnvironmentScore,
  DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
  inferDistributorEnvType,
} from '../../lib/evaluation-engines';
import {
  createDistributorEvaluation,
  fetchDistributorEvaluations,
  fetchEvaluationPolicies,
} from '../../services/evaluation-policy.service';
import type {
  DistributorEnvType,
  DistributorEnvironmentEvaluationRecord,
  DistributorEvalConfig,
} from '../../types/evaluation-policy';
import type { AdminVerificationItem } from '../../types/admin';

interface DistributorEvaluationDeskProps {
  allItems: AdminVerificationItem[];
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const ENV_TYPE_LABELS: Record<DistributorEnvType, string> = {
  website: 'سایت و وبلاگ',
  messenger: 'پیام‌رسان',
  social: 'شبکه اجتماعی',
  software: 'نرم‌افزار',
};

interface CandidateEnvOption {
  key: string;
  userId: string;
  userFullName: string;
  userPhone: string;
  activityCardId: string;
  activityTitle: string;
  environmentId: string;
  environmentTitle: string;
  environmentUrl: string;
  platformLabel: string;
  envType: DistributorEnvType;
  members: number;
  views: number;
}

export const DistributorEvaluationDesk: React.FC<DistributorEvaluationDeskProps> = ({
  allItems,
  reviewerName,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'form' | 'bank'>('form');
  const [config, setConfig] = useState<DistributorEvalConfig>(DEFAULT_DISTRIBUTOR_EVAL_CONFIG);
  const [records, setRecords] = useState<DistributorEnvironmentEvaluationRecord[]>([]);
  const [bankSortBy, setBankSortBy] = useState<'newest' | 'oldest' | 'score_desc' | 'score_asc' | 'audience_desc'>('newest');
  const [loadingBank, setLoadingBank] = useState(false);

  const sortedBankRecords = useMemo(() => {
    return records.slice().sort((a, b) => {
      const tA = Date.parse(a.evaluatedAt || '') || 0;
      const tB = Date.parse(b.evaluatedAt || '') || 0;
      if (bankSortBy === 'oldest') return tA - tB;
      if (bankSortBy === 'score_desc') return (b.finalScore || 0) - (a.finalScore || 0);
      if (bankSortBy === 'score_asc') return (a.finalScore || 0) - (b.finalScore || 0);
      if (bankSortBy === 'audience_desc') return (b.qualitativeAudience || 0) - (a.qualitativeAudience || 0);
      return tB - tA;
    });
  }, [records, bankSortBy]);
  const [submitting, setSubmitting] = useState(false);
  const [detailRecord, setDetailRecord] = useState<DistributorEnvironmentEvaluationRecord | null>(
    null
  );

  // Extract unique environments from AdminVerificationItems (users' registered environments)
  const candidateEnvs = useMemo<CandidateEnvOption[]>(() => {
    const map = new Map<string, CandidateEnvOption>();
    for (const item of allItems) {
      const envs = item.evidence?.relatedEnvironments || [];
      for (const env of envs) {
        const key = `${item.userId}::${env.id || env.url || env.title}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            userId: item.userId,
            userFullName: item.userFullName,
            userPhone: item.userPhone,
            activityCardId: item.evidence?.relatedCard?.id || '',
            activityTitle: item.activityTitle || '',
            environmentId: env.id || env.url || env.title,
            environmentTitle: env.title || env.handleOrDomain || 'محیط فعالیت',
            environmentUrl: env.url || env.handleOrDomain || '',
            platformLabel: env.platformLabel || env.platform || '',
            envType: inferDistributorEnvType(env.platformLabel || env.platform || env.url || ''),
            members: Number(env.metrics?.membersCount || 0),
            views: Number(env.metrics?.avgViewsLast30Posts || 0),
          });
        }
      }
    }
    return Array.from(map.values());
  }, [allItems]);

  // Form state
  const [selectedEnvKey, setSelectedEnvKey] = useState<string>('');
  const [userId, setUserId] = useState('');
  const [userFullName, setUserFullName] = useState('');
  const [userNationalCode, setUserNationalCode] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [activityCardId, setActivityCardId] = useState('');
  const [activityTitle, setActivityTitle] = useState('');
  const [environmentId, setEnvironmentId] = useState('');
  const [environmentTitle, setEnvironmentTitle] = useState('');
  const [environmentUrl, setEnvironmentUrl] = useState('');
  const [environmentType, setEnvironmentType] = useState<DistributorEnvType>('messenger');
  const [isPrimary, setIsPrimary] = useState(true);
  const [platformGroupId, setPlatformGroupId] = useState<'low' | 'medium' | 'high'>('high');
  const [platformName, setPlatformName] = useState('ایتا');
  const [topicGroupId, setTopicGroupId] = useState<'low' | 'medium' | 'high'>('high');
  const [topicName, setTopicName] = useState('معارف دینی');
  const [memberCount, setMemberCount] = useState<number>(1000);
  const [avgViews, setAvgViews] = useState<number>(500);
  const [avgLikes, setAvgLikes] = useState<number>(60);
  const [avgComments, setAvgComments] = useState<number>(12);
  const [aminReportCount, setAminReportCount] = useState<number>(6);
  const [evaluatorNote, setEvaluatorNote] = useState('');
  const [parameterScores, setParameterScores] = useState<Record<string, number>>({});

  // Bank 8 Filters (PDF page 11)
  const [fUserName, setFUserName] = useState('');
  const [fNationalCode, setFNationalCode] = useState('');
  const [fStatus, setFStatus] = useState<'all' | 'latest' | 'archived'>('latest');
  const [fFromDate, setFFromDate] = useState('');
  const [fToDate, setFToDate] = useState('');
  const [fEnvUrl, setFEnvUrl] = useState('');
  const [fEnvType, setFEnvType] = useState<string>('all');
  const [fTopic, setFTopic] = useState('');
  const [fMinScore, setFMinScore] = useState('');
  const [fMaxScore, setFMaxScore] = useState('');

  useEffect(() => {
    void fetchEvaluationPolicies()
      .then((b) => setConfig(b.distributorPolicy))
      .catch(() => {});
  }, []);

  const loadBank = async () => {
    setLoadingBank(true);
    try {
      const items = await fetchDistributorEvaluations({
        userName: fUserName,
        nationalCode: fNationalCode,
        status: fStatus,
        fromDate: fFromDate,
        toDate: fToDate,
        envUrl: fEnvUrl,
        envType: fEnvType,
        topic: fTopic,
        minScore: fMinScore,
        maxScore: fMaxScore,
      });
      setRecords(items);
    } catch (err) {
      onNotify('error', 'خطا در دریافت بانک ارزیابی محیط‌ها', err instanceof Error ? err.message : '');
    } finally {
      setLoadingBank(false);
    }
  };

  useEffect(() => {
    void loadBank();
  }, []);

  const handleSelectCandidateEnv = (key: string) => {
    setSelectedEnvKey(key);
    const found = candidateEnvs.find((c) => c.key === key);
    if (!found) return;
    setUserId(found.userId);
    setUserFullName(found.userFullName);
    setUserPhone(found.userPhone);
    setActivityCardId(found.activityCardId);
    setActivityTitle(found.activityTitle);
    setEnvironmentId(found.environmentId);
    setEnvironmentTitle(found.environmentTitle);
    setEnvironmentUrl(found.environmentUrl);
    setEnvironmentType(found.envType);
    setPlatformName(found.platformLabel || found.environmentTitle);
    if (found.members > 0) setMemberCount(found.members);
    if (found.views > 0) setAvgViews(found.views);
  };

  const liveResult = useMemo(
    () =>
      computeDistributorEnvironmentScore(
        {
          userId: userId || 'preview',
          userFullName: userFullName || 'کاربر',
          environmentId: environmentId || 'env',
          environmentTitle: environmentTitle || 'محیط',
          environmentUrl,
          environmentType,
          isPrimaryEnvironment: isPrimary,
          platformGroupId,
          platformName,
          topicGroupId,
          topicName,
          memberCount,
          avgViews,
          avgLikes,
          avgComments,
          parameterScores,
          aminReportCount,
          evaluatorName: reviewerName || 'کارشناس ارزیاب',
          evaluatorNote,
        },
        config
      ),
    [
      userId,
      userFullName,
      environmentId,
      environmentTitle,
      environmentUrl,
      environmentType,
      isPrimary,
      platformGroupId,
      platformName,
      topicGroupId,
      topicName,
      memberCount,
      avgViews,
      avgLikes,
      avgComments,
      parameterScores,
      aminReportCount,
      reviewerName,
      evaluatorNote,
      config,
    ]
  );

  const handleSubmitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId.trim() || !environmentTitle.trim()) {
      onNotify('error', 'لطفاً یک محیط کاربری را انتخاب یا مشخصات کاربر و محیط را وارد کنید');
      return;
    }
    setSubmitting(true);
    try {
      const saved = await createDistributorEvaluation({
        userId: userId.trim(),
        userFullName: userFullName.trim() || userId.trim(),
        userNationalCode: userNationalCode.trim(),
        userPhone: userPhone.trim(),
        activityCardId: activityCardId.trim(),
        activityTitle: activityTitle.trim(),
        environmentId: environmentId.trim() || `env_${Date.now()}`,
        environmentTitle: environmentTitle.trim(),
        environmentUrl: environmentUrl.trim(),
        environmentType,
        isPrimaryEnvironment: isPrimary,
        platformGroupId,
        platformName,
        topicGroupId,
        topicName,
        memberCount,
        avgViews,
        avgLikes,
        avgComments,
        parameterScores,
        aminReportCount,
        evaluatorName: reviewerName || 'کارشناس ارزیاب',
        evaluatorNote: evaluatorNote.trim(),
      });
      onNotify(
        'success',
        'ارزیابی محیط توزیع‌گری ثبت و نسخه‌های قبلی آرشیو شد',
        `امتیاز نهایی: ${toPersianDigits(saved.finalScore)} از ۱۰۰ (${saved.levelLabel}) · روز امین: ${toPersianDigits(saved.aminDaysAwarded)}`
      );
      await loadBank();
      setViewMode('bank');
    } catch (err) {
      onNotify('error', 'خطا در ثبت ارزیابی محیط', err instanceof Error ? err.message : '');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('form')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              viewMode === 'form'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Plus className="h-4 w-4" />
            ثبت ارزیابی دوره‌ای محیط توزیع‌گری
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('bank');
              void loadBank();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              viewMode === 'bank'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Globe className="h-4 w-4" />
            بانک ارزیابی محیط‌ها ({toPersianDigits(records.length)})
          </button>
        </div>
        <div className="text-[11px] text-slate-500">
          مطابق سند نهایی ارزیابی توزیع‌گران (نسخه تنظیمات: {toPersianDigits(config.version)}) · تاریخچه غیرقابل‌ویرایش با آرشیو خودکار
        </div>
      </div>

      {/* MODE 1: EVALUATION FORM */}
      {viewMode === 'form' && (
        <form onSubmit={handleSubmitEvaluation} className="space-y-5">
          {/* Step 1: Select User & Environment */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              ۱. انتخاب کاربر و محیط فعالیت (اصلی / فرعی)
            </h3>

            {candidateEnvs.length > 0 && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600">
                  انتخاب سریع از محیط‌های ثبت‌شده کاربران در سامانه
                </label>
                <select
                  value={selectedEnvKey}
                  onChange={(e) => handleSelectCandidateEnv(e.target.value)}
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50/40 px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="">— انتخاب محیط از فهرست کاربران —</option>
                  {candidateEnvs.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.userFullName} — {c.environmentTitle} ({c.platformLabel || c.envType})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600">نام و نام خانوادگی کاربر *</span>
                <input
                  type="text"
                  required
                  value={userFullName}
                  onChange={(e) => setUserFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">شناسه کاربر *</span>
                <input
                  type="text"
                  required
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">کد ملی کاربر</span>
                <input
                  type="text"
                  value={userNationalCode}
                  onChange={(e) => setUserNationalCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">شماره همراه</span>
                <input
                  type="text"
                  value={userPhone}
                  onChange={(e) => setUserPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">عنوان محیط (کانال/سایت/صفحه) *</span>
                <input
                  type="text"
                  required
                  value={environmentTitle}
                  onChange={(e) => setEnvironmentTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">آدرس / شناسه محیط</span>
                <input
                  type="text"
                  value={environmentUrl}
                  onChange={(e) => setEnvironmentUrl(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  dir="ltr"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">نوع محیط (ماتریس جدول ۱)</span>
                <select
                  value={environmentType}
                  onChange={(e) => setEnvironmentType(e.target.value as DistributorEnvType)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                >
                  {(Object.keys(ENV_TYPE_LABELS) as DistributorEnvType[]).map((et) => (
                    <option key={et} value={et}>
                      {ENV_TYPE_LABELS[et]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  محیط اصلی کاربر (مبنای ارزیابی و امین)
                </label>
              </div>
            </div>
          </div>

          {/* Step 2: Raw Stats & Platform/Topic Multipliers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                ۲. آمار محیط (ورودی خودکار پله‌ها و محاسبه مخاطب کیفی)
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600">تعداد اعضا / دنبال‌کنندگان</span>
                  <input
                    type="number"
                    min={0}
                    value={memberCount}
                    onChange={(e) => setMemberCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">میانگین بازدید هر پست</span>
                  <input
                    type="number"
                    min={0}
                    value={avgViews}
                    onChange={(e) => setAvgViews(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">میانگین لایک / واکنش</span>
                  <input
                    type="number"
                    min={0}
                    value={avgLikes}
                    onChange={(e) => setAvgLikes(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">میانگین کامنت / نظر</span>
                  <input
                    type="number"
                    min={0}
                    value={avgComments}
                    onChange={(e) => setAvgComments(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </label>
              </div>
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 text-xs flex flex-wrap items-center justify-between gap-2 text-sky-900">
                <span>
                  مخاطب کیفی محاسبه‌شده:{' '}
                  <strong>{toPersianDigits(liveResult.qualitativeAudience.toLocaleString())}</strong>
                </span>
                <span className="text-[11px] text-sky-700">
                  میانگین اثرگذاری: {toPersianDigits(Math.round(liveResult.avgImpactPercent * 10) / 10)}٪ (بازدید{' '}
                  {toPersianDigits(Math.round(liveResult.viewPercent * 10) / 10)}٪ · لایک{' '}
                  {toPersianDigits(Math.round(liveResult.likePercent * 10) / 10)}٪ · نظر{' '}
                  {toPersianDigits(Math.round(liveResult.commentPercent * 10) / 10)}٪)
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                ۳. ضرایب بستر (پلتفرم)، موضوع و گزارش‌های امین
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600">گروه ضریب بستر (پلتفرم)</span>
                  <select
                    value={platformGroupId}
                    onChange={(e) => setPlatformGroupId(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
                  >
                    {config.platformMultipliers.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label} (+{toPersianDigits(g.bonusPercent)}٪)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">گروه ضریب موضوع فعالیت</span>
                  <select
                    value={topicGroupId}
                    onChange={(e) => {
                      const id = e.target.value as 'low' | 'medium' | 'high';
                      setTopicGroupId(id);
                      const grp = config.topicMultipliers.find((g) => g.id === id);
                      if (grp) setTopicName(grp.items[0] || grp.label);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
                  >
                    {config.topicMultipliers.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label} (+{toPersianDigits(g.bonusPercent)}٪)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">عنوان دقیق موضوع (برای جستجوی بانک)</span>
                  <input
                    type="text"
                    value={topicName}
                    onChange={(e) => setTopicName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">تعداد گزارش‌های تأییدشده در دوره (امین)</span>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={aminReportCount}
                    onChange={(e) => setAminReportCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-3 py-2 font-bold text-emerald-800"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-600">یادداشت تخصصی ارزیاب</span>
                <textarea
                  rows={2}
                  value={evaluatorNote}
                  onChange={(e) => setEvaluatorNote(e.target.value)}
                  placeholder="توضیحات کارشناس درباره کیفیت محتوا، تعامل و پیشنهادهای ارتقا..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
          </div>

          {/* Step 3: Dynamic Rubric Parameters Grouped by 5 Categories */}
          <div className="space-y-4">
            {config.categories.map((cat) => {
              const catParams = config.parameters.filter(
                (p) => p.categoryId === cat.id && p.enabledByEnvType[environmentType] && !p.isStatistical
              );
              const catBreak = liveResult.categoryBreakdown.find((c) => c.categoryId === cat.id);
              if (catParams.length === 0) return null;
              return (
                <div
                  key={cat.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {cat.label} (وزن دسته: {toPersianDigits(cat.weightPercent)}٪)
                    </h4>
                    <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-xs font-bold text-indigo-700">
                      کسب‌شده: {toPersianDigits(Math.round((catBreak?.earnedPercent ?? 0) * 10) / 10)} از{' '}
                      {toPersianDigits(cat.weightPercent)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {catParams.map((param) => {
                      const val =
                        parameterScores[param.key] !== undefined ? parameterScores[param.key] : 0;
                      return (
                        <div
                          key={param.key}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">{param.label}</span>
                            <span
                              className={`font-bold px-2 py-0.5 rounded-md ${
                                val > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : val < 0
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {val > 0 ? `+${toPersianDigits(val)}` : toPersianDigits(val)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={param.min}
                            max={param.max}
                            step={1}
                            value={val}
                            onChange={(e) =>
                              setParameterScores((prev) => ({
                                ...prev,
                                [param.key]: Number(e.target.value),
                              }))
                            }
                            className="w-full accent-indigo-600 cursor-pointer"
                          />
                          <div className="flex justify-between text-[10px] text-slate-400">
                            <span>حداقل: {toPersianDigits(param.min)}</span>
                            <span>صفر</span>
                            <span>حداکثر: {toPersianDigits(param.max)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky Live Score & Submit Bar */}
          <div className="sticky bottom-3 z-20 rounded-2xl border-2 border-indigo-300 bg-slate-900 text-white p-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <div className="text-slate-400">امتیاز خام</div>
                  <div className="text-base font-bold">
                    {toPersianDigits(liveResult.rawWeightedScore)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">ضریب بستر + موضوع</div>
                  <div className="text-base font-bold text-emerald-400">
                    +{toPersianDigits(liveResult.platformBonusPercent + liveResult.topicBonusPercent)}٪
                  </div>
                </div>
                <div className="border-r border-slate-700 pr-4">
                  <div className="text-slate-400">امتیاز نهایی (سقف ۱۰۰)</div>
                  <div className="text-xl font-black text-amber-300">
                    {toPersianDigits(liveResult.finalScore)} / ۱۰۰
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">سطح محیط</div>
                  <div className="text-sm font-bold text-sky-300">{liveResult.levelLabel}</div>
                </div>
                <div>
                  <div className="text-slate-400">روز امین محاسبه‌شده</div>
                  <div className="text-sm font-bold text-emerald-300">
                    {toPersianDigits(liveResult.aminDaysAwarded)} روز
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-md disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {submitting ? 'در حال ثبت...' : 'ثبت نهایی ارزیابی (آرشیو خودکار قبلی)'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* MODE 2: ENVIRONMENT EVALUATION BANK (PDF Page 11) */}
      {viewMode === 'bank' && (
        <div className="space-y-4">
          {/* 8 Search Filters */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Filter className="h-4 w-4 text-indigo-600" />
                فیلترهای جستجوی بانک ارزیابی محیط‌ها (مطابق صفحه ۱۱ سند)
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={bankSortBy}
                  onChange={(e) =>
                    setBankSortBy(
                      e.target.value as 'newest' | 'oldest' | 'score_desc' | 'score_asc' | 'audience_desc'
                    )
                  }
                  aria-label="مرتب‌سازی بانک محیط‌ها"
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <option value="newest">مرتب‌سازی: جدیدترین</option>
                  <option value="oldest">قدیمی‌ترین</option>
                  <option value="score_desc">بالاترین امتیاز</option>
                  <option value="score_asc">کمترین امتیاز</option>
                  <option value="audience_desc">بیشترین مخاطب کیفی</option>
                </select>
                <button
                  type="button"
                  onClick={() => void loadBank()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingBank ? 'animate-spin' : ''}`} />
                  اعمال فیلتر
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <input
                type="text"
                placeholder="نام و نام خانوادگی..."
                value={fUserName}
                onChange={(e) => setFUserName(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                placeholder="کد ملی..."
                value={fNationalCode}
                onChange={(e) => setFNationalCode(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
              <select
                value={fStatus}
                onChange={(e) => setFStatus(e.target.value as 'all' | 'latest' | 'archived')}
                className="rounded-xl border border-slate-300 px-3 py-2 font-semibold"
              >
                <option value="latest">فقط آخرین ارزیابی‌ها</option>
                <option value="archived">فقط آرشیوشده‌ها</option>
                <option value="all">همه وضعیت‌ها</option>
              </select>
              <select
                value={fEnvType}
                onChange={(e) => setFEnvType(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 font-semibold"
              >
                <option value="all">همه انواع محیط</option>
                {(Object.keys(ENV_TYPE_LABELS) as DistributorEnvType[]).map((et) => (
                  <option key={et} value={et}>
                    {ENV_TYPE_LABELS[et]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="آدرس یا عنوان محیط..."
                value={fEnvUrl}
                onChange={(e) => setFEnvUrl(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                placeholder="موضوع فعالیت..."
                value={fTopic}
                onChange={(e) => setFTopic(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  placeholder="حداقل امتیاز"
                  value={fMinScore}
                  onChange={(e) => setFMinScore(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-2"
                />
                <input
                  type="number"
                  placeholder="حداکثر امتیاز"
                  value={fMaxScore}
                  onChange={(e) => setFMaxScore(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={fFromDate}
                  onChange={(e) => setFFromDate(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2 py-2"
                />
                <input
                  type="date"
                  value={fToDate}
                  onChange={(e) => setFToDate(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2 py-2"
                />
              </div>
            </div>
          </div>

          {/* Bank Table */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {records.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                هنوز ارزیابی محیط توزیع‌گری با این فیلتر ثبت نشده است.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="p-3">کاربر</th>
                      <th className="p-3">محیط و نوع</th>
                      <th className="p-3">موضوع</th>
                      <th className="p-3">امتیاز نهایی</th>
                      <th className="p-3">سطح</th>
                      <th className="p-3">مخاطب کیفی</th>
                      <th className="p-3">روز امین</th>
                      <th className="p-3">وضعیت</th>
                      <th className="p-3">ارزیاب / تاریخ</th>
                      <th className="p-3">جزئیات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedBankRecords.map((rec) => (
                      <tr key={rec.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{rec.userFullName}</div>
                          <div className="text-[11px] text-slate-500">
                            {rec.userNationalCode || rec.userPhone}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{rec.environmentTitle}</div>
                          <div className="text-[11px] text-slate-500">
                            {ENV_TYPE_LABELS[rec.environmentType]} ·{' '}
                            {rec.isPrimaryEnvironment ? 'اصلی' : 'فرعی'}
                          </div>
                        </td>
                        <td className="p-3 text-slate-700">{rec.topicName || '—'}</td>
                        <td className="p-3 font-black text-indigo-700">
                          {toPersianDigits(rec.finalScore)} / ۱۰۰
                        </td>
                        <td className="p-3">
                          <span className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                            {rec.levelLabel}
                          </span>
                        </td>
                        <td className="p-3 font-semibold text-slate-700">
                          {toPersianDigits(rec.qualitativeAudience.toLocaleString())}
                        </td>
                        <td className="p-3 font-bold text-emerald-700">
                          {toPersianDigits(rec.aminDaysAwarded)} روز
                        </td>
                        <td className="p-3">
                          {rec.status === 'latest' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> آخرین ارزیابی
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              <Archive className="h-3 w-3" /> آرشیوشده
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-[11px] text-slate-500">
                          <div>{rec.evaluatorName}</div>
                          <div>{new Date(rec.evaluatedAt).toLocaleDateString('fa-IR')}</div>
                        </td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => setDetailRecord(rec)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            مشاهده
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setDetailRecord(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  جزئیات ارزیابی محیط: {detailRecord.environmentTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  کاربر: {detailRecord.userFullName} · ارزیاب: {detailRecord.evaluatorName} ·{' '}
                  {new Date(detailRecord.evaluatedAt).toLocaleDateString('fa-IR')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
              <div className="rounded-xl bg-indigo-50 p-3">
                <div className="text-slate-500">امتیاز نهایی</div>
                <div className="text-lg font-black text-indigo-800">
                  {toPersianDigits(detailRecord.finalScore)} / ۱۰۰
                </div>
              </div>
              <div className="rounded-xl bg-sky-50 p-3">
                <div className="text-slate-500">سطح محیط</div>
                <div className="text-sm font-bold text-sky-800 mt-1">
                  {detailRecord.levelLabel}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3">
                <div className="text-slate-500">روز امین</div>
                <div className="text-lg font-black text-emerald-800">
                  {toPersianDigits(detailRecord.aminDaysAwarded)} روز
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <div className="text-slate-500">مخاطب کیفی</div>
                <div className="text-base font-black text-amber-800">
                  {toPersianDigits(detailRecord.qualitativeAudience.toLocaleString())}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1.5">
                <div className="font-bold text-emerald-800 flex items-center gap-1">
                  <TrendingUp className="h-3.5 w-3.5" /> نقاط قوت
                </div>
                {detailRecord.strengths.length === 0 ? (
                  <p className="text-slate-500">موردی ثبت نشده</p>
                ) : (
                  <ul className="list-disc pr-4 space-y-0.5 text-slate-700">
                    {detailRecord.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-1.5">
                <div className="font-bold text-rose-800 flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" /> نقاط ضعف و قابل بهبود
                </div>
                {detailRecord.weaknesses.length === 0 ? (
                  <p className="text-slate-500">موردی ثبت نشده</p>
                ) : (
                  <ul className="list-disc pr-4 space-y-0.5 text-slate-700">
                    {detailRecord.weaknesses.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {detailRecord.evaluatorNote && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <div className="font-bold text-slate-900 mb-1 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" /> یادداشت ارزیاب:
                </div>
                {detailRecord.evaluatorNote}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
