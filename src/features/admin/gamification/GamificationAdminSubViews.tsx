import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Crown,
  Download,
  Edit3,
  Eye,
  HelpCircle,
  Layers,
  Link2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  BADGE_CATEGORY_LABELS,
  computeUserPointBalances,
  ENGINE_META,
} from '../../../gamification/field-catalog';
import { createEmptyRuleGroup } from '../../../gamification/rule-engine';
import {
  createOnboardingMilestoneRules,
  ONBOARDING_MILESTONE_RULE_IDS,
} from '../../../gamification/seed';
import {
  BadgeCategory,
  BadgeChain,
  BadgeTier,
  EntityPublishStatus,
  GamificationAnalyticsSummary,
  GamificationBadge,
  GamificationDatabaseSnapshot,
  GamificationEngineType,
  GamificationLevel,
  GamificationRule,
  PointType,
} from '../../../gamification/types';
import { toPersianDigits } from '../../../lib/normalization';
import {
  deleteBadge,
  deleteLevel,
  deletePointType,
  downloadCsvFile,
  getBadgeExplanation,
  manualAdjustPoints,
  reverseLedgerEntry,
  saveBadge,
  saveBadgeChain,
  saveLevel,
  savePointType,
  saveRule,
} from '../../../services/gamification.service';
import { RewardActionsEditor } from './RewardActionsEditor';
import { RuleBuilderVisual } from './RuleBuilderVisual';

const STATUS_BADGE_MAP: Record<EntityPublishStatus, { label: string; cls: string }> = {
  active: { label: 'فعال', cls: 'bg-ui-green-soft text-status-green border-status-green/30' },
  inactive: { label: 'غیرفعال', cls: 'bg-ui-gray-soft text-status-gray border-status-gray/30' },
  draft: { label: 'پیش‌نویس', cls: 'bg-ui-yellow-soft text-[#A16207] border-status-yellow/40' },
  scheduled: { label: 'زمان‌بندی‌شده', cls: 'bg-ui-blue-soft text-status-blue border-status-blue/30' },
  archived: { label: 'بایگانی', cls: 'bg-ui-gray-soft text-status-gray border-ui-border' },
  expired: { label: 'منقضی‌شده', cls: 'bg-ui-red-soft text-status-red border-status-red/30' },
};

const TIER_LABELS: Record<BadgeTier, string> = {
  bronze: 'برنزی',
  silver: 'نقره‌ای',
  gold: 'طلایی',
  platinum: 'پلاتینی',
  special: 'ویژه',
};

const ICON_CHOICES = [
  'Award',
  'Crown',
  'ShieldCheck',
  'IdCard',
  'Sparkles',
  'Handshake',
  'Network',
  'Radio',
  'Compass',
  'Zap',
  'HeartHandshake',
  'Sprout',
];

const COLOR_CHOICES = ['#080A4F', '#37BEC1', '#0C5C3D', '#8C5E2C', '#3A81F6', '#E0AD70'];

export const PublishStatusPill: React.FC<{ status: EntityPublishStatus }> = ({ status }) => {
  const cfg = STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.draft;
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
};

// ============================================================================
// 1. Analytics & Overview View
// ============================================================================
export const GamificationAnalyticsView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  analytics: GamificationAnalyticsSummary;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, analytics, onNotify }) => {
  const handleExportAnalyticsCsv = () => {
    const headers = [
      'نام کاربر',
      'استان',
      'وضعیت هویت شخصی',
      'مهارت‌های ثبت‌شده',
      'مهارت‌های احرازشده',
      'محیط‌های احرازشده',
      'ارتباطات پذیرفته‌شده',
      'همکاری‌های تأییدشده',
      'امتیاز پیشرفت',
      'امتیاز اعتبار',
      'امتیاز اثرگذاری',
      'تعداد نشان‌های فعال',
    ];
    const rows = snapshot.userProfiles.map((u) => {
      const bal = computeUserPointBalances(u.userId, snapshot);
      const badgeCount = snapshot.userBadges.filter(
        (b) => b.userId === u.userId && b.status === 'active'
      ).length;
      return [
        u.fullName,
        u.province,
        u.personalIdentityStatus,
        u.skills.length,
        u.skills.filter((s) => s.verificationStatus === 'verified').length,
        u.environmentsVerified,
        u.connections.filter((c) => c.status === 'accepted').length,
        u.collaborations.filter((c) => c.status === 'mutually_verified').length,
        bal.byCode.progress || 0,
        bal.byCode.trust || 0,
        bal.byCode.impact || 0,
        badgeCount,
      ];
    });
    downloadCsvFile('eshragh-gamification-analytics.csv', headers, rows);
    onNotify('info', 'گزارش CSV گیمیفیکیشن ذخیره شد');
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کاربران فعال در مأموریت‌ها</span>
            <Users className="h-4 w-4 text-brand-primary" />
          </div>
          <div className="text-2xl font-bold text-brand-primary tabular-nums">
            {toPersianDigits(analytics.activeMissionUsers)}{' '}
            <span className="text-xs font-medium text-status-gray">
              از {toPersianDigits(analytics.totalUsers)}
            </span>
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>نشان‌های اعطاشده فعال</span>
            <Award className="h-4 w-4 text-brand-gold" />
          </div>
          <div className="text-2xl font-bold text-brand-gold tabular-nums">
            {toPersianDigits(analytics.totalBadgesGranted)}
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>همکاری‌های تأییدشده دوطرفه</span>
            <CheckCircle2 className="h-4 w-4 text-status-green" />
          </div>
          <div className="text-2xl font-bold text-status-green tabular-nums">
            {toPersianDigits(analytics.totalVerifiedCollaborations)}{' '}
            <span className="text-xs font-medium text-status-gray">
              از {toPersianDigits(analytics.totalCollaborations)}
            </span>
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>هشدارهای باز ضدتقلب</span>
            <AlertTriangle className="h-4 w-4 text-status-red" />
          </div>
          <div className="text-2xl font-bold text-brand-text tabular-nums">
            {toPersianDigits(analytics.openFraudAlerts)}
          </div>
        </div>
      </div>

      {/* 5 Identity Completion Bars + Export */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-brand-primary">میزان تکمیل پنج بُعد هویتی</h3>
            <button
              type="button"
              onClick={handleExportAnalyticsCsv}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-2.5 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
            >
              <Download className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>خروجی CSV کاربران</span>
            </button>
          </div>
          {(
            [
              { label: '۱. هویت شخصی (تأییدشده)', pct: analytics.identityCompletionRates.personal, color: '#080A4F' },
              { label: '۲. هویت تحصیلی و طلبگی', pct: analytics.identityCompletionRates.education, color: '#3A81F6' },
              { label: '۳. هویت مهارتی (دارای مهارت احرازشده)', pct: analytics.identityCompletionRates.skills, color: '#37BEC1' },
              { label: '۴. احراز محیط فعالیت دیجیتال', pct: analytics.identityCompletionRates.environments, color: '#8C5E2C' },
              { label: '۵. هویت فعالیت (فردی/گروهی/تشکلی)', pct: analytics.identityCompletionRates.activityIdentity, color: '#0C5C3D' },
            ] as const
          ).map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-brand-text">{row.label}</span>
                <span className="font-bold tabular-nums text-brand-primary">
                  {toPersianDigits(row.pct)}٪
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-ui-subtle overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Mission Completion Rates */}
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
          <h3 className="text-sm font-bold text-brand-primary">نرخ تکمیل مأموریت‌ها</h3>
          <div className="space-y-2.5 max-h-[240px] overflow-y-auto pe-1">
            {analytics.missionStats.map((ms) => (
              <div key={ms.missionId} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium truncate">{ms.title}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-status-gray">
                    تکمیل: <b className="text-status-green">{toPersianDigits(ms.completed)}</b> · در جریان:{' '}
                    {toPersianDigits(ms.inProgress)} ({toPersianDigits(ms.completionRate)}٪)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-ui-subtle overflow-hidden">
                  <div
                    className="h-full rounded-full bg-brand-tertiary"
                    style={{ width: `${ms.completionRate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Badges & Campaign Effectiveness */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
          <h3 className="text-sm font-bold text-brand-primary">محبوب‌ترین نشان‌ها</h3>
          <div className="space-y-2">
            {analytics.topBadges.slice(0, 6).map((b) => (
              <div
                key={b.badgeId}
                className="flex items-center justify-between rounded-[10px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-bold text-brand-primary">{b.title}</div>
                  <div className="text-[11px] text-status-gray">
                    {BADGE_CATEGORY_LABELS[b.category]}
                  </div>
                </div>
                <span className="rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-xs font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(b.holdersCount)} نفر
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
          <h3 className="text-sm font-bold text-brand-primary">تحلیل اثربخشی کمپین‌ها</h3>
          <div className="space-y-2.5">
            {analytics.campaignStats.map((c) => (
              <div
                key={c.campaignId}
                className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-brand-primary">{c.title}</span>
                  <PublishStatusPill status={c.status} />
                </div>
                <div className="flex items-center justify-between text-[11px] text-status-gray">
                  <span>شرکت‌کنندگان: {toPersianDigits(c.participants)} نفر</span>
                  <span>
                    تکمیل: {toPersianDigits(c.completions)} / {toPersianDigits(c.goalCompletions)} (
                    {toPersianDigits(c.effectivenessPercent)}٪)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-brand-surface overflow-hidden">
                  <div
                    className="h-full rounded-full bg-status-green"
                    style={{ width: `${c.effectivenessPercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Points Awarded Summary */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <h3 className="text-sm font-bold text-brand-primary">مجموع امتیازهای اعطاشده به تفکیک نوع امتیاز</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {snapshot.pointTypes.map((pt) => (
            <div
              key={pt.id}
              className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-3 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold" style={{ color: pt.color }}>
                  {pt.title}
                </span>
                {pt.trustProtected && (
                  <span title="محافظت‌شده (فقط رویداد تأییدشده)">
                    <ShieldCheck className="h-3.5 w-3.5 text-status-green" />
                  </span>
                )}
              </div>
              <div className="text-xl font-bold text-brand-text tabular-nums">
                {toPersianDigits(analytics.totalPointsAwarded[pt.code] || 0)}{' '}
                <span className="text-[11px] text-status-gray">{pt.unitLabel}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. Badge Management + Chains + Live Preview + Explainability Inspector
// ============================================================================
export const BadgeManagementView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  engineFilter: GamificationEngineType | 'all';
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, engineFilter, onNotify }) => {
  const [editing, setEditing] = useState<GamificationBadge | null>(null);
  const [editingChain, setEditingChain] = useState<BadgeChain | null>(null);
  const [explainTarget, setExplainTarget] = useState<{ badgeId: string; userId: string } | null>(null);
  const [search, setSearch] = useState('');

  const filteredBadges = useMemo(() => {
    return snapshot.badges.filter((b) => {
      if (engineFilter !== 'all' && b.engine !== engineFilter) return false;
      if (search.trim() && !`${b.title} ${b.code} ${b.description}`.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [snapshot.badges, engineFilter, search]);

  const startNewBadge = () => {
    const now = new Date().toISOString();
    setEditing({
      id: `badge_${Date.now()}`,
      code: `custom_badge_${Date.now().toString().slice(-4)}`,
      title: '',
      description: '',
      purpose: '',
      icon: 'Award',
      color: '#080A4F',
      category: 'identity',
      engine: engineFilter === 'all' ? 'identity' : engineFilter,
      tier: 'silver',
      tierRank: 2,
      chainId: null,
      chainOrder: null,
      audienceId: 'aud_all',
      isPermanent: true,
      validDays: null,
      visibility: 'public',
      isSecret: false,
      isMultiStage: false,
      stages: [],
      prerequisiteBadgeIds: [],
      conditionTree: createEmptyRuleGroup('AND'),
      attachedRewards: [],
      status: 'active',
      publishAt: null,
      campaignId: null,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleSaveBadge = async () => {
    if (!editing || !editing.title.trim()) {
      onNotify('error', 'عنوان نشان الزامی است');
      return;
    }
    await saveBadge({ ...editing, updatedAt: new Date().toISOString() });
    onNotify('success', `نشان «${editing.title}» ذخیره و فعال‌سازی شد`);
    setEditing(null);
  };

  const handleUploadBadgeIcon = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditing({ ...editing, imageUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const explanation = useMemo(() => {
    if (!explainTarget) return null;
    return getBadgeExplanation(explainTarget.userId, explainTarget.badgeId, snapshot);
  }, [explainTarget, snapshot]);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جست‌وجو در عنوان، کد یا توضیحات نشان..."
            className="w-full max-w-sm rounded-[10px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setEditingChain({
                id: `chain_${Date.now()}`,
                code: `chain_${Date.now().toString().slice(-4)}`,
                title: '',
                description: '',
                badgeIds: [],
                isActive: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              })
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft"
          >
            <Link2 className="h-4 w-4 text-brand-tertiary" />
            <span>زنجیره نشان جدید</span>
          </button>
          <button
            type="button"
            onClick={startNewBadge}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>ایجاد نشان جدید</span>
          </button>
        </div>
      </div>

      {/* Badge Chains Section */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-brand-primary">زنجیره‌های نشان تعریف‌شده</h3>
          <span className="text-[11px] text-status-gray">
            {toPersianDigits(snapshot.badgeChains.length)} زنجیره فعال
          </span>
        </div>
        {snapshot.badgeChains.map((chain) => (
          <div
            key={chain.id}
            className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-brand-primary">{chain.title}</div>
                <div className="text-[11px] text-status-gray">{chain.description}</div>
              </div>
              <button
                type="button"
                onClick={() => setEditingChain(chain)}
                className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-ui-border bg-brand-surface px-2 text-[11px] font-bold text-brand-primary"
              >
                <Edit3 className="h-3 w-3" />
                <span>ویرایش زنجیره</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {chain.badgeIds.map((bid, idx) => {
                const b = snapshot.badges.find((x) => x.id === bid);
                return (
                  <React.Fragment key={bid}>
                    <span className="inline-flex items-center gap-1 rounded-full border border-ui-border bg-brand-surface px-2.5 py-1 text-[11px] font-bold text-brand-primary">
                      <span className="text-[10px] text-status-gray">{toPersianDigits(idx + 1)}.</span>
                      {b?.title || bid}
                    </span>
                    {idx < chain.badgeIds.length - 1 && (
                      <span className="text-xs text-brand-tertiary font-bold">←</span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Badge Editor + Live Preview */}
      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-ui-border pb-3">
            <h3 className="text-sm font-bold text-brand-primary">
              {snapshot.badges.some((b) => b.id === editing.id) ? 'ویرایش نشان' : 'ساخت نشان جدید بدون کدنویسی'}
            </h3>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="flex h-8 w-8 items-center justify-center rounded-[8px] hover:bg-ui-subtle"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Form Fields */}
            <div className="xl:col-span-2 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">عنوان نشان *</label>
                  <input
                    type="text"
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    placeholder="مثلاً عضو توانمند"
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">کد یکتا</label>
                  <input
                    type="text"
                    value={editing.code}
                    onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">دسته‌بندی نشان</label>
                  <select
                    value={editing.category}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value as BadgeCategory })}
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  >
                    {Object.entries(BADGE_CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">موتور مرتبط</label>
                  <select
                    value={editing.engine}
                    onChange={(e) =>
                      setEditing({ ...editing, engine: e.target.value as GamificationEngineType })
                    }
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  >
                    {Object.entries(ENGINE_META).map(([k, m]) => (
                      <option key={k} value={k}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">درجه نشان</label>
                  <select
                    value={editing.tier}
                    onChange={(e) => setEditing({ ...editing, tier: e.target.value as BadgeTier })}
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  >
                    {Object.entries(TIER_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">گروه مخاطبان هدف</label>
                  <select
                    value={editing.audienceId || ''}
                    onChange={(e) => setEditing({ ...editing, audienceId: e.target.value || null })}
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  >
                    <option value="">همه کاربران</option>
                    {snapshot.audiences.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">وضعیت انتشار</label>
                  <select
                    value={editing.status}
                    onChange={(e) =>
                      setEditing({ ...editing, status: e.target.value as EntityPublishStatus })
                    }
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  >
                    <option value="active">فعال</option>
                    <option value="draft">پیش‌نویس</option>
                    <option value="scheduled">زمان‌بندی‌شده</option>
                    <option value="inactive">غیرفعال</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">رنگ و آیکون / بارگذاری تصویر</label>
                  <div className="flex items-center gap-1.5">
                    {COLOR_CHOICES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setEditing({ ...editing, color: c })}
                        className={`h-7 w-7 rounded-full border-2 ${
                          editing.color === c ? 'border-brand-text scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <label className="ms-auto cursor-pointer rounded-[8px] border border-ui-border px-2 py-1 text-[10px] font-bold text-brand-primary hover:bg-ui-subtle">
                      آپلود آیکون
                      <input type="file" accept="image/*" className="hidden" onChange={handleUploadBadgeIcon} />
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">توضیحات نمایشی</label>
                  <textarea
                    rows={2}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">هدف نشان</label>
                  <textarea
                    rows={2}
                    value={editing.purpose}
                    onChange={(e) => setEditing({ ...editing, purpose: e.target.value })}
                    className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Toggles: Permanent / Public / Secret / Multi-stage */}
              <div className="flex flex-wrap items-center gap-4 rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.isPermanent}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        isPermanent: e.target.checked,
                        validDays: e.target.checked ? null : editing.validDays || 90,
                      })
                    }
                  />
                  <span>نشان دائمی</span>
                </label>
                {!editing.isPermanent && (
                  <label className="inline-flex items-center gap-1.5">
                    <span>اعتبار (روز):</span>
                    <input
                      type="number"
                      min={1}
                      value={editing.validDays || 90}
                      onChange={(e) => setEditing({ ...editing, validDays: Number(e.target.value) })}
                      className="w-16 rounded-[6px] border border-ui-border bg-brand-surface px-2 py-0.5 text-xs"
                    />
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.visibility === 'public'}
                    onChange={(e) =>
                      setEditing({ ...editing, visibility: e.target.checked ? 'public' : 'private' })
                    }
                  />
                  <span>قابل نمایش در پروفایل عمومی</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.isSecret}
                    onChange={(e) => setEditing({ ...editing, isSecret: e.target.checked })}
                  />
                  <span>نشان مخفی و ویژه</span>
                </label>
              </div>

              {/* Prerequisite Badges */}
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-status-gray">پیش‌نیازهای دریافت (نشان‌های قبلی)</div>
                <div className="flex flex-wrap gap-1.5">
                  {snapshot.badges
                    .filter((b) => b.id !== editing.id)
                    .map((b) => {
                      const active = editing.prerequisiteBadgeIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              prerequisiteBadgeIds: active
                                ? editing.prerequisiteBadgeIds.filter((x) => x !== b.id)
                                : [...editing.prerequisiteBadgeIds, b.id],
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                              : 'border-ui-border bg-brand-surface text-status-gray'
                          }`}
                        >
                          {b.title}
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Condition Tree */}
              <RuleBuilderVisual
                title="شروط دریافت نشان (ترکیب AND / OR)"
                value={editing.conditionTree || createEmptyRuleGroup('AND')}
                onChange={(tree) => setEditing({ ...editing, conditionTree: tree })}
              />

              {/* Attached Rewards */}
              <RewardActionsEditor
                title="پاداش‌های همراه نشان"
                actions={editing.attachedRewards}
                snapshot={snapshot}
                onChange={(attachedRewards) => setEditing({ ...editing, attachedRewards })}
              />
            </div>

            {/* Live Preview in User Dashboard */}
            <div className="space-y-3">
              <div className="rounded-[14px] border border-ui-border bg-ui-subtle/50 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Eye className="h-4 w-4 text-brand-tertiary" />
                  <span>پیش‌نمایش زنده در داشبورد کاربر</span>
                </div>
                <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] text-brand-surface shadow-xs overflow-hidden"
                      style={{ backgroundColor: editing.color }}
                    >
                      {editing.imageUrl ? (
                        <img src={editing.imageUrl} alt={editing.title} className="h-full w-full object-cover" />
                      ) : (
                        <Award className="h-6 w-6" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-brand-primary truncate">
                        {editing.title || 'عنوان نشان'}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                          {TIER_LABELS[editing.tier]}
                        </span>
                        <span className="text-[10px] text-status-gray">
                          {BADGE_CATEGORY_LABELS[editing.category]}
                        </span>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-brand-text leading-5">
                    {editing.description || 'توضیحات نشان در کارت کاربر نمایش داده می‌شود.'}
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[10px] text-status-gray">
                    <span className="rounded-[6px] bg-ui-subtle px-2 py-0.5">
                      {editing.isPermanent ? 'دائمی' : `اعتبار ${toPersianDigits(editing.validDays || 90)} روز`}
                    </span>
                    {editing.isSecret && (
                      <span className="rounded-[6px] bg-ui-gold-soft px-2 py-0.5 font-bold text-brand-gold">
                        نشان مخفی
                      </span>
                    )}
                    <span className="rounded-[6px] bg-ui-subtle px-2 py-0.5">
                      {ENGINE_META[editing.engine].shortLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveBadge}
                  className="flex-1 h-10 rounded-[10px] bg-brand-primary text-xs font-bold text-brand-surface hover:opacity-95"
                >
                  ذخیره نشان در دیتابیس
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-10 rounded-[10px] border border-ui-border px-4 text-xs font-bold text-status-gray hover:bg-ui-subtle"
                >
                  انصراف
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Badge Chain Editor */}
      {editingChain && (
        <div className="rounded-[14px] border-2 border-brand-tertiary/40 bg-brand-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-brand-primary">ویرایش زنجیره نشان‌ها</h3>
            <button type="button" onClick={() => setEditingChain(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={editingChain.title}
              onChange={(e) => setEditingChain({ ...editingChain, title: e.target.value })}
              placeholder="عنوان زنجیره نشان"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editingChain.description}
              onChange={(e) => setEditingChain({ ...editingChain, description: e.target.value })}
              placeholder="توضیح مسیر زنجیره"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-status-gray">
              انتخاب نشان‌ها به ترتیب مسیر (روی هر نشان کلیک کنید تا اضافه/حذف شود):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {snapshot.badges.map((b) => {
                const idx = editingChain.badgeIds.indexOf(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() =>
                      setEditingChain({
                        ...editingChain,
                        badgeIds:
                          idx >= 0
                            ? editingChain.badgeIds.filter((x) => x !== b.id)
                            : [...editingChain.badgeIds, b.id],
                      })
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-bold ${
                      idx >= 0
                        ? 'border-brand-primary bg-brand-primary text-brand-surface'
                        : 'border-ui-border bg-ui-subtle/40 text-brand-text'
                    }`}
                  >
                    {idx >= 0 ? `${toPersianDigits(idx + 1)}. ` : '+ '}
                    {b.title}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!editingChain.title.trim()) return;
              await saveBadgeChain({ ...editingChain, updatedAt: new Date().toISOString() });
              onNotify('success', `زنجیره «${editingChain.title}» ذخیره شد`);
              setEditingChain(null);
            }}
            className="h-9 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
          >
            ذخیره زنجیره
          </button>
        </div>
      )}

      {/* Badge Eligibility Explainability Inspector */}
      {explainTarget && explanation && (
        <div className="rounded-[14px] border border-brand-primary/30 bg-ui-primary-soft/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-brand-primary" />
              <h4 className="text-xs font-bold text-brand-primary">
                بررسی علت دریافت یا عدم دریافت نشان «{explanation.badgeTitle}»
              </h4>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={explainTarget.userId}
                onChange={(e) => setExplainTarget({ ...explainTarget, userId: e.target.value })}
                className="rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1 text-xs"
              >
                {snapshot.userProfiles.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.fullName}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => setExplainTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div
            className={`rounded-[10px] px-3 py-2 text-xs font-bold ${
              explanation.earned
                ? 'bg-ui-green-soft text-status-green'
                : 'bg-brand-surface text-brand-primary'
            }`}
          >
            {explanation.summary}
          </div>
          {explanation.trace && explanation.trace.children && (
            <div className="space-y-1">
              {explanation.trace.children.map((ch) => (
                <div
                  key={ch.nodeId}
                  className="flex items-center justify-between rounded-[8px] bg-brand-surface px-3 py-1.5 text-xs"
                >
                  <span>{ch.label}</span>
                  <span
                    className={`font-bold ${ch.passed ? 'text-status-green' : 'text-status-red'}`}
                  >
                    {ch.passed ? '✓ محقق شد' : `✗ مقدار فعلی: ${String(ch.actualValue ?? '—')}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Badges Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filteredBadges.map((b) => {
          const holders = snapshot.userBadges.filter(
            (ub) => ub.badgeId === b.id && ub.status === 'active'
          ).length;
          return (
            <div
              key={b.id}
              className="rounded-[14px] border border-ui-border bg-brand-surface p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-brand-surface overflow-hidden"
                      style={{ backgroundColor: b.color }}
                    >
                      {b.imageUrl ? (
                        <img src={b.imageUrl} alt={b.title} className="h-full w-full object-cover" />
                      ) : (
                        <Award className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-brand-primary truncate">{b.title}</div>
                      <div className="text-[10px] text-status-gray truncate">
                        {BADGE_CATEGORY_LABELS[b.category]} · {ENGINE_META[b.engine].shortLabel}
                      </div>
                    </div>
                  </div>
                  <PublishStatusPill status={b.status} />
                </div>
                <p className="text-[11px] text-brand-text leading-5 line-clamp-2">{b.description}</p>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="rounded-full bg-ui-subtle px-2 py-0.5 font-bold text-brand-primary">
                    درجه: {TIER_LABELS[b.tier]}
                  </span>
                  <span className="rounded-full bg-ui-green-soft px-2 py-0.5 font-bold text-status-green tabular-nums">
                    {toPersianDigits(holders)} دارنده
                  </span>
                  {b.isMultiStage && (
                    <span className="rounded-full bg-ui-tertiary-soft px-2 py-0.5 font-bold text-brand-primary">
                      {toPersianDigits(b.stages.length)} مرحله‌ای
                    </span>
                  )}
                  {b.isSecret && (
                    <span className="rounded-full bg-ui-gold-soft px-2 py-0.5 font-bold text-brand-gold">
                      مخفی
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 border-t border-ui-border pt-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setExplainTarget({
                      badgeId: b.id,
                      userId: snapshot.userProfiles[0]?.userId || '',
                    })
                  }
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border px-2 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>بررسی علت</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(b)}
                    className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-ui-primary-soft px-2.5 text-[11px] font-bold text-brand-primary"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>ویرایش</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteBadge(b.id);
                      onNotify('info', `نشان «${b.title}» حذف شد`);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 3. Level Management + Visual Progression Path
// ============================================================================
export const LevelManagementView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const [editing, setEditing] = useState<GamificationLevel | null>(null);
  const [perksText, setPerksText] = useState('');
  const [capsText, setCapsText] = useState('');

  const sortedLevels = useMemo(
    () => [...snapshot.levels].sort((a, b) => a.rank - b.rank),
    [snapshot.levels]
  );

  const openEditor = (lvl?: GamificationLevel) => {
    const now = new Date().toISOString();
    const target: GamificationLevel = lvl || {
      id: `lvl_${Date.now()}`,
      rank: sortedLevels.length + 1,
      code: `level_${sortedLevels.length + 1}`,
      title: `سطح ${sortedLevels.length + 1} · `,
      description: '',
      icon: 'Crown',
      color: '#080A4F',
      pointTypeId: snapshot.pointTypes[0]?.id || 'point_progress',
      minPoints: (sortedLevels[sortedLevels.length - 1]?.minPoints || 0) + 300,
      prerequisiteLevelId: sortedLevels[sortedLevels.length - 1]?.id || null,
      prerequisiteBadgeIds: [],
      extraConditionTree: createEmptyRuleGroup('AND'),
      perks: [],
      capabilities: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    setEditing(target);
    setPerksText(target.perks.join('\n'));
    setCapsText(target.capabilities.join('، '));
  };

  const handleSave = async () => {
    if (!editing || !editing.title.trim()) return;
    await saveLevel({
      ...editing,
      perks: perksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      capabilities: capsText
        .split(/[،,]/)
        .map((s) => s.trim())
        .filter(Boolean),
      updatedAt: new Date().toISOString(),
    });
    onNotify('success', `سطح «${editing.title}» ذخیره و مسیر ارتقا بازمحاسبه شد`);
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-brand-primary">
            مدیریت سطوح سراسری کاربران (مستقل از سطح ۴گانه مهارت‌ها)
          </h3>
          <p className="text-xs text-status-gray">
            تعداد سطوح، حداقل امتیاز، پیش‌نیازها، شروط تکمیلی و دسترسی‌های هر سطح بدون کدنویسی قابل تنظیم است.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEditor()}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>تعریف سطح جدید</span>
        </button>
      </div>

      {/* Visual Progression Path */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          {sortedLevels.map((lvl, idx) => {
            const count = snapshot.userProfiles.filter((u) => u.currentLevelId === lvl.id).length;
            return (
              <React.Fragment key={lvl.id}>
                <div
                  className={`w-[180px] rounded-[12px] border p-3 space-y-1.5 ${
                    lvl.isActive
                      ? 'border-ui-border-strong bg-ui-subtle/40'
                      : 'border-dashed border-ui-border opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-xs font-bold text-brand-surface"
                      style={{ backgroundColor: lvl.color }}
                    >
                      {toPersianDigits(lvl.rank)}
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-brand-primary">
                      {toPersianDigits(lvl.minPoints)}+ امتیاز
                    </span>
                  </div>
                  <div className="text-xs font-bold text-brand-primary truncate">{lvl.title}</div>
                  <div className="text-[10px] text-status-gray">
                    کاربران در این سطح: {toPersianDigits(count)} نفر
                  </div>
                </div>
                {idx < sortedLevels.length - 1 && (
                  <TrendingUp className="h-4 w-4 shrink-0 text-brand-tertiary" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Level Editor */}
      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-ui-border pb-2.5">
            <h4 className="text-sm font-bold text-brand-primary">ویرایش / تعریف سطح</h4>
            <button type="button" onClick={() => setEditing(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">رتبه (ترتیب)</label>
              <input
                type="number"
                min={1}
                value={editing.rank}
                onChange={(e) => setEditing({ ...editing, rank: Number(e.target.value) })}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">عنوان سطح *</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">حداقل امتیاز ورود</label>
              <input
                type="number"
                min={0}
                value={editing.minPoints}
                onChange={(e) => setEditing({ ...editing, minPoints: Number(e.target.value) })}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">مبنای امتیاز</label>
              <select
                value={editing.pointTypeId}
                onChange={(e) => setEditing({ ...editing, pointTypeId: e.target.value })}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                {snapshot.pointTypes.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">سطح پیش‌نیاز</label>
              <select
                value={editing.prerequisiteLevelId || ''}
                onChange={(e) =>
                  setEditing({ ...editing, prerequisiteLevelId: e.target.value || null })
                }
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                <option value="">بدون پیش‌نیاز</option>
                {sortedLevels
                  .filter((l) => l.id !== editing.id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={editing.isActive}
                  onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                />
                <span>سطح فعال باشد</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">
                امکانات و مزایا (هر خط یک مورد)
              </label>
              <textarea
                rows={3}
                value={perksText}
                onChange={(e) => setPerksText(e.target.value)}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">
                کلیدهای دسترسی (جداشده با ویرگول)
              </label>
              <textarea
                rows={3}
                value={capsText}
                onChange={(e) => setCapsText(e.target.value)}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
          </div>

          <RuleBuilderVisual
            title="شروط تکمیلی ارتقا به این سطح (اختیاری)"
            value={editing.extraConditionTree || createEmptyRuleGroup('AND')}
            onChange={(extraConditionTree) => setEditing({ ...editing, extraConditionTree })}
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="h-10 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface"
            >
              ذخیره سطح
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="h-10 rounded-[10px] border border-ui-border px-4 text-xs font-bold text-status-gray"
            >
              انصراف
            </button>
          </div>
        </div>
      )}

      {/* Levels Table */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {sortedLevels.map((lvl) => (
          <div
            key={lvl.id}
            className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-[12px] text-brand-surface font-bold"
                  style={{ backgroundColor: lvl.color }}
                >
                  {toPersianDigits(lvl.rank)}
                </div>
                <div>
                  <div className="text-xs font-bold text-brand-primary">{lvl.title}</div>
                  <div className="text-[11px] text-status-gray">
                    حداقل {toPersianDigits(lvl.minPoints)} امتیاز ·{' '}
                    {lvl.isActive ? 'فعال' : 'غیرفعال'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditor(lvl)}
                  className="rounded-[8px] bg-ui-primary-soft px-2.5 py-1.5 text-[11px] font-bold text-brand-primary"
                >
                  ویرایش
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteLevel(lvl.id);
                    onNotify('info', `سطح «${lvl.title}» حذف شد`);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="text-[11px] text-brand-text">{lvl.description}</p>
            {lvl.perks.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {lvl.perks.map((p, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] text-brand-primary"
                  >
                    ✓ {p}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 4. Points & Independent Ledger Management
// ============================================================================
export const PointsManagementView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const [editingPt, setEditingPt] = useState<PointType | null>(null);
  const [manualUserId, setManualUserId] = useState(snapshot.userProfiles[0]?.userId || '');
  const [manualPointTypeId, setManualPointTypeId] = useState(
    snapshot.pointTypes[0]?.id || 'point_progress'
  );
  const [manualAmount, setManualAmount] = useState(50);
  const [manualReason, setManualReason] = useState('');
  const [ledgerPointFilter, setLedgerPointFilter] = useState<string>('all');
  const [savingOnboarding, setSavingOnboarding] = useState(false);

  const onboardingConfigs = useMemo(() => {
    const defaults = createOnboardingMilestoneRules();
    const metaList = [
      {
        ruleId: ONBOARDING_MILESTONE_RULE_IDS.userRegistered,
        label: 'ثبت‌نام در سامانه',
        eventLabel: 'UserRegistered',
        defaultAmount: 5,
      },
      {
        ruleId: ONBOARDING_MILESTONE_RULE_IDS.profileCompleted,
        label: 'تکمیل پروفایل کاربری',
        eventLabel: 'ProfileCompleted',
        defaultAmount: 10,
      },
      {
        ruleId: ONBOARDING_MILESTONE_RULE_IDS.firstActivityRegistered,
        label: 'ثبت اولین فعالیت',
        eventLabel: 'FirstActivityRegistered',
        defaultAmount: 20,
      },
    ];
    return metaList.map((m) => {
      const existing =
        snapshot.rules.find((r) => r.id === m.ruleId || r.code === m.ruleId) ||
        defaults.find((r) => r.id === m.ruleId)!;
      const awardAction = existing.actions.find((a) => a.type === 'award_points');
      return {
        ...m,
        rule: existing,
        amount: typeof awardAction?.amount === 'number' ? awardAction.amount : m.defaultAmount,
        pointTypeId: awardAction?.pointTypeId || snapshot.pointTypes[0]?.id || 'point_progress',
        active: existing.status === 'active',
      };
    });
  }, [snapshot.rules, snapshot.pointTypes]);

  const [onboardingDrafts, setOnboardingDrafts] = useState<
    Record<string, { amount: number; pointTypeId: string; active: boolean }>
  >({});

  useEffect(() => {
    const next: Record<string, { amount: number; pointTypeId: string; active: boolean }> = {};
    for (const cfg of onboardingConfigs) {
      next[cfg.ruleId] = {
        amount: cfg.amount,
        pointTypeId: cfg.pointTypeId,
        active: cfg.active,
      };
    }
    setOnboardingDrafts(next);
  }, [onboardingConfigs]);

  const handleSaveOnboardingPoints = async () => {
    setSavingOnboarding(true);
    try {
      const nowIso = new Date().toISOString();
      for (const cfg of onboardingConfigs) {
        const draft = onboardingDrafts[cfg.ruleId];
        if (!draft) continue;
        const safeAmount = Math.max(0, Math.round(Number(draft.amount) || 0));
        const hasAwardAction = cfg.rule.actions.some((a) => a.type === 'award_points');
        const nextActions = hasAwardAction
          ? cfg.rule.actions.map((a) =>
              a.type === 'award_points'
                ? { ...a, amount: safeAmount, pointTypeId: draft.pointTypeId }
                : a
            )
          : [
              ...cfg.rule.actions,
              {
                id: `ra-${cfg.ruleId}-1`,
                type: 'award_points' as const,
                pointTypeId: draft.pointTypeId,
                amount: safeAmount,
              },
            ];

        const updatedRule: GamificationRule = {
          ...cfg.rule,
          actions: nextActions,
          status: draft.active ? 'active' : 'inactive',
          updatedAt: nowIso,
        };
        await saveRule(
          updatedRule,
          `به‌روزرسانی امتیاز «${cfg.label}» به ${toPersianDigits(safeAmount)} امتیاز`
        );
      }
      onNotify(
        'success',
        'تنظیمات امتیازات اولیه ذخیره شد',
        'مقادیر جدید برای اعطای امتیاز ثبت‌نام، تکمیل پروفایل و ثبت اولین فعالیت اعمال شدند.'
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در ذخیره امتیازات اولیه',
        err instanceof Error ? err.message : 'لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setSavingOnboarding(false);
    }
  };

  const filteredLedger = useMemo(() => {
    return snapshot.pointLedger.filter(
      (l) => ledgerPointFilter === 'all' || l.pointTypeId === ledgerPointFilter
    );
  }, [snapshot.pointLedger, ledgerPointFilter]);

  const handleManualAdjust = async () => {
    if (!manualUserId || !manualAmount || !manualReason.trim()) {
      onNotify('error', 'کاربر، مقدار امتیاز و دلیل تعدیل دستی الزامی است');
      return;
    }
    await manualAdjustPoints({
      userId: manualUserId,
      pointTypeId: manualPointTypeId,
      amount: manualAmount,
      reason: manualReason,
    });
    onNotify('success', 'تراکنش دستی امتیاز در دفترکل ثبت شد');
    setManualReason('');
  };

  const handleExportLedger = () => {
    const ptMap = new Map(snapshot.pointTypes.map((p) => [p.id, p.title]));
    const uMap = new Map(snapshot.userProfiles.map((u) => [u.userId, u.fullName]));
    downloadCsvFile(
      'eshragh-point-ledger.csv',
      ['شناسه', 'کاربر', 'نوع امتیاز', 'مقدار', 'نوع تراکنش', 'وضعیت', 'دلیل', 'ثبت‌کننده', 'تاریخ'],
      filteredLedger.map((l) => [
        l.id,
        uMap.get(l.userId) || l.userId,
        ptMap.get(l.pointTypeId) || l.pointTypeId,
        l.amount,
        l.entryType,
        l.status,
        l.reason,
        l.createdBy,
        l.createdAt,
      ])
    );
    onNotify('info', 'خروجی دفترکل امتیازها ذخیره شد');
  };

  return (
    <div className="space-y-5">
      {/* Configurable Onboarding Milestone Points */}
      <div className="rounded-[16px] border border-brand-primary/20 bg-brand-surface p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-brand-primary flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-brand-secondary" />
              <span>امتیاز مراحل اولیه کاربر (ثبت‌نام، تکمیل پروفایل، اولین فعالیت)</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-ui-muted">
              مقدار هر امتیاز به‌صورت پویا به موتور قوانین متصل است و از این بخش (یا تب قواعد و شروط) قابل تغییر و فعال/غیرفعال‌سازی است.
            </p>
          </div>
          <button
            type="button"
            disabled={savingOnboarding}
            onClick={() => void handleSaveOnboardingPoints()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{savingOnboarding ? 'در حال ذخیره...' : 'ذخیره امتیازات اولیه'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {onboardingConfigs.map((cfg) => {
            const draft = onboardingDrafts[cfg.ruleId] || {
              amount: cfg.amount,
              pointTypeId: cfg.pointTypeId,
              active: cfg.active,
            };
            return (
              <div
                key={cfg.ruleId}
                className="rounded-[12px] border border-ui-border bg-ui-bg/40 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-brand-primary">{cfg.label}</p>
                    <p className="text-[10px] text-ui-muted font-mono">{cfg.eventLabel}</p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.active}
                      onChange={(e) =>
                        setOnboardingDrafts((prev) => ({
                          ...prev,
                          [cfg.ruleId]: { ...draft, active: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-brand-primary"
                    />
                    <span>{draft.active ? 'فعال' : 'غیرفعال'}</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[10px] font-bold text-ui-muted">مقدار امتیاز</span>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={draft.amount}
                      onChange={(e) =>
                        setOnboardingDrafts((prev) => ({
                          ...prev,
                          [cfg.ruleId]: {
                            ...draft,
                            amount: Math.max(0, Number(e.target.value) || 0),
                          },
                        }))
                      }
                      className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs font-bold text-brand-primary"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-bold text-ui-muted">نوع امتیاز</span>
                    <select
                      value={draft.pointTypeId}
                      onChange={(e) =>
                        setOnboardingDrafts((prev) => ({
                          ...prev,
                          [cfg.ruleId]: { ...draft, pointTypeId: e.target.value },
                        }))
                      }
                      className="w-full rounded-[9px] border border-ui-border bg-brand-surface px-2 py-1.5 text-xs text-brand-primary"
                    >
                      {snapshot.pointTypes.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Point Types Cards */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-brand-primary">انواع امتیاز مستقل (با دفترکل مجزا)</h3>
        <button
          type="button"
          onClick={() =>
            setEditingPt({
              id: `point_${Date.now()}`,
              code: `custom_${Date.now().toString().slice(-4)}`,
              title: '',
              description: '',
              unitLabel: 'امتیاز',
              color: '#37BEC1',
              icon: 'Sparkles',
              trustProtected: false,
              dailyCap: 500,
              weeklyCap: 2500,
              isActive: true,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })
          }
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>تعریف نوع امتیاز جدید</span>
        </button>
      </div>

      {editingPt && (
        <div className="rounded-[14px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={editingPt.title}
              onChange={(e) => setEditingPt({ ...editingPt, title: e.target.value })}
              placeholder="عنوان نوع امتیاز"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editingPt.code}
              onChange={(e) => setEditingPt({ ...editingPt, code: e.target.value })}
              placeholder="کد انگلیسی (مثلاً research)"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editingPt.unitLabel}
              onChange={(e) => setEditingPt({ ...editingPt, unitLabel: e.target.value })}
              placeholder="واحد نمایشی"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="number"
              value={editingPt.dailyCap ?? 0}
              onChange={(e) =>
                setEditingPt({ ...editingPt, dailyCap: Number(e.target.value) || null })
              }
              placeholder="سقف روزانه (۰ = بدون سقف)"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="number"
              value={editingPt.weeklyCap ?? 0}
              onChange={(e) =>
                setEditingPt({ ...editingPt, weeklyCap: Number(e.target.value) || null })
              }
              placeholder="سقف هفتگی"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <label className="inline-flex items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={editingPt.trustProtected}
                onChange={(e) => setEditingPt({ ...editingPt, trustProtected: e.target.checked })}
              />
              <span>محافظت اعتبار (فقط رویداد تأییدشده)</span>
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!editingPt.title.trim()) return;
                await savePointType({ ...editingPt, updatedAt: new Date().toISOString() });
                onNotify('success', `نوع امتیاز «${editingPt.title}» ذخیره شد`);
                setEditingPt(null);
              }}
              className="h-9 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
            >
              ذخیره
            </button>
            <button
              type="button"
              onClick={() => setEditingPt(null)}
              className="h-9 rounded-[9px] border border-ui-border px-4 text-xs"
            >
              انصراف
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {snapshot.pointTypes.map((pt) => (
          <div
            key={pt.id}
            className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold" style={{ color: pt.color }}>
                  {pt.title}
                </div>
                <div className="text-[10px] text-status-gray">کد: {pt.code}</div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditingPt(pt)}
                  className="rounded-[6px] p-1 text-brand-primary hover:bg-ui-subtle"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                {!['point_progress', 'point_trust', 'point_impact', 'point_collective'].includes(pt.id) && (
                  <button
                    type="button"
                    onClick={() => deletePointType(pt.id)}
                    className="rounded-[6px] p-1 text-status-red hover:bg-ui-red-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-brand-text leading-5">{pt.description}</p>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {pt.trustProtected && (
                <span className="rounded-full bg-ui-green-soft px-2 py-0.5 font-bold text-status-green">
                  محافظت اعتبار
                </span>
              )}
              <span className="rounded-full bg-ui-subtle px-2 py-0.5 text-status-gray">
                سقف روزانه: {pt.dailyCap ? toPersianDigits(pt.dailyCap) : 'نامحدود'}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Manual Points Adjustment Form */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-brand-primary">
          <Zap className="h-4 w-4 text-brand-gold" />
          <span>اعمال دستی امتیاز (افزایش یا کسر با ثبت دلیل و تاریخچه در دفترکل)</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <select
            value={manualUserId}
            onChange={(e) => setManualUserId(e.target.value)}
            className="md:col-span-3 rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
          >
            {snapshot.userProfiles.map((u) => (
              <option key={u.userId} value={u.userId}>
                {u.fullName}
              </option>
            ))}
          </select>
          <select
            value={manualPointTypeId}
            onChange={(e) => setManualPointTypeId(e.target.value)}
            className="md:col-span-3 rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
          >
            {snapshot.pointTypes.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.title}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={manualAmount}
            onChange={(e) => setManualAmount(Number(e.target.value))}
            placeholder="مقدار (+/-)"
            className="md:col-span-2 rounded-[9px] border border-ui-border px-2.5 py-2 text-xs tabular-nums"
          />
          <input
            type="text"
            value={manualReason}
            onChange={(e) => setManualReason(e.target.value)}
            placeholder="دلیل الزامی تعدیل دستی..."
            className="md:col-span-3 rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
          />
          <button
            type="button"
            onClick={handleManualAdjust}
            className="md:col-span-1 rounded-[9px] bg-brand-primary px-3 py-2 text-xs font-bold text-brand-surface"
          >
            ثبت
          </button>
        </div>
      </div>

      {/* Point Ledger Table */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-brand-primary">
            دفترکل تراکنش‌های امتیاز ({toPersianDigits(filteredLedger.length)} رکورد)
          </h4>
          <div className="flex items-center gap-2">
            <select
              value={ledgerPointFilter}
              onChange={(e) => setLedgerPointFilter(e.target.value)}
              className="rounded-[8px] border border-ui-border px-2.5 py-1.5 text-xs"
            >
              <option value="all">همه انواع امتیاز</option>
              {snapshot.pointTypes.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExportLedger}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border px-2.5 text-[11px] font-bold text-brand-primary"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-ui-border text-status-gray text-right">
                <th className="py-2 px-2">کاربر</th>
                <th className="py-2 px-2">نوع امتیاز</th>
                <th className="py-2 px-2">مقدار</th>
                <th className="py-2 px-2">دلیل / منبع</th>
                <th className="py-2 px-2">وضعیت</th>
                <th className="py-2 px-2">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {filteredLedger.slice(0, 40).map((entry) => {
                const user = snapshot.userProfiles.find((u) => u.userId === entry.userId);
                const pt = snapshot.pointTypes.find((p) => p.id === entry.pointTypeId);
                return (
                  <tr key={entry.id} className="hover:bg-ui-subtle/40">
                    <td className="py-2 px-2 font-bold text-brand-primary">
                      {user?.fullName || entry.userId}
                    </td>
                    <td className="py-2 px-2">{pt?.title || entry.pointTypeId}</td>
                    <td
                      className={`py-2 px-2 font-bold tabular-nums ${
                        entry.amount >= 0 ? 'text-status-green' : 'text-status-red'
                      }`}
                    >
                      {entry.amount > 0 ? `+${toPersianDigits(entry.amount)}` : toPersianDigits(entry.amount)}
                    </td>
                    <td className="py-2 px-2 max-w-[260px] truncate" title={entry.reason}>
                      {entry.reason}
                    </td>
                    <td className="py-2 px-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          entry.status === 'active'
                            ? 'bg-ui-green-soft text-status-green'
                            : 'bg-ui-red-soft text-status-red'
                        }`}
                      >
                        {entry.status === 'active' ? 'معتبر' : 'لغوشده'}
                      </span>
                    </td>
                    <td className="py-2 px-2">
                      {entry.status === 'active' && entry.entryType !== 'reversal' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await reverseLedgerEntry(entry.id, 'اصلاح / ابطال رویداد از پنل مدیریت');
                            onNotify('info', 'تراکنش امتیاز لغو و معکوس شد');
                          }}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-status-red/30 px-2 py-1 text-[10px] font-bold text-status-red hover:bg-ui-red-soft"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>لغو و برگشت</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
