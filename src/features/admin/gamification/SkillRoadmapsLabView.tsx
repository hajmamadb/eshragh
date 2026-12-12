import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Edit3,
  FlaskConical,
  Handshake,
  Layers,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SKILL_LEVEL_LABELS } from '../../../gamification/field-catalog';
import {
  computeSkillRoadmapReport,
  MULTI_ROLE_STAGE_LABELS,
  SKILL_DISPLAY_STATE_LABELS,
  SKILL_ROADMAP_STATUS_LABELS,
  validateSkillRoadmapWeights,
} from '../../../gamification/skill-roadmap-engine';
import {
  GamificationDatabaseSnapshot,
  MultiRoleCollabStage,
  SkillProficiencyLevel,
  SkillRoadmap,
  SkillRoadmapMission,
} from '../../../gamification/types';
import { toPersianDigits } from '../../../lib/normalization';
import {
  advanceMultiRoleCollabClient,
  deleteSkillRoadmap,
  saveSkillRoadmap,
  simulateSkillRoadmapClient,
} from '../../../services/gamification.service';

interface SkillRoadmapsLabViewProps {
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const ROLE_FILTER_ORDER = [
  'همه ۸ نقش',
  'آفرینشگر',
  'تعاملگر',
  'توزیعگر',
  'سفیر',
  'فناور',
  'متفکر رسانه',
  'مرجع پاسخ',
  'پیشران',
];

const COLLAB_STAGES: MultiRoleCollabStage[] = [
  'invited',
  'accepted',
  'in_progress',
  'delivered',
  'evaluated',
  'outcome_confirmed',
];

export const SkillRoadmapsLabView: React.FC<SkillRoadmapsLabViewProps> = ({
  snapshot,
  onNotify,
}) => {
  const roadmaps = snapshot.skillRoadmaps || [];
  const [roleFilter, setRoleFilter] = useState<string>('همه ۸ نقش');
  const [search, setSearch] = useState('');
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string>(roadmaps[0]?.id || '');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [editing, setEditing] = useState<SkillRoadmap | null>(null);

  // Simulator state
  const [simMissionId, setSimMissionId] = useState<string>('');
  const [simAction, setSimAction] = useState<
    'submit' | 'approve' | 'approve_and_verify' | 'reject' | 'needs_revision'
  >('approve');
  const [simLevel, setSimLevel] = useState<SkillProficiencyLevel>(3);
  const [simNote, setSimNote] = useState('');
  const [simOutput, setSimOutput] = useState<{
    mode: 'dry_run' | 'commit';
    beforePct: number;
    afterPct: number;
    beforeState: string;
    afterState: string;
    grantsSummary: string[];
    message: string;
  } | null>(null);

  const filteredRoadmaps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roadmaps.filter((r) => {
      if (roleFilter !== 'همه ۸ نقش' && r.roleTitle !== roleFilter) return false;
      if (
        q &&
        !`${r.skillTitle} ${r.roleTitle} ${r.domainTitle} ${r.specialtyTitle}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [roadmaps, roleFilter, search]);

  const activeRoadmap = useMemo(
    () => roadmaps.find((r) => r.id === selectedRoadmapId) || filteredRoadmaps[0] || null,
    [roadmaps, selectedRoadmapId, filteredRoadmaps]
  );

  const effectiveUserId = useMemo(() => {
    if (selectedUserId && snapshot.userProfiles.some((u) => u.userId === selectedUserId)) {
      return selectedUserId;
    }
    if (activeRoadmap?.assignedUserIds?.[0]) {
      return activeRoadmap.assignedUserIds[0];
    }
    return snapshot.userProfiles[0]?.userId || '';
  }, [selectedUserId, activeRoadmap, snapshot.userProfiles]);

  const activeReport = useMemo(() => {
    if (!activeRoadmap || !effectiveUserId) return null;
    return computeSkillRoadmapReport(snapshot, effectiveUserId, activeRoadmap.id);
  }, [snapshot, effectiveUserId, activeRoadmap]);

  const effectiveSimMissionId =
    simMissionId && activeRoadmap?.missions.some((m) => m.id === simMissionId)
      ? simMissionId
      : activeRoadmap?.missions[0]?.id || '';

  const startNewRoadmap = () => {
    const now = new Date().toISOString();
    const code = `sr_custom_${Date.now().toString().slice(-4)}`;
    setEditing({
      id: code,
      code,
      roleId: 'role-01',
      roleTitle: 'آفرینشگر',
      domainTitle: 'حوزه تخصصی دلخواه',
      specialtyTitle: 'تخصص دلخواه',
      skillTitle: '',
      skillId: `custom-sk-${Date.now().toString().slice(-4)}`,
      isTopicLevelOnly: false,
      isExperimentalTestData: true,
      evaluationCriteriaSummary: 'کیفیت، دقت، ساختار و انطباق با معیارهای تخصصی.',
      verifiedSkillBadgeId: 'badge_skill_verified_single',
      assignedUserIds: [snapshot.userProfiles[0]?.userId || 'usr-role-1-creator'],
      status: 'active',
      createdAt: now,
      updatedAt: now,
      missions: [
        {
          id: `${code}_m1`,
          stageNumber: 1,
          code: `${code}_s1`,
          title: 'مرحله ۱ · ارائه شواهد اولیه',
          description: 'ارائه نمونه‌کار یا مستند تجربه مرتبط',
          stageEndLabel: 'شواهد اولیه ارائه شده',
          weight: 25,
          prerequisiteMissionIds: [],
          requiredDocumentHint: 'نمونه‌کار یا لینک مستند',
          evaluationCriteria: 'ارتباط شواهد با مهارت',
          verificationMethod: 'evaluator_review',
          assignedEvaluator: 'ارزیاب تخصصی اشراق',
          badgeId: 'badge_skill_portfolio_submitted',
          conditionTree: null,
          isActive: true,
        },
        {
          id: `${code}_m2`,
          stageNumber: 2,
          code: `${code}_s2`,
          title: 'مرحله ۲ · انجام مأموریت عملی',
          description: 'انجام یک پروژه کوچک عملی و ثبت خروجی',
          stageEndLabel: 'فعالیت عملی انجام شده',
          weight: 35,
          prerequisiteMissionIds: [`${code}_m1`],
          requiredDocumentHint: 'خروجی عملی پروژه',
          evaluationCriteria: 'کیفیت اجرای عملی',
          verificationMethod: 'evaluator_review',
          assignedEvaluator: 'ارزیاب تخصصی اشراق',
          badgeId: 'badge_skill_practical_done',
          conditionTree: null,
          isActive: true,
        },
        {
          id: `${code}_m3`,
          stageNumber: 3,
          code: `${code}_s3`,
          title: 'مرحله ۳ · ارزیابی و تأیید توانمندی',
          description: 'بررسی خروجی نهایی توسط ارزیاب متخصص',
          stageEndLabel: 'ارزیابی انجام شده',
          weight: 40,
          prerequisiteMissionIds: [`${code}_m2`],
          requiredDocumentHint: 'گزارش نهایی جهت ارزیابی',
          evaluationCriteria: 'استاندارد تخصصی و کیفیت خروجی',
          verificationMethod: 'evaluator_review',
          assignedEvaluator: 'ارزیاب تخصصی اشراق',
          badgeId: 'badge_skill_evaluated',
          conditionTree: null,
          isActive: true,
        },
      ],
    });
  };

  const handleSaveRoadmap = async () => {
    if (!editing || !editing.skillTitle.trim()) {
      onNotify('error', 'نام مهارت یا موضوع الزامی است');
      return;
    }
    const check = validateSkillRoadmapWeights(editing);
    if (!check.valid) {
      onNotify('error', check.error || 'مجموع وزن مأموریت‌ها باید ۱۰۰ درصد باشد');
      return;
    }
    const res = await saveSkillRoadmap({ ...editing, updatedAt: new Date().toISOString() });
    if (!res.ok) {
      onNotify('error', res.error || 'خطا در ذخیره مسیر مهارتی');
      return;
    }
    onNotify('success', `مسیر مهارتی «${editing.skillTitle}» با مجموع وزن ۱۰۰٪ ذخیره شد`);
    setSelectedRoadmapId(editing.id);
    setEditing(null);
  };

  const handleSimulate = async (mode: 'dry_run' | 'commit') => {
    if (!activeRoadmap || !effectiveUserId || !effectiveSimMissionId) return;
    const res = await simulateSkillRoadmapClient({
      mode,
      action: simAction,
      userId: effectiveUserId,
      roadmapId: activeRoadmap.id,
      missionId: effectiveSimMissionId,
      note: simNote,
      evaluatedSkillLevel: simLevel,
    });
    setSimOutput({
      mode,
      beforePct: res.before?.progressPercent ?? 0,
      afterPct: res.after?.progressPercent ?? 0,
      beforeState: res.before
        ? SKILL_DISPLAY_STATE_LABELS[res.before.skillDisplayState].label
        : '—',
      afterState: res.after ? SKILL_DISPLAY_STATE_LABELS[res.after.skillDisplayState].label : '—',
      grantsSummary: res.grantsSummary,
      message: res.message,
    });
    onNotify(mode === 'dry_run' ? 'info' : 'success', res.message);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="h-5 w-5 text-brand-tertiary" />
              <h3 className="text-sm font-bold text-brand-primary">
                آزمایشگاه مسیرهای مهارتی ({toPersianDigits(roadmaps.length)} مسیر آزمایشی از ۸ نقش · بدون دستکاری درختواره اصلی)
              </h3>
            </div>
            <p className="text-xs text-status-gray mt-0.5">
              موتور عمومی و قابل تنظیم: مدیر می‌تواند برای هر مهارتی در درختواره بدون کدنویسی نقشه ۳مرحله‌ای، وزن (مجموع ۱۰۰٪)، ارزیاب، نشان و شبیه‌سازی Dry Run اجرا کند.
            </p>
          </div>
          <button
            type="button"
            onClick={startNewRoadmap}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface"
          >
            <Plus className="h-4 w-4" />
            <span>ساخت مسیر مهارتی جدید (بدون کد)</span>
          </button>
        </div>

        {/* Role Filter + Search */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جست‌وجوی مهارت، تخصص یا حوزه..."
            className="w-full sm:w-64 rounded-[9px] border border-ui-border px-3 py-1.5 text-xs"
          />
          <div className="flex flex-wrap gap-1">
            {ROLE_FILTER_ORDER.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  roleFilter === r
                    ? 'border-brand-primary bg-brand-primary text-brand-surface'
                    : 'border-ui-border bg-ui-subtle/40 text-brand-text hover:bg-ui-primary-soft'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Zero-Code Generic Skill Roadmap Editor */}
      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/40 bg-brand-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-ui-border pb-2.5">
            <h4 className="text-sm font-bold text-brand-primary">
              ویرایشگر عمومی مسیر مهارتی (وزن‌ها، شروط، ارزیاب و نشان‌ها)
            </h4>
            <button type="button" onClick={() => setEditing(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={editing.roleTitle}
              onChange={(e) => setEditing({ ...editing, roleTitle: e.target.value })}
              placeholder="نقش تخصصی"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editing.domainTitle}
              onChange={(e) => setEditing({ ...editing, domainTitle: e.target.value })}
              placeholder="حوزه تخصصی"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editing.specialtyTitle}
              onChange={(e) => setEditing({ ...editing, specialtyTitle: e.target.value })}
              placeholder="تخصص"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editing.skillTitle}
              onChange={(e) => setEditing({ ...editing, skillTitle: e.target.value })}
              placeholder="عنوان مهارت / موضوع *"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs font-bold"
            />
          </div>

          {/* Weight Sum Live Validator */}
          {(() => {
            const wCheck = validateSkillRoadmapWeights(editing);
            return (
              <div
                className={`flex items-center justify-between rounded-[10px] px-3 py-2 text-xs font-bold ${
                  wCheck.valid
                    ? 'bg-ui-green-soft text-status-green'
                    : 'bg-ui-red-soft text-status-red'
                }`}
              >
                <span>
                  مجموع وزن مأموریت‌های فعال: {toPersianDigits(wCheck.totalWeight)}٪{' '}
                  {wCheck.valid ? '✓ معتبر (دقیقاً ۱۰۰٪)' : `✗ ${wCheck.error}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextNum = editing.missions.length + 1;
                    const newM: SkillRoadmapMission = {
                      id: `${editing.code}_m${Date.now().toString().slice(-3)}`,
                      stageNumber: nextNum,
                      code: `${editing.code}_s${nextNum}`,
                      title: `مرحله ${toPersianDigits(nextNum)} · مأموریت جدید`,
                      description: 'شرح مأموریت جدید',
                      stageEndLabel: 'تکمیل مرحله',
                      weight: 0,
                      prerequisiteMissionIds: editing.missions[editing.missions.length - 1]
                        ? [editing.missions[editing.missions.length - 1].id]
                        : [],
                      requiredDocumentHint: 'مستندات مرتبط',
                      evaluationCriteria: 'کیفیت اجرا',
                      verificationMethod: 'evaluator_review',
                      assignedEvaluator: 'ارزیاب تخصصی اشراق',
                      badgeId: null,
                      conditionTree: null,
                      isActive: true,
                    };
                    setEditing({ ...editing, missions: [...editing.missions, newM] });
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-brand-primary px-2.5 text-[11px] text-brand-surface"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>افزودن مأموریت</span>
                </button>
              </div>
            );
          })()}

          {/* Editable Missions */}
          <div className="space-y-2.5">
            {editing.missions.map((m, idx) => (
              <div
                key={m.id}
                className="rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3 space-y-2"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={m.title}
                    onChange={(e) => {
                      const list = [...editing.missions];
                      list[idx] = { ...m, title: e.target.value };
                      setEditing({ ...editing, missions: list });
                    }}
                    className="md:col-span-4 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs font-bold"
                  />
                  <div className="md:col-span-2 flex items-center gap-1">
                    <span className="text-[11px] text-status-gray">وزن٪:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={m.weight}
                      onChange={(e) => {
                        const list = [...editing.missions];
                        list[idx] = { ...m, weight: Number(e.target.value) };
                        setEditing({ ...editing, missions: list });
                      }}
                      className="w-16 rounded-[8px] border border-ui-border bg-brand-surface px-2 py-1.5 text-xs font-bold tabular-nums"
                    />
                  </div>
                  <input
                    type="text"
                    value={m.assignedEvaluator}
                    onChange={(e) => {
                      const list = [...editing.missions];
                      list[idx] = { ...m, assignedEvaluator: e.target.value };
                      setEditing({ ...editing, missions: list });
                    }}
                    placeholder="ارزیاب مسئول"
                    className="md:col-span-3 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={m.badgeId || ''}
                    onChange={(e) => {
                      const list = [...editing.missions];
                      list[idx] = { ...m, badgeId: e.target.value || null };
                      setEditing({ ...editing, missions: list });
                    }}
                    className="md:col-span-2 rounded-[8px] border border-ui-border bg-brand-surface px-2 py-1.5 text-[11px]"
                  >
                    <option value="">بدون نشان مرحله</option>
                    {snapshot.badges.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                  <div className="md:col-span-1 flex items-center justify-end gap-1">
                    <input
                      type="checkbox"
                      checked={m.isActive}
                      title="فعال / غیرفعال"
                      onChange={(e) => {
                        const list = [...editing.missions];
                        list[idx] = { ...m, isActive: e.target.checked };
                        setEditing({ ...editing, missions: list });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          missions: editing.missions.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-status-red p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={m.description}
                  onChange={(e) => {
                    const list = [...editing.missions];
                    list[idx] = { ...m, description: e.target.value };
                    setEditing({ ...editing, missions: list });
                  }}
                  className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveRoadmap}
              className="h-10 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface"
            >
              ذخیره مسیر مهارتی در دیتابیس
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
      )}

      {/* Main Split Workspace: Left 16-Skill Catalog + Right Interactive Roadmap Inspector & Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* 16 Experimental Roadmaps List */}
        <div className="xl:col-span-5 space-y-2 max-h-[780px] overflow-y-auto pe-1">
          {filteredRoadmaps.map((rm, idx) => {
            const isSelected = activeRoadmap?.id === rm.id;
            const repUserId = rm.assignedUserIds[0] || snapshot.userProfiles[0]?.userId;
            const repReport = repUserId
              ? computeSkillRoadmapReport(snapshot, repUserId, rm.id)
              : null;
            const stateMeta = repReport
              ? SKILL_DISPLAY_STATE_LABELS[repReport.skillDisplayState]
              : SKILL_DISPLAY_STATE_LABELS.self_declared;

            return (
              <button
                key={rm.id}
                type="button"
                onClick={() => {
                  setSelectedRoadmapId(rm.id);
                  setSelectedUserId(rm.assignedUserIds[0] || '');
                  setSimMissionId(rm.missions[0]?.id || '');
                  setSimOutput(null);
                }}
                className={`w-full text-start rounded-[14px] border p-3.5 transition-colors space-y-1.5 ${
                  isSelected
                    ? 'border-brand-primary bg-ui-primary-soft/60 shadow-xs'
                    : 'border-ui-border bg-brand-surface hover:bg-ui-subtle/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-primary text-[10px] font-bold text-brand-surface">
                        {toPersianDigits(idx + 1)}
                      </span>
                      <span className="text-xs font-bold text-brand-primary truncate">
                        {rm.skillTitle}
                      </span>
                    </div>
                    <div className="text-[10px] text-status-gray truncate mt-0.5">
                      {rm.roleTitle} ← {rm.domainTitle} ← {rm.specialtyTitle}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${stateMeta.badgeCls}`}>
                    {stateMeta.label}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1.5">
                    {rm.isTopicLevelOnly && (
                      <span className="rounded-[6px] bg-ui-yellow-soft px-1.5 py-0.5 font-bold text-[#A16207]">
                        موضوع آزمایشی (سطح تخصص)
                      </span>
                    )}
                    <span className="text-status-gray">
                      {toPersianDigits(rm.missions.length)} مأموریت
                    </span>
                  </div>
                  <span className="font-bold text-brand-primary tabular-nums">
                    پیشرفت نمونه: {toPersianDigits(repReport?.progressPercent || 0)}٪
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Roadmap Detail, Live Report & Dry-Run Simulator */}
        <div className="xl:col-span-7 space-y-4">
          {activeRoadmap && activeReport && (
            <>
              <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-brand-tertiary" />
                      <h4 className="text-sm font-bold text-brand-primary">
                        نقشه پیشرفت: {activeRoadmap.skillTitle}
                      </h4>
                    </div>
                    <div className="text-[11px] text-status-gray mt-0.5">
                      مسیر درختواره: {activeRoadmap.roleTitle} ← {activeRoadmap.domainTitle} ←{' '}
                      {activeRoadmap.specialtyTitle}
                      {!activeRoadmap.isTopicLevelOnly && ` ← ${activeRoadmap.skillTitle}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditing(activeRoadmap)}
                      className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-ui-primary-soft px-2.5 text-[11px] font-bold text-brand-primary"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>ویرایش وزن‌ها و شروط</span>
                    </button>
                    {!activeRoadmap.id.startsWith('sr_0') && !activeRoadmap.id.startsWith('sr_1') && (
                      <button
                        type="button"
                        onClick={() => deleteSkillRoadmap(activeRoadmap.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {activeRoadmap.specialGuardrailNote && (
                  <div className="rounded-[10px] border border-brand-gold bg-ui-gold-soft/50 px-3 py-2 text-[11px] font-bold text-brand-primary flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-brand-gold shrink-0 mt-0.5" />
                    <span>{activeRoadmap.specialGuardrailNote}</span>
                  </div>
                )}

                <div className="text-[11px] text-brand-text bg-ui-subtle/40 rounded-[9px] px-3 py-2">
                  <b>معیار ارزیابی تخصصی:</b> {activeRoadmap.evaluationCriteriaSummary}
                </div>

                {/* User Selector + Live Report KPI Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-border pt-3">
                  <span className="text-xs font-bold text-brand-primary">
                    گزارش عملکرد کاربر روی این مسیر:
                  </span>
                  <select
                    value={effectiveUserId}
                    onChange={(e) => {
                      setSelectedUserId(e.target.value);
                      setSimOutput(null);
                    }}
                    className="rounded-[8px] border border-ui-border px-2.5 py-1.5 text-xs font-bold text-brand-primary"
                  >
                    {snapshot.userProfiles.map((u) => (
                      <option key={u.userId} value={u.userId}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2">
                    <div className="text-lg font-bold text-brand-primary tabular-nums">
                      {toPersianDigits(activeReport.progressPercent)}٪
                    </div>
                    <div className="text-[10px] text-status-gray">درصد پیشرفت تأییدشده</div>
                  </div>
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2">
                    <div className="text-lg font-bold text-status-green tabular-nums">
                      {toPersianDigits(activeReport.approvedMissions)} /{' '}
                      {toPersianDigits(activeReport.totalMissions)}
                    </div>
                    <div className="text-[10px] text-status-gray">مأموریت تکمیل‌شده</div>
                  </div>
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2">
                    <div className="text-lg font-bold text-[#A16207] tabular-nums">
                      {toPersianDigits(activeReport.pendingReviewMissions)}
                    </div>
                    <div className="text-[10px] text-status-gray">در انتظار بررسی</div>
                  </div>
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2 flex flex-col justify-center items-center">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        SKILL_DISPLAY_STATE_LABELS[activeReport.skillDisplayState].badgeCls
                      }`}
                    >
                      {SKILL_DISPLAY_STATE_LABELS[activeReport.skillDisplayState].label}
                    </span>
                    <div className="text-[9px] text-status-gray mt-1">
                      خوداظهاری:{' '}
                      {activeReport.declaredSkillLevel
                        ? SKILL_LEVEL_LABELS[activeReport.declaredSkillLevel]
                        : '—'}{' '}
                      | ارزیابی:{' '}
                      {activeReport.evaluatedSkillLevel
                        ? SKILL_LEVEL_LABELS[activeReport.evaluatedSkillLevel]
                        : '—'}
                    </div>
                  </div>
                </div>

                {/* Issued Badges for THIS Skill */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-status-gray">نشان‌های صادرشده این مهارت:</span>
                  {activeReport.issuedBadges.length === 0 ? (
                    <span className="text-status-gray">هنوز نشانی برای این مهارت صادر نشده است.</span>
                  ) : (
                    activeReport.issuedBadges.map((bTitle) => (
                      <span
                        key={bTitle}
                        className="inline-flex items-center gap-1 rounded-full bg-ui-green-soft px-2.5 py-0.5 text-[10px] font-bold text-status-green"
                      >
                        <Award className="h-3 w-3" />
                        {bTitle}
                      </span>
                    ))
                  )}
                </div>

                {/* 3-Stage Missions Breakdown with Incomplete Reasons */}
                <div className="space-y-2">
                  {activeRoadmap.missions.map((m) => {
                    const detail = activeReport.missionDetails.find((d) => d.missionId === m.id);
                    const st = detail?.status || 'not_started';
                    const stMeta = SKILL_ROADMAP_STATUS_LABELS[st];
                    return (
                      <div
                        key={m.id}
                        className="rounded-[12px] border border-ui-border bg-ui-subtle/30 p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-brand-primary">
                            {m.title}{' '}
                            <span className="text-[10px] text-brand-tertiary">
                              (وزن: {toPersianDigits(m.weight)}٪)
                            </span>
                          </div>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeCls}`}>
                            {stMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-brand-text">{m.description}</p>
                        <div className="text-[10px] text-status-gray">
                          ارزیاب مسئول: <b>{m.assignedEvaluator}</b> · وضعیت پایان مرحله: {m.stageEndLabel}
                        </div>
                        {detail?.incompleteReason && (
                          <div className="rounded-[8px] bg-brand-surface px-2.5 py-1 text-[10px] text-[#A16207] font-medium">
                            علت تکمیل نشدن: {detail.incompleteReason}
                          </div>
                        )}
                        {detail?.evaluatorNote && st === 'approved' && (
                          <div className="rounded-[8px] bg-ui-green-soft/60 px-2.5 py-1 text-[10px] text-status-green font-medium">
                            نظر ارزیاب: {detail.evaluatorNote}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Dry-Run & Live Execution Simulator Box */}
              <div className="rounded-[16px] border-2 border-brand-tertiary/40 bg-brand-surface p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-brand-primary">
                  <Play className="h-4 w-4 text-brand-tertiary" />
                  <span>شبیه‌سازی (Dry Run) یا اجرای واقعی ارزیابی روی این مسیر</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <select
                    value={effectiveSimMissionId}
                    onChange={(e) => setSimMissionId(e.target.value)}
                    className="rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
                  >
                    {activeRoadmap.missions.map((m) => (
                      <option key={m.id} value={m.id}>
                        مرحله {toPersianDigits(m.stageNumber)}: وزن {toPersianDigits(m.weight)}٪
                      </option>
                    ))}
                  </select>
                  <select
                    value={simAction}
                    onChange={(e) =>
                      setSimAction(
                        e.target.value as
                          | 'submit'
                          | 'approve'
                          | 'approve_and_verify'
                          | 'reject'
                          | 'needs_revision'
                      )
                    }
                    className="rounded-[9px] border border-ui-border px-2.5 py-2 text-xs font-bold text-brand-primary"
                  >
                    <option value="submit">ارسال مأموریت برای بررسی (پیشرفت تغییر نکند)</option>
                    <option value="approve">تأیید مأموریت (بدون صدور نشان احرازشده)</option>
                    <option value="approve_and_verify">تأیید مرحله ۳ + احراز رسمی مهارت</option>
                    <option value="needs_revision">ارجاع نیازمند اصلاح</option>
                    <option value="reject">رد مأموریت (قابل اصلاح و ارسال مجدد)</option>
                  </select>
                  <select
                    value={simLevel}
                    onChange={(e) => setSimLevel(Number(e.target.value) as SkillProficiencyLevel)}
                    className="rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
                  >
                    {([1, 2, 3, 4] as SkillProficiencyLevel[]).map((l) => (
                      <option key={l} value={l}>
                        سطح ارزیابی‌شده: {SKILL_LEVEL_LABELS[l]}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={simNote}
                  onChange={(e) => setSimNote(e.target.value)}
                  placeholder="یادداشت ارزیاب یا توضیح مستندات ارسالی..."
                  className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSimulate('dry_run')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-brand-tertiary bg-ui-tertiary-soft px-3.5 text-xs font-bold text-brand-primary"
                  >
                    <Play className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>اجرای Dry Run (بدون تغییر داده کاربر)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSimulate('commit')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>ثبت واقعی نتیجه</span>
                  </button>
                </div>

                {simOutput && (
                  <div className="rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3 space-y-1.5 text-xs">
                    <div className="font-bold text-brand-primary">
                      نتیجه {simOutput.mode === 'dry_run' ? 'Dry Run (بدون تغییر دیتابیس)' : 'ثبت واقعی'}:{' '}
                      {simOutput.message}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px]">
                      <span>
                        پیشرفت: <b>{toPersianDigits(simOutput.beforePct)}٪</b> ←{' '}
                        <b className="text-status-green">{toPersianDigits(simOutput.afterPct)}٪</b>
                      </span>
                      <span>
                        وضعیت مهارت: <b>{simOutput.beforeState}</b> ←{' '}
                        <b className="text-brand-primary">{simOutput.afterState}</b>
                      </span>
                    </div>
                    {simOutput.grantsSummary.length > 0 && (
                      <div className="text-[11px] text-status-green font-bold">
                        پاداش‌ها / خروجی: {simOutput.grantsSummary.join(' | ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Multi-Role Collaborative Mission Panel (Section 7 — 4 Roles, 6 Independent Stages) */}
      <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <Handshake className="h-4 w-4 text-brand-gold" />
          <span>مأموریت‌های همکاری چندنقشی (پیوند مهارت و همکاری با مراحل ۶گانه مستقل)</span>
        </div>

        {(snapshot.multiRoleCollaborations || []).map((collab) => (
          <div key={collab.id} className="rounded-[12px] border border-ui-border bg-ui-subtle/30 p-3.5 space-y-3">
            <div>
              <div className="text-xs font-bold text-brand-primary">{collab.title}</div>
              <p className="text-[11px] text-status-gray">{collab.description}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {collab.participants.map((p) => {
                const stMeta = MULTI_ROLE_STAGE_LABELS[p.stage];
                return (
                  <div
                    key={p.userId}
                    className="rounded-[10px] border border-ui-border bg-brand-surface p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-brand-primary">{p.fullName}</div>
                        <div className="text-[10px] text-brand-tertiary font-bold">
                          نقش: {p.roleTitle} · مهارت: {p.skillTitle} · سهم: {toPersianDigits(p.sharePercent)}٪
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeCls}`}>
                        {stMeta.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-brand-text">{p.assignedMissionTitle}</div>
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      {COLLAB_STAGES.map((stKey) => (
                        <button
                          key={stKey}
                          type="button"
                          onClick={async () => {
                            await advanceMultiRoleCollabClient({
                              collabId: collab.id,
                              userId: p.userId,
                              nextStage: stKey,
                            });
                            onNotify(
                              'success',
                              `مرحله «${p.fullName}» به «${MULTI_ROLE_STAGE_LABELS[stKey].label}» به‌روزرسانی شد`
                            );
                          }}
                          className={`rounded-[6px] border px-2 py-0.5 text-[10px] font-bold ${
                            p.stage === stKey
                              ? 'border-brand-primary bg-brand-primary text-brand-surface'
                              : 'border-ui-border bg-ui-subtle/40 text-status-gray hover:text-brand-primary'
                          }`}
                        >
                          {toPersianDigits(MULTI_ROLE_STAGE_LABELS[stKey].order)}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
