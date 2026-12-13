import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileUp,
  Layers,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { D4StatusChip, D4StatusVariant } from '../../components/ui/StatusBadge';
import { getNormalizedMetricsHistory } from '../../lib/metrics-history';
import { toPersianDigits } from '../../lib/normalization';
import {
  computeEvaluationLifecycle,
  findEvaluationsForCard,
  getGradeShortFa,
  normalizeSkillCriteria,
  SKILL_CRITERIA_DEFINITIONS,
} from '../../lib/skill-evaluation';
import { AdminReviewStore, AdminVerificationStage, AdminVerificationStatus } from '../../types/admin';
import { getVerificationChipMeta } from './useSyncedVerification';
import { fetchGamificationState, getGamificationUserId } from '../../services/gamification.service';
import {
  fetchSkillEvaluationsFromDb,
  getCachedSkillEvaluations,
} from '../../services/state-sync.service';
import {
  ActivityEnvironmentItem,
  ActivityRecord,
  ChannelMetrics,
  ProfileActivityCard,
  RoleSkillVerdict,
} from '../../types/activity';
import { SkillEvaluationRecord, SkillEvaluationStore } from '../../types/admin';
import { UserProfile } from '../../types/user';
import { ACTIVITY_PULSE_LABELS } from '../activity-registration/ChannelMetricsDetectorModal';
import {
  formatPersianMetric,
  renderPlatformIcon,
} from '../activity-registration/LinkActivityIntroSection';

export type DashboardKpiDetailTab =
  | 'environments'
  | 'audiences'
  | 'roles_skills'
  | 'verification';

export interface DashboardEnvItem {
  card: ProfileActivityCard;
  env: ActivityEnvironmentItem;
  isSocial: boolean;
  metrics?: ChannelMetrics;
  membersNum: number;
  viewsNum: number;
  postsNum: number;
  engagementPercent: number | null;
  growthStatus: {
    label: string;
    detail?: string;
    d4: D4StatusVariant;
  };
}

export interface DashboardRoleSummary {
  role: string;
  roleHint: string;
  specialties: string[];
  tendencies: string[];
  skills: string[];
  topics: string[];
  experienceLabel: string;
  verifiedCount: number;
  totalEnvs: number;
  cardId: string;
}

interface DashboardKpiDetailViewProps {
  activeTab: DashboardKpiDetailTab;
  onChangeTab: (tab: DashboardKpiDetailTab) => void;
  onBack: () => void;
  user: UserProfile | null;
  activity: ActivityRecord;
  flattenedEnvironments: DashboardEnvItem[];
  roles: DashboardRoleSummary[];
  allSkills: string[];
  docRequests: Array<{
    cardId: string;
    cardTitle: string;
    verdict: RoleSkillVerdict;
  }>;
  onOpenVerify: (cardId: string, envId: string) => void;
  onOpenMetrics: (cardId: string, envId: string) => void;
  onOpenDocSubmit: (cardId: string, verdict: RoleSkillVerdict) => void;
  onVerifyIdentity: () => void;
  isVerifyingIdentity: boolean;
  onNavigateToAddActivity: () => void;
  onOpenRoleQa: (focus?: { cardId?: string; roleName?: string; specialty?: string }) => void;
  /** Official Stage-1 decisions synced from SQLite admin verification desk */
  reviewStore: AdminReviewStore;
  getStatus: (
    stage: AdminVerificationStage,
    key: string,
    cardId?: string
  ) => AdminVerificationStatus | null;
}

const TAB_CONFIG: Array<{
  id: DashboardKpiDetailTab;
  label: string;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'environments',
    label: 'محیط‌ها',
    title: 'محیط‌های فعالیت و امتیازات مرتبط',
    subtitle: 'وضعیت مالکیت، شاخص‌های عملکرد، رشد و امتیازات مهارتی هر محیط',
    icon: Layers,
  },
  {
    id: 'audiences',
    label: 'مخاطبان',
    title: 'تحلیل مخاطبان و اثرگذاری رسانه‌ای',
    subtitle: 'سهم مخاطب هر بستر، نرخ تعامل، انتشار هفتگی و نمودار روند رشد',
    icon: Users,
  },
  {
    id: 'roles_skills',
    label: 'نقش و مهارت',
    title: 'نقش‌ها، مهارت‌ها و ارزیابی رسمی',
    subtitle: 'سطح‌بندی الف/ب/ج/د، ریزامتیاز ۴ مؤلفه و مدت اعتبار فعال هر نقش-مهارت',
    icon: Award,
  },
  {
    id: 'verification',
    label: 'احراز و اعتبار',
    title: 'وضعیت کامل احراز ۴ مرحله‌ای',
    subtitle: 'هویت فردی، مالکیت محیط‌ها، احراز نقش-مهارت و سطح‌بندی رسمی',
    icon: ShieldCheck,
  },
];

const GRADE_STYLE: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  B: 'border-sky-300 bg-sky-50 text-sky-800',
  C: 'border-amber-300 bg-amber-50 text-amber-900',
  D: 'border-rose-300 bg-rose-50 text-rose-800',
};

export const DashboardKpiDetailView: React.FC<DashboardKpiDetailViewProps> = ({
  activeTab,
  onChangeTab,
  onBack,
  user,
  activity,
  flattenedEnvironments,
  roles,
  allSkills,
  docRequests,
  onOpenVerify,
  onOpenMetrics,
  onOpenDocSubmit,
  onVerifyIdentity,
  isVerifyingIdentity,
  onNavigateToAddActivity,
  onOpenRoleQa,
  reviewStore,
  getStatus,
}) => {
  const [evaluations, setEvaluations] = useState<SkillEvaluationStore>(() =>
    getCachedSkillEvaluations()
  );
  const [gamPoints, setGamPoints] = useState<{
    totalXp: number;
    badgesCount: number;
    levelTitle: string;
  } | null>(null);

  const isEnvOk = (envId: string, fallback: boolean): boolean => {
    const s = getStatus('ownership', envId);
    return s ? s === 'verified' : fallback;
  };

  useEffect(() => {
    let active = true;
    void fetchSkillEvaluationsFromDb().then((store) => {
      if (active) setEvaluations(store);
    });
    const gamUserId = getGamificationUserId(user);
    if (gamUserId) {
      void fetchGamificationState()
        .then((snap) => {
          if (!active || !snap) return;
          const totalXp = (snap.pointLedger || [])
            .filter((entry) => entry.userId === gamUserId && entry.status === 'active')
            .reduce((acc, entry) => acc + (Number(entry.amount) || 0), 0);
          const badgesCount = (snap.userBadges || []).filter(
            (b) => b.userId === gamUserId && b.status === 'active'
          ).length;
          const prof = (snap.userProfiles || []).find((p) => p.userId === gamUserId);
          const lvl = prof?.currentLevelId
            ? (snap.levels || []).find((l) => l.id === prof.currentLevelId)
            : null;
          setGamPoints({
            totalXp,
            badgesCount,
            levelTitle: lvl?.title || 'عضو فعال اشراق',
          });
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [user]);

  const currentTabMeta = TAB_CONFIG.find((t) => t.id === activeTab) || TAB_CONFIG[0];

  const userEvaluations = useMemo<SkillEvaluationRecord[]>(() => {
    const cardIds = new Set(activity.profileCards.map((c) => c.id));
    const cardTitles = new Set(activity.profileCards.map((c) => c.title.trim().toLowerCase()));
    const userPhone = (user?.phone || '').replace(/\D/g, '');
    return Object.values(evaluations).filter((ev) => {
      if (!ev || ev.grade === 'pending') return false;
      if (ev.cardId && cardIds.has(ev.cardId)) return true;
      if (ev.activityTitle && cardTitles.has(ev.activityTitle.trim().toLowerCase())) return true;
      if (user?.id && ev.userId === user.id) return true;
      if (userPhone && (ev.userPhone || '').replace(/\D/g, '').endsWith(userPhone.slice(-10))) {
        return true;
      }
      return false;
    });
  }, [evaluations, activity.profileCards, user]);

  const totalMembers = useMemo(
    () => flattenedEnvironments.reduce((sum, e) => sum + e.membersNum, 0),
    [flattenedEnvironments]
  );
  const totalViews = useMemo(
    () => flattenedEnvironments.reduce((sum, e) => sum + e.viewsNum, 0),
    [flattenedEnvironments]
  );
  const totalWeeklyPosts = useMemo(
    () => flattenedEnvironments.reduce((sum, e) => sum + e.postsNum, 0),
    [flattenedEnvironments]
  );
  const verifiedEnvsCount = useMemo(
    () =>
      flattenedEnvironments.filter((e) =>
        isEnvOk(e.env.id, e.env.verificationStatus === 'verified')
      ).length,
    [flattenedEnvironments, getStatus]
  );
  const avgEvaluationScore = useMemo(() => {
    const scored = userEvaluations.filter(
      (e) => typeof e.scorePercent === 'number' && Number.isFinite(e.scorePercent)
    );
    if (scored.length === 0) return null;
    const sum = scored.reduce((acc, e) => acc + Number(e.scorePercent || 0), 0);
    return Math.round(sum / scored.length);
  }, [userEvaluations]);

  const envsSortedByMembers = useMemo(
    () => [...flattenedEnvironments].sort((a, b) => b.membersNum - a.membersNum),
    [flattenedEnvironments]
  );

  // Compute overall 4-stage verification completeness
  const verificationSteps = useMemo(() => {
    const identityReviewStatus = getStatus('identity', '');
    const identityDone = identityReviewStatus
      ? identityReviewStatus === 'verified'
      : Boolean(user?.shahkarVerified);
    const ownershipDone =
      flattenedEnvironments.length > 0 && verifiedEnvsCount === flattenedEnvironments.length;
    const skillsVerifiedCount = activity.profileCards.reduce((acc, card) => {
      return (
        acc +
        (card.detectedSkills || []).filter((sk) => {
          const rev = reviewStore[`live-skill-${card.id}-${sk}`];
          return rev?.status === 'verified';
        }).length
      );
    }, 0);
    const totalSkillsAcrossCards = activity.profileCards.reduce(
      (acc, card) => acc + (card.detectedSkills?.length || 0),
      0
    );
    const gradedPassingCount = userEvaluations.filter((e) =>
      ['A', 'B', 'C'].includes(e.grade)
    ).length;

    const completedStages =
      (identityDone ? 1 : 0) +
      (ownershipDone ? 1 : 0) +
      (skillsVerifiedCount > 0 ? 1 : 0) +
      (gradedPassingCount > 0 ? 1 : 0);

    return {
      identityDone,
      ownershipDone,
      skillsVerifiedCount,
      totalSkillsAcrossCards,
      gradedPassingCount,
      completedStages,
      percent: Math.round((completedStages / 4) * 100),
    };
  }, [user, flattenedEnvironments.length, verifiedEnvsCount, activity.profileCards, reviewStore, userEvaluations]);

  const actionableSkillCount = allSkills.filter((skill) => {
    const ownerCard = activity.profileCards.find((card) =>
      (card.detectedSkills || []).includes(skill)
    );
    const status = getStatus('skills', skill, ownerCard?.id);
    return status === null || status === 'unverified' || status === 'rejected';
  }).length;
  const identityReviewStatus = getStatus('identity', '');
  const identityChip = verificationSteps.identityDone
    ? { d4: 'green' as const, label: 'احرازشده' }
    : getVerificationChipMeta(identityReviewStatus, 'identity');

  return (
    <div
      data-eshragh-module="DashboardKpiDetailView"
      data-eshragh-section={`KpiDetail:${activeTab}`}
      className="motion-enter space-y-4 pb-6"
    >
      {/* Top Bar: Back to Dashboard + Title */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
        >
          <ArrowRight className="h-4 w-4" />
          <span>بازگشت به داشبورد</span>
        </button>

        <button
          type="button"
          onClick={onNavigateToAddActivity}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-brand-primary px-3 text-xs font-bold text-white hover:opacity-95 transition-opacity"
        >
          <Plus className="h-4 w-4" />
          <span>افزودن فعالیت</span>
        </button>
      </div>

      {/* Header Banner */}
      <section className="rounded-[16px] bg-brand-gradient p-4 text-white space-y-2 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white/15 backdrop-blur-xs">
              <currentTabMeta.icon className="h-5 w-5 text-white" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold leading-snug truncate">
                {currentTabMeta.title}
              </h2>
              <p className="text-[11px] text-white/85 leading-5">{currentTabMeta.subtitle}</p>
            </div>
          </div>
        </div>

        {/* Gamification & Official Score Summary Pill Row */}
        {(gamPoints || avgEvaluationScore !== null) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10.5px]">
            {gamPoints && (
              <>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 font-bold tabular-nums">
                  <Trophy className="h-3 w-3 text-brand-gold-light" />
                  امتیاز کل شبکه: {toPersianDigits(gamPoints.totalXp)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 font-bold tabular-nums">
                  <Award className="h-3 w-3 text-brand-gold-light" />
                  {toPersianDigits(gamPoints.badgesCount)} نشان · {gamPoints.levelTitle}
                </span>
              </>
            )}
            {avgEvaluationScore !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-0.5 font-bold tabular-nums">
                <Sparkles className="h-3 w-3 text-emerald-200" />
                میانگین ارزیابی رسمی: {toPersianDigits(avgEvaluationScore)} از ۱۰۰
              </span>
            )}
          </div>
        )}
      </section>

      {/* Quick 4-Tab Switcher */}
      <nav
        aria-label="بخش‌های جزئیات داشبورد"
        className="grid grid-cols-4 gap-1.5 rounded-[12px] border border-ui-border bg-ui-subtle p-1"
      >
        {TAB_CONFIG.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-[9px] py-2 px-1 text-[10.5px] font-bold transition-all ${
                active
                  ? 'bg-brand-surface text-brand-primary shadow-xs'
                  : 'text-status-gray hover:text-brand-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate leading-none">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* =====================================================================
          TAB 1: محیط‌های فعالیت (Environments, Status, Metrics & Related Scores)
         ===================================================================== */}
      {activeTab === 'environments' && (
        <div className="space-y-3">
          {/* Quick Mini KPIs */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 text-center">
              <div className="text-[10px] text-status-gray">کل محیط‌ها</div>
              <div className="mt-0.5 text-base font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(flattenedEnvironments.length)}
              </div>
            </div>
            <div className="rounded-[12px] border border-emerald-200 bg-emerald-50/70 p-2.5 text-center">
              <div className="text-[10px] text-emerald-800">احرازشده</div>
              <div className="mt-0.5 text-base font-extrabold text-emerald-700 tabular-nums">
                {toPersianDigits(verifiedEnvsCount)}
              </div>
            </div>
            <div className="rounded-[12px] border border-amber-200 bg-amber-50/70 p-2.5 text-center">
              <div className="text-[10px] text-amber-900">در انتظار احراز</div>
              <div className="mt-0.5 text-base font-extrabold text-amber-800 tabular-nums">
                {toPersianDigits(flattenedEnvironments.length - verifiedEnvsCount)}
              </div>
            </div>
          </div>

          {flattenedEnvironments.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2.5">
              <Layers className="mx-auto h-8 w-8 text-brand-tertiary" />
              <div className="text-xs font-bold text-brand-primary">
                هنوز محیط فعالیتی ثبت نشده است
              </div>
              <p className="text-[11px] text-status-gray leading-5">
                با ثبت اولین فعالیت و لینک کانال، صفحه یا وب‌سایت، فهرست محیط‌ها، وضعیت احراز و
                امتیازات مرتبط اینجا نمایش داده می‌شود.
              </p>
              <button
                type="button"
                onClick={onNavigateToAddActivity}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                <span>ثبت اولین محیط فعالیت</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {flattenedEnvironments.map((item) => {
                const isVerified = isEnvOk(item.env.id, item.env.verificationStatus === 'verified');
                const cardEvals = findEvaluationsForCard(item.card, evaluations).filter(
                  (e) => e.grade !== 'pending'
                );
                const history = getNormalizedMetricsHistory(item.metrics, item.env.id);
                const pulseLabel = item.metrics?.activityPulse
                  ? ACTIVITY_PULSE_LABELS[item.metrics.activityPulse]
                  : null;

                return (
                  <article
                    key={`${item.card.id}-${item.env.id}`}
                    className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-3 shadow-2xs"
                  >
                    {/* Header: Platform + Title + Verification Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ui-primary-soft text-brand-primary">
                          {renderPlatformIcon(item.env.platform, 'h-5 w-5')}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-xs font-extrabold text-brand-primary leading-5">
                            {item.env.title || item.env.handleOrDomain || item.env.platformLabel}
                          </h3>
                          <div className="text-[10.5px] text-status-gray truncate">
                            {item.env.platformLabel} · کارت: {item.card.title}
                          </div>
                          {item.env.url && (
                            <a
                              href={
                                item.env.url.startsWith('http')
                                  ? item.env.url
                                  : `https://${item.env.url}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              dir="ltr"
                              className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] font-medium text-brand-tertiary hover:underline break-all"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span>{item.env.url}</span>
                            </a>
                          )}
                        </div>
                      </div>

                      <D4StatusChip
                        status={isVerified ? 'green' : 'yellow'}
                        label={isVerified ? 'احرازشده' : 'در انتظار احراز'}
                        compact
                      />
                    </div>

                    {/* Performance & Growth Metrics Strip */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-[10px] bg-ui-subtle p-2.5 text-center text-[11px] tabular-nums">
                      <div>
                        <div className="text-[9.5px] text-status-gray">مخاطب</div>
                        <div className="font-extrabold text-brand-primary">
                          {item.membersNum > 0
                            ? formatPersianMetric(String(item.membersNum))
                            : 'ثبت نشده'}
                        </div>
                      </div>
                      <div className="border-x border-ui-border">
                        <div className="text-[9.5px] text-status-gray">میانگین بازدید</div>
                        <div className="font-extrabold text-brand-primary">
                          {item.viewsNum > 0
                            ? formatPersianMetric(String(item.viewsNum))
                            : 'ثبت نشده'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9.5px] text-status-gray">انتشار هفتگی</div>
                        <div className="font-extrabold text-brand-primary">
                          {item.postsNum > 0 ? `${toPersianDigits(item.postsNum)} پست` : 'ثبت نشده'}
                        </div>
                      </div>
                    </div>

                    {/* Growth Status + Engagement + Pulse */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <D4StatusChip
                        status={item.growthStatus.d4}
                        label={`روند رشد: ${item.growthStatus.label}`}
                        compact
                      />
                      {item.engagementPercent !== null && (
                        <span className="inline-flex items-center gap-1 rounded-[7px] border border-ui-border bg-ui-subtle px-2 py-0.5 font-bold text-brand-primary tabular-nums">
                          <TrendingUp className="h-3 w-3 text-brand-tertiary" />
                          نرخ تعامل: {toPersianDigits(item.engagementPercent)}٪
                        </span>
                      )}
                      {pulseLabel && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-[7px] border border-ui-border bg-ui-subtle px-2 py-0.5 font-medium ${pulseLabel.toneClass}`}
                        >
                          نبض فعالیت: {pulseLabel.label}
                        </span>
                      )}
                    </div>

                    {/* Related Evaluated Skills & Scores on This Environment's Activity Card */}
                    {cardEvals.length > 0 && (
                      <div className="rounded-[10px] border border-brand-primary/15 bg-ui-primary-soft/45 p-2.5 space-y-1.5">
                        <div className="text-[10.5px] font-bold text-brand-primary">
                          امتیازات و سطوح مهارتی ثبت‌شده مرتبط با این محیط:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {cardEvals.map((ev) => (
                            <span
                              key={ev.itemId}
                              className={`inline-flex items-center gap-1 rounded-[7px] border px-2 py-0.5 text-[10.5px] font-bold ${
                                ev.grade !== 'pending' ? GRADE_STYLE[ev.grade] : ''
                              }`}
                            >
                              <span>{ev.skillName}</span>
                              <span>·</span>
                              <span>{getGradeShortFa(ev.grade)}</span>
                              {ev.scorePercent !== null && ev.scorePercent !== undefined && (
                                <span className="tabular-nums">
                                  ({toPersianDigits(ev.scorePercent)}/۱۰۰)
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Mini Growth Chart if History Exists */}
                    {history.length > 0 && (
                      <MetricsGrowthChart
                        history={history}
                        title={`نمودار رشد ${item.env.title || item.env.platformLabel}`}
                        compact
                      />
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-ui-border">
                      {!isVerified && (
                        <button
                          type="button"
                          onClick={() => onOpenVerify(item.card.id, item.env.id)}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[9px] bg-brand-primary px-3 text-[11px] font-bold text-white hover:opacity-95"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>احراز مالکیت محیط</span>
                        </button>
                      )}
                      {item.isSocial && (
                        <button
                          type="button"
                          onClick={() => onOpenMetrics(item.card.id, item.env.id)}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[9px] border border-ui-border-strong bg-brand-surface px-3 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-brand-tertiary" />
                          <span>بروزرسانی آمار</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: مجموع مخاطبان (Audience Breakdown, Reach & Growth)
         ===================================================================== */}
      {activeTab === 'audiences' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 text-center">
              <div className="text-[10px] text-status-gray">کل مخاطبان</div>
              <div className="mt-0.5 text-base font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(totalMembers.toLocaleString('en-US'))}
              </div>
            </div>
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 text-center">
              <div className="text-[10px] text-status-gray">میانگین بازدید</div>
              <div className="mt-0.5 text-base font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(totalViews.toLocaleString('en-US'))}
              </div>
            </div>
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 text-center">
              <div className="text-[10px] text-status-gray">پست هفتگی</div>
              <div className="mt-0.5 text-base font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(totalWeeklyPosts)}
              </div>
            </div>
          </div>

          {envsSortedByMembers.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center text-xs text-status-gray">
              هنوز محیط رسانه‌ای برای محاسبه آمار مخاطبان ثبت نشده است.
            </div>
          ) : (
            <div className="space-y-2.5">
              {envsSortedByMembers.map((item, idx) => {
                const sharePercent =
                  totalMembers > 0 ? Math.round((item.membersNum / totalMembers) * 100) : 0;
                const history = getNormalizedMetricsHistory(item.metrics, item.env.id);

                return (
                  <div
                    key={`${item.card.id}-${item.env.id}`}
                    className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ui-primary-soft text-[11px] font-extrabold text-brand-primary tabular-nums">
                          {toPersianDigits(idx + 1)}
                        </span>
                        <span className="shrink-0 text-brand-primary">
                          {renderPlatformIcon(item.env.platform, 'h-4 w-4')}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-brand-primary truncate">
                            {item.env.title || item.env.handleOrDomain || item.env.platformLabel}
                          </div>
                          <div className="text-[10px] text-status-gray truncate">
                            {item.env.platformLabel}
                          </div>
                        </div>
                      </div>
                      <div className="text-end shrink-0 tabular-nums">
                        <div className="text-sm font-extrabold text-brand-primary">
                          {toPersianDigits(item.membersNum.toLocaleString('en-US'))}
                          <span className="ms-1 text-[10px] font-normal text-status-gray">نفر</span>
                        </div>
                        <div className="text-[10px] font-bold text-brand-tertiary">
                          سهم: {toPersianDigits(sharePercent)}٪
                        </div>
                      </div>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-ui-subtle">
                      <div
                        className="h-full rounded-full bg-brand-primary transition-all"
                        style={{ width: `${Math.max(sharePercent, item.membersNum > 0 ? 6 : 0)}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-status-gray">
                      <span>
                        بازدید ۳۰ پست اخیر:{' '}
                        <strong className="text-brand-text tabular-nums">
                          {item.viewsNum > 0 ? toPersianDigits(item.viewsNum.toLocaleString('en-US')) : '—'}
                        </strong>
                      </span>
                      <span>
                        نرخ تعامل:{' '}
                        <strong className="text-brand-text tabular-nums">
                          {item.engagementPercent !== null
                            ? `${toPersianDigits(item.engagementPercent)}٪`
                            : '—'}
                        </strong>
                      </span>
                      {item.isSocial && (
                        <button
                          type="button"
                          onClick={() => onOpenMetrics(item.card.id, item.env.id)}
                          className="font-bold text-brand-primary hover:underline"
                        >
                          بروزرسانی آمار
                        </button>
                      )}
                    </div>

                    {history.length > 0 && (
                      <MetricsGrowthChart
                        history={history}
                        title={`روند رشد مخاطب و بازدید (${item.env.title || item.env.platformLabel})`}
                        compact
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 3: نقش‌ها و مهارت‌ها (Roles + Official Stage-2 Graded Skills)
         ===================================================================== */}
      {activeTab === 'roles_skills' && (
        <div className="space-y-4">
          {/* Roles Summary */}
          <section className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-primary">
                <Award className="h-4 w-4 text-brand-gold" />
                <span>نقش‌های احصاشده ({toPersianDigits(roles.length)})</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenRoleQa()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-tertiary hover:underline"
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                <span>رفع ابهام نقش</span>
              </button>
            </div>

            {roles.length === 0 ? (
              <p className="text-xs text-status-gray">هنوز نقشی برای شما ثبت نشده است.</p>
            ) : (
              <div className="space-y-2">
                {roles.map((r) => {
                  const roleSynced = getStatus('roles', r.role, r.cardId);
                  const roleChip = getVerificationChipMeta(roleSynced, 'role');
                  const roleDocument = docRequests.find(
                    (request) =>
                      request.cardId === r.cardId &&
                      request.verdict.itemType === 'role' &&
                      request.verdict.name === r.role
                  );
                  const pendingRoleDocument =
                    roleDocument &&
                    (!roleDocument.verdict.documentSubmitted ||
                      roleSynced === 'rejected' ||
                      roleSynced === 'unverified')
                      ? roleDocument
                      : undefined;
                  return (
                    <div
                      key={r.role}
                      className="rounded-[11px] border border-ui-border bg-ui-subtle/60 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-brand-primary">{r.role}</span>
                        <D4StatusChip status={roleChip.d4} label={roleChip.label} compact />
                      </div>
                      {(pendingRoleDocument ||
                        roleSynced === null ||
                        roleSynced === 'unverified' ||
                        roleSynced === 'rejected') && (
                        <button
                          type="button"
                          onClick={() =>
                            pendingRoleDocument
                              ? onOpenDocSubmit(
                                  pendingRoleDocument.cardId,
                                  pendingRoleDocument.verdict
                                )
                              : onOpenRoleQa({
                                  cardId: r.cardId,
                                  roleName: r.role,
                                  specialty: r.specialties[0] || '',
                                })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-2.5 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                        >
                          {pendingRoleDocument ? (
                            <FileUp className="h-3.5 w-3.5" />
                          ) : (
                            <MessageSquareText className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {pendingRoleDocument
                              ? pendingRoleDocument.verdict.documentSubmitted
                                ? 'ارسال مجدد مدرک'
                                : 'ارسال مدرک'
                              : 'شروع احراز نقش'}
                          </span>
                        </button>
                      )}
                      {r.specialties.length > 0 && (
                        <div className="text-[11px] text-status-gray">
                          تخصص: {r.specialties.join(' · ')}
                        </div>
                      )}
                      {r.experienceLabel && (
                        <div className="text-[10.5px] text-status-gray">
                          سابقه: {r.experienceLabel}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Skills + Official 4-Component Scores + Active Days */}
          <section className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-primary">
                <BarChart3 className="h-4 w-4 text-brand-tertiary" />
                <span>مهارت‌ها و نتایج رسمی میز ارزیابی ({toPersianDigits(allSkills.length)})</span>
              </div>
            </div>

            {allSkills.length === 0 ? (
              <p className="text-xs text-status-gray">هنوز مهارتی در کارت‌های فعالیت شما ثبت نشده است.</p>
            ) : (
              <div className="space-y-2.5">
                {allSkills.map((skill) => {
                  const matchedEval = userEvaluations.find(
                    (e) => e.skillName.trim().toLowerCase() === skill.trim().toLowerCase()
                  );
                  const relatedCard = activity.profileCards.find((c) =>
                    (c.detectedSkills || []).includes(skill)
                  );
                  const skillSynced = getStatus('skills', skill, relatedCard?.id);
                  const skillChip = getVerificationChipMeta(skillSynced, 'skill');
                  const skillDocument = relatedCard
                    ? docRequests.find(
                        (request) =>
                          request.cardId === relatedCard.id &&
                          request.verdict.itemType === 'skill' &&
                          request.verdict.name === skill
                      )
                    : undefined;
                  const pendingSkillDocument =
                    skillDocument &&
                    (!skillDocument.verdict.documentSubmitted ||
                      skillSynced === 'rejected' ||
                      skillSynced === 'unverified')
                      ? skillDocument
                      : undefined;
                  const lc = matchedEval ? computeEvaluationLifecycle(matchedEval) : null;
                  const crit = matchedEval
                    ? normalizeSkillCriteria(
                        matchedEval.criteriaScores as unknown as Record<string, unknown>,
                        matchedEval.rubricVersion ?? 1
                      )
                    : null;

                  return (
                    <div
                      key={skill}
                      className="rounded-[12px] border border-ui-border bg-ui-subtle/45 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-brand-primary">{skill}</div>
                        <div className="flex flex-wrap items-center gap-1">
                          <D4StatusChip status={skillChip.d4} label={skillChip.label} compact />
                          {matchedEval && matchedEval.grade !== 'pending' && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-[7px] border px-2 py-0.5 text-[10.5px] font-extrabold ${
                                GRADE_STYLE[matchedEval.grade]
                              }`}
                            >
                              {getGradeShortFa(matchedEval.grade)}
                              {matchedEval.scorePercent !== null &&
                                matchedEval.scorePercent !== undefined &&
                                ` (${toPersianDigits(matchedEval.scorePercent)}/۱۰۰)`}
                            </span>
                          )}
                        </div>
                      </div>
                      {(pendingSkillDocument ||
                        skillSynced === null ||
                        skillSynced === 'unverified' ||
                        skillSynced === 'rejected') && (
                        <button
                          type="button"
                          onClick={() =>
                            pendingSkillDocument
                              ? onOpenDocSubmit(
                                  pendingSkillDocument.cardId,
                                  pendingSkillDocument.verdict
                                )
                              : onOpenRoleQa({
                                  cardId: relatedCard?.id,
                                  roleName: relatedCard?.detectedRole,
                                  specialty: skill,
                                })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-2.5 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                        >
                          {pendingSkillDocument ? (
                            <FileUp className="h-3.5 w-3.5" />
                          ) : (
                            <MessageSquareText className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {pendingSkillDocument
                              ? pendingSkillDocument.verdict.documentSubmitted
                                ? 'ارسال مجدد مدرک'
                                : 'ارسال مدرک'
                              : 'ارزیابی این مهارت'}
                          </span>
                        </button>
                      )}

                      {matchedEval && crit && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {SKILL_CRITERIA_DEFINITIONS.map((c) => (
                            <div
                              key={c.key}
                              className="flex items-center justify-between rounded-[7px] bg-white px-2 py-1 text-[10px] border border-ui-border"
                            >
                              <span className="font-bold text-status-gray">{c.shortLabel}</span>
                              <span className="font-extrabold text-brand-primary tabular-nums">
                                {toPersianDigits(crit[c.key])}/۲۵
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {matchedEval && lc && ['A', 'B', 'C'].includes(matchedEval.grade) && (
                        <div className="flex items-center justify-between gap-2 rounded-[8px] bg-white px-2.5 py-1.5 text-[10.5px] border border-ui-border">
                          <span className="inline-flex items-center gap-1 font-bold text-brand-primary">
                            <CalendarClock className="h-3.5 w-3.5 text-brand-tertiary shrink-0" />
                            {lc.isStagnantClosed ? (
                              <span className="text-rose-700">فعالیت راکد و بسته‌شده</span>
                            ) : (
                              <span>
                                این نقش-مهارت در این فعالیت تا {toPersianDigits(lc.remainingDays)}{' '}
                                روز دیگر فعال است
                              </span>
                            )}
                          </span>
                        </div>
                      )}

                      {matchedEval?.evaluatorNote && (
                        <p className="text-[11px] text-status-gray leading-5">
                          <strong className="text-brand-primary">نظر ارزیاب: </strong>
                          {matchedEval.evaluatorNote}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          TAB 4: وضعیت احراز (4-Stage Complete Verification & Evaluation Status)
         ===================================================================== */}
      {activeTab === 'verification' && (
        <div className="space-y-3">
          {/* Overall Progress Card */}
          <div className="rounded-[14px] border border-brand-primary/20 bg-brand-surface p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-brand-primary">
                پیشرفت کلی پرونده احراز و ارزیابی
              </span>
              <span className="font-black text-brand-primary tabular-nums">
                {toPersianDigits(verificationSteps.completedStages)} از ۴ مرحله (
                {toPersianDigits(verificationSteps.percent)}٪)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-ui-subtle">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${verificationSteps.percent}%` }}
              />
            </div>
          </div>

          {/* Stage 1: Identity */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 flex items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold text-brand-primary">
                ۱- احراز هویت فردی (تطبیق شاهکار)
              </div>
              <div className="text-[11px] text-status-gray">
                {verificationSteps.identityDone
                  ? 'هویت شما تأیید شده است.'
                  : 'احراز هویت فردی در انتظار تکمیل است.'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!verificationSteps.identityDone && (
                <button
                  type="button"
                  onClick={onVerifyIdentity}
                  disabled={isVerifyingIdentity}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[10px] font-bold text-brand-surface disabled:opacity-60"
                >
                  {isVerifyingIdentity ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>{isVerifyingIdentity ? 'در حال بررسی' : 'احراز هویت'}</span>
                </button>
              )}
              <D4StatusChip
                status={identityChip.d4}
                label={identityChip.label}
                compact
              />
            </div>
          </div>

          {/* Stage 2: Environments Ownership */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-brand-primary">
                ۲- احراز مالکیت محیط‌های فعالیت ({toPersianDigits(verifiedEnvsCount)} از{' '}
                {toPersianDigits(flattenedEnvironments.length)})
              </div>
              <D4StatusChip
                status={verificationSteps.ownershipDone ? 'green' : 'yellow'}
                label={verificationSteps.ownershipDone ? 'تکمیل شده' : 'نیازمند اقدام'}
                compact
              />
            </div>

            {flattenedEnvironments.length === 0 ? (
              <p className="text-[11px] text-status-gray">محیطی ثبت نشده است.</p>
            ) : (
              <div className="space-y-1.5">
                {flattenedEnvironments.map((item) => {
                  const ok = isEnvOk(item.env.id, item.env.verificationStatus === 'verified');
                  return (
                    <div
                      key={`${item.card.id}-${item.env.id}`}
                      className="flex items-center justify-between gap-2 rounded-[10px] bg-ui-subtle/70 px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                        )}
                        <span className="font-bold text-brand-primary truncate">
                          {item.env.title || item.env.handleOrDomain || item.env.platformLabel}
                        </span>
                      </div>
                      {ok ? (
                        <span className="shrink-0 text-[10.5px] font-bold text-emerald-700">
                          مالکیت تأییدشده
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenVerify(item.card.id, item.env.id)}
                          className="shrink-0 rounded-[7px] bg-brand-primary px-2.5 py-1 text-[10.5px] font-bold text-white"
                        >
                          احراز مالکیت
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Stage 3: Roles & Skills Verification (Stage 1 Admin) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-brand-primary">
                ۳- احراز نقش‌ها و مهارت‌ها ({toPersianDigits(verificationSteps.skillsVerifiedCount)}{' '}
                از {toPersianDigits(verificationSteps.totalSkillsAcrossCards)} مهارت)
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {actionableSkillCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeTab('roles_skills')}
                    className="min-h-[34px] rounded-[8px] border border-ui-border-strong bg-brand-surface px-2.5 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                  >
                    اقدام
                  </button>
                )}
                <D4StatusChip
                  status={
                    verificationSteps.totalSkillsAcrossCards === 0
                      ? 'gray'
                      : actionableSkillCount > 0
                      ? 'blue'
                      : verificationSteps.skillsVerifiedCount > 0
                      ? 'green'
                      : 'yellow'
                  }
                  label={
                    verificationSteps.totalSkillsAcrossCards === 0
                      ? 'ثبت نشده'
                      : actionableSkillCount > 0
                      ? 'نیازمند اقدام'
                      : verificationSteps.skillsVerifiedCount > 0
                      ? 'دارای احراز'
                      : 'در انتظار کارشناس'
                  }
                  compact
                />
              </div>
            </div>

            {docRequests.filter((d) => !d.verdict.documentSubmitted).length > 0 && (
              <div className="space-y-1.5">
                {docRequests
                  .filter((d) => !d.verdict.documentSubmitted)
                  .map((d) => (
                    <div
                      key={`${d.cardId}-${d.verdict.id}`}
                      className="flex items-center justify-between gap-2 rounded-[10px] border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs"
                    >
                      <span className="font-bold text-amber-950 truncate">
                        نیازمند مدرک: {d.verdict.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenDocSubmit(d.cardId, d.verdict)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-brand-primary px-2.5 py-1 text-[10.5px] font-bold text-white"
                      >
                        <FileUp className="h-3 w-3" />
                        <span>ارسال مدرک</span>
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Stage 4: Skill Grading & Validity (Stage 2 Evaluation Desk) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-brand-primary">
                ۴- سطح‌بندی رسمی (الف · ب · ج · د) و اعتبار مهارتی
              </div>
              <D4StatusChip
                status={verificationSteps.gradedPassingCount > 0 ? 'green' : 'yellow'}
                label={
                  verificationSteps.gradedPassingCount > 0
                    ? `${toPersianDigits(verificationSteps.gradedPassingCount)} سطح فعال`
                    : verificationSteps.skillsVerifiedCount > 0
                    ? 'در انتظار ارزیابی کارشناس'
                    : 'پس از احراز مهارت‌ها'
                }
                compact
              />
            </div>

            {userEvaluations.length === 0 ? (
              <p className="text-[11px] text-status-gray">
                پس از احراز مهارت‌ها در مرحله ۱، سطح الف، ب یا ج شما در میز ارزیابی ثبت و اینجا
                نمایش داده می‌شود.
              </p>
            ) : (
              <div className="space-y-1.5">
                {userEvaluations.map((ev) => {
                  const lc = computeEvaluationLifecycle(ev);
                  return (
                    <div
                      key={ev.itemId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-ui-subtle/70 px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {ev.grade === 'D' ? (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                        ) : (
                          <Award className="h-4 w-4 shrink-0 text-brand-gold" />
                        )}
                        <span className="font-bold text-brand-primary truncate">
                          {ev.skillName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`rounded-[6px] border px-2 py-0.5 text-[10px] font-extrabold ${
                            ev.grade !== 'pending' ? GRADE_STYLE[ev.grade] : ''
                          }`}
                        >
                          {getGradeShortFa(ev.grade)}
                        </span>
                        {['A', 'B', 'C'].includes(ev.grade) && !lc.isStagnantClosed && (
                          <span className="text-[10px] font-bold text-status-gray tabular-nums">
                            {toPersianDigits(lc.remainingDays)} روز فعال
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
