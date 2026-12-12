import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Flag,
  Gift,
  GripVertical,
  History,
  Megaphone,
  Play,
  Plus,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Target,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ENGINE_META,
  MISSION_TYPE_LABELS,
  REWARD_ACTION_LABELS,
  TRUST_TIER_META,
} from '../../../gamification/field-catalog';
import { matchesAudience } from '../../../gamification/engine';
import { createEmptyRuleGroup } from '../../../gamification/rule-engine';
import {
  AudienceSegment,
  EntityPublishStatus,
  EventDefinition,
  GamificationCampaign,
  GamificationDatabaseSnapshot,
  GamificationEngineType,
  GamificationMission,
  GamificationRewardDefinition,
  GamificationRule,
  MissionStep,
  MissionType,
  RewardActionType,
  RuleDryRunReport,
  TrustTier,
} from '../../../gamification/types';
import { toPersianDigits } from '../../../lib/normalization';
import {
  changeUserBadgeStatus,
  deleteAudience,
  deleteCampaign,
  deleteMission,
  deleteRewardDefinition,
  deleteRule,
  downloadCsvFile,
  emitGamificationEvent,
  resolveFraudAlert,
  runRuleDryRun,
  saveAudience,
  saveCampaign,
  saveEventDefinition,
  saveMission,
  saveRewardDefinition,
  saveRule,
} from '../../../services/gamification.service';
import { PublishStatusPill } from './GamificationAdminSubViews';
import { RewardActionsEditor } from './RewardActionsEditor';
import { RuleBuilderVisual } from './RuleBuilderVisual';

// ============================================================================
// 5. Mission & Quest Management (with Drag & Drop Steps + Live Preview)
// ============================================================================
export const MissionManagementView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  engineFilter: GamificationEngineType | 'all';
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, engineFilter, onNotify }) => {
  const [editing, setEditing] = useState<GamificationMission | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  const filtered = useMemo(
    () =>
      snapshot.missions.filter((m) => {
        if (engineFilter !== 'all' && m.engine !== engineFilter) return false;
        if (
          search.trim() &&
          !`${m.displayTitle} ${m.name} ${m.description}`.toLowerCase().includes(search.toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [snapshot.missions, engineFilter, search]
  );

  const startNewMission = () => {
    const now = new Date().toISOString();
    setEditing({
      id: `mission_${Date.now()}`,
      code: `mission_${Date.now().toString().slice(-4)}`,
      name: '',
      displayTitle: '',
      description: '',
      icon: 'Target',
      category: 'مأموریت تخصصی',
      engine: engineFilter === 'all' ? 'identity' : engineFilter,
      missionType: 'multi_step',
      audienceId: 'aud_all',
      startConditionTree: null,
      completionConditionTree: null,
      steps: [
        {
          id: `st-${Date.now()}-1`,
          order: 1,
          title: 'مرحله اول',
          description: '',
          conditionTree: createEmptyRuleGroup('AND'),
          targetCount: 1,
          stepRewards: [],
        },
      ],
      validDays: null,
      startAt: null,
      endAt: null,
      maxCompletions: 1,
      prerequisiteMissionIds: [],
      chainId: null,
      chainOrder: null,
      levelId: null,
      rewards: [],
      status: 'active',
      campaignId: null,
      createdAt: now,
      updatedAt: now,
    });
  };

  const reorderSteps = (from: number, to: number) => {
    if (!editing || from === to || to < 0 || to >= editing.steps.length) return;
    const list = [...editing.steps];
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    setEditing({
      ...editing,
      steps: list.map((s, idx) => ({ ...s, order: idx + 1 })),
    });
  };

  const addStep = () => {
    if (!editing) return;
    const nextStep: MissionStep = {
      id: `st-${Date.now()}-${editing.steps.length + 1}`,
      order: editing.steps.length + 1,
      title: `مرحله ${toPersianDigits(editing.steps.length + 1)}`,
      description: '',
      conditionTree: createEmptyRuleGroup('AND'),
      targetCount: 1,
      stepRewards: [],
    };
    setEditing({ ...editing, steps: [...editing.steps, nextStep] });
  };

  const handleSave = async () => {
    if (!editing || !editing.displayTitle.trim()) {
      onNotify('error', 'عنوان نمایشی مأموریت الزامی است');
      return;
    }
    await saveMission({
      ...editing,
      name: editing.name.trim() || editing.displayTitle.trim(),
      updatedAt: new Date().toISOString(),
    });
    onNotify('success', `مأموریت «${editing.displayTitle}» ذخیره شد`);
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="جست‌وجو در مأموریت‌ها..."
          className="w-full max-w-sm rounded-[10px] border border-ui-border bg-brand-surface px-3 py-2 text-xs"
        />
        <button
          type="button"
          onClick={startNewMission}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>ساخت مأموریت جدید</span>
        </button>
      </div>

      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-ui-border pb-3">
            <h3 className="text-sm font-bold text-brand-primary">سازنده منعطف مأموریت و کوئست</h3>
            <button type="button" onClick={() => setEditing(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="xl:col-span-2 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">عنوان نمایشی مأموریت *</label>
                  <input
                    type="text"
                    value={editing.displayTitle}
                    onChange={(e) => setEditing({ ...editing, displayTitle: e.target.value })}
                    placeholder="مثلاً مأموریت زنجیره‌ای خودت را معرفی کن"
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">نوع مأموریت</label>
                  <select
                    value={editing.missionType}
                    onChange={(e) =>
                      setEditing({ ...editing, missionType: e.target.value as MissionType })
                    }
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  >
                    {Object.entries(MISSION_TYPE_LABELS).map(([k, lbl]) => (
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
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  >
                    {Object.entries(ENGINE_META).map(([k, m]) => (
                      <option key={k} value={k}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">مخاطبان هدف</label>
                  <select
                    value={editing.audienceId || ''}
                    onChange={(e) => setEditing({ ...editing, audienceId: e.target.value || null })}
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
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
                  <label className="block text-[11px] font-bold text-status-gray mb-1">سقف دفعات مجاز انجام</label>
                  <input
                    type="number"
                    min={1}
                    value={editing.maxCompletions}
                    onChange={(e) =>
                      setEditing({ ...editing, maxCompletions: Math.max(1, Number(e.target.value)) })
                    }
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">وضعیت انتشار</label>
                  <select
                    value={editing.status}
                    onChange={(e) =>
                      setEditing({ ...editing, status: e.target.value as EntityPublishStatus })
                    }
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  >
                    <option value="active">فعال</option>
                    <option value="draft">پیش‌نویس</option>
                    <option value="scheduled">زمان‌بندی‌شده</option>
                    <option value="inactive">غیرفعال</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">زمان شروع (اختیاری)</label>
                  <input
                    type="date"
                    value={editing.startAt ? editing.startAt.slice(0, 10) : ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        startAt: e.target.value ? `${e.target.value}T00:00:00.000Z` : null,
                      })
                    }
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-status-gray mb-1">زمان پایان (اختیاری)</label>
                  <input
                    type="date"
                    value={editing.endAt ? editing.endAt.slice(0, 10) : ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        endAt: e.target.value ? `${e.target.value}T23:59:59.000Z` : null,
                      })
                    }
                    className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-status-gray mb-1">توضیحات مأموریت</label>
                <textarea
                  rows={2}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                />
              </div>

              {/* Prerequisite Missions */}
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-status-gray">پیش‌نیاز مأموریت‌ها (نمایش درختی قفل)</div>
                <div className="flex flex-wrap gap-1.5">
                  {snapshot.missions
                    .filter((m) => m.id !== editing.id)
                    .map((m) => {
                      const selected = editing.prerequisiteMissionIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              prerequisiteMissionIds: selected
                                ? editing.prerequisiteMissionIds.filter((x) => x !== m.id)
                                : [...editing.prerequisiteMissionIds, m.id],
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] ${
                            selected
                              ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                              : 'border-ui-border text-status-gray'
                          }`}
                        >
                          {m.displayTitle}
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Draggable Ordered Steps */}
              <div className="space-y-2.5 rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-brand-primary">
                    مراحل مأموریت (مرتب‌سازی با کشیدن Drag & Drop یا دکمه‌های جابه‌جایی)
                  </div>
                  <button
                    type="button"
                    onClick={addStep}
                    className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[11px] font-bold text-brand-surface"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>افزودن مرحله</span>
                  </button>
                </div>

                {editing.steps.map((step, idx) => (
                  <div
                    key={step.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null) reorderSteps(dragIdx, idx);
                      setDragIdx(null);
                    }}
                    className="rounded-[10px] border border-ui-border bg-brand-surface p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1">
                        <GripVertical className="h-4 w-4 text-status-gray cursor-grab shrink-0" />
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-primary text-[11px] font-bold text-brand-surface">
                          {toPersianDigits(idx + 1)}
                        </span>
                        <input
                          type="text"
                          value={step.title}
                          onChange={(e) => {
                            const next = [...editing.steps];
                            next[idx] = { ...step, title: e.target.value };
                            setEditing({ ...editing, steps: next });
                          }}
                          placeholder="عنوان مرحله..."
                          className="flex-1 rounded-[8px] border border-ui-border px-2.5 py-1.5 text-xs font-bold"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => reorderSteps(idx, idx - 1)}
                          disabled={idx === 0}
                          className="p-1 text-status-gray hover:text-brand-primary disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => reorderSteps(idx, idx + 1)}
                          disabled={idx === editing.steps.length - 1}
                          className="p-1 text-status-gray hover:text-brand-primary disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              ...editing,
                              steps: editing.steps
                                .filter((_, i) => i !== idx)
                                .map((s, i) => ({ ...s, order: i + 1 })),
                            })
                          }
                          className="p-1 text-status-red"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <RuleBuilderVisual
                      title="شرط تکمیل این مرحله"
                      value={step.conditionTree}
                      onChange={(tree) => {
                        const next = [...editing.steps];
                        next[idx] = { ...step, conditionTree: tree };
                        setEditing({ ...editing, steps: next });
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* Final Mission Rewards */}
              <RewardActionsEditor
                title="پاداش‌های تکمیل کامل مأموریت"
                actions={editing.rewards}
                snapshot={snapshot}
                onChange={(rewards) => setEditing({ ...editing, rewards })}
              />
            </div>

            {/* Live User Preview */}
            <div className="space-y-3">
              <div className="rounded-[14px] border border-ui-border bg-ui-subtle/50 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Eye className="h-4 w-4 text-brand-tertiary" />
                  <span>پیش‌نمایش کارت مأموریت در داشبورد کاربر</span>
                </div>
                <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                      {MISSION_TYPE_LABELS[editing.missionType]}
                    </span>
                    <span className="text-[10px] text-status-gray">
                      {ENGINE_META[editing.engine].shortLabel}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-brand-primary">
                    {editing.displayTitle || 'عنوان مأموریت'}
                  </div>
                  <p className="text-[11px] text-status-gray leading-5">
                    {editing.description || 'توضیح انگیزه‌بخش مأموریت'}
                  </p>
                  <div className="space-y-1 pt-1">
                    {editing.steps.map((s, i) => (
                      <div key={s.id} className="flex items-center gap-1.5 text-[11px]">
                        <span className="h-4 w-4 rounded-full border border-brand-primary/40 flex items-center justify-center text-[9px] font-bold text-brand-primary">
                          {toPersianDigits(i + 1)}
                        </span>
                        <span className="truncate">{s.title}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  className="flex-1 h-10 rounded-[10px] bg-brand-primary text-xs font-bold text-brand-surface"
                >
                  ذخیره مأموریت
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-10 rounded-[10px] border border-ui-border px-4 text-xs"
                >
                  انصراف
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Missions Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filtered.map((m) => {
          const completedUsers = snapshot.userMissions.filter(
            (um) => um.missionId === m.id && um.status === 'completed'
          ).length;
          return (
            <div
              key={m.id}
              className="rounded-[14px] border border-ui-border bg-brand-surface p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-brand-primary">{m.displayTitle}</div>
                    <div className="text-[10px] text-status-gray">
                      {MISSION_TYPE_LABELS[m.missionType]} · {ENGINE_META[m.engine].shortLabel} ·{' '}
                      {toPersianDigits(m.steps.length)} مرحله
                    </div>
                  </div>
                  <PublishStatusPill status={m.status} />
                </div>
                <p className="text-[11px] text-brand-text leading-5">{m.description}</p>
                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <span className="rounded-full bg-ui-green-soft px-2 py-0.5 font-bold text-status-green">
                    {toPersianDigits(completedUsers)} تکمیل موفق
                  </span>
                  <span className="rounded-full bg-ui-subtle px-2 py-0.5 text-status-gray">
                    {toPersianDigits(m.rewards.length)} پاداش
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-end gap-1.5 border-t border-ui-border pt-2.5">
                <button
                  type="button"
                  onClick={() => setEditing(m)}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-ui-primary-soft px-2.5 text-[11px] font-bold text-brand-primary"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>ویرایش</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteMission(m.id);
                    onNotify('info', `مأموریت «${m.displayTitle}» حذف شد`);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 6. Rule Engine Management + Versioning + Dry-Run Simulator + Publish Confirm
// ============================================================================
export const RuleEngineManagementView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  engineFilter: GamificationEngineType | 'all';
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, engineFilter, onNotify }) => {
  const [editing, setEditing] = useState<GamificationRule | null>(null);
  const [changeNote, setChangeNote] = useState('');
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [dryRunReport, setDryRunReport] = useState<RuleDryRunReport | null>(null);
  const [historyRuleId, setHistoryRuleId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      snapshot.rules.filter(
        (r) => engineFilter === 'all' || r.engine === engineFilter
      ),
    [snapshot.rules, engineFilter]
  );

  const startNewRule = () => {
    const now = new Date().toISOString();
    setEditing({
      id: `rule_${Date.now()}`,
      code: `rule_${Date.now().toString().slice(-4)}`,
      title: '',
      description: '',
      engine: engineFilter === 'all' ? 'identity' : engineFilter,
      triggerEvents: ['PersonalIdentityVerified'],
      audienceId: 'aud_all',
      conditionTree: createEmptyRuleGroup('AND'),
      actions: [],
      priority: 50,
      isOneTime: true,
      maxExecutionsPerUser: 1,
      cooldownMinutes: null,
      dailyCap: null,
      requireVerifiedEvent: false,
      status: 'active',
      publishAt: null,
      expireAt: null,
      campaignId: null,
      version: 1,
      createdBy: 'مدیر سامانه',
      createdAt: now,
      updatedAt: now,
    });
    setChangeNote('تعریف قانون جدید');
    setDryRunReport(null);
  };

  const handleDryRun = async (rule: GamificationRule) => {
    const report = await runRuleDryRun(rule);
    setDryRunReport(report);
    onNotify(
      'info',
      `اجرای آزمایشی (Dry Run) قانون «${rule.title || 'پیش‌نویس'}» تکمیل شد`,
      `${toPersianDigits(report.wouldTriggerCount)} کاربر از ${toPersianDigits(report.totalUsers)} کاربر مشمول اعطا می‌شوند (بدون تغییر دیتابیس).`
    );
  };

  const handleConfirmPublish = async () => {
    if (!editing || !editing.title.trim()) {
      onNotify('error', 'عنوان قانون الزامی است');
      return;
    }
    await saveRule(editing, changeNote || 'انتشار نسخه جدید قانون');
    onNotify(
      'success',
      `قانون «${editing.title}» با نسخه‌بندی جدید منتشر شد`,
      'سوابق محاسبات نسخه‌های قبلی بدون تغییر حفظ شدند.'
    );
    setConfirmPublishOpen(false);
    setEditing(null);
  };

  const ruleVersions = useMemo(
    () =>
      historyRuleId
        ? snapshot.ruleVersions.filter((rv) => rv.ruleId === historyRuleId)
        : [],
    [historyRuleId, snapshot.ruleVersions]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-brand-primary">
            موتور قوانین و شرایط (Rule Engine · نسخه‌بندی و اجرای آزمایشی Dry Run)
          </h3>
          <p className="text-xs text-status-gray">
            تعریف شروط ترکیبی AND/OR تو در تو، انتخاب رویدادهای محرک، زمان‌بندی انتشار و تست بدون اعطای واقعی پاداش.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewRule}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>ایجاد قانون جدید</span>
        </button>
      </div>

      {/* Rule Editor */}
      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-ui-border pb-2.5">
            <h4 className="text-sm font-bold text-brand-primary">
              ویرایشگر بصری قانون (نسخه فعلی: {toPersianDigits(editing.version)})
            </h4>
            <button type="button" onClick={() => setEditing(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-status-gray mb-1">عنوان قانون *</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="مثلاً اعطای نشان عضو توانمند"
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">موتور مرتبط</label>
              <select
                value={editing.engine}
                onChange={(e) =>
                  setEditing({ ...editing, engine: e.target.value as GamificationEngineType })
                }
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                {Object.entries(ENGINE_META).map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">گروه مخاطبان</label>
              <select
                value={editing.audienceId || ''}
                onChange={(e) => setEditing({ ...editing, audienceId: e.target.value || null })}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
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
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                <option value="active">فعال</option>
                <option value="draft">پیش‌نویس</option>
                <option value="scheduled">زمان‌بندی‌شده</option>
                <option value="inactive">غیرفعال</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">اولویت اجرا (بالاتر = اول)</label>
              <input
                type="number"
                value={editing.priority}
                onChange={(e) => setEditing({ ...editing, priority: Number(e.target.value) })}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Trigger Events Multi-select */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-status-gray">
              رویدادهای محرک قانون (انتخاب چندگانه):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {snapshot.eventDefinitions.map((ev) => {
                const active = editing.triggerEvents.includes(ev.code);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        triggerEvents: active
                          ? editing.triggerEvents.filter((c) => c !== ev.code)
                          : [...editing.triggerEvents, ev.code],
                      })
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] ${
                      active
                        ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                        : 'border-ui-border bg-brand-surface text-brand-text'
                    }`}
                  >
                    {ev.title}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Anti-fraud & Frequency Controls */}
          <div className="flex flex-wrap items-center gap-4 rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isOneTime}
                onChange={(e) => setEditing({ ...editing, isOneTime: e.target.checked })}
              />
              <span>یک‌باره برای هر کاربر</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.requireVerifiedEvent}
                onChange={(e) =>
                  setEditing({ ...editing, requireVerifiedEvent: e.target.checked })
                }
              />
              <span>الزام رویداد تأییدشده (لایه ۳ و ۴ اعتبار)</span>
            </label>
            {!editing.isOneTime && (
              <>
                <label className="inline-flex items-center gap-1">
                  <span>سقف روزانه:</span>
                  <input
                    type="number"
                    min={0}
                    value={editing.dailyCap || 0}
                    onChange={(e) =>
                      setEditing({ ...editing, dailyCap: Number(e.target.value) || null })
                    }
                    className="w-16 rounded-[6px] border border-ui-border bg-brand-surface px-2 py-0.5 text-xs"
                  />
                </label>
                <label className="inline-flex items-center gap-1">
                  <span>فاصله تکرار (دقیقه):</span>
                  <input
                    type="number"
                    min={0}
                    value={editing.cooldownMinutes || 0}
                    onChange={(e) =>
                      setEditing({ ...editing, cooldownMinutes: Number(e.target.value) || null })
                    }
                    className="w-16 rounded-[6px] border border-ui-border bg-brand-surface px-2 py-0.5 text-xs"
                  />
                </label>
              </>
            )}
          </div>

          {/* Visual Rule Builder */}
          <RuleBuilderVisual
            title="اگر شروط زیر برقرار باشند (AND / OR تو در تو):"
            value={editing.conditionTree}
            onChange={(conditionTree) => setEditing({ ...editing, conditionTree })}
          />

          {/* Actions Editor */}
          <RewardActionsEditor
            title="آنگاه پاداش‌های زیر به صورت خودکار اعطا شوند:"
            actions={editing.actions}
            snapshot={snapshot}
            onChange={(actions) => setEditing({ ...editing, actions })}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ui-border">
            <button
              type="button"
              onClick={() => handleDryRun(editing)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-brand-tertiary bg-ui-tertiary-soft px-3.5 text-xs font-bold text-brand-primary"
            >
              <Play className="h-4 w-4 text-brand-tertiary" />
              <span>اجرای آزمایشی (Dry Run بدون اعطای واقعی)</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-10 rounded-[10px] border border-ui-border px-4 text-xs"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => setConfirmPublishOpen(true)}
                className="h-10 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface"
              >
                تأیید نهایی و انتشار نسخه جدید
              </button>
            </div>
          </div>

          {/* Publish Confirmation Box */}
          {confirmPublishOpen && (
            <div className="rounded-[12px] border border-brand-gold bg-ui-gold-soft/50 p-3 space-y-2.5">
              <div className="text-xs font-bold text-brand-primary">
                تأیید انتشار نسخه {toPersianDigits(editing.version + (snapshot.rules.some((r) => r.id === editing.id) ? 1 : 0))} قانون
              </div>
              <input
                type="text"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="یادداشت تغییرات این نسخه (در تاریخچه قوانین ثبت می‌شود)..."
                className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-3 py-1.5 text-xs"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleConfirmPublish}
                  className="h-9 rounded-[8px] bg-status-green px-4 text-xs font-bold text-brand-surface"
                >
                  بله، منتشر شود
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmPublishOpen(false)}
                  className="h-9 rounded-[8px] border border-ui-border bg-brand-surface px-3 text-xs"
                >
                  بازگشت
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dry-Run Simulator Results */}
      {dryRunReport && (
        <div className="rounded-[14px] border-2 border-brand-tertiary/40 bg-brand-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-brand-primary">
                نتیجه اجرای آزمایشی (Dry Run): {dryRunReport.ruleTitle}
              </div>
              <div className="text-[11px] text-status-gray">
                از مجموع {toPersianDigits(dryRunReport.totalUsers)} کاربر،{' '}
                <b className="text-status-green">
                  {toPersianDigits(dryRunReport.wouldTriggerCount)} نفر
                </b>{' '}
                در صورت وقوع رویداد مستحق دریافت پاداش خواهند بود (هیچ داده‌ای تغییر نکرد).
              </div>
            </div>
            <button type="button" onClick={() => setDryRunReport(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1.5">
            {dryRunReport.userResults.map((ur) => (
              <div
                key={ur.userId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-xs"
              >
                <div className="font-bold text-brand-primary">{ur.fullName}</div>
                <div className="text-[11px] text-status-gray">
                  {ur.wouldTrigger
                    ? `✓ مشمول دریافت (${toPersianDigits(ur.plannedActions.length)} اقدام پاداش)`
                    : `✗ ${ur.blockedReason || 'شروط محقق نشده'}`}
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    ur.wouldTrigger
                      ? 'bg-ui-green-soft text-status-green'
                      : 'bg-ui-gray-soft text-status-gray'
                  }`}
                >
                  {ur.wouldTrigger ? 'واجد شرایط' : 'غیرمشمول'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rule Version History Drawer */}
      {historyRuleId && (
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <History className="h-4 w-4 text-brand-tertiary" />
              <span>تاریخچه نسخه‌های قانون</span>
            </div>
            <button type="button" onClick={() => setHistoryRuleId(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          {ruleVersions.map((rv) => (
            <div
              key={rv.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-bold text-brand-primary">
                  نسخه {toPersianDigits(rv.version)}
                </span>{' '}
                — {rv.changeNote}
              </div>
              <div className="text-[10px] text-status-gray">
                {rv.publishedBy} · {new Date(rv.publishedAt).toLocaleString('fa-IR')}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Rules List */}
      <div className="space-y-3">
        {filtered.map((rule) => (
          <div
            key={rule.id}
            className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-brand-primary">{rule.title}</span>
                  <span className="rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] font-bold text-status-gray">
                    v{toPersianDigits(rule.version)}
                  </span>
                  <PublishStatusPill status={rule.status} />
                </div>
                <p className="text-[11px] text-status-gray">{rule.description}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleDryRun(rule)}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-brand-tertiary/40 bg-ui-tertiary-soft px-2.5 text-[11px] font-bold text-brand-primary"
                >
                  <Play className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>Dry Run</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryRuleId(rule.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border px-2 text-[11px] font-bold text-brand-primary"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>نسخه‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(rule);
                    setChangeNote('');
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-ui-primary-soft px-2.5 text-[11px] font-bold text-brand-primary"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>ویرایش</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteRule(rule.id);
                    onNotify('info', `قانون «${rule.title}» حذف شد`);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 font-bold text-brand-primary">
                {ENGINE_META[rule.engine].shortLabel}
              </span>
              {rule.triggerEvents.map((ev) => (
                <span key={ev} className="rounded-full bg-ui-subtle px-2 py-0.5 text-brand-text">
                  رویداد: {ev}
                </span>
              ))}
              <span className="rounded-full bg-ui-gold-soft px-2 py-0.5 font-bold text-brand-gold">
                {toPersianDigits(rule.actions.length)} پاداش متصل
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 7. Rewards Catalog, Events Registry, Audiences & Campaigns
// ============================================================================
export const RewardsAndEventsView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  mode: 'rewards' | 'events' | 'audiences' | 'campaigns';
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, mode, onNotify }) => {
  const [editingReward, setEditingReward] = useState<GamificationRewardDefinition | null>(null);
  const [editingEvent, setEditingEvent] = useState<EventDefinition | null>(null);
  const [testEventUserId, setTestEventUserId] = useState(snapshot.userProfiles[0]?.userId || '');
  const [testEventCode, setTestEventCode] = useState(snapshot.eventDefinitions[0]?.code || 'PersonalIdentityVerified');
  const [editingAudience, setEditingAudience] = useState<AudienceSegment | null>(null);
  const [editingCampaign, setEditingCampaign] = useState<GamificationCampaign | null>(null);

  if (mode === 'rewards') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-brand-primary">کاتالوگ پاداش‌های قابل استفاده مجدد</h3>
          <button
            type="button"
            onClick={() =>
              setEditingReward({
                id: `rw_${Date.now()}`,
                code: `rw_${Date.now().toString().slice(-4)}`,
                title: '',
                description: '',
                rewardType: 'award_points',
                config: { pointTypeId: 'point_progress', amount: 100 },
                isActive: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
          >
            <Plus className="h-4 w-4" />
            <span>تعریف پاداش جدید</span>
          </button>
        </div>

        {editingReward && (
          <div className="rounded-[14px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={editingReward.title}
                onChange={(e) => setEditingReward({ ...editingReward, title: e.target.value })}
                placeholder="عنوان پاداش"
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
              <select
                value={editingReward.rewardType}
                onChange={(e) =>
                  setEditingReward({
                    ...editingReward,
                    rewardType: e.target.value as RewardActionType,
                  })
                }
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                {Object.entries(REWARD_ACTION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={editingReward.description}
                onChange={(e) =>
                  setEditingReward({ ...editingReward, description: e.target.value })
                }
                placeholder="توضیحات پاداش"
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!editingReward.title.trim()) return;
                  await saveRewardDefinition(editingReward);
                  onNotify('success', `پاداش «${editingReward.title}» ذخیره شد`);
                  setEditingReward(null);
                }}
                className="h-9 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
              >
                ذخیره پاداش
              </button>
              <button
                type="button"
                onClick={() => setEditingReward(null)}
                className="h-9 rounded-[9px] border border-ui-border px-4 text-xs"
              >
                انصراف
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {snapshot.rewards.map((rw) => (
            <div key={rw.id} className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <Gift className="h-4 w-4 text-brand-gold" />
                  <div className="text-xs font-bold text-brand-primary">{rw.title}</div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteRewardDefinition(rw.id)}
                  className="text-status-red hover:bg-ui-red-soft p-1 rounded-[6px]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-[10px] font-bold text-brand-tertiary">
                {REWARD_ACTION_LABELS[rw.rewardType]}
              </div>
              <p className="text-[11px] text-status-gray">{rw.description}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'events') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-brand-primary">
            رجیستری توسعه‌پذیر رویدادها ({toPersianDigits(snapshot.eventDefinitions.length)} رویداد)
          </h3>
          <button
            type="button"
            onClick={() =>
              setEditingEvent({
                id: `evt_def_${Date.now()}`,
                code: '',
                title: '',
                description: '',
                engine: 'collaboration',
                defaultTrustTier: 'documented',
                isSystem: false,
                isActive: true,
                payloadSchemaHint: '{ customField }',
                createdAt: new Date().toISOString(),
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
          >
            <Plus className="h-4 w-4" />
            <span>تعریف رویداد جدید</span>
          </button>
        </div>

        {/* Live Test Event Emitter */}
        <div className="rounded-[14px] border border-brand-tertiary/40 bg-ui-tertiary-soft/40 p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
            <Radio className="h-4 w-4 text-brand-tertiary" />
            <span>ارسال آزمایشی رویداد واقعی به موتور گیمیفیکیشن</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <select
              value={testEventUserId}
              onChange={(e) => setTestEventUserId(e.target.value)}
              className="md:col-span-4 rounded-[9px] border border-ui-border bg-brand-surface px-2.5 py-2 text-xs"
            >
              {snapshot.userProfiles.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.fullName}
                </option>
              ))}
            </select>
            <select
              value={testEventCode}
              onChange={(e) => setTestEventCode(e.target.value)}
              className="md:col-span-5 rounded-[9px] border border-ui-border bg-brand-surface px-2.5 py-2 text-xs"
            >
              {snapshot.eventDefinitions.map((ed) => (
                <option key={ed.id} value={ed.code}>
                  {ed.title} ({ed.code})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={async () => {
                const { extra } = await emitGamificationEvent({
                  userId: testEventUserId,
                  eventType: testEventCode,
                  payload: { triggeredFrom: 'admin_console' },
                  idempotencyKey: `admin_test::${testEventCode}::${testEventUserId}::${Date.now()}`,
                });
                const res = extra?.result as { grantsSummary?: string[] } | undefined;
                onNotify(
                  'success',
                  `رویداد ${testEventCode} پردازش شد`,
                  res?.grantsSummary?.length
                    ? `پاداش‌های صادرشده: ${res.grantsSummary.join('، ')}`
                    : 'قانون جدیدی فعال نشد یا قبلاً اعطا شده بود.'
                );
              }}
              className="md:col-span-3 rounded-[9px] bg-brand-primary px-3 py-2 text-xs font-bold text-brand-surface"
            >
              ارسال و اجرای قوانین
            </button>
          </div>
        </div>

        {editingEvent && (
          <div className="rounded-[14px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input
                type="text"
                value={editingEvent.code}
                onChange={(e) => setEditingEvent({ ...editingEvent, code: e.target.value })}
                placeholder="کد انگلیسی (مثلاً WorkshopHosted)"
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={editingEvent.title}
                onChange={(e) => setEditingEvent({ ...editingEvent, title: e.target.value })}
                placeholder="عنوان فارسی رویداد"
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
              <select
                value={editingEvent.engine}
                onChange={(e) =>
                  setEditingEvent({ ...editingEvent, engine: e.target.value as GamificationEngineType })
                }
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                {Object.entries(ENGINE_META).map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                value={editingEvent.defaultTrustTier}
                onChange={(e) =>
                  setEditingEvent({ ...editingEvent, defaultTrustTier: e.target.value as TrustTier })
                }
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              >
                {Object.entries(TRUST_TIER_META).map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!editingEvent.code.trim() || !editingEvent.title.trim()) return;
                  await saveEventDefinition(editingEvent);
                  onNotify('success', `رویداد «${editingEvent.title}» ثبت شد`);
                  setEditingEvent(null);
                }}
                className="h-9 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
              >
                ذخیره رویداد
              </button>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="h-9 rounded-[9px] border border-ui-border px-4 text-xs"
              >
                انصراف
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {snapshot.eventDefinitions.map((ev) => (
            <div key={ev.id} className="rounded-[12px] border border-ui-border bg-brand-surface p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-brand-primary">{ev.title}</span>
                <span className="rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] font-bold text-status-gray">
                  {ENGINE_META[ev.engine].shortLabel}
                </span>
              </div>
              <div className="text-[11px] font-medium text-brand-tertiary" dir="ltr">
                {ev.code}
              </div>
              <div className="text-[10px] text-status-gray">
                لایه اعتبار: {TRUST_TIER_META[ev.defaultTrustTier].label}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'audiences') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-brand-primary">مدیریت مخاطبان و گروه‌های هدف سفارشی</h3>
          <button
            type="button"
            onClick={() =>
              setEditingAudience({
                id: `aud_${Date.now()}`,
                code: `aud_${Date.now().toString().slice(-4)}`,
                title: '',
                description: '',
                isSystem: false,
                conditionTree: createEmptyRuleGroup('AND'),
                isActive: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
          >
            <Plus className="h-4 w-4" />
            <span>ایجاد گروه هدف سفارشی</span>
          </button>
        </div>

        {editingAudience && (
          <div className="rounded-[14px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={editingAudience.title}
                onChange={(e) => setEditingAudience({ ...editingAudience, title: e.target.value })}
                placeholder="عنوان گروه هدف (مثلاً متخصصان سطح ۳ به بالا)"
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={editingAudience.description}
                onChange={(e) =>
                  setEditingAudience({ ...editingAudience, description: e.target.value })
                }
                placeholder="توضیحات گروه"
                className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <RuleBuilderVisual
              title="شروط عضویت در این گروه هدف"
              value={editingAudience.conditionTree}
              onChange={(conditionTree) => setEditingAudience({ ...editingAudience, conditionTree })}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!editingAudience.title.trim()) return;
                  await saveAudience({ ...editingAudience, updatedAt: new Date().toISOString() });
                  onNotify('success', `گروه هدف «${editingAudience.title}» ذخیره شد`);
                  setEditingAudience(null);
                }}
                className="h-9 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
              >
                ذخیره گروه هدف
              </button>
              <button
                type="button"
                onClick={() => setEditingAudience(null)}
                className="h-9 rounded-[9px] border border-ui-border px-4 text-xs"
              >
                انصراف
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {snapshot.audiences.map((aud) => {
            const matchedCount = snapshot.userProfiles.filter((u) =>
              matchesAudience(aud.id, u, snapshot)
            ).length;
            return (
              <div key={aud.id} className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-brand-primary">{aud.title}</div>
                    <div className="text-[11px] text-status-gray">{aud.description}</div>
                  </div>
                  <span className="rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-primary tabular-nums shrink-0">
                    {toPersianDigits(matchedCount)} نفر
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1 pt-2 border-t border-ui-border">
                  <button
                    type="button"
                    onClick={() => setEditingAudience(aud)}
                    className="rounded-[7px] bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary"
                  >
                    ویرایش شروط
                  </button>
                  {!aud.isSystem && (
                    <button
                      type="button"
                      onClick={() => deleteAudience(aud.id)}
                      className="p-1 text-status-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // mode === 'campaigns'
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-brand-primary">مدیریت کمپین‌های مستقل گیمیفیکیشن</h3>
        <button
          type="button"
          onClick={() =>
            setEditingCampaign({
              id: `camp_${Date.now()}`,
              code: `camp_${Date.now().toString().slice(-4)}`,
              title: '',
              description: '',
              engine: 'all',
              themeColor: '#080A4F',
              audienceId: 'aud_all',
              missionIds: [],
              badgeIds: [],
              ruleIds: [],
              bonusMultiplier: 1.5,
              startAt: new Date().toISOString(),
              endAt: new Date(Date.now() + 30 * 86400000).toISOString(),
              goalParticipants: 50,
              goalCompletions: 25,
              status: 'active',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            })
          }
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>ساخت کمپین جدید</span>
        </button>
      </div>

      {editingCampaign && (
        <div className="rounded-[14px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={editingCampaign.title}
              onChange={(e) => setEditingCampaign({ ...editingCampaign, title: e.target.value })}
              placeholder="عنوان کمپین *"
              className="md:col-span-2 rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <select
              value={editingCampaign.status}
              onChange={(e) =>
                setEditingCampaign({
                  ...editingCampaign,
                  status: e.target.value as EntityPublishStatus,
                })
              }
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            >
              <option value="active">فعال</option>
              <option value="scheduled">زمان‌بندی‌شده</option>
              <option value="draft">پیش‌نویس</option>
              <option value="inactive">غیرفعال</option>
            </select>
            <input
              type="date"
              value={editingCampaign.startAt.slice(0, 10)}
              onChange={(e) =>
                setEditingCampaign({
                  ...editingCampaign,
                  startAt: `${e.target.value}T00:00:00.000Z`,
                })
              }
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={editingCampaign.endAt.slice(0, 10)}
              onChange={(e) =>
                setEditingCampaign({
                  ...editingCampaign,
                  endAt: `${e.target.value}T23:59:59.000Z`,
                })
              }
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="number"
              step={0.25}
              min={1}
              value={editingCampaign.bonusMultiplier}
              onChange={(e) =>
                setEditingCampaign({
                  ...editingCampaign,
                  bonusMultiplier: Number(e.target.value) || 1,
                })
              }
              placeholder="ضریب امتیاز (مثلاً ۱.۵)"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
          </div>
          <textarea
            rows={2}
            value={editingCampaign.description}
            onChange={(e) =>
              setEditingCampaign({ ...editingCampaign, description: e.target.value })
            }
            placeholder="توضیحات و هدف کمپین"
            className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
          />
          <div className="space-y-1">
            <div className="text-[11px] font-bold text-status-gray">مأموریت‌های متصل به کمپین:</div>
            <div className="flex flex-wrap gap-1.5">
              {snapshot.missions.map((m) => {
                const active = editingCampaign.missionIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setEditingCampaign({
                        ...editingCampaign,
                        missionIds: active
                          ? editingCampaign.missionIds.filter((x) => x !== m.id)
                          : [...editingCampaign.missionIds, m.id],
                      })
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] ${
                      active
                        ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                        : 'border-ui-border text-brand-text'
                    }`}
                  >
                    {m.displayTitle}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!editingCampaign.title.trim()) return;
                await saveCampaign({ ...editingCampaign, updatedAt: new Date().toISOString() });
                onNotify('success', `کمپین «${editingCampaign.title}» ذخیره و زمان‌بندی شد`);
                setEditingCampaign(null);
              }}
              className="h-9 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
            >
              ذخیره کمپین
            </button>
            <button
              type="button"
              onClick={() => setEditingCampaign(null)}
              className="h-9 rounded-[9px] border border-ui-border px-4 text-xs"
            >
              انصراف
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {snapshot.campaigns.map((c) => (
          <div key={c.id} className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-brand-tertiary" />
                <div className="text-xs font-bold text-brand-primary">{c.title}</div>
              </div>
              <PublishStatusPill status={c.status} />
            </div>
            <p className="text-[11px] text-brand-text">{c.description}</p>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded-full bg-ui-gold-soft px-2 py-0.5 font-bold text-brand-gold">
                ضریب امتیاز: {toPersianDigits(c.bonusMultiplier)}×
              </span>
              <span className="rounded-full bg-ui-subtle px-2 py-0.5 text-status-gray">
                {toPersianDigits(c.missionIds.length)} مأموریت · {toPersianDigits(c.badgeIds.length)} نشان
              </span>
            </div>
            <div className="flex justify-end gap-1 pt-2 border-t border-ui-border">
              <button
                type="button"
                onClick={() => setEditingCampaign(c)}
                className="rounded-[7px] bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary"
              >
                ویرایش
              </button>
              <button
                type="button"
                onClick={() => deleteCampaign(c.id)}
                className="p-1 text-status-red"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 8. Grants Control, Anti-Fraud Alerts & Immutable Audit Log
// ============================================================================
export const GrantsAuditFraudView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const handleExportAudit = () => {
    downloadCsvFile(
      'eshragh-gamification-audit-log.csv',
      ['تاریخ', 'عامل', 'عملیات', 'موجودیت', 'شرح'],
      snapshot.auditLogs.map((a) => [a.createdAt, a.actor, a.action, a.entityType, a.summary])
    );
    onNotify('info', 'خروجی تاریخچه ممیزی (Audit Log) ذخیره شد');
  };

  return (
    <div className="space-y-5">
      {/* Granted Badges with Suspend / Revoke / Restore */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <h3 className="text-sm font-bold text-brand-primary">
          مدیریت نشان‌های اعطاشده (بررسی، تعلیق، لغو و بازگردانی)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-ui-border text-status-gray text-right">
                <th className="py-2 px-2">کاربر</th>
                <th className="py-2 px-2">نشان</th>
                <th className="py-2 px-2">علت اعطا</th>
                <th className="py-2 px-2">وضعیت</th>
                <th className="py-2 px-2">عملیات مدیریتی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {snapshot.userBadges.map((ub) => {
                const u = snapshot.userProfiles.find((x) => x.userId === ub.userId);
                const b = snapshot.badges.find((x) => x.id === ub.badgeId);
                return (
                  <tr key={ub.id} className="hover:bg-ui-subtle/40">
                    <td className="py-2 px-2 font-bold text-brand-primary">
                      {u?.fullName || ub.userId}
                    </td>
                    <td className="py-2 px-2 font-bold">{b?.title || ub.badgeId}</td>
                    <td className="py-2 px-2 text-status-gray max-w-[240px] truncate">{ub.reason}</td>
                    <td className="py-2 px-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ub.status === 'active'
                            ? 'bg-ui-green-soft text-status-green'
                            : ub.status === 'suspended'
                            ? 'bg-ui-yellow-soft text-[#A16207]'
                            : 'bg-ui-red-soft text-status-red'
                        }`}
                      >
                        {ub.status === 'active'
                          ? 'فعال'
                          : ub.status === 'suspended'
                          ? 'معلق'
                          : 'لغوشده'}
                      </span>
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        {ub.status === 'active' ? (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await changeUserBadgeStatus(ub.id, 'suspended', 'تعلیق جهت بررسی مجدد');
                                onNotify('info', 'نشان معلق شد');
                              }}
                              className="rounded-[7px] border border-status-yellow/60 px-2 py-1 text-[10px] font-bold text-[#A16207]"
                            >
                              تعلیق
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await changeUserBadgeStatus(ub.id, 'revoked', 'ابطال تأیید توسط مدیر');
                                onNotify('info', 'نشان لغو شد و سطح کاربر بازمحاسبه گردید');
                              }}
                              className="rounded-[7px] border border-status-red/40 px-2 py-1 text-[10px] font-bold text-status-red"
                            >
                              لغو نشان
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await changeUserBadgeStatus(ub.id, 'active', 'بازگردانی توسط مدیر');
                              onNotify('success', 'نشان مجدداً فعال شد');
                            }}
                            className="inline-flex items-center gap-1 rounded-[7px] bg-ui-green-soft px-2 py-1 text-[10px] font-bold text-status-green"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>بازگردانی</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Anti-Fraud Alerts */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <ShieldAlert className="h-4 w-4 text-status-red" />
          <span>هشدارهای نظام اعتبار و جلوگیری از تقلب ({toPersianDigits(snapshot.fraudAlerts.length)})</span>
        </div>
        {snapshot.fraudAlerts.length === 0 ? (
          <div className="rounded-[10px] bg-ui-green-soft px-3 py-2.5 text-xs font-bold text-status-green">
            ✓ تا این لحظه هیچ فعالیت غیرطبیعی یا نقض اعتبار ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2">
            {snapshot.fraudAlerts.map((f) => (
              <div
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-brand-primary">{f.userFullName}</span> — {f.message}
                </div>
                {f.resolved ? (
                  <span className="text-[10px] font-bold text-status-green">رسیدگی شد</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => resolveFraudAlert(f.id)}
                    className="rounded-[7px] bg-brand-primary px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                  >
                    بستن هشدار
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Immutable Audit Log */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-brand-primary">
            گزارش ممیزی و تاریخچه تغییرات (Audit Log)
          </h3>
          <button
            type="button"
            onClick={handleExportAudit}
            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border px-2.5 text-[11px] font-bold text-brand-primary"
          >
            <Download className="h-3.5 w-3.5" />
            <span>خروجی CSV</span>
          </button>
        </div>
        <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
          {snapshot.auditLogs.slice(0, 50).map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-ui-border bg-ui-subtle/30 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-bold text-brand-primary">{a.actor}:</span> {a.summary}
              </div>
              <span className="text-[10px] text-status-gray">
                {new Date(a.createdAt).toLocaleString('fa-IR')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
