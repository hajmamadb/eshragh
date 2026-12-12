import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Briefcase,
  ClipboardCheck,
  Coins,
  FlaskConical,
  Gift,
  GitBranch,
  History,
  Layers,
  Megaphone,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  ENGINE_META,
  PRIMARY_SIX_ENGINES,
} from '../../../gamification/field-catalog';
import {
  GamificationDatabaseSnapshot,
  GamificationEngineType,
} from '../../../gamification/types';
import { toPersianDigits } from '../../../lib/normalization';
import {
  fetchGamificationState,
  getAnalyticsSummary,
  getCachedGamificationSnapshot,
  resetGamificationToSeed,
  subscribeGamification,
} from '../../../services/gamification.service';
import {
  ApprovalsAdminView,
  MemberHistoryAdminView,
  ProgressionPathsAdminView,
  ServicePathsAdminView,
  SimulationWorkbenchAdminView,
} from './GamificationAdminExtendedViews';
import { SkillRoadmapsLabView } from './SkillRoadmapsLabView';
import {
  GrantsAuditFraudView,
  MissionManagementView,
  RewardsAndEventsView,
  RuleEngineManagementView,
} from './GamificationAdminOpsViews';
import {
  BadgeManagementView,
  GamificationAnalyticsView,
  LevelManagementView,
  PointsManagementView,
} from './GamificationAdminSubViews';

export type GamificationAdminTab =
  | 'analytics'
  | 'skill_lab'
  | 'paths'
  | 'missions'
  | 'badges'
  | 'points'
  | 'levels'
  | 'rules'
  | 'events'
  | 'audiences'
  | 'service_paths'
  | 'approvals'
  | 'member_history'
  | 'simulator'
  | 'campaigns'
  | 'rewards'
  | 'audit';

interface GamificationAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const NAV_ITEMS: Array<{
  id: GamificationAdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'analytics', label: '۱. داشبورد و گزارش‌ها', icon: BarChart3 },
  { id: 'skill_lab', label: 'آزمایشگاه مسیرهای مهارتی (۱۶ مهارت)', icon: FlaskConical },
  { id: 'paths', label: '۲. مسیرها و فصل‌ها', icon: GitBranch },
  { id: 'missions', label: '۳. مأموریت‌ها', icon: Target },
  { id: 'badges', label: '۴. نشان‌ها', icon: Award },
  { id: 'points', label: '۵. امتیازها و دفترکل', icon: Coins },
  { id: 'levels', label: 'سطوح پیشرفت', icon: TrendingUp },
  { id: 'rules', label: '۶. قواعد و شروط', icon: Sliders },
  { id: 'events', label: '۷. رویدادها', icon: Radio },
  { id: 'audiences', label: '۸. مخاطبان هدف', icon: Users },
  { id: 'service_paths', label: '۹. مسیرهای خدمات', icon: Briefcase },
  { id: 'approvals', label: '۱۰. تأییدها و ارزیابی‌ها', icon: ClipboardCheck },
  { id: 'member_history', label: '۱۱. تاریخچه عضو', icon: History },
  { id: 'simulator', label: '۱۲. شبیه‌سازی و تست', icon: FlaskConical },
  { id: 'campaigns', label: 'کمپین‌ها', icon: Megaphone },
  { id: 'rewards', label: 'پاداش‌ها', icon: Gift },
  { id: 'audit', label: '۱۳. ضدتقلب و ممیزی', icon: ShieldAlert },
];

const ENGINE_KEYS: Array<GamificationEngineType | 'all'> = ['all', ...PRIMARY_SIX_ENGINES];

export const GamificationAdminWorkspace: React.FC<GamificationAdminWorkspaceProps> = ({
  onNotify,
}) => {
  const [snapshot, setSnapshot] = useState<GamificationDatabaseSnapshot>(() =>
    getCachedGamificationSnapshot()
  );
  const [activeTab, setActiveTab] = useState<GamificationAdminTab>('analytics');
  const [engineFilter, setEngineFilter] = useState<GamificationEngineType | 'all'>('all');

  useEffect(() => {
    void fetchGamificationState(true).then(setSnapshot);
    return subscribeGamification(setSnapshot);
  }, []);

  const analytics = useMemo(() => getAnalyticsSummary(snapshot), [snapshot]);

  return (
    <div
      className="space-y-5"
      data-eshragh-module="GamificationAdminWorkspace"
      data-eshragh-section={`gamification-${activeTab}`}
    >
      {/* Top Engine Selector + Zero-Code Banner */}
      <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-brand-primary">
              مرکز کنترل جامع ۶ موتور گیمیفیکیشن اشراق (Rule-Based • بدون کدنویسی)
            </h2>
            <p className="text-xs text-status-gray">
              تفکیک کامل اطلاعات شناسنامه‌ای/علمی، اعتبار احراز، پیشرفت رفتاری و تأیید رسمی خدمات — همراه با مسیر ۷فصلی و ابزار شبیه‌سازی Dry Run.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await resetGamificationToSeed();
              onNotify('info', 'پایگاه داده به مدل اولیه ۷فصلی و ۵ کاربر آزمایشی A تا E بازنشانی شد');
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ui-border px-3 text-xs font-bold text-status-gray hover:text-brand-primary hover:bg-ui-subtle"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>بازنشانی مدل و کاربران A..E</span>
          </button>
        </div>

        {/* 6 Engines Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-status-gray me-1">
            <Layers className="h-3.5 w-3.5 text-brand-tertiary" />
            فیلتر موتورهای شش‌گانه:
          </span>
          {ENGINE_KEYS.map((key) => {
            const active = engineFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setEngineFilter(key)}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                  active
                    ? 'border-brand-primary bg-brand-primary text-brand-surface'
                    : 'border-ui-border bg-ui-subtle/40 text-brand-text hover:bg-ui-primary-soft'
                }`}
              >
                {key === 'all' ? 'همه ۶ موتور' : ENGINE_META[key].shortLabel}
              </button>
            );
          })}
        </div>

        {/* Independent Module Sub-Navigation (All 13 Required Sections) */}
        <nav
          aria-label="منوی مدیریت گیمیفیکیشن"
          className="flex flex-wrap gap-1.5 border-t border-ui-border pt-3"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeCount =
              item.id === 'skill_lab'
                ? (snapshot.skillRoadmaps || []).length
                : item.id === 'paths'
                ? (snapshot.progressionPaths || []).length
                : item.id === 'service_paths'
                ? (snapshot.servicePaths || []).length
                : item.id === 'badges'
                ? snapshot.badges.length
                : item.id === 'missions'
                ? snapshot.missions.length
                : item.id === 'rules'
                ? snapshot.rules.length
                : item.id === 'audit' && analytics.openFraudAlerts > 0
                ? analytics.openFraudAlerts
                : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-bold transition-colors ${
                  isActive
                    ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                    : 'border-ui-border bg-brand-surface text-brand-text hover:bg-ui-subtle'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-brand-primary' : 'text-status-gray'}`} />
                <span>{item.label}</span>
                {badgeCount !== null && (
                  <span className="rounded-full bg-brand-surface px-1.5 py-0.5 text-[10px] tabular-nums text-status-gray border border-ui-border">
                    {toPersianDigits(badgeCount)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Sub-Module Content */}
      {activeTab === 'analytics' && (
        <GamificationAnalyticsView
          snapshot={snapshot}
          analytics={analytics}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'skill_lab' && (
        <SkillRoadmapsLabView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'paths' && (
        <ProgressionPathsAdminView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'service_paths' && (
        <ServicePathsAdminView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'approvals' && (
        <ApprovalsAdminView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'member_history' && <MemberHistoryAdminView snapshot={snapshot} />}

      {activeTab === 'simulator' && (
        <SimulationWorkbenchAdminView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'badges' && (
        <BadgeManagementView
          snapshot={snapshot}
          engineFilter={engineFilter}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'levels' && (
        <LevelManagementView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'points' && (
        <PointsManagementView snapshot={snapshot} onNotify={onNotify} />
      )}

      {activeTab === 'missions' && (
        <MissionManagementView
          snapshot={snapshot}
          engineFilter={engineFilter}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'rules' && (
        <RuleEngineManagementView
          snapshot={snapshot}
          engineFilter={engineFilter}
          onNotify={onNotify}
        />
      )}

      {(activeTab === 'rewards' ||
        activeTab === 'events' ||
        activeTab === 'audiences' ||
        activeTab === 'campaigns') && (
        <RewardsAndEventsView
          snapshot={snapshot}
          mode={activeTab}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'audit' && (
        <GrantsAuditFraudView snapshot={snapshot} onNotify={onNotify} />
      )}
    </div>
  );
};
