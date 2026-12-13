import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Building2,
  CheckCircle2,
  Crown,
  ExternalLink,
  Fingerprint,
  GitBranch,
  GraduationCap,
  Handshake,
  HelpCircle,
  Lock,
  MessageSquare,
  Network,
  Plus,
  Radio,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BADGE_CATEGORY_LABELS,
  COLLAB_STAGE_LABELS,
  computeUserPointBalances,
  ENGINE_META,
  MISSION_TYPE_LABELS,
  ORG_MEMBERSHIP_STATUS_LABELS,
  SERVICE_PATH_LIFECYCLE_LABELS,
  SKILL_LEVEL_LABELS,
  SKILL_STATUS_LABELS,
  VERIFIED_SKILL_LEVEL_LABELS,
} from '../../gamification/field-catalog';
import { matchesAudience } from '../../gamification/engine';
import {
  ActivityIdentityMode,
  CollaborationType,
  GamificationDatabaseSnapshot,
  OrgMembershipVerificationStatus,
  UserCollaborationRecord,
  UserGamificationProfile,
  UserSkillRecord,
} from '../../gamification/types';
import { toPersianDigits } from '../../lib/normalization';
import {
  confirmUserFeedback,
  fetchGamificationState,
  getBadgeExplanation,
  getCachedGamificationSnapshot,
  getGamificationUserId,
  requestOfficialService,
  submitUserFeedback,
  subscribeGamification,
  upsertUserCollaboration,
  upsertUserConnection,
  upsertUserOrganization,
} from '../../services/gamification.service';
import { UserProfile } from '../../types/user';
import { SkillTreeWidget } from './SkillTreeWidget';
import { UserSkillRoadmapsSection } from './UserSkillRoadmapsSection';

export type GamificationUserTab =
  | 'roadmap'
  | 'passport'
  | 'skills'
  | 'missions'
  | 'services'
  | 'badges'
  | 'network'
  | 'impact';

interface UserGamificationSummaryCardProps {
  user: UserProfile | null;
  onOpen: () => void;
}

export const UserGamificationSummaryCard: React.FC<UserGamificationSummaryCardProps> = ({
  user,
  onOpen,
}) => {
  const [snapshot, setSnapshot] = useState<GamificationDatabaseSnapshot>(() =>
    getCachedGamificationSnapshot()
  );

  useEffect(() => {
    void fetchGamificationState().then(setSnapshot);
    return subscribeGamification(setSnapshot);
  }, []);

  const userId = user ? getGamificationUserId(user) : '';
  const profile = snapshot.userProfiles.find((item) => item.userId === userId);
  const points = profile
    ? computeUserPointBalances(profile.userId, snapshot).byCode.progress || 0
    : 0;
  const level = snapshot.levels.find((item) => item.id === profile?.currentLevelId);
  const path = snapshot.progressionPaths[0];
  const pathProgress = path
    ? snapshot.userPathProgress.find(
        (item) => item.userId === userId && item.pathId === path.id
      )?.progressPercent || 0
    : 0;
  const earnedBadgeIds = new Set(
    snapshot.userBadges
      .filter((item) => item.userId === userId && item.status === 'active')
      .map((item) => item.badgeId)
  );
  const earnedBadges = snapshot.badges.filter(
    (badge) => badge.status === 'active' && earnedBadgeIds.has(badge.id)
  );

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group w-full rounded-[14px] border border-ui-border bg-brand-surface p-3.5 text-start shadow-xs transition-colors hover:border-brand-primary/40 hover:bg-ui-primary-soft/20"
      aria-label="مشاهدهٔ جزئیات گیمیفیکیشن و نشان‌ها"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
            <Award className="h-4 w-4 text-brand-gold" />
            <span>پیشرفت گیمیفیکیشن</span>
          </div>
          <div className="mt-1.5 text-[11px] text-status-gray">
            {profile ? `سطح ${level?.title || 'در حال پیشرفت'}` : 'هنوز پیشرفتی ثبت نشده است'}
          </div>
        </div>
        <div className="shrink-0 rounded-[9px] bg-ui-primary-soft px-2.5 py-1.5 text-end">
          <div className="text-sm font-extrabold tabular-nums text-brand-primary">
            {toPersianDigits(points)}
          </div>
          <div className="text-[9px] text-status-gray">امتیاز رشد</div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-[10px] text-status-gray">
        <span className="truncate">{path?.title || 'مسیر رشد'}</span>
        <span className="shrink-0 font-bold tabular-nums">{toPersianDigits(pathProgress)}٪</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ui-subtle">
        <div
          className="h-full rounded-full bg-brand-primary transition-[width]"
          style={{ width: `${Math.min(100, Math.max(0, pathProgress))}%` }}
        />
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {earnedBadges.slice(0, 2).map((badge) => (
            <span
              key={badge.id}
              className="rounded-full border border-ui-border bg-ui-subtle px-2 py-1 text-[9px] font-bold text-brand-text"
            >
              {badge.title}
            </span>
          ))}
          {earnedBadges.length === 0 && (
            <span className="text-[10px] text-status-gray">هنوز نشانی دریافت نشده</span>
          )}
        </div>
        <span className="shrink-0 text-[10px] font-bold text-brand-primary">
          {toPersianDigits(earnedBadges.length)} نشان
        </span>
      </div>
    </button>
  );
};

interface UserGamificationDashboardProps {
  user: UserProfile | null;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const TABS: Array<{
  id: GamificationUserTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'roadmap', label: 'مسیر پیشرفت', icon: GitBranch },
  { id: 'passport', label: 'پروفایل ۵بُعدی', icon: Fingerprint },
  { id: 'skills', label: 'درخت مهارت', icon: Sparkles },
  { id: 'missions', label: 'مأموریت‌ها', icon: Target },
  { id: 'services', label: 'مسیرهای خدمات', icon: Briefcase },
  { id: 'badges', label: 'نشان‌ها و سطح', icon: Award },
  { id: 'network', label: 'تعامل و بازخورد', icon: Network },
  { id: 'impact', label: 'همکاری و اثر', icon: Handshake },
];

const COLLAB_TYPE_LABELS: Record<CollaborationType, string> = {
  service_offered: 'ارائه خدمت',
  service_received: 'دریافت خدمت',
  joint_project: 'پروژه مشترک',
  team_collaboration: 'همکاری گروهی',
  problem_solving: 'مشارکت در حل مسئله',
};

export const UserGamificationDashboard: React.FC<UserGamificationDashboardProps> = ({
  user,
  onNotify,
}) => {
  const [snapshot, setSnapshot] = useState<GamificationDatabaseSnapshot>(() =>
    getCachedGamificationSnapshot()
  );
  const [activeTab, setActiveTab] = useState<GamificationUserTab>('roadmap');
  const [previewUserId, setPreviewUserId] = useState<string>('');
  const [missionFilter, setMissionFilter] = useState<
    'all' | 'available' | 'in_progress' | 'completed' | 'locked'
  >('all');
  const [inspectBadgeId, setInspectBadgeId] = useState<string | null>(null);
  const [selectedSkillDetail, setSelectedSkillDetail] = useState<UserSkillRecord | null>(null);

  // Organization form
  const [orgName, setOrgName] = useState('');
  const [activityMode, setActivityMode] = useState<ActivityIdentityMode>('individual');

  // Feedback form
  const [fbPeerId, setFbPeerId] = useState('');
  const [fbText, setFbText] = useState('');

  // Collaboration 5-stage form
  const [showCollabForm, setShowCollabForm] = useState(false);
  const [collabType, setCollabType] = useState<CollaborationType>('service_offered');
  const [collabTitle, setCollabTitle] = useState('');
  const [collabPeerId, setCollabPeerId] = useState('');
  const [collabOutcome, setCollabOutcome] = useState('');

  useEffect(() => {
    void fetchGamificationState().then(setSnapshot);
    return subscribeGamification(setSnapshot);
  }, []);

  const defaultUserId = getGamificationUserId(user);
  const effectiveUserId = previewUserId || defaultUserId;
  const profile: UserGamificationProfile | undefined = useMemo(
    () =>
      snapshot.userProfiles.find((u) => u.userId === effectiveUserId) ||
      snapshot.userProfiles[0],
    [snapshot.userProfiles, effectiveUserId]
  );

  const balances = useMemo(
    () =>
      profile
        ? computeUserPointBalances(profile.userId, snapshot)
        : { byId: {}, byCode: {} },
    [profile, snapshot]
  );

  const sortedLevels = useMemo(
    () => [...snapshot.levels].filter((l) => l.isActive).sort((a, b) => a.rank - b.rank),
    [snapshot.levels]
  );

  const currentLevel = useMemo(
    () => sortedLevels.find((l) => l.id === profile?.currentLevelId) || sortedLevels[0] || null,
    [sortedLevels, profile?.currentLevelId]
  );

  if (!profile) {
    return (
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-6 text-center text-xs text-status-gray">
        در حال بارگذاری اطلاعات گیمیفیکیشن...
      </div>
    );
  }

  const xp = balances.byCode.progress || 0;
  const participation = balances.byCode.participation || 0;
  const socialTrust = balances.byCode.social_trust || 0;

  const generalPath = (snapshot.progressionPaths || [])[0];
  const generalPathProgress = generalPath
    ? (snapshot.userPathProgress || []).find(
        (up) => up.userId === profile.userId && up.pathId === generalPath.id
      )
    : undefined;
  const currentChapter = generalPath?.chapters.find(
    (c) => c.id === generalPathProgress?.currentChapterId
  );

  const userMissions = snapshot.missions
    .filter((m) => m.status === 'active' || m.status === 'scheduled')
    .map((m) => {
      const prog = snapshot.userMissions.find(
        (um) => um.userId === profile.userId && um.missionId === m.id
      );
      return {
        mission: m,
        status: prog?.status || 'available',
        completedStepIds: prog?.completedStepIds || [],
        progressPercent: prog?.progressPercent || 0,
      };
    })
    .filter((item) => missionFilter === 'all' || item.status === missionFilter);

  const activeGrants = snapshot.userBadges.filter(
    (ub) => ub.userId === profile.userId && ub.status === 'active'
  );
  const earnedBadgeIds = new Set(activeGrants.map((ub) => ub.badgeId));

  const suggestedPeers = snapshot.userProfiles.filter(
    (other) =>
      other.userId !== profile.userId &&
      !profile.connections.some((c) => c.peerUserId === other.userId)
  );

  const badgeExplain = inspectBadgeId
    ? getBadgeExplanation(profile.userId, inspectBadgeId, snapshot)
    : null;

  // Group skills by Role for clean profile presentation
  const skillsByRole = new Map<string, UserSkillRecord[]>();
  for (const sk of profile.skills) {
    const list = skillsByRole.get(sk.roleTitle) || [];
    list.push(sk);
    skillsByRole.set(sk.roleTitle, list);
  }

  return (
    <div className="space-y-4">
      {/* Compact Member / Test Profile Selector for Easy QA Inspection */}
      <div className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border bg-brand-surface px-3 py-2">
        <span className="text-[11px] font-bold text-status-gray shrink-0">نمای عضو:</span>
        <select
          value={profile.userId}
          onChange={(e) => setPreviewUserId(e.target.value)}
          className="flex-1 min-w-0 rounded-[8px] border border-ui-border bg-ui-subtle/40 px-2 py-1 text-[11px] font-bold text-brand-primary"
        >
          {snapshot.userProfiles.map((u) => (
            <option key={u.userId} value={u.userId}>
              {u.fullName}
            </option>
          ))}
        </select>
      </div>

      {/* Calm, Professional Overview Card (Separating Progress, Trust & Participation) */}
      <section className="rounded-[16px] bg-brand-gradient p-4 text-brand-surface shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-brand-surface/85">
              <Crown className="h-3.5 w-3.5 text-brand-gold-light" />
              <span>{currentLevel?.title || 'سطح ۱ · آغاز مسیر'}</span>
            </div>
            <h2 className="text-sm font-bold truncate mt-0.5">{profile.fullName}</h2>
            <div className="text-[10px] text-brand-surface/80 mt-0.5">
              فصل جاری: {currentChapter?.title || 'فصل اول: خودشناسی و معرفی'}
            </div>
          </div>
          <div className="text-end shrink-0">
            <div className="text-lg font-bold tabular-nums">
              {toPersianDigits(generalPathProgress?.progressPercent || 0)}٪
            </div>
            <div className="text-[10px] text-brand-surface/80">پیشرفت مسیر عمومی</div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-brand-surface/20 overflow-hidden">
          <div
            className="h-full rounded-full bg-brand-gold-light transition-all duration-300"
            style={{ width: `${generalPathProgress?.progressPercent || 0}%` }}
          />
        </div>

        {/* 3 Independent Behavioral Indicators (Not Merged with Identity Info) */}
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: 'پیشرفت (XP)', val: xp },
            { label: 'امتیاز مشارکت', val: participation },
            { label: 'اعتبار اجتماعی', val: socialTrust },
          ].map((p) => (
            <div
              key={p.label}
              className="rounded-[10px] bg-brand-surface/15 px-2 py-1.5 text-center"
            >
              <div className="text-xs font-bold tabular-nums">{toPersianDigits(p.val)}</div>
              <div className="text-[9px] text-brand-surface/85">{p.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Scrollable Navigation Tabs */}
      <nav aria-label="بخش‌های داشبورد گیمیفیکیشن" className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border px-3 text-[11px] font-bold transition-colors whitespace-nowrap ${
                active
                  ? 'border-brand-primary bg-brand-primary text-brand-surface'
                  : 'border-ui-border bg-brand-surface text-brand-text hover:bg-ui-primary-soft'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* =====================================================================
          Tab 1: مسیر پیشرفت عمومی (۷ فصل) + مسیرهای موازی
      ===================================================================== */}
      {activeTab === 'roadmap' && generalPath && (
        <div className="space-y-3">
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-brand-primary">{generalPath.title}</h3>
                <p className="text-[10px] text-status-gray">
                  {toPersianDigits(generalPathProgress?.completedChapterIds.length || 0)} از{' '}
                  {toPersianDigits(generalPath.chapters.length)} فصل تکمیل‌شده
                </p>
              </div>
              {generalPathProgress && generalPathProgress.fastTrackedChapterIds.length > 0 && (
                <span className="rounded-full bg-ui-tertiary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                  عبور سریع باتجربه فعال
                </span>
              )}
            </div>

            <div className="space-y-2">
              {generalPath.chapters.map((ch) => {
                const isDone = generalPathProgress?.completedChapterIds.includes(ch.id);
                const isFastTracked = generalPathProgress?.fastTrackedChapterIds.includes(ch.id);
                const isCurrent = generalPathProgress?.currentChapterId === ch.id;
                const chMissions = ch.missionIds
                  .map((mid) => snapshot.missions.find((m) => m.id === mid))
                  .filter((m): m is NonNullable<typeof m> => Boolean(m));

                return (
                  <div
                    key={ch.id}
                    className={`rounded-[12px] border p-3 space-y-2 ${
                      isDone
                        ? 'border-status-green/35 bg-ui-green-soft/30'
                        : isCurrent
                        ? 'border-brand-primary bg-ui-primary-soft/40'
                        : 'border-ui-border bg-ui-subtle/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-brand-primary">{ch.title}</div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          isDone
                            ? 'bg-ui-green-soft text-status-green'
                            : isCurrent
                            ? 'bg-brand-primary text-brand-surface'
                            : 'bg-ui-gray-soft text-status-gray'
                        }`}
                      >
                        {isFastTracked
                          ? '✓ عبور سریع (سابقه معتبر)'
                          : isDone
                          ? '✓ تکمیل‌شده'
                          : isCurrent
                          ? 'فصل جاری'
                          : 'پیش‌رو'}
                      </span>
                    </div>
                    <p className="text-[11px] text-status-gray leading-5">{ch.description}</p>
                    <div className="space-y-1">
                      {chMissions.map((ms) => {
                        const um = snapshot.userMissions.find(
                          (x) => x.userId === profile.userId && x.missionId === ms.id
                        );
                        const done = um?.status === 'completed';
                        return (
                          <div
                            key={ms.id}
                            className={`flex items-center justify-between rounded-[8px] px-2.5 py-1 text-[11px] ${
                              done
                                ? 'bg-brand-surface text-status-green font-bold'
                                : 'bg-brand-surface/70 text-brand-text'
                            }`}
                          >
                            <span>
                              {done ? '✓ ' : '○ '}
                              {ms.displayTitle}
                              {ms.isMandatory === false && (
                                <span className="text-[9px] text-status-gray ms-1">(اختیاری)</span>
                              )}
                            </span>
                            {ms.rewards.length === 0 && (
                              <span className="text-[9px] text-status-gray">بدون امتیاز</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          Tab 2: پروفایل ۵ بُعدی (تفکیک شفاف خوداظهاری و احراز — بخش ۳ و ۸)
      ===================================================================== */}
      {activeTab === 'passport' && (
        <div className="space-y-3">
          {/* 1. Personal Identity (Status / Warning Only — ZERO Rewards, PII Masked) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <ShieldCheck className="h-4 w-4 text-brand-primary" />
                <span>۱. هویت شخصی و شناسنامه‌ای</span>
              </div>
              {profile.personalIdentityStatus === 'verified' ? (
                <span className="rounded-full bg-ui-green-soft px-2.5 py-0.5 text-[10px] font-bold text-status-green">
                  ✓ احراز هویت انجام شده
                </span>
              ) : (
                <span className="rounded-full bg-ui-red-soft px-2.5 py-0.5 text-[10px] font-bold text-status-red">
                  ⚠ احراز هویت انجام نشده
                </span>
              )}
            </div>
            <div className="text-[11px] text-status-gray">
              اطلاعات حساس شناسنامه‌ای (کد ملی: {profile.nationalCodeMasked || 'محافظت‌شده'}) در پروفایل عمومی نمایش داده نمی‌شود. احراز هویت صرفاً اعتبار هویتی عضو است و امتیاز یا نشان ایجاد نمی‌کند.
            </div>
          </div>

          {/* 2. Scientific & Seminary Identity (Explicit Self-Declared Label & Opt-in Visibility) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <GraduationCap className="h-4 w-4 text-status-blue" />
                <span>۲. هویت علمی و طلبگی</span>
              </div>
              <span className="rounded-full bg-ui-yellow-soft px-2.5 py-0.5 text-[10px] font-bold text-[#A16207]">
                {profile.educationStatus === 'verified' ? '✓ احرازشده رسمی' : 'خوداظهاری'}
              </span>
            </div>
            {profile.showEducationInPublicProfile === false ? (
              <div className="text-[11px] text-status-gray">
                عضو نمایش اطلاعات علمی در پروفایل عمومی را غیرفعال کرده است.
              </div>
            ) : profile.educationLevel ? (
              <div className="space-y-1 text-xs">
                <div>
                  <b>مسیر:</b> {profile.educationTrack === 'seminary' ? 'حوزوی' : 'دانشگاهی'} ·{' '}
                  <b>مرکز علمی:</b> {profile.educationCenter || 'ثبت‌نشده'}
                </div>
                <div>
                  <b>مقطع/سطح:</b> {profile.educationLevel} · <b>رشته:</b> {profile.educationField || '—'}
                </div>
                <div className="text-[10px] text-status-gray">
                  وضعیت فعلی «خوداظهاری» است؛ تا زمان اتصال رسمی به مراجع علمی، نشان احرازشده صادر نمی‌شود و ثبت آن امتیازی ندارد.
                </div>
              </div>
            ) : (
              <div className="text-xs text-status-gray">اطلاعات علمی ثبت نشده است.</div>
            )}
          </div>

          {/* 3. Role & Skills Compact Profile View (Click Skill -> Full Details & 4-Level Path) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <Sparkles className="h-4 w-4 text-brand-tertiary" />
                <span>۳. نقش تخصصی و مهارت‌ها (کلیک روی مهارت برای جزئیات)</span>
              </div>
            </div>
            {Array.from(skillsByRole.entries()).map(([roleTitle, list]) => (
              <div key={roleTitle} className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Award className="h-3.5 w-3.5 text-brand-gold" />
                  <span>نقش تخصصی: {roleTitle}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((sk) => {
                    const st = SKILL_STATUS_LABELS[sk.verificationStatus] || SKILL_STATUS_LABELS.self_declared;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => setSelectedSkillDetail(sk)}
                        className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-1 text-[11px] font-bold ${
                          sk.verificationStatus === 'verified'
                            ? 'border-status-green/40 bg-ui-green-soft text-status-green'
                            : 'border-ui-border bg-brand-surface text-brand-text'
                        }`}
                      >
                        <span>{sk.verificationStatus === 'verified' ? '✓ ' : ''}</span>
                        <span>{sk.skillTitle}</span>
                        <span className={`rounded-full px-1.5 py-0.5 text-[9px] ${st.badgeCls}`}>
                          {st.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {selectedSkillDetail && (
              <div className="rounded-[12px] border-2 border-brand-primary/30 bg-ui-primary-soft/40 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-brand-primary">{selectedSkillDetail.skillTitle}</span>
                  <button type="button" onClick={() => setSelectedSkillDetail(null)}>
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="text-[11px] text-status-gray">
                  مسیر کامل درختواره: {selectedSkillDetail.roleTitle} ← {selectedSkillDetail.domainTitle} ←{' '}
                  {selectedSkillDetail.specialtyTitle} ← {selectedSkillDetail.skillTitle}
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>سطح خوداظهاری: <b>{SKILL_LEVEL_LABELS[selectedSkillDetail.declaredLevel]}</b></div>
                  <div>سطح احرازشده: <b>{VERIFIED_SKILL_LEVEL_LABELS[selectedSkillDetail.verifiedLevel]}</b></div>
                  <div>
                    وضعیت احراز:{' '}
                    <b>{(SKILL_STATUS_LABELS[selectedSkillDetail.verificationStatus] || SKILL_STATUS_LABELS.self_declared).label}</b>
                  </div>
                  <div>ارزیاب/مرجع: <b>{selectedSkillDetail.evaluatorOrAuthority || 'هنوز ارزیابی نشده'}</b></div>
                </div>
              </div>
            )}
          </div>

          {/* 4. Organizational Membership (3 Explicit States) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Building2 className="h-4 w-4 text-brand-gold" />
              <span>۴. هویت تشکلی و عضویت گروهی</span>
            </div>
            {profile.organizations.length === 0 ? (
              <div className="text-xs text-status-gray">عضویت تشکلی ثبت نشده است.</div>
            ) : (
              <div className="space-y-1.5">
                {profile.organizations.map((org) => {
                  const stKey: OrgMembershipVerificationStatus =
                    org.membershipStatus ||
                    (org.verificationStatus === 'verified' ? 'confirmed_by_org_manager' : 'self_declared');
                  const meta = ORG_MEMBERSHIP_STATUS_LABELS[stKey];
                  return (
                    <div
                      key={org.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-ui-border bg-ui-subtle/40 px-2.5 py-2 text-xs"
                    >
                      <span className="font-bold text-brand-primary">{org.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          meta.isVerified
                            ? 'bg-ui-green-soft text-status-green'
                            : 'bg-ui-yellow-soft text-[#A16207]'
                        }`}
                      >
                        {meta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="معرفی تشکل جدید (خوداظهاری · بدون امتیاز)..."
                className="flex-1 rounded-[9px] border border-ui-border px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!orgName.trim()) return;
                  await upsertUserOrganization(
                    profile.userId,
                    {
                      id: `org-${Date.now()}`,
                      name: orgName.trim(),
                      type: 'organization',
                      role: 'member',
                      profileCompleted: true,
                      membershipStatus: 'self_declared',
                      verificationStatus: 'submitted',
                      joinedAt: new Date().toISOString(),
                    },
                    activityMode
                  );
                  onNotify('info', `عضویت در «${orgName.trim()}» با برچسب خوداظهاری ثبت شد`);
                  setOrgName('');
                }}
                className="rounded-[9px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
              >
                ثبت
              </button>
            </div>
          </div>

          {/* 5. Media & Environment Ownership Links (Explicit Warning When Unverified!) */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Radio className="h-4 w-4 text-brand-tertiary" />
              <span>۵. مالکیت محیط فعالیت و رسانه (مستقل از کیفیت محتوا)</span>
            </div>
            {(profile.environmentLinks || []).length === 0 ? (
              <div className="text-xs text-status-gray">لینک محیط فعالیتی ثبت نشده است.</div>
            ) : (
              <div className="space-y-2">
                {(profile.environmentLinks || []).map((link) => {
                  const verified = link.ownershipStatus === 'verified';
                  return (
                    <div
                      key={link.id}
                      className={`rounded-[10px] border p-2.5 space-y-1 text-xs ${
                        verified
                          ? 'border-status-green/35 bg-ui-green-soft/30'
                          : 'border-status-yellow/60 bg-ui-yellow-soft/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-brand-primary hover:underline"
                        >
                          <span>{link.title} ({link.platformLabel})</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            verified
                              ? 'bg-ui-green-soft text-status-green'
                              : 'bg-ui-yellow-soft text-[#A16207]'
                          }`}
                        >
                          {verified ? '✓ مالکیت احرازشده' : 'خوداظهاری'}
                        </span>
                      </div>
                      {!verified && (
                        <div className="flex items-center gap-1 text-[10px] font-bold text-[#A16207]">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>مالکیت این بستر توسط پلتفرم احراز نشده است.</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          Tab 3: درخت مهارت من + نقشه‌های پیشرفت مهارتی
      ===================================================================== */}
      {activeTab === 'skills' && (
        <div className="space-y-4">
          <UserSkillRoadmapsSection
            profile={profile}
            snapshot={snapshot}
            onNotify={onNotify}
          />
          <SkillTreeWidget profile={profile} onNotify={onNotify} />
        </div>
      )}

      {/* =====================================================================
          Tab 4: مأموریت‌های من
      ===================================================================== */}
      {activeTab === 'missions' && (
        <div className="space-y-3">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'available', label: 'پیشنهادی' },
                { id: 'in_progress', label: 'در حال انجام' },
                { id: 'completed', label: 'تکمیل‌شده' },
                { id: 'locked', label: 'قفل‌شده' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setMissionFilter(f.id)}
                className={`h-8 shrink-0 rounded-full border px-3 text-[11px] font-bold ${
                  missionFilter === f.id
                    ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                    : 'border-ui-border bg-brand-surface text-status-gray'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {userMissions.map(({ mission, status, progressPercent }) => (
              <div
                key={mission.id}
                className={`rounded-[14px] border bg-brand-surface p-3.5 space-y-2 ${
                  status === 'completed' ? 'border-status-green/40' : 'border-ui-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-brand-primary">{mission.displayTitle}</div>
                    <div className="text-[10px] text-status-gray">
                      {MISSION_TYPE_LABELS[mission.missionType]} · وزن مسیر: {toPersianDigits(mission.weight || 10)}
                    </div>
                  </div>
                  <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary tabular-nums">
                    {toPersianDigits(progressPercent)}٪
                  </span>
                </div>
                <p className="text-[11px] text-brand-text leading-5">{mission.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          Tab 5: مسیرهای اختصاصی خدمات (بیمه، شهریه تکریمی، حمایت آموزشی)
      ===================================================================== */}
      {activeTab === 'services' && (
        <div className="space-y-3">
          <div className="rounded-[12px] border border-brand-gold bg-ui-gold-soft/50 p-3 text-[11px] text-brand-text leading-5">
            <b>توجه مهم:</b> تکمیل مراحل گیمیفیکیشن در مسیرهای اختصاصی خدمات به معنای تأیید خودکار یا استحقاق قطعی خدمت نیست؛ پس از تکمیل گیمیفیکیشن، درخواست شما ثبت و توسط مرجع رسمی بررسی می‌شود.
          </div>

          {(snapshot.servicePaths || []).map((sp) => {
            const eligible = matchesAudience(sp.audienceId, profile, snapshot);
            const rec = (snapshot.userServicePaths || []).find(
              (r) => r.userId === profile.userId && r.servicePathId === sp.id
            );
            const stateKey = rec?.lifecycleState || 'gamification_not_started';
            const stMeta = SERVICE_PATH_LIFECYCLE_LABELS[stateKey];

            return (
              <div
                key={sp.id}
                className={`rounded-[14px] border bg-brand-surface p-3.5 space-y-2.5 ${
                  eligible ? 'border-ui-border' : 'border-dashed border-ui-border opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                      {sp.serviceCategory}
                    </span>
                    <h4 className="text-xs font-bold text-brand-primary mt-1">{sp.title}</h4>
                  </div>
                  {!eligible && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-ui-gray-soft px-2 py-0.5 text-[10px] font-bold text-status-gray">
                      <Lock className="h-3 w-3" />
                      خارج از جامعه هدف
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-status-gray leading-5">{sp.description}</p>

                {eligible && (
                  <>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span>پیشرفت گیمیفیکیشن مسیر</span>
                        <span className="font-bold tabular-nums">
                          {toPersianDigits(rec?.gamificationProgressPercent || 0)}٪
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-ui-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand-primary"
                          style={{ width: `${rec?.gamificationProgressPercent || 0}%` }}
                        />
                      </div>
                    </div>

                    <div className={`rounded-[9px] px-2.5 py-1.5 text-[11px] font-bold ${stMeta.badgeCls}`}>
                      وضعیت فعلی: {stMeta.label}
                    </div>

                    <div className="text-[10px] text-status-gray">
                      مرجع تأیید نهایی: <b>{sp.finalApprovingAuthority}</b>
                    </div>

                    {stateKey === 'gamification_completed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await requestOfficialService({
                            userId: profile.userId,
                            servicePathId: sp.id,
                            documents: sp.requiredDocuments.map((d) => ({
                              title: d,
                              urlOrNote: 'پیوست‌شده توسط عضو',
                            })),
                          });
                          onNotify(
                            'success',
                            `درخواست رسمی «${sp.title}» ثبت و جهت بررسی مستقل ارسال شد`
                          );
                        }}
                        className="w-full h-9 rounded-[9px] bg-brand-primary text-xs font-bold text-brand-surface"
                      >
                        ثبت درخواست رسمی جهت بررسی مرجع ذی‌صلاح
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          Tab 6: نشان‌ها و سطوح من
      ===================================================================== */}
      {activeTab === 'badges' && (
        <div className="space-y-3">
          {badgeExplain && (
            <div className="rounded-[14px] border-2 border-brand-primary/30 bg-ui-primary-soft/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-brand-primary">{badgeExplain.badgeTitle}</div>
                <button type="button" onClick={() => setInspectBadgeId(null)}>
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="text-[11px] font-bold">{badgeExplain.summary}</div>
            </div>
          )}

          {/* Earned Individual Verified Skill Badges */}
          {activeGrants.some((g) => g.targetSkillTitle) && (
            <div className="rounded-[14px] border border-status-green/35 bg-ui-green-soft/30 p-3.5 space-y-2">
              <h4 className="text-xs font-bold text-status-green">نشان‌های مهارت احرازشده اختصاصی من</h4>
              <div className="flex flex-wrap gap-1.5">
                {activeGrants
                  .filter((g) => g.targetSkillTitle)
                  .map((g) => (
                    <span
                      key={g.id}
                      className="inline-flex items-center gap-1 rounded-full bg-brand-surface border border-status-green/40 px-2.5 py-1 text-[11px] font-bold text-status-green"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>مهارت احرازشده: {g.targetSkillTitle}</span>
                    </span>
                  ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            {snapshot.badges
              .filter((b) => b.status === 'active' && b.code !== 'skill_verified_single')
              .map((b) => {
                const earned = earnedBadgeIds.has(b.id);
                return (
                  <div
                    key={b.id}
                    className={`rounded-[14px] border bg-brand-surface p-3 flex items-start justify-between gap-2 ${
                      earned ? 'border-status-green/40' : 'border-ui-border opacity-85'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-brand-surface"
                        style={{ backgroundColor: earned ? b.color : '#737373' }}
                      >
                        <Award className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-brand-primary">{b.title}</div>
                        <div className="text-[10px] text-status-gray">
                          {BADGE_CATEGORY_LABELS[b.category]}
                        </div>
                        <p className="text-[11px] text-brand-text mt-0.5">{b.description}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          earned ? 'bg-ui-green-soft text-status-green' : 'bg-ui-subtle text-status-gray'
                        }`}
                      >
                        {earned ? '✓ دریافت‌شده' : 'قفل‌شده'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectBadgeId(b.id)}
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-brand-primary"
                      >
                        <HelpCircle className="h-3 w-3" />
                        <span>شرایط</span>
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* =====================================================================
          Tab 7: تعامل، بازخورد معتبر و ارتباطات
      ===================================================================== */}
      {activeTab === 'network' && (
        <div className="space-y-3">
          {/* Send Validated Feedback */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <MessageSquare className="h-4 w-4 text-brand-tertiary" />
              <span>ارسال بازخورد تخصصی معتبر (حداقل ۱۵ کاراکتر + تأیید گیرنده)</span>
            </div>
            <select
              value={fbPeerId}
              onChange={(e) => setFbPeerId(e.target.value)}
              className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
            >
              <option value="">انتخاب عضو گیرنده بازخورد...</option>
              {snapshot.userProfiles
                .filter((u) => u.userId !== profile.userId)
                .map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.fullName}
                  </option>
                ))}
            </select>
            <textarea
              rows={2}
              value={fbText}
              onChange={(e) => setFbText(e.target.value)}
              placeholder="متن بازخورد تخصصی سازنده (متن کوتاه یا تکراری صوری محاسبه نمی‌شود)..."
              className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                if (!fbPeerId || !fbText.trim()) return;
                await submitUserFeedback({
                  fromUserId: profile.userId,
                  toUserId: fbPeerId,
                  text: fbText.trim(),
                  category: 'skill',
                });
                onNotify(
                  'info',
                  'بازخورد ثبت شد',
                  'پس از بررسی کیفیت و تأیید دریافت‌کننده در مأموریت‌ها محاسبه می‌شود.'
                );
                setFbText('');
              }}
              className="w-full h-9 rounded-[9px] bg-brand-primary text-xs font-bold text-brand-surface"
            >
              ارسال بازخورد تخصصی
            </button>
          </div>

          {/* Received Feedbacks (with Recipient Confirmation Button) */}
          {(profile.feedbacksReceived || []).length > 0 && (
            <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2">
              <h4 className="text-xs font-bold text-brand-primary">بازخوردهای دریافتی من</h4>
              {(profile.feedbacksReceived || []).map((fb) => (
                <div key={fb.id} className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="font-bold text-brand-primary">{fb.fromUserName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        fb.recipientConfirmed
                          ? 'bg-ui-green-soft text-status-green'
                          : 'bg-ui-yellow-soft text-[#A16207]'
                      }`}
                    >
                      {fb.recipientConfirmed ? '✓ تأییدشده' : 'در انتظار تأیید شما'}
                    </span>
                  </div>
                  <p className="text-[11px] text-brand-text">{fb.text}</p>
                  {!fb.recipientConfirmed && fb.isValidQuality && (
                    <button
                      type="button"
                      onClick={async () => {
                        await confirmUserFeedback(fb.id, profile.userId);
                        onNotify('success', 'اعتبار بازخورد تأیید شد');
                      }}
                      className="rounded-[7px] bg-status-green px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                    >
                      تأیید اعتبار بازخورد
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Connections */}
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2">
            <h4 className="text-xs font-bold text-brand-primary">کشف اعضا و درخواست هم‌افزایی</h4>
            {suggestedPeers.map((peer) => (
              <div
                key={peer.userId}
                className="flex items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-brand-primary truncate">{peer.fullName}</div>
                  <div className="text-[10px] text-status-gray truncate">{peer.province}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await upsertUserConnection(profile.userId, {
                      id: `cn-${Date.now()}`,
                      peerUserId: peer.userId,
                      peerFullName: peer.fullName,
                      peerRole: peer.skills[0]?.roleTitle || 'عضو شبکه',
                      peerSkills: peer.skills.map((s) => s.skillTitle),
                      status: 'accepted',
                      isComplementarySkill: true,
                      createdAt: new Date().toISOString(),
                      acceptedAt: new Date().toISOString(),
                    });
                    onNotify('success', `ارتباط تخصصی با «${peer.fullName}» برقرار شد`);
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[11px] font-bold text-brand-surface"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>هم‌افزایی</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          Tab 8: همکاری ۵مرحله‌ای و اثرگذاری
      ===================================================================== */}
      {activeTab === 'impact' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-brand-primary">
              چرخه ۵مرحله‌ای همکاری (درخواست ← پذیرش ← اجرا ← نتیجه ← تأیید)
            </div>
            <button
              type="button"
              onClick={() => setShowCollabForm((v) => !v)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[11px] font-bold text-brand-surface"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>درخواست همکاری</span>
            </button>
          </div>

          {showCollabForm && (
            <div className="rounded-[14px] border-2 border-brand-primary/30 bg-brand-surface p-3.5 space-y-2.5">
              <select
                value={collabType}
                onChange={(e) => setCollabType(e.target.value as CollaborationType)}
                className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
              >
                {Object.entries(COLLAB_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={collabTitle}
                onChange={(e) => setCollabTitle(e.target.value)}
                placeholder="عنوان همکاری یا خدمت *"
                className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
              />
              <select
                value={collabPeerId}
                onChange={(e) => setCollabPeerId(e.target.value)}
                className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
              >
                <option value="">انتخاب طرف مقابل...</option>
                {snapshot.userProfiles
                  .filter((u) => u.userId !== profile.userId)
                  .map((u) => (
                    <option key={u.userId} value={u.userId}>
                      {u.fullName}
                    </option>
                  ))}
              </select>
              <textarea
                rows={2}
                value={collabOutcome}
                onChange={(e) => setCollabOutcome(e.target.value)}
                placeholder="شرح موضوع و خروجی مورد انتظار..."
                className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  const peer = snapshot.userProfiles.find((u) => u.userId === collabPeerId);
                  if (!collabTitle.trim() || !peer) return;
                  const rec: UserCollaborationRecord = {
                    id: `col-${Date.now()}`,
                    type: collabType,
                    title: collabTitle.trim(),
                    description: collabOutcome.trim() || 'همکاری تخصصی',
                    counterpartyUserId: peer.userId,
                    counterpartyName: peer.fullName,
                    initiatorConfirmed: true,
                    counterpartyConfirmed: false,
                    outcomeSummary: '',
                    qualityRating: null,
                    status: 'requested',
                    createdAt: new Date().toISOString(),
                  };
                  await upsertUserCollaboration(profile.userId, rec);
                  onNotify(
                    'info',
                    'درخواست همکاری ارسال شد',
                    'صرف ارسال درخواست، همکاری موفق تلقی نمی‌شود و پس از پذیرش و تأیید نتیجه محاسبه می‌گردد.'
                  );
                  setShowCollabForm(false);
                  setCollabTitle('');
                  setCollabOutcome('');
                }}
                className="w-full h-9 rounded-[9px] bg-brand-primary text-xs font-bold text-brand-surface"
              >
                ارسال درخواست همکاری (مرحله ۱)
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {profile.collaborations.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-ui-border bg-brand-surface p-4 text-center text-xs text-status-gray">
                هنوز همکاری مشترکی ثبت نشده است.
              </div>
            ) : (
              profile.collaborations.map((col) => (
                <div key={col.id} className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-brand-primary">{col.title}</div>
                      <div className="text-[10px] text-status-gray">طرف مقابل: {col.counterpartyName}</div>
                    </div>
                    <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                      {COLLAB_STAGE_LABELS[col.status]}
                    </span>
                  </div>
                  {col.outcomeSummary && (
                    <div className="rounded-[8px] bg-ui-subtle/40 p-2 text-[11px]">
                      نتیجه: {col.outcomeSummary}
                    </div>
                  )}
                  {col.status === 'mutually_verified' && col.qualityRating && (
                    <div className="flex items-center gap-1 text-[11px] font-bold text-brand-gold">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      <span>کیفیت تأییدشده: {toPersianDigits(col.qualityRating)} از ۵</span>
                    </div>
                  )}
                  {col.status === 'requested' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await upsertUserCollaboration(profile.userId, {
                          ...col,
                          status: 'accepted',
                          acceptedAt: new Date().toISOString(),
                        });
                        onNotify('info', 'مرحله ۲: درخواست همکاری پذیرفته شد');
                      }}
                      className="rounded-[8px] bg-brand-primary px-3 py-1.5 text-[11px] font-bold text-brand-surface"
                    >
                      ثبت پذیرش طرف مقابل (مرحله ۲)
                    </button>
                  )}
                  {(col.status === 'accepted' || col.status === 'in_progress' || col.status === 'awaiting_confirmation') && (
                    <button
                      type="button"
                      onClick={async () => {
                        await upsertUserCollaboration(profile.userId, {
                          ...col,
                          initiatorConfirmed: true,
                          counterpartyConfirmed: true,
                          outcomeSummary: col.outcomeSummary || 'خروجی همکاری با موفقیت تحویل و تأیید شد',
                          qualityRating: 5,
                          status: 'mutually_verified',
                          completedAt: new Date().toISOString(),
                          verifiedAt: new Date().toISOString(),
                        });
                        onNotify('success', 'مرحله ۵: نتیجه همکاری با تأیید دوطرفه ثبت شد');
                      }}
                      className="inline-flex items-center gap-1 rounded-[8px] bg-status-green px-3 py-1.5 text-[11px] font-bold text-brand-surface"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>ثبت نتیجه و تأیید متقابل طرفین (مرحله ۵)</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
