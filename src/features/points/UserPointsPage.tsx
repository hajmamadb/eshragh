import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { toPersianDigits } from '../../lib/normalization';
import {
  computeEvaluationLifecycle,
  getGradeShortFa,
  normalizeSkillCriteria,
} from '../../lib/skill-evaluation';
import { getAccountScopeKey } from '../../lib/storage';
import {
  fetchGamificationState,
  getGamificationUserId,
  syncOnboardingMilestonePoints,
} from '../../services/gamification.service';
import {
  ExplorePeerEvaluationRecord,
  fetchExplorePeerEvaluationsFromDb,
  fetchSkillEvaluationsFromDb,
} from '../../services/state-sync.service';
import type {
  GamificationDatabaseSnapshot,
  GamificationLevel,
  PointLedgerEntry,
} from '../../gamification/types';
import type { ActivityRecord } from '../../types/activity';
import type { SkillEvaluationRecord } from '../../types/admin';
import type { UserProfile } from '../../types/user';

interface UserPointsPageProps {
  user: UserProfile;
  activity: ActivityRecord;
  onNavigateToAddActivity?: () => void;
}

type PointsTab = 'ledger' | 'skills' | 'peer';
type LedgerFilter = 'all' | 'active' | 'pending' | 'reversed';
type LedgerSort = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc' | 'source_asc';

interface UnifiedPointRow {
  id: string;
  title: string;
  pointTypeLabel: string;
  sourceLabel: string;
  amount: number;
  status: 'active' | 'pending' | 'reversed';
  createdAt: string;
}

function formatDateFa(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

function getSourceLabelFa(sourceType: PointLedgerEntry['sourceType']): string {
  switch (sourceType) {
    case 'rule':
      return 'قانون سامانه';
    case 'mission':
      return 'مأموریت و مسیر رشد';
    case 'badge':
      return 'نشان تخصصی';
    case 'campaign':
      return 'پویش';
    case 'manual':
      return 'امتیاز کارشناسی';
    case 'reversal':
      return 'اصلاح / بازگشت';
    default:
      return 'امتیاز سامانه';
  }
}

export const UserPointsPage: React.FC<UserPointsPageProps> = ({
  user,
  activity,
  onNavigateToAddActivity,
}) => {
  const [activeTab, setActiveTab] = useState<PointsTab>('ledger');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const [ledgerSort, setLedgerSort] = useState<LedgerSort>('newest');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [gamSnapshot, setGamSnapshot] = useState<GamificationDatabaseSnapshot | null>(null);
  const [skillEvals, setSkillEvals] = useState<SkillEvaluationRecord[]>([]);
  const [peerEvals, setPeerEvals] = useState<ExplorePeerEvaluationRecord[]>([]);

  const gamUserId = useMemo(() => getGamificationUserId(user), [user]);
  const scopeKey = useMemo(() => getAccountScopeKey(user), [user]);

  const userUsername = useMemo(() => {
    const raw = (user as { username?: string }).username;
    return (raw || '').trim().toLowerCase();
  }, [user]);

  const loadPointsData = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const syncedSnap = await syncOnboardingMilestonePoints(user, activity).catch(() => null);
        const [snap, evalMap, peerList] = await Promise.all([
          syncedSnap ? Promise.resolve(syncedSnap) : fetchGamificationState(true).catch(() => null),
          fetchSkillEvaluationsFromDb().catch(() => ({} as Record<string, SkillEvaluationRecord>)),
          fetchExplorePeerEvaluationsFromDb().catch(() => [] as ExplorePeerEvaluationRecord[]),
        ]);

        if (snap) {
          setGamSnapshot(snap);
        }

        const userCardIds = new Set((activity.profileCards || []).map((c) => c.id));
        const normalizedPhone = (user.phone || '').replace(/\D/g, '');
        const userSkillList = Object.values(evalMap || {}).filter((rec) => {
          if (!rec) return false;
          if (rec.userId && (rec.userId === user.id || rec.userId === `usr_${scopeKey}`)) return true;
          if (rec.cardId && userCardIds.has(rec.cardId)) return true;
          if (normalizedPhone && rec.userPhone && rec.userPhone.replace(/\D/g, '').endsWith(normalizedPhone.slice(-10))) {
            return true;
          }
          return false;
        });
        setSkillEvals(userSkillList);

        const relatedPeers = (peerList || []).filter((p) => {
          const isOwner =
            (userUsername && (p.ownerUsername || '').trim().toLowerCase() === userUsername) ||
            (p.activityItemId && userCardIds.has(p.activityItemId));
          const isReviewer =
            p.evaluatorScopeKey === scopeKey ||
            p.evaluatorUserId === user.id ||
            (userUsername && (p.evaluatorUsername || '').trim().toLowerCase() === userUsername);
          return isOwner || isReviewer;
        });
        setPeerEvals(relatedPeers);
      } catch {
        setLoadError('دریافت اطلاعات امتیازات از سرور ناموفق بود. لطفاً دوباره تلاش کنید.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activity.profileCards, scopeKey, user.id, user.phone, userUsername]
  );

  useEffect(() => {
    void loadPointsData(false);
  }, [loadPointsData]);

  const pointTypeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pt of gamSnapshot?.pointTypes || []) {
      map.set(pt.id, pt.title);
    }
    return map;
  }, [gamSnapshot]);

  const userLedgerEntries = useMemo(() => {
    if (!gamSnapshot) return [];
    const candidateIds = new Set([gamUserId, user.id, `usr_${scopeKey}`].filter(Boolean));
    return (gamSnapshot.pointLedger || [])
      .filter((e) => candidateIds.has(e.userId))
      .slice()
      .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
  }, [gamSnapshot, gamUserId, scopeKey, user.id]);

  const userBadgesCount = useMemo(() => {
    if (!gamSnapshot) return 0;
    const candidateIds = new Set([gamUserId, user.id, `usr_${scopeKey}`].filter(Boolean));
    return (gamSnapshot.userBadges || []).filter(
      (b) => candidateIds.has(b.userId) && b.status === 'active'
    ).length;
  }, [gamSnapshot, gamUserId, scopeKey, user.id]);

  // Peer evaluation earned points
  const peerPointRows = useMemo<UnifiedPointRow[]>(() => {
    const rows: UnifiedPointRow[] = [];
    for (const p of peerEvals) {
      const isOwner =
        userUsername && (p.ownerUsername || '').trim().toLowerCase() === userUsername;
      const isReviewer =
        p.evaluatorScopeKey === scopeKey ||
        p.evaluatorUserId === user.id ||
        (userUsername && (p.evaluatorUsername || '').trim().toLowerCase() === userUsername);

      if (isOwner && typeof p.ownerPointsDelta === 'number' && p.ownerPointsDelta !== 0) {
        rows.push({
          id: `peer-own-${p.id}`,
          title: `دریافت ارزیابی همتا برای «${p.targetTitle || 'فعالیت'}» (نمره ${toPersianDigits(p.totalScore)})`,
          pointTypeLabel: 'امتیاز ارزیابی همتا',
          sourceLabel: 'ارزیابی همتا (صاحب اثر)',
          amount: p.ownerPointsDelta,
          status: p.vetoed ? 'reversed' : 'active',
          createdAt: p.updatedAt || p.createdAt,
        });
      }
      if (isReviewer && typeof p.reviewerPointsDelta === 'number' && p.reviewerPointsDelta !== 0) {
        rows.push({
          id: `peer-rev-${p.id}`,
          title: `مشارکت در ارزیابی «${p.targetTitle || 'فعالیت'}»`,
          pointTypeLabel: 'امتیاز مشارکت ارزیاب',
          sourceLabel: 'ارزیابی همتا (ارزیاب)',
          amount: p.reviewerPointsDelta,
          status: p.vetoed ? 'reversed' : 'active',
          createdAt: p.updatedAt || p.createdAt,
        });
      }
    }
    return rows;
  }, [peerEvals, scopeKey, user.id, userUsername]);

  const unifiedLedger = useMemo<UnifiedPointRow[]>(() => {
    const gamRows: UnifiedPointRow[] = userLedgerEntries.map((e) => ({
      id: e.id,
      title: e.reason || 'امتیاز ثبت‌شده در سامانه',
      pointTypeLabel: pointTypeMap.get(e.pointTypeId) || 'امتیاز کل',
      sourceLabel: getSourceLabelFa(e.sourceType),
      amount: e.amount,
      status:
        e.status === 'active'
          ? 'active'
          : e.status === 'suspended'
          ? 'pending'
          : 'reversed',
      createdAt: e.createdAt,
    }));
    return [...gamRows, ...peerPointRows].sort(
      (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
    );
  }, [peerPointRows, pointTypeMap, userLedgerEntries]);

  const filteredLedger = useMemo(() => {
    const base =
      ledgerFilter === 'all'
        ? unifiedLedger
        : unifiedLedger.filter((row) => row.status === ledgerFilter);
    return base.slice().sort((a, b) => {
      const tA = Date.parse(a.createdAt || '') || 0;
      const tB = Date.parse(b.createdAt || '') || 0;
      if (ledgerSort === 'oldest') return tA - tB;
      if (ledgerSort === 'amount_desc') return b.amount - a.amount || tB - tA;
      if (ledgerSort === 'amount_asc') return a.amount - b.amount || tB - tA;
      if (ledgerSort === 'source_asc') {
        return a.sourceLabel.localeCompare(b.sourceLabel, 'fa') || b.amount - a.amount;
      }
      return tB - tA;
    });
  }, [ledgerFilter, ledgerSort, unifiedLedger]);

  // Totals & Level Progression
  const summary = useMemo(() => {
    const gamActiveTotal = userLedgerEntries
      .filter((e) => e.status === 'active')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);
    const gamPendingTotal = userLedgerEntries
      .filter((e) => e.status === 'suspended')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);
    const peerActiveTotal = peerPointRows
      .filter((r) => r.status === 'active')
      .reduce((acc, r) => acc + Number(r.amount || 0), 0);

    const skillEvalSum = skillEvals
      .filter((s) => s.grade !== 'D' && typeof s.scorePercent === 'number')
      .reduce((acc, s) => acc + Number(s.scorePercent || 0), 0);
    const skillEvalAvg =
      skillEvals.length > 0
        ? Math.round(
            skillEvals.reduce((acc, s) => acc + Number(s.scorePercent || 0), 0) /
              skillEvals.length
          )
        : 0;

    const totalPoints = gamActiveTotal + peerActiveTotal;

    const sortedLevels = (gamSnapshot?.levels || [])
      .filter((l) => l.isActive)
      .slice()
      .sort((a, b) => a.minPoints - b.minPoints);

    let currentLevel: GamificationLevel | null = sortedLevels[0] || null;
    let nextLevel: GamificationLevel | null = null;
    for (const lvl of sortedLevels) {
      if (totalPoints >= lvl.minPoints) {
        currentLevel = lvl;
      } else if (!nextLevel) {
        nextLevel = lvl;
      }
    }

    const levelProgressPercent =
      nextLevel && currentLevel
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round(
                ((totalPoints - currentLevel.minPoints) /
                  Math.max(1, nextLevel.minPoints - currentLevel.minPoints)) *
                  100
              )
            )
          )
        : 100;

    return {
      totalPoints,
      gamActiveTotal,
      gamPendingTotal,
      peerActiveTotal,
      skillEvalSum,
      skillEvalAvg,
      currentLevel,
      nextLevel,
      levelProgressPercent,
    };
  }, [gamSnapshot, peerPointRows, skillEvals, userLedgerEntries]);

  return (
    <div
      data-eshragh-module="UserPointsPage"
      data-eshragh-section="user-points"
      className="space-y-4"
    >
      {/* Hero Summary Card */}
      <section className="rounded-[18px] bg-brand-gradient p-4 text-brand-surface shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-surface/85">
              <Trophy className="h-4 w-4 text-brand-gold-light shrink-0" />
              <span>کارنامه و محاسبه امتیازات من</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tabular-nums">
                {toPersianDigits(summary.totalPoints.toLocaleString('en-US'))}
              </span>
              <span className="text-xs font-medium text-brand-surface/85">امتیاز فعال</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadPointsData(true)}
            disabled={refreshing}
            aria-label="بروزرسانی امتیازات"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white/15 text-white hover:bg-white/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Level Progress */}
        {summary.currentLevel && (
          <div className="rounded-[12px] bg-white/12 p-3 space-y-1.5 backdrop-blur-xs">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>سطح فعلی: {summary.currentLevel.title}</span>
              {summary.nextLevel ? (
                <span className="text-[11px] font-medium text-brand-surface/90 tabular-nums">
                  {toPersianDigits(
                    Math.max(0, summary.nextLevel.minPoints - summary.totalPoints)
                  )}{' '}
                  امتیاز تا «{summary.nextLevel.title}»
                </span>
              ) : (
                <span className="text-[11px] text-brand-gold-light">بالاترین سطح</span>
              )}
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-brand-gold-light transition-all duration-300"
                style={{ width: `${summary.levelProgressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* 4 Breakdown Mini-KPIs */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">دفتر کل فعالیت و مأموریت</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {toPersianDigits(summary.gamActiveTotal)} امتیاز
            </div>
          </div>
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">میانگین ارزیابی رسمی مهارت</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {skillEvals.length > 0
                ? `${toPersianDigits(summary.skillEvalAvg)} از ۱۰۰`
                : 'ثبت نشده'}
            </div>
          </div>
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">امتیاز ارزیابی همتایان</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {toPersianDigits(summary.peerActiveTotal)} امتیاز
            </div>
          </div>
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">نشان‌های فعال کسب‌شده</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {toPersianDigits(userBadgesCount)} نشان
            </div>
          </div>
        </div>
      </section>

      {loadError && (
        <section
          role="alert"
          className="flex items-center justify-between gap-2 rounded-[12px] border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadPointsData(true)}
            className="shrink-0 rounded-[8px] bg-rose-700 px-3 py-1.5 text-[11px] font-bold text-white"
          >
            تلاش مجدد
          </button>
        </section>
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="بخش‌های کارنامه امتیازات"
        className="grid grid-cols-3 gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-1.5"
      >
        {(
          [
            ['ledger', `ریز امتیازات (${toPersianDigits(unifiedLedger.length)})`, Coins],
            ['skills', `ارزیابی مهارت (${toPersianDigits(skillEvals.length)})`, Award],
            ['peer', `ارزیابی همتا (${toPersianDigits(peerEvals.length)})`, Users],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`flex min-h-[42px] items-center justify-center gap-1 rounded-[10px] px-2 text-[11px] font-bold transition-colors ${
              activeTab === key
                ? 'bg-brand-primary text-brand-surface shadow-xs'
                : 'text-status-gray hover:bg-ui-subtle hover:text-brand-primary'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <AdminTableSkeleton label="در حال بارگذاری امتیازات کاربر" rows={4} />
      ) : activeTab === 'ledger' ? (
        <section className="space-y-3">
          {/* Status Filter Pills + Sort Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'همه'],
                  ['active', 'فعال'],
                  ['pending', 'در انتظار تأیید'],
                  ['reversed', 'اصلاح / لغو'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={ledgerFilter === key}
                  onClick={() => setLedgerFilter(key)}
                  className={`min-h-[34px] rounded-[8px] px-3 text-[11px] font-bold transition-colors ${
                    ledgerFilter === key
                      ? 'bg-brand-primary text-white'
                      : 'bg-brand-surface border border-ui-border text-status-gray hover:text-brand-primary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 min-h-[34px] text-[11px] font-bold text-brand-primary">
              <ArrowUpDown className="h-3.5 w-3.5 text-brand-secondary shrink-0" />
              <select
                aria-label="مرتب‌سازی ریز امتیازات"
                value={ledgerSort}
                onChange={(e) => setLedgerSort(e.target.value as LedgerSort)}
                className="bg-transparent text-[11px] font-bold text-brand-primary focus:outline-none cursor-pointer"
              >
                <option value="newest">جدیدترین تاریخ</option>
                <option value="oldest">قدیمی‌ترین تاریخ</option>
                <option value="amount_desc">بیشترین امتیاز</option>
                <option value="amount_asc">کمترین امتیاز</option>
                <option value="source_asc">بر اساس منبع امتیاز</option>
              </select>
            </label>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2.5">
              <Sparkles className="mx-auto h-7 w-7 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">
                هنوز امتیازی در این بخش ثبت نشده است
              </h2>
              <p className="text-xs leading-6 text-status-gray">
                با ثبت کارت فعالیت، تکمیل احراز هویت و مهارت‌ها و مشارکت در ارزیابی همتایان،
                امتیازات شما به‌صورت خودکار محاسبه و در این فهرست نمایش داده می‌شود.
              </p>
              {onNavigateToAddActivity && (
                <button
                  type="button"
                  onClick={onNavigateToAddActivity}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-white"
                >
                  ثبت فعالیت جدید
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredLedger.map((row) => (
                <article
                  key={row.id}
                  className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-xs font-bold text-brand-primary leading-5">
                      {row.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-status-gray">
                      <span className="rounded bg-ui-subtle px-1.5 py-0.5 font-medium text-brand-text">
                        {row.sourceLabel}
                      </span>
                      <span>·</span>
                      <span>{row.pointTypeLabel}</span>
                      <span>·</span>
                      <span>{formatDateFa(row.createdAt)}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-end space-y-1">
                    <div
                      dir="ltr"
                      className={`text-sm font-extrabold tabular-nums ${
                        row.status === 'reversed'
                          ? 'text-status-gray line-through'
                          : row.amount >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {row.amount >= 0 ? '+' : ''}
                      {toPersianDigits(row.amount)}
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        row.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : row.status === 'pending'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.status === 'active' ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" />
                          <span>فعال</span>
                        </>
                      ) : row.status === 'pending' ? (
                        <>
                          <Clock className="h-3 w-3" />
                          <span>در انتظار</span>
                        </>
                      ) : (
                        <span>اصلاح‌شده</span>
                      )}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : activeTab === 'skills' ? (
        <section className="space-y-3">
          {skillEvals.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
              <Award className="mx-auto h-7 w-7 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">
                هنوز ارزیابی رسمی مهارتی ثبت نشده است
              </h2>
              <p className="text-xs leading-6 text-status-gray">
                پس از احراز مهارت‌های شما در میز ارزیابی، نمره ۴ مؤلفه (کمیت، کیفیت، محتوا و محیط)
                و مدت اعتبار هر مهارت اینجا نمایش داده می‌شود.
              </p>
            </div>
          ) : (
            skillEvals.map((rec) => {
              const lifecycle = computeEvaluationLifecycle(rec);
              const norm = normalizeSkillCriteria(
                rec.criteriaScores as unknown as Record<string, unknown>,
                rec.rubricVersion ?? 1
              );
              const isV2 = (rec.rubricVersion ?? 1) >= 2;
              return (
                <article
                  key={rec.itemId}
                  className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-extrabold text-brand-primary">
                        {rec.skillName}
                      </h3>
                      <p className="text-[11px] text-status-gray truncate">
                        {rec.activityTitle}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <div className="text-sm font-extrabold text-brand-primary tabular-nums">
                        {toPersianDigits(rec.scorePercent ?? 0)} از ۱۰۰
                      </div>
                      <span className="inline-block rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                        {getGradeShortFa(rec.grade)}
                      </span>
                    </div>
                  </div>

                  {/* 4 Criteria Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] tabular-nums">
                    <div className="rounded-[8px] bg-ui-subtle p-2 text-center">
                      <div className="text-[10px] text-status-gray">کمیت</div>
                      <div className="font-bold text-brand-primary">
                        {toPersianDigits(norm.quantity)} / {toPersianDigits(25)}
                      </div>
                    </div>
                    <div className="rounded-[8px] bg-ui-subtle p-2 text-center">
                      <div className="text-[10px] text-status-gray">کیفیت</div>
                      <div className="font-bold text-brand-primary">
                        {toPersianDigits(norm.quality)} / {toPersianDigits(isV2 ? 15 : 25)}
                      </div>
                    </div>
                    <div className="rounded-[8px] bg-ui-subtle p-2 text-center">
                      <div className="text-[10px] text-status-gray">محتوا</div>
                      <div className="font-bold text-brand-primary">
                        {toPersianDigits(norm.content)} / {toPersianDigits(isV2 ? 30 : 25)}
                      </div>
                    </div>
                    <div className="rounded-[8px] bg-ui-subtle p-2 text-center">
                      <div className="text-[10px] text-status-gray">محیط</div>
                      <div className="font-bold text-brand-primary">
                        {toPersianDigits(norm.environment)} / {toPersianDigits(isV2 ? 30 : 25)}
                      </div>
                    </div>
                  </div>

                  {/* Active Validity & Remaining Days */}
                  {['A', 'B', 'C'].includes(rec.grade) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] bg-sky-50/70 border border-sky-200 px-2.5 py-1.5 text-[11px] text-sky-900 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-bold">
                        <CalendarClock className="h-3.5 w-3.5 text-sky-700" />
                        <span>
                          {lifecycle.remainingDays > 0
                            ? `فعال تا ${toPersianDigits(lifecycle.remainingDays)} روز دیگر`
                            : 'نیازمند تمدید استمرار'}
                        </span>
                      </span>
                      <span className="text-[10px]">
                        کل اعتبار دوره: {toPersianDigits(lifecycle.validityDays)} روز
                      </span>
                    </div>
                  )}

                  {rec.evaluatorNote && (
                    <p className="text-[11px] leading-5 text-status-gray bg-ui-subtle/60 rounded-[8px] p-2">
                      {rec.evaluatorNote}
                    </p>
                  )}
                </article>
              );
            })
          )}
        </section>
      ) : (
        <section className="space-y-3">
          {peerEvals.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
              <TrendingUp className="mx-auto h-7 w-7 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">
                هنوز ارزیابی همتایی ثبت نشده است
              </h2>
              <p className="text-xs leading-6 text-status-gray">
                با دریافت ارزیابی روی فعالیت‌های خود یا مشارکت در ارزیابی فعالیت‌های دیگران در
                اکسپلور، جزئیات امتیازات اینجا نمایش داده می‌شود.
              </p>
            </div>
          ) : (
            peerEvals.map((p) => (
              <article
                key={p.id}
                className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-brand-primary truncate">
                      {p.targetTitle || 'فعالیت ارزیابی‌شده'}
                    </div>
                    <div className="text-[10.5px] text-status-gray">
                      ارزیاب: {p.evaluatorName} · {formatDateFa(p.updatedAt || p.createdAt)}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-extrabold text-amber-800 tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    <span>{toPersianDigits(p.totalScore)}</span>
                  </span>
                </div>
                {p.note && (
                  <p className="text-[11px] leading-5 text-brand-text bg-ui-subtle/70 rounded-[8px] p-2">
                    {p.note}
                  </p>
                )}
              </article>
            ))
          )}
        </section>
      )}
    </div>
  );
};
