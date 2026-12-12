import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FlaskConical,
  GitBranch,
  History,
  Play,
  Plus,
  Route,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  COLLAB_STAGE_LABELS,
  computeUserPointBalances,
  ORG_MEMBERSHIP_STATUS_LABELS,
  SERVICE_PATH_LIFECYCLE_LABELS,
  SKILL_LEVEL_LABELS,
  SKILL_STATUS_LABELS,
  TRUST_TIER_META,
} from '../../../gamification/field-catalog';
import { createEmptyRuleGroup } from '../../../gamification/rule-engine';
import {
  AdminSimulationResult,
  EntityPublishStatus,
  GamificationDatabaseSnapshot,
  OrgMembershipVerificationStatus,
  ProgressionChapter,
  ProgressionPath,
  ProgressionPathKind,
  ServicePath,
  ServicePathLifecycleState,
  SkillProficiencyLevel,
  SkillVerificationMethod,
  TrustTier,
} from '../../../gamification/types';
import { toPersianDigits } from '../../../lib/normalization';
import {
  approveOrgMembership,
  approveOrVerifySkill,
  approvePendingMission,
  changeUserBadgeStatus,
  decideOfficialServiceStatus,
  deleteProgressionPath,
  deleteServicePath,
  runAdminSimulation,
  saveProgressionPath,
  saveServicePath,
} from '../../../services/gamification.service';
import { PublishStatusPill } from './GamificationAdminSubViews';
import { RuleBuilderVisual } from './RuleBuilderVisual';

// ============================================================================
// 1. Progression Paths & Chapters Management (General, Parallel, Branching)
// ============================================================================
export const ProgressionPathsAdminView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const [editing, setEditing] = useState<ProgressionPath | null>(null);

  const startNewPath = () => {
    const now = new Date().toISOString();
    setEditing({
      id: `path_${Date.now()}`,
      code: `path_${Date.now().toString().slice(-4)}`,
      title: '',
      description: '',
      kind: 'parallel',
      audienceId: 'aud_all',
      chapters: [
        {
          id: `ch_${Date.now()}_1`,
          order: 1,
          code: 'ch_1',
          title: 'فصل اول',
          description: '',
          prerequisiteChapterIds: [],
          missionIds: [],
          completionBadgeId: null,
          fastTrackConditionTree: null,
          branchConditionTree: null,
        },
      ],
      completionBadgeId: null,
      allowFastTrack: true,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
  };

  const reorderChapters = (from: number, to: number) => {
    if (!editing || to < 0 || to >= editing.chapters.length) return;
    const list = [...editing.chapters];
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    setEditing({
      ...editing,
      chapters: list.map((c, idx) => ({ ...c, order: idx + 1 })),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-brand-primary">
            مدیریت مسیرهای پیشرفت و فصل‌ها (عمومی ۷فصلی، موازی و شاخه‌ای)
          </h3>
          <p className="text-xs text-status-gray">
            تعریف مسیرهای مستقل با قابلیت عبور سریع اعضای باتجربه (Fast-Track) و شاخه‌بندی بر اساس شروط.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewPath}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>ایجاد مسیر پیشرفت جدید</span>
        </button>
      </div>

      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-ui-border pb-2.5">
            <h4 className="text-sm font-bold text-brand-primary">ویرایشگر مسیر پیشرفت و فصل‌ها</h4>
            <button type="button" onClick={() => setEditing(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="عنوان مسیر *"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <select
              value={editing.kind}
              onChange={(e) => setEditing({ ...editing, kind: e.target.value as ProgressionPathKind })}
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            >
              <option value="general">مسیر عمومی</option>
              <option value="parallel">مسیر موازی</option>
              <option value="branching">مسیر شاخه‌ای (شرطی)</option>
              <option value="specialized">مسیر تخصصی گروه خاص</option>
            </select>
            <select
              value={editing.audienceId || ''}
              onChange={(e) => setEditing({ ...editing, audienceId: e.target.value || null })}
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            >
              <option value="">همه اعضا</option>
              {snapshot.audiences.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={editing.allowFastTrack}
                onChange={(e) => setEditing({ ...editing, allowFastTrack: e.target.checked })}
              />
              <span>امکان عبور سریع اعضای باتجربه (Fast-Track)</span>
            </label>
            <select
              value={editing.status}
              onChange={(e) =>
                setEditing({ ...editing, status: e.target.value as EntityPublishStatus })
              }
              className="rounded-[8px] border border-ui-border px-2.5 py-1 text-xs"
            >
              <option value="active">فعال</option>
              <option value="draft">پیش‌نویس</option>
              <option value="inactive">غیرفعال</option>
            </select>
          </div>

          {/* Chapters Builder */}
          <div className="space-y-2.5 rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-brand-primary">
                فصل‌های مسیر ({toPersianDigits(editing.chapters.length)} فصل)
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextCh: ProgressionChapter = {
                    id: `ch_${Date.now()}_${editing.chapters.length + 1}`,
                    order: editing.chapters.length + 1,
                    code: `ch_${editing.chapters.length + 1}`,
                    title: `فصل ${toPersianDigits(editing.chapters.length + 1)}`,
                    description: '',
                    prerequisiteChapterIds: [],
                    missionIds: [],
                    completionBadgeId: null,
                    fastTrackConditionTree: null,
                    branchConditionTree: null,
                  };
                  setEditing({ ...editing, chapters: [...editing.chapters, nextCh] });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[11px] font-bold text-brand-surface"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>افزودن فصل</span>
              </button>
            </div>

            {editing.chapters.map((ch, idx) => (
              <div
                key={ch.id}
                className="rounded-[10px] border border-ui-border bg-brand-surface p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={ch.title}
                    onChange={(e) => {
                      const next = [...editing.chapters];
                      next[idx] = { ...ch, title: e.target.value };
                      setEditing({ ...editing, chapters: next });
                    }}
                    className="flex-1 rounded-[8px] border border-ui-border px-2.5 py-1.5 text-xs font-bold"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => reorderChapters(idx, idx - 1)}
                      disabled={idx === 0}
                      className="p-1 text-status-gray disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => reorderChapters(idx, idx + 1)}
                      disabled={idx === editing.chapters.length - 1}
                      className="p-1 text-status-gray disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          chapters: editing.chapters
                            .filter((_, i) => i !== idx)
                            .map((c, i) => ({ ...c, order: i + 1 })),
                        })
                      }
                      className="p-1 text-status-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-bold text-status-gray">مأموریت‌های این فصل:</div>
                  <div className="flex flex-wrap gap-1">
                    {snapshot.missions.map((ms) => {
                      const selected = ch.missionIds.includes(ms.id);
                      return (
                        <button
                          key={ms.id}
                          type="button"
                          onClick={() => {
                            const next = [...editing.chapters];
                            next[idx] = {
                              ...ch,
                              missionIds: selected
                                ? ch.missionIds.filter((x) => x !== ms.id)
                                : [...ch.missionIds, ms.id],
                            };
                            setEditing({ ...editing, chapters: next });
                          }}
                          className={`rounded-full border px-2 py-0.5 text-[10px] ${
                            selected
                              ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                              : 'border-ui-border text-brand-text'
                          }`}
                        >
                          {ms.displayTitle}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!editing.title.trim()) {
                  onNotify('error', 'عنوان مسیر پیشرفت الزامی است');
                  return;
                }
                await saveProgressionPath({ ...editing, updatedAt: new Date().toISOString() });
                onNotify('success', `مسیر «${editing.title}» ذخیره و پیشرفت اعضا بازمحاسبه شد`);
                setEditing(null);
              }}
              className="h-10 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface"
            >
              ذخیره مسیر پیشرفت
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

      {/* Existing Paths List */}
      <div className="space-y-3">
        {(snapshot.progressionPaths || []).map((p) => (
          <div
            key={p.id}
            className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-brand-tertiary" />
                  <span className="text-xs font-bold text-brand-primary">{p.title}</span>
                  <PublishStatusPill status={p.status} />
                  {p.allowFastTrack && (
                    <span className="rounded-full bg-ui-tertiary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                      Fast-Track فعال
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-status-gray mt-0.5">{p.description}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-ui-primary-soft px-2.5 text-[11px] font-bold text-brand-primary"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>ویرایش</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteProgressionPath(p.id);
                    onNotify('info', `مسیر «${p.title}» حذف شد`);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
              {p.chapters.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 space-y-1"
                >
                  <div className="text-[11px] font-bold text-brand-primary">{ch.title}</div>
                  <div className="text-[10px] text-status-gray">
                    {toPersianDigits(ch.missionIds.length)} مأموریت
                    {ch.fastTrackConditionTree ? ' · عبور سریع فعال' : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 2. Dedicated Service Paths Management (8 Strictly Separated Lifecycle States)
// ============================================================================
export const ServicePathsAdminView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const [editing, setEditing] = useState<ServicePath | null>(null);
  const [docsText, setDocsText] = useState('');
  const [stagesText, setStagesText] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const openEditor = (sp?: ServicePath) => {
    const now = new Date().toISOString();
    const target: ServicePath = sp || {
      id: `sp_${Date.now()}`,
      code: `service_${Date.now().toString().slice(-4)}`,
      title: '',
      description: '',
      serviceCategory: 'بیمه مرکز خدمات',
      audienceId: 'aud_howzeh_insurance',
      startAt: now,
      endAt: new Date(Date.now() + 90 * 86400000).toISOString(),
      missionIds: [],
      missionWeights: {},
      entryConditionTree: createEmptyRuleGroup('AND'),
      completionConditionTree: createEmptyRuleGroup('AND'),
      requiredDocuments: [],
      reviewStages: ['تکمیل گیمیفیکیشن', 'ثبت درخواست رسمی', 'بررسی مرجع ذی‌صلاح'],
      finalApprovingAuthority: 'کمیسیون رسمی ارزیابی خدمات',
      completionBadgeId: 'badge_service_gami_completed',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    setEditing(target);
    setDocsText(target.requiredDocuments.join('\n'));
    setStagesText(target.reviewStages.join('\n'));
  };

  return (
    <div className="space-y-5">
      {/* Crucial Policy Guardrail Banner */}
      <div className="rounded-[14px] border border-brand-gold bg-ui-gold-soft/50 p-3.5 flex items-start gap-2.5 text-xs">
        <AlertCircle className="h-4 w-4 text-brand-gold shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <div className="font-bold text-brand-primary">
            تفکیک حیاتی: تکمیل مسیر گیمیفیکیشن هرگز به معنای تأیید یا فعال‌سازی خودکار خدمت نیست
          </div>
          <p className="text-[11px] text-brand-text leading-5">
            سیستم ۸ وضعیت کاملاً مستقل را نگهداری می‌کند. تکمیل مأموریت‌ها حداکثر وضعیت را به «۳. شرایط گیمیفیکیشن تکمیل شده» می‌رساند و تأیید/رد/فعال‌سازی نهایی صرفاً توسط مرجع رسمی ذی‌صلاح انجام می‌شود.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-brand-primary">
          مسیرهای اختصاصی خدمات (شهریه تکریمی، بیمه مرکز خدمات، حمایت آموزشی، فراخوان‌ها)
        </h3>
        <button
          type="button"
          onClick={() => openEditor()}
          className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface"
        >
          <Plus className="h-4 w-4" />
          <span>تعریف مسیر اختصاصی خدمت</span>
        </button>
      </div>

      {editing && (
        <div className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-ui-border pb-2.5">
            <h4 className="text-sm font-bold text-brand-primary">تنظیمات مسیر اختصاصی خدمت</h4>
            <button type="button" onClick={() => setEditing(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="عنوان مسیر خدمت *"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={editing.serviceCategory}
              onChange={(e) => setEditing({ ...editing, serviceCategory: e.target.value })}
              placeholder="دسته‌بندی (مثلاً بیمه / شهریه تکریمی)"
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <select
              value={editing.audienceId || ''}
              onChange={(e) => setEditing({ ...editing, audienceId: e.target.value || null })}
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            >
              <option value="">همه اعضا</option>
              {snapshot.audiences.map((a) => (
                <option key={a.id} value={a.id}>
                  جامعه هدف: {a.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={editing.finalApprovingAuthority}
              onChange={(e) => setEditing({ ...editing, finalApprovingAuthority: e.target.value })}
              placeholder="مرجع تأیید نهایی"
              className="md:col-span-2 rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
            <select
              value={editing.status}
              onChange={(e) =>
                setEditing({ ...editing, status: e.target.value as EntityPublishStatus })
              }
              className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            >
              <option value="active">فعال</option>
              <option value="draft">پیش‌نویس</option>
              <option value="inactive">غیرفعال</option>
            </select>
          </div>

          <textarea
            rows={2}
            value={editing.description}
            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            placeholder="توضیحات خدمت و ضوابط رسمی..."
            className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
          />

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-status-gray">
              مأموریت‌های لازم در این مسیر خدمت (و وزن هر مأموریت):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {snapshot.missions.map((m) => {
                const selected = editing.missionIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const nextIds = selected
                        ? editing.missionIds.filter((x) => x !== m.id)
                        : [...editing.missionIds, m.id];
                      const nextWeights = { ...editing.missionWeights };
                      if (!selected) nextWeights[m.id] = 50;
                      setEditing({ ...editing, missionIds: nextIds, missionWeights: nextWeights });
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] ${
                      selected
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">
                مدارک موردنیاز (هر خط یک مدرک)
              </label>
              <textarea
                rows={3}
                value={docsText}
                onChange={(e) => setDocsText(e.target.value)}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-status-gray mb-1">
                مراحل بررسی رسمی (هر خط یک مرحله)
              </label>
              <textarea
                rows={3}
                value={stagesText}
                onChange={(e) => setStagesText(e.target.value)}
                className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
              />
            </div>
          </div>

          <RuleBuilderVisual
            title="شروط تکمیل شرایط گیمیفیکیشن مسیر (AND / OR)"
            value={editing.completionConditionTree || createEmptyRuleGroup('AND')}
            onChange={(completionConditionTree) =>
              setEditing({ ...editing, completionConditionTree })
            }
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!editing.title.trim()) return;
                await saveServicePath({
                  ...editing,
                  requiredDocuments: docsText.split('\n').map((s) => s.trim()).filter(Boolean),
                  reviewStages: stagesText.split('\n').map((s) => s.trim()).filter(Boolean),
                  updatedAt: new Date().toISOString(),
                });
                onNotify('success', `مسیر اختصاصی خدمت «${editing.title}» ذخیره شد`);
                setEditing(null);
              }}
              className="h-10 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface"
            >
              ذخیره مسیر خدمت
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

      {/* Service Paths Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(snapshot.servicePaths || []).map((sp) => (
          <div key={sp.id} className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                  {sp.serviceCategory}
                </span>
                <div className="text-xs font-bold text-brand-primary mt-1">{sp.title}</div>
              </div>
              <PublishStatusPill status={sp.status} />
            </div>
            <p className="text-[11px] text-status-gray leading-5">{sp.description}</p>
            <div className="text-[10px] text-brand-text">
              <b>مرجع تأیید نهایی:</b> {sp.finalApprovingAuthority}
            </div>
            <div className="flex justify-end gap-1 pt-2 border-t border-ui-border">
              <button
                type="button"
                onClick={() => openEditor(sp)}
                className="rounded-[7px] bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary"
              >
                ویرایش
              </button>
              <button
                type="button"
                onClick={() => deleteServicePath(sp.id)}
                className="p-1 text-status-red"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Member Service Path Requests & Independent Official Decisions */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <h4 className="text-xs font-bold text-brand-primary">
          پرونده متقاضیان مسیرهای اختصاصی خدمات (تصمیم‌گیری مستقل مرجع رسمی)
        </h4>
        {(snapshot.userServicePaths || []).length === 0 ? (
          <div className="text-xs text-status-gray">هنوز عضوی در مسیرهای اختصاصی ثبت نشده است.</div>
        ) : (
          <div className="space-y-2.5">
            {snapshot.userServicePaths.map((rec) => {
              const u = snapshot.userProfiles.find((x) => x.userId === rec.userId);
              const sp = snapshot.servicePaths.find((x) => x.id === rec.servicePathId);
              const stMeta = SERVICE_PATH_LIFECYCLE_LABELS[rec.lifecycleState];
              return (
                <div
                  key={rec.id}
                  className="rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-brand-primary">
                        {u?.fullName || rec.userId}
                      </span>{' '}
                      · <span className="text-xs">{sp?.title || rec.servicePathId}</span>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${stMeta.badgeCls}`}>
                      {stMeta.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray">
                    <span>پیشرفت گیمیفیکیشن: {toPersianDigits(rec.gamificationProgressPercent)}٪</span>
                    {rec.reviewNote && <span>· یادداشت مرجع: {rec.reviewNote}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={reviewNotes[rec.id] || ''}
                      onChange={(e) => setReviewNotes({ ...reviewNotes, [rec.id]: e.target.value })}
                      placeholder="یادداشت مرجع رسمی (اختیاری)..."
                      className="flex-1 min-w-[180px] rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1 text-xs"
                    />
                    {(
                      [
                        { state: 'official_review_in_progress', label: 'در حال بررسی رسمی', cls: 'bg-ui-yellow-soft text-[#A16207]' },
                        { state: 'approved', label: 'تأیید رسمی', cls: 'bg-ui-green-soft text-status-green' },
                        { state: 'rejected', label: 'رد رسمی', cls: 'bg-ui-red-soft text-status-red' },
                        { state: 'service_activated', label: 'فعال‌سازی خدمت', cls: 'bg-status-green text-brand-surface' },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.state}
                        type="button"
                        onClick={async () => {
                          await decideOfficialServiceStatus({
                            recordId: rec.id,
                            nextState: btn.state,
                            reviewNote: reviewNotes[rec.id] || `ثبت وضعیت ${btn.label}`,
                            actor: sp?.finalApprovingAuthority || 'مرجع رسمی',
                          });
                          onNotify('success', `وضعیت رسمی پرونده به «${btn.label}» تغییر یافت`);
                        }}
                        className={`h-8 rounded-[8px] px-2.5 text-[10px] font-bold ${btn.cls}`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 3. Approvals & Evaluations Queue (Single-Skill, Org Manager, Missions, Badges)
// ============================================================================
export const ApprovalsAdminView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const [evaluatorName, setEvaluatorName] = useState('کارشناس ارزیابی تخصصی اشراق');
  const [selectedLevel, setSelectedLevel] = useState<SkillProficiencyLevel>(3);
  const [method, setMethod] = useState<SkillVerificationMethod>('expert_review');

  const pendingMissions = snapshot.userMissions.filter((um) => um.status === 'pending_approval');
  const pendingBadges = snapshot.userBadges.filter((ub) => ub.approvalState === 'pending_approval');

  return (
    <div className="space-y-5">
      {/* Evaluator Controls */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <ClipboardCheck className="h-4 w-4 text-brand-tertiary" />
          <span>ارزیابی و احراز تک‌تک مهارت‌های اعضا (احراز یک مهارت به سایر مهارت‌ها تسری نمی‌یابد)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <input
            type="text"
            value={evaluatorName}
            onChange={(e) => setEvaluatorName(e.target.value)}
            placeholder="نام ارزیاب / مرجع"
            className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
          />
          <select
            value={selectedLevel}
            onChange={(e) => setSelectedLevel(Number(e.target.value) as SkillProficiencyLevel)}
            className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
          >
            {([1, 2, 3, 4] as SkillProficiencyLevel[]).map((lvl) => (
              <option key={lvl} value={lvl}>
                سطح احرازشده: {SKILL_LEVEL_LABELS[lvl]}
              </option>
            ))}
          </select>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as SkillVerificationMethod)}
            className="rounded-[9px] border border-ui-border px-3 py-2 text-xs"
          >
            <option value="expert_review">ارزیابی متخصص</option>
            <option value="portfolio">بررسی نمونه‌کار</option>
            <option value="exam">آزمون تخصصی</option>
            <option value="peer_panel">پنل همتایان</option>
          </select>
        </div>

        <div className="space-y-2 max-h-[320px] overflow-y-auto">
          {snapshot.userProfiles.flatMap((u) =>
            u.skills.map((sk) => {
              const st = SKILL_STATUS_LABELS[sk.verificationStatus] || SKILL_STATUS_LABELS.self_declared;
              return (
                <div
                  key={`${u.userId}-${sk.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-brand-primary">{u.fullName}</span> ·{' '}
                    <span className="font-bold">{sk.skillTitle}</span>{' '}
                    <span className="text-[10px] text-status-gray">
                      ({sk.roleTitle} · خوداظهاری: {SKILL_LEVEL_LABELS[sk.declaredLevel]})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.badgeCls}`}>
                      {st.label}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await approveOrVerifySkill({
                          userId: u.userId,
                          skillRecordId: sk.id,
                          nextStatus: 'evaluated',
                          verifiedLevel: selectedLevel,
                          method,
                          evaluatorName,
                        });
                        onNotify('info', `مهارت «${sk.skillTitle}» ارزیابی شد`);
                      }}
                      className="rounded-[7px] border border-brand-tertiary px-2 py-1 text-[10px] font-bold text-brand-primary"
                    >
                      ارزیابی‌شده
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await approveOrVerifySkill({
                          userId: u.userId,
                          skillRecordId: sk.id,
                          nextStatus: 'verified',
                          verifiedLevel: selectedLevel,
                          method,
                          evaluatorName,
                        });
                        onNotify(
                          'success',
                          `مهارت «${sk.skillTitle}» احراز رسمی شد و نشان اختصاصی همین مهارت صادر گردید`
                        );
                      }}
                      className="rounded-[7px] bg-status-green px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                    >
                      احراز رسمی تک‌مهارت
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Org Manager Confirmation Queue */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <Building2 className="h-4 w-4 text-brand-gold" />
          <span>تأیید عضویت‌ها و مسئولیت‌های تشکلی توسط مدیر تشکل</span>
        </div>
        <div className="space-y-2">
          {snapshot.userProfiles.flatMap((u) =>
            u.organizations.map((org) => {
              const statusKey: OrgMembershipVerificationStatus =
                org.membershipStatus ||
                (org.verificationStatus === 'verified' ? 'confirmed_by_org_manager' : 'self_declared');
              const meta = ORG_MEMBERSHIP_STATUS_LABELS[statusKey];
              return (
                <div
                  key={`${u.userId}-${org.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-brand-primary">{u.fullName}</span> ·{' '}
                    <span>{org.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        meta.isVerified
                          ? 'bg-ui-green-soft text-status-green'
                          : 'bg-ui-yellow-soft text-[#A16207]'
                      }`}
                    >
                      {meta.label}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await approveOrgMembership({
                          userId: u.userId,
                          orgId: org.id,
                          nextStatus: 'confirmed_by_org_manager',
                          managerName: 'مدیر تشکل',
                        });
                        onNotify('success', `عضویت در «${org.name}» توسط مدیر تشکل تأیید شد`);
                      }}
                      className="rounded-[7px] bg-brand-primary px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                    >
                      تأیید مدیر تشکل
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await approveOrgMembership({
                          userId: u.userId,
                          orgId: org.id,
                          nextStatus: 'verified_org_role',
                          managerName: 'مدیر تشکل',
                        });
                        onNotify('success', `مسئولیت در «${org.name}» تأیید رسمی شد`);
                      }}
                      className="rounded-[7px] bg-status-green px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                    >
                      تأیید مسئولیت
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Pending Mission & Badge Approvals */}
      {(pendingMissions.length > 0 || pendingBadges.length > 0) && (
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2.5">
          <h4 className="text-xs font-bold text-brand-primary">
            صف مأموریت‌ها و نشان‌های نیازمند تأیید مدیر
          </h4>
          {pendingMissions.map((um) => {
            const u = snapshot.userProfiles.find((x) => x.userId === um.userId);
            const m = snapshot.missions.find((x) => x.id === um.missionId);
            return (
              <div key={um.id} className="flex items-center justify-between rounded-[9px] bg-ui-subtle/40 px-3 py-2 text-xs">
                <span>
                  <b>{u?.fullName}</b> · مأموریت «{m?.displayTitle}»
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => approvePendingMission(um.id, true)}
                    className="rounded-[7px] bg-status-green px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                  >
                    تأیید مأموریت
                  </button>
                  <button
                    type="button"
                    onClick={() => approvePendingMission(um.id, false)}
                    className="rounded-[7px] bg-ui-red-soft px-2.5 py-1 text-[10px] font-bold text-status-red"
                  >
                    رد
                  </button>
                </div>
              </div>
            );
          })}
          {pendingBadges.map((ub) => {
            const u = snapshot.userProfiles.find((x) => x.userId === ub.userId);
            const b = snapshot.badges.find((x) => x.id === ub.badgeId);
            return (
              <div key={ub.id} className="flex items-center justify-between rounded-[9px] bg-ui-subtle/40 px-3 py-2 text-xs">
                <span>
                  <b>{u?.fullName}</b> · نشان «{b?.title}»
                </span>
                <button
                  type="button"
                  onClick={() => changeUserBadgeStatus(ub.id, 'active', 'تأیید صدور نشان توسط مدیر')}
                  className="rounded-[7px] bg-status-green px-2.5 py-1 text-[10px] font-bold text-brand-surface"
                >
                  تأیید صدور نشان
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. Member Activity & Progress History Inspector
// ============================================================================
export const MemberHistoryAdminView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
}> = ({ snapshot }) => {
  const [selectedUserId, setSelectedUserId] = useState(snapshot.userProfiles[0]?.userId || '');
  const profile = snapshot.userProfiles.find((u) => u.userId === selectedUserId) || snapshot.userProfiles[0];

  const balances = useMemo(
    () => (profile ? computeUserPointBalances(profile.userId, snapshot) : { byId: {}, byCode: {} }),
    [profile, snapshot]
  );

  if (!profile) return null;

  const userPaths = (snapshot.userPathProgress || []).filter((up) => up.userId === profile.userId);
  const userServicePaths = (snapshot.userServicePaths || []).filter((sp) => sp.userId === profile.userId);
  const userBadges = snapshot.userBadges.filter((ub) => ub.userId === profile.userId);
  const userEvents = snapshot.eventLog.filter((e) => e.userId === profile.userId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-ui-border bg-brand-surface p-4">
        <div className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-brand-primary" />
          <h3 className="text-sm font-bold text-brand-primary">تاریخچه فعالیت، اعتبار و پیشرفت عضو</h3>
        </div>
        <select
          value={profile.userId}
          onChange={(e) => setSelectedUserId(e.target.value)}
          className="rounded-[9px] border border-ui-border px-3 py-2 text-xs font-bold text-brand-primary"
        >
          {snapshot.userProfiles.map((u) => (
            <option key={u.userId} value={u.userId}>
              {u.fullName}
            </option>
          ))}
        </select>
      </div>

      {/* Independent 3-Pillar Breakdown: Info vs Trust vs Behavioral Progress */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-1.5 text-xs">
          <div className="font-bold text-brand-primary">۱. اطلاعات و شناسنامه (بدون امتیاز)</div>
          <div>هویت شخصی: {profile.personalIdentityStatus === 'verified' ? '✓ احرازشده' : 'احرازنشده'}</div>
          <div>
            اطلاعات علمی: {profile.educationLevel || 'ثبت‌نشده'}{' '}
            <span className="text-[10px] text-status-gray">
              ({profile.educationStatus === 'verified' ? 'احرازشده' : 'خوداظهاری'})
            </span>
          </div>
          <div>
            لینک رسانه: {toPersianDigits(profile.environmentsVerified)} احرازشده از{' '}
            {toPersianDigits(profile.environmentsTotal)}
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-1.5 text-xs">
          <div className="font-bold text-status-green">۲. اعتبار و احراز</div>
          <div>
            مهارت‌های احرازشده:{' '}
            {toPersianDigits(profile.skills.filter((s) => s.verificationStatus === 'verified').length)} از{' '}
            {toPersianDigits(profile.skills.length)}
          </div>
          <div>اعتبار اجتماعی: {toPersianDigits(balances.byCode.social_trust || 0)}</div>
          <div>نشان‌های فعال: {toPersianDigits(userBadges.filter((b) => b.status === 'active').length)}</div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-1.5 text-xs">
          <div className="font-bold text-brand-tertiary">۳. پیشرفت و مشارکت رفتاری</div>
          <div>امتیاز پیشرفت (XP): {toPersianDigits(balances.byCode.progress || 0)}</div>
          <div>امتیاز مشارکت: {toPersianDigits(balances.byCode.participation || 0)}</div>
          <div>
            همکاری تأییدشده دوطرفه:{' '}
            {toPersianDigits(profile.collaborations.filter((c) => c.status === 'mutually_verified').length)}
          </div>
        </div>
      </div>

      {/* Paths & Service Paths */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2">
          <h4 className="text-xs font-bold text-brand-primary">وضعیت مسیرهای پیشرفت</h4>
          {userPaths.map((up) => {
            const p = snapshot.progressionPaths.find((x) => x.id === up.pathId);
            return (
              <div key={up.pathId} className="rounded-[10px] bg-ui-subtle/40 p-2.5 text-xs space-y-1">
                <div className="flex justify-between font-bold">
                  <span>{p?.title || up.pathId}</span>
                  <span>{toPersianDigits(up.progressPercent)}٪</span>
                </div>
                <div className="text-[10px] text-status-gray">
                  فصل‌های تکمیل‌شده: {toPersianDigits(up.completedChapterIds.length)}
                  {up.fastTrackedChapterIds.length > 0 &&
                    ` (عبور سریع باتجربه: ${toPersianDigits(up.fastTrackedChapterIds.length)} فصل)`}
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2">
          <h4 className="text-xs font-bold text-brand-primary">وضعیت مسیرهای اختصاصی خدمات</h4>
          {userServicePaths.length === 0 ? (
            <div className="text-xs text-status-gray">خارج از جامعه هدف مسیرهای خدماتی فعال یا شروع نشده.</div>
          ) : (
            userServicePaths.map((usp) => {
              const sp = snapshot.servicePaths.find((x) => x.id === usp.servicePathId);
              const meta = SERVICE_PATH_LIFECYCLE_LABELS[usp.lifecycleState];
              return (
                <div key={usp.id} className="rounded-[10px] bg-ui-subtle/40 p-2.5 text-xs space-y-1">
                  <div className="font-bold text-brand-primary">{sp?.title}</div>
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeCls}`}>
                    {meta.label}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Chronological Event Log */}
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
          <History className="h-4 w-4 text-brand-tertiary" />
          <span>رویدادهای ثبت‌شده عضو ({toPersianDigits(userEvents.length)})</span>
        </div>
        {userEvents.length === 0 ? (
          <div className="text-xs text-status-gray">هنوز رویداد زنده جدیدی ثبت نشده است.</div>
        ) : (
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
            {userEvents.slice(0, 25).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] bg-ui-subtle/40 px-2.5 py-1.5 text-[11px]"
              >
                <span className="font-bold text-brand-primary">{ev.eventType}</span>
                <span className="text-status-gray">
                  {ev.grantsSummary.length > 0 ? ev.grantsSummary.join('، ') : 'بدون صدور پاداش'}
                </span>
                <span className="text-[10px] text-status-gray">
                  {new Date(ev.processedAt).toLocaleString('fa-IR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 5. Interactive Admin Simulation & Testing Workbench (Section 11)
// ============================================================================
export const SimulationWorkbenchAdminView: React.FC<{
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ snapshot, onNotify }) => {
  const [userId, setUserId] = useState(snapshot.userProfiles[0]?.userId || 'usr-test-a');
  const [eventType, setEventType] = useState('PersonalIdentityVerified');
  const [trustTier, setTrustTier] = useState<TrustTier>('verified');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [payloadText, setPayloadText] = useState('{"counterpartyConfirmed": false}');
  const [result, setResult] = useState<AdminSimulationResult | null>(null);

  const executeSimulation = async (mode: 'dry_run' | 'commit') => {
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = payloadText.trim() ? JSON.parse(payloadText) : {};
    } catch {
      onNotify('error', 'فرمت JSON پارامترهای رویداد نامعتبر است');
      return;
    }

    const { simulation } = await runAdminSimulation({
      userId,
      eventType,
      trustTier,
      payload: parsedPayload,
      mode,
      idempotencyKey: idempotencyKey.trim() || undefined,
    });
    setResult(simulation);
    onNotify(
      mode === 'dry_run' ? 'info' : 'success',
      mode === 'dry_run'
        ? 'شبیه‌سازی آزمایشی (Dry Run) بدون تغییر دیتابیس انجام شد'
        : 'سناریو به‌صورت واقعی در محیط آزمایشی ثبت و اجرا شد'
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <FlaskConical className="h-4 w-4 text-brand-tertiary" />
          <span>محیط شبیه‌سازی و تست عملیاتی Rule Engine (Dry Run یا ثبت واقعی آزمایشی)</span>
        </div>

        {/* Quick Preset Buttons */}
        <div className="flex flex-wrap gap-1.5">
          {[
            {
              label: 'تست ۱: احراز هویت (بدون پاداش)',
              u: 'usr-test-a',
              ev: 'PersonalIdentityVerified',
              tt: 'verified' as TrustTier,
              pl: '{"method":"shahkar"}',
            },
            {
              label: 'تست ۷: بازخورد صوری کوتاه (مسدود ضدتقلب)',
              u: 'usr-test-c',
              ev: 'FeedbackSubmitted',
              tt: 'documented' as TrustTier,
              pl: '{"toUserId":"usr-test-b","text":"عالی"}',
            },
            {
              label: 'تست ۸: درخواست همکاری یک‌طرفه (بدون نشان)',
              u: 'usr-test-a',
              ev: 'CollaborationRequested',
              tt: 'documented' as TrustTier,
              pl: '{"counterpartyUserId":"usr-test-b","counterpartyConfirmed":false}',
            },
            {
              label: 'تست ۱۲: کلید Idempotency تکراری',
              u: 'usr-test-b',
              ev: 'CollaborationVerified',
              tt: 'real_verified_outcome' as TrustTier,
              pl: '{"collaborationId":"col-b1"}',
              idem: 'fixed-duplicate-key-test',
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setUserId(preset.u);
                setEventType(preset.ev);
                setTrustTier(preset.tt);
                setPayloadText(preset.pl);
                setIdempotencyKey(preset.idem || '');
              }}
              className="rounded-full border border-ui-border bg-ui-subtle/50 px-2.5 py-1 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-status-gray mb-1">کاربر آزمایشی</label>
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
            >
              {snapshot.userProfiles.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-status-gray mb-1">رویداد فرضی</label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
            >
              {snapshot.eventDefinitions.map((ed) => (
                <option key={ed.id} value={ed.code}>
                  {ed.title} ({ed.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-status-gray mb-1">لایه اعتبار رویداد</label>
            <select
              value={trustTier}
              onChange={(e) => setTrustTier(e.target.value as TrustTier)}
              className="w-full rounded-[9px] border border-ui-border px-2.5 py-2 text-xs"
            >
              {Object.entries(TRUST_TIER_META).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-status-gray mb-1">
              پارامترهای رویداد (JSON)
            </label>
            <input
              type="text"
              dir="ltr"
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-status-gray mb-1">
              کلید Idempotency (اختیاری برای تست جلوگیری از تکرار)
            </label>
            <input
              type="text"
              dir="ltr"
              value={idempotencyKey}
              onChange={(e) => setIdempotencyKey(e.target.value)}
              placeholder="مثال: event-once-123"
              className="w-full rounded-[9px] border border-ui-border px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => executeSimulation('dry_run')}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-brand-tertiary bg-ui-tertiary-soft px-4 text-xs font-bold text-brand-primary"
          >
            <Play className="h-4 w-4 text-brand-tertiary" />
            <span>اجرای شبیه‌سازی بدون ذخیره (Dry Run)</span>
          </button>
          <button
            type="button"
            onClick={() => executeSimulation('commit')}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>ثبت واقعی در محیط آزمایشی (Commit)</span>
          </button>
        </div>
      </div>

      {/* Simulation Output Report */}
      {result && (
        <div className="rounded-[16px] border-2 border-brand-tertiary/40 bg-brand-surface p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border pb-2.5">
            <div>
              <div className="text-sm font-bold text-brand-primary">
                گزارش اجرای Rule Engine — {result.userFullName}
              </div>
              <div className="text-[11px] text-status-gray">
                حالت: {result.mode === 'dry_run' ? 'آزمایشی بدون ذخیره (Dry Run)' : 'ثبت واقعی'} · رویداد:{' '}
                {result.eventType}
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="rounded-full bg-ui-subtle px-2.5 py-1 text-status-gray">
                پیشرفت قبل: {toPersianDigits(result.progressBeforePercent)}٪
              </span>
              <span>←</span>
              <span className="rounded-full bg-ui-green-soft px-2.5 py-1 text-status-green">
                پیشرفت بعد: {toPersianDigits(result.progressAfterPercent)}٪
              </span>
            </div>
          </div>

          {/* Human-Readable Explanations */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-brand-primary">تحلیل و توضیحات Rule Engine:</div>
            {result.humanExplanations.map((line, i) => (
              <div
                key={i}
                className="rounded-[9px] border border-ui-border bg-ui-primary-soft/40 px-3 py-2 text-xs font-medium text-brand-text"
              >
                • {line}
              </div>
            ))}
          </div>

          {/* Points & Badges Delta */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-3 space-y-1">
              <div className="font-bold text-brand-primary">تغییر امتیازها:</div>
              {Object.keys(result.pointsAfter).map((code) => {
                const before = result.pointsBefore[code] || 0;
                const after = result.pointsAfter[code] || 0;
                const diff = after - before;
                return (
                  <div key={code} className="flex justify-between">
                    <span>{code}</span>
                    <span className="tabular-nums font-bold">
                      {toPersianDigits(before)} ← {toPersianDigits(after)}{' '}
                      {diff !== 0 && (
                        <span className={diff > 0 ? 'text-status-green' : 'text-status-red'}>
                          ({diff > 0 ? `+${toPersianDigits(diff)}` : toPersianDigits(diff)})
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-3 space-y-1">
              <div className="font-bold text-brand-primary">نشان‌ها و مأموریت‌های صادرشده جدید:</div>
              {result.grantedBadgesDelta.length === 0 && result.completedMissionsDelta.length === 0 ? (
                <div className="text-status-gray">نشان یا مأموریت جدیدی در این گام صادر نشد.</div>
              ) : (
                <>
                  {result.grantedBadgesDelta.map((b, i) => (
                    <div key={i} className="text-status-green font-bold">
                      🏅 {b.title}
                    </div>
                  ))}
                  {result.completedMissionsDelta.map((m) => (
                    <div key={m.missionId} className="text-brand-primary font-bold">
                      ✓ {m.title}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Detailed Mission-by-Mission Reasons */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-brand-primary">
              وضعیت و علت تکمیل یا عدم تکمیل مأموریت‌ها:
            </div>
            <div className="space-y-1 max-h-[240px] overflow-y-auto">
              {result.missionExplanations.map((me) => (
                <div
                  key={me.missionId}
                  className="rounded-[8px] border border-ui-border bg-ui-subtle/30 px-3 py-1.5 text-[11px] flex items-start justify-between gap-2"
                >
                  <span>{me.reason}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      me.status === 'completed'
                        ? 'bg-ui-green-soft text-status-green'
                        : 'bg-ui-gray-soft text-status-gray'
                    }`}
                  >
                    {me.status === 'completed' ? 'تکمیل‌شده' : 'ناتمام'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
