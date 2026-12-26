import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import {
  DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
  DEFAULT_EVALUATION_POLICY_CONFIG,
} from '../../lib/evaluation-engines';
import {
  fetchEvaluationPolicies,
  resetEvaluationPolicies,
  saveAminPolicyConfig,
  saveDistributorPolicyConfig,
} from '../../services/evaluation-policy.service';
import type {
  DistributorEnvType,
  DistributorEvalConfig,
  EvaluationPolicyConfig,
} from '../../types/evaluation-policy';
import { ExpiryNotificationsAdminPanel } from './ExpiryNotificationsAdminPanel';
import { PeerReviewConfigAdminPanel } from './PeerReviewConfigAdminPanel';
import { UiContentAdminPanel } from './UiContentAdminPanel';
import { AiModelsAdminWorkspace } from './AiModelsAdminWorkspace';
import { TsmsAdminWorkspace } from './TsmsAdminWorkspace';
import { BaleAdminWorkspace } from './BaleAdminWorkspace';
import { GamificationAdminWorkspace } from './gamification/GamificationAdminWorkspace';
import { UserEntityRolesAdminPanel } from './UserEntityRolesAdminPanel';
import { SmartDossierCoreSettingsPanel } from './SmartDossierCoreSettingsPanel';

export type CoreSettingsInnerTab =
  | 'ui_content'
  | 'entity_roles'
  | 'smart_dossier'
  | 'ai_models'
  | 'tsms'
  | 'bale'
  | 'gamification'
  | 'amin_rules'
  | 'skill_tiers'
  | 'dist_rubric'
  | 'dist_bonuses'
  | 'expiry_notifications'
  | 'peer_review_weights';

interface EvaluationPolicyAdminWorkspaceProps {
  reviewerName: string;
  initialInnerTab?: CoreSettingsInnerTab;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onPoliciesSaved?: (amin: EvaluationPolicyConfig, dist: DistributorEvalConfig) => void;
}

const ENV_TYPE_LABELS: Record<DistributorEnvType, string> = {
  website: 'سایت و وبلاگ',
  messenger: 'پیام‌رسان',
  social: 'شبکه اجتماعی',
  software: 'نرم‌افزار',
};

const ENV_TYPES: DistributorEnvType[] = ['website', 'messenger', 'social', 'software'];

export const EvaluationPolicyAdminWorkspace: React.FC<EvaluationPolicyAdminWorkspaceProps> = ({
  reviewerName,
  initialInnerTab,
  onNotify,
  onPoliciesSaved,
}) => {
  const [innerTab, setInnerTab] = useState<CoreSettingsInnerTab>(initialInnerTab || 'ui_content');

  useEffect(() => {
    if (initialInnerTab) {
      setInnerTab(initialInnerTab);
    }
  }, [initialInnerTab]);
  const [aminPolicy, setAminPolicy] = useState<EvaluationPolicyConfig>(
    DEFAULT_EVALUATION_POLICY_CONFIG
  );
  const [distPolicy, setDistPolicy] = useState<DistributorEvalConfig>(
    DEFAULT_DISTRIBUTOR_EVAL_CONFIG
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Skill -> Tier editor state
  const [skillQuery, setSkillQuery] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillTier, setNewSkillTier] = useState<number>(3);

  // Role validity editor state
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDays, setNewRoleDays] = useState<number>(90);

  const loadPolicies = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const bundle = await fetchEvaluationPolicies();
      setAminPolicy(bundle.aminPolicy);
      setDistPolicy(bundle.distributorPolicy);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'دریافت تنظیمات قوانین از سرور ناموفق بود.';
      setLoadError(msg);
      onNotify('error', 'خطا در بارگذاری تنظیمات قوانین', msg);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  const categoryWeightSum = useMemo(
    () => distPolicy.categories.reduce((acc, c) => acc + Number(c.weightPercent || 0), 0),
    [distPolicy.categories]
  );

  const filteredSkillEntries = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    return Object.entries(aminPolicy.skillTimeTierMap)
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .sort(([a], [b]) => a.localeCompare(b, 'fa'));
  }, [aminPolicy.skillTimeTierMap, skillQuery]);

  const handleSaveAll = async () => {
    if (Math.round(categoryWeightSum) !== 100) {
      onNotify(
        'error',
        'جمع وزن دسته‌های توزیع‌گری باید دقیقاً ۱۰۰٪ باشد',
        `مجموع فعلی: ${toPersianDigits(categoryWeightSum)}٪`
      );
      return;
    }
    setSaving(true);
    try {
      const [savedAmin, savedDist] = await Promise.all([
        saveAminPolicyConfig(aminPolicy, reviewerName || 'سوپرادمین'),
        saveDistributorPolicyConfig(distPolicy, reviewerName || 'سوپرادمین'),
      ]);
      setAminPolicy(savedAmin);
      setDistPolicy(savedDist);
      onPoliciesSaved?.(savedAmin, savedDist);
      onNotify(
        'success',
        'تمامی قوانین و فرمول‌های ارزیابی ذخیره شد',
        `نسخه امین: ${toPersianDigits(savedAmin.version)} · نسخه توزیع‌گری: ${toPersianDigits(savedDist.version)}`
      );
    } catch (err) {
      onNotify('error', 'خطا در ذخیره تنظیمات', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (
      !window.confirm(
        'آیا مطمئن هستید؟ تمامی وزن‌ها، رده‌های زمانی، آستانه‌ها و ضرایب به مقادیر رسمی اسناد ۱۴۰۵ بازنشانی می‌شوند.'
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const bundle = await resetEvaluationPolicies(reviewerName || 'سوپرادمین');
      setAminPolicy(bundle.aminPolicy);
      setDistPolicy(bundle.distributorPolicy);
      onPoliciesSaved?.(bundle.aminPolicy, bundle.distributorPolicy);
      onNotify('info', 'تنظیمات به پیش‌فرض رسمی اسناد ۱۴۰۵ بازنشانی شد');
    } catch (err) {
      onNotify('error', 'خطا در بازنشانی', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <AdminTableSkeleton label="در حال بارگذاری تنظیمات سامانه" rows={5} />;
  }

  const isPolicyFormTab =
    innerTab === 'amin_rules' ||
    innerTab === 'skill_tiers' ||
    innerTab === 'dist_rubric' ||
    innerTab === 'dist_bonuses';

  return (
    <div className="space-y-5" dir="rtl">
      {loadError && (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span className="font-medium leading-6">{loadError}</span>
          <button
            type="button"
            onClick={() => void loadPolicies()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-rose-700 px-3.5 text-xs font-bold text-white hover:bg-rose-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>تلاش مجدد</span>
          </button>
        </section>
      )}

      {/* Inner Tabs */}
      <div
        role="tablist"
        aria-label="بخش‌های تنظیمات سامانه"
        className="flex flex-wrap gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-2"
      >
        {(
          [
            ['ui_content', 'متون و ظاهر'],
            ['entity_roles', 'دسترسی‌ها و نقش‌ها'],
            ['smart_dossier', 'پرونده هوشمند'],
            ['ai_models', 'مدل‌های AI'],
            ['tsms', 'پیامک TSMS'],
            ['bale', 'ربات بله'],
            ['gamification', 'گیمیفیکیشن'],
            ['amin_rules', 'قوانین امین ۱۴۰۵'],
            ['skill_tiers', 'رده‌های زمانی مهارت'],
            ['dist_rubric', 'وزن‌های توزیع‌گری'],
            ['dist_bonuses', 'ضرایب و پله‌های آمار'],
            ['expiry_notifications', 'یادآوری انقضا'],
            ['peer_review_weights', 'ضرایب ارزیابان'],
          ] as Array<[CoreSettingsInnerTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={innerTab === key}
            onClick={() => setInnerTab(key)}
            className={`min-h-[38px] rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors ${
              innerTab === key
                ? 'bg-brand-primary text-brand-surface shadow-xs'
                : 'bg-ui-subtle/70 text-brand-text hover:bg-ui-primary-soft hover:text-brand-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Policy Save/Reset Action Bar (only on Amin/Distributor policy tabs) */}
      {isPolicyFormTab && (
      <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-status-gray">
            <Settings2 className="h-4 w-4 text-brand-primary shrink-0" />
            <span className="font-bold text-brand-primary">نسخه قوانین فعال:</span>
            <span className="rounded-full bg-ui-subtle px-2.5 py-0.5 text-[11px] tabular-nums">
              امین: {toPersianDigits(aminPolicy.version)}
            </span>
            <span className="rounded-full bg-ui-subtle px-2.5 py-0.5 text-[11px] tabular-nums">
              توزیع‌گری: {toPersianDigits(distPolicy.version)}
            </span>
            <span className="rounded-full bg-ui-subtle px-2.5 py-0.5 text-[11px]">
              ویرایشگر: {aminPolicy.updatedBy || 'سیستم'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={saving}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              بازنشانی به پیش‌فرض ۱۴۰۵
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-white shadow-xs hover:opacity-95 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'در حال ذخیره...' : 'ذخیره قوانین در دیتابیس'}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* TAB 1: AMIN 1405 RULES & TIME TIERS */}
      {innerTab === 'amin_rules' && (
        <div className="space-y-5">
          {/* Grade thresholds + Monthly Caps */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sliders className="h-4 w-4 text-indigo-600" />
                آستانه سطوح کیفی (ماده ۷ سند امین ۱۴۰۵)
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">حداکثر امتیاز رد (سطح د / عدم احتساب)</span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={aminPolicy.gradeThresholds.rejectMax}
                    onChange={(e) =>
                      setAminPolicy((p) => ({
                        ...p,
                        gradeThresholds: {
                          ...p.gradeThresholds,
                          rejectMax: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-rose-700"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">حداقل امتیاز سطح ج (متوسط)</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={aminPolicy.gradeThresholds.cMin}
                    onChange={(e) =>
                      setAminPolicy((p) => ({
                        ...p,
                        gradeThresholds: { ...p.gradeThresholds, cMin: Number(e.target.value) },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-amber-700"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">حداقل امتیاز سطح ب (خوب)</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={aminPolicy.gradeThresholds.bMin}
                    onChange={(e) =>
                      setAminPolicy((p) => ({
                        ...p,
                        gradeThresholds: { ...p.gradeThresholds, bMin: Number(e.target.value) },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-sky-700"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">حداقل امتیاز سطح الف (عالی)</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={aminPolicy.gradeThresholds.aMin}
                    onChange={(e) =>
                      setAminPolicy((p) => ({
                        ...p,
                        gradeThresholds: { ...p.gradeThresholds, aMin: Number(e.target.value) },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-emerald-700"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                قوانین سقف ماهانه، انتقال مازاد و میانگین متحرک (مواد ۱۰ تا ۱۴)
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">کف ساعت ماهانه (ساعت)</span>
                  <input
                    type="number"
                    min={0}
                    value={aminPolicy.monthlyMinHours}
                    onChange={(e) =>
                      setAminPolicy((p) => ({ ...p, monthlyMinHours: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">سقف ساعت ماهانه (ساعت)</span>
                  <input
                    type="number"
                    min={1}
                    value={aminPolicy.monthlyCapHours}
                    onChange={(e) =>
                      setAminPolicy((p) => ({ ...p, monthlyCapHours: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">تعداد ماه‌های میانگین متحرک</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={aminPolicy.rollingMonthsWindow}
                    onChange={(e) =>
                      setAminPolicy((p) => ({ ...p, rollingMonthsWindow: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">ساعت هر فعالیت «کاربر پویا»</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={aminPolicy.generalUserHoursPerActivity}
                    onChange={(e) =>
                      setAminPolicy((p) => ({
                        ...p,
                        generalUserHoursPerActivity: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aminPolicy.enableCarryOver}
                  onChange={(e) =>
                    setAminPolicy((p) => ({ ...p, enableCarryOver: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                انتقال خودکار ساعات مازاد بر سقف ماهانه به ماه‌های بعد (Carry-Over)
              </label>
            </div>
          </div>

          {/* 10 Time Tiers Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              جدول ۱۰ رده زمانی ساعت استاندارد (ماده ۱۰ — سطوح الف، ب، ج)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="p-2.5">رده</th>
                    <th className="p-2.5 text-emerald-700">ساعت سطح الف (عالی)</th>
                    <th className="p-2.5 text-sky-700">ساعت سطح ب (خوب)</th>
                    <th className="p-2.5 text-amber-700">ساعت سطح ج (متوسط)</th>
                  </tr>
                </thead>
                <tbody>
                  {aminPolicy.timeTiers.map((tier, idx) => (
                    <tr key={tier.tier} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="p-2 font-bold text-slate-800">
                        رده زمانی {toPersianDigits(tier.tier)}
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={tier.gradeA}
                          onChange={(e) => {
                            const next = [...aminPolicy.timeTiers];
                            next[idx] = { ...tier, gradeA: Number(e.target.value) };
                            setAminPolicy((p) => ({ ...p, timeTiers: next }));
                          }}
                          className="w-24 rounded-lg border border-emerald-200 bg-emerald-50/40 px-2.5 py-1.5 font-bold text-emerald-800"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={tier.gradeB}
                          onChange={(e) => {
                            const next = [...aminPolicy.timeTiers];
                            next[idx] = { ...tier, gradeB: Number(e.target.value) };
                            setAminPolicy((p) => ({ ...p, timeTiers: next }));
                          }}
                          className="w-24 rounded-lg border border-sky-200 bg-sky-50/40 px-2.5 py-1.5 font-bold text-sky-800"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={tier.gradeC}
                          onChange={(e) => {
                            const next = [...aminPolicy.timeTiers];
                            next[idx] = { ...tier, gradeC: Number(e.target.value) };
                            setAminPolicy((p) => ({ ...p, timeTiers: next }));
                          }}
                          className="w-24 rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 font-bold text-amber-800"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Role Validity Days */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              مدت اعتبار جاری هر نقش تخصصی (ماده ۱۶ — بر حسب روز)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {Object.entries(aminPolicy.roleValidityDays).map(([role, days]) => (
                <div
                  key={role}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                >
                  <span className="text-xs font-semibold text-slate-800 truncate">{role}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      value={days}
                      onChange={(e) =>
                        setAminPolicy((p) => ({
                          ...p,
                          roleValidityDays: {
                            ...p.roleValidityDays,
                            [role]: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-center"
                    />
                    <span className="text-[11px] text-slate-500">روز</span>
                    {role !== 'پیش‌فرض' && (
                      <button
                        type="button"
                        onClick={() => {
                          const copy = { ...aminPolicy.roleValidityDays };
                          delete copy[role];
                          setAminPolicy((p) => ({ ...p, roleValidityDays: copy }));
                        }}
                        className="text-rose-500 hover:text-rose-700 p-1"
                        title="حذف نقش"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <input
                type="text"
                placeholder="نام نقش جدید (مثلاً: مربی رسانه)"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                className="flex-1 min-w-[180px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              />
              <input
                type="number"
                min={1}
                value={newRoleDays}
                onChange={(e) => setNewRoleDays(Number(e.target.value))}
                className="w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newRoleName.trim();
                  if (!clean) return;
                  setAminPolicy((p) => ({
                    ...p,
                    roleValidityDays: { ...p.roleValidityDays, [clean]: Math.max(1, newRoleDays) },
                  }));
                  setNewRoleName('');
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                افزودن نقش
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SKILL TO TIME TIER MAP */}
      {innerTab === 'skill_tiers' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                نگاشت هر گرایش یا مهارت به رده زمانی (۱ تا ۱۰)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                هنگام محاسبه ساعت استاندارد امین، رده زمانی هر مهارت از این جدول خوانده می‌شود.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 text-slate-400 absolute right-3 top-2.5" />
              <input
                type="text"
                placeholder="جستجو در نام مهارت..."
                value={skillQuery}
                onChange={(e) => setSkillQuery(e.target.value)}
                className="w-full rounded-xl border border-slate-300 pr-9 pl-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50/60 border border-indigo-100 p-3">
            <input
              type="text"
              placeholder="عنوان مهارت یا گرایش جدید..."
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              className="flex-1 min-w-[200px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <select
              value={newSkillTier}
              onChange={(e) => setNewSkillTier(Number(e.target.value))}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
            >
              {aminPolicy.timeTiers.map((t) => (
                <option key={t.tier} value={t.tier}>
                  رده {toPersianDigits(t.tier)} (الف: {toPersianDigits(t.gradeA)}س)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const clean = newSkillName.trim();
                if (!clean) return;
                setAminPolicy((p) => ({
                  ...p,
                  skillTimeTierMap: { ...p.skillTimeTierMap, [clean]: newSkillTier },
                }));
                setNewSkillName('');
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              افزودن نگاشت
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredSkillEntries.map(([skill, tierNum]) => (
              <div
                key={skill}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-slate-50/50"
              >
                <span className="text-xs font-semibold text-slate-800 truncate" title={skill}>
                  {skill}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    value={tierNum}
                    onChange={(e) =>
                      setAminPolicy((p) => ({
                        ...p,
                        skillTimeTierMap: {
                          ...p.skillTimeTierMap,
                          [skill]: Number(e.target.value),
                        },
                      }))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                  >
                    {aminPolicy.timeTiers.map((t) => (
                      <option key={t.tier} value={t.tier}>
                        رده {toPersianDigits(t.tier)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const copy = { ...aminPolicy.skillTimeTierMap };
                      delete copy[skill];
                      setAminPolicy((p) => ({ ...p, skillTimeTierMap: copy }));
                    }}
                    className="p-1 text-rose-500 hover:text-rose-700"
                    title="حذف"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DISTRIBUTOR CATEGORIES WEIGHTS & PARAMETERS MATRIX */}
      {innerTab === 'dist_rubric' && (
        <div className="space-y-5">
          {/* 5 Category Weights */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                وزن ۵ دسته اصلی ارزیابی محیط توزیع‌گری (جدول ۳ سند)
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                  Math.round(categoryWeightSum) === 100
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {Math.round(categoryWeightSum) === 100 ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                مجموع وزن‌ها: {toPersianDigits(categoryWeightSum)}٪ (باید ۱۰۰٪ باشد)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {distPolicy.categories.map((cat, idx) => (
                <div
                  key={cat.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
                >
                  <div className="text-xs font-bold text-slate-800">{cat.label}</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cat.weightPercent}
                      onChange={(e) => {
                        const next = [...distPolicy.categories];
                        next[idx] = { ...cat, weightPercent: Number(e.target.value) };
                        setDistPolicy((p) => ({ ...p, categories: next }));
                      }}
                      className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-bold text-indigo-700"
                    />
                    <span className="text-xs text-slate-500">درصد</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 24+ Parameters Matrix (Table 1) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                ماتریس پارامترهای ارزیابی، بازه نمره‌دهی و فعال بودن در هر نوع محیط (جدول ۱)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                با تیک زدن یا برداشتن هر محیط، وزن پارامترهای حذف‌شده به‌صورت پویا میان سایر پارامترهای فعال همان دسته تقسیم می‌شود.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="p-2">پارامتر</th>
                    <th className="p-2">دسته</th>
                    <th className="p-2">حداقل نمره</th>
                    <th className="p-2">حداکثر نمره</th>
                    {ENV_TYPES.map((et) => (
                      <th key={et} className="p-2 text-center">
                        {ENV_TYPE_LABELS[et]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {distPolicy.parameters.map((param, idx) => {
                    const catTitle =
                      distPolicy.categories.find((c) => c.id === param.categoryId)?.label ||
                      param.categoryId;
                    return (
                      <tr
                        key={param.key}
                        className="border-b border-slate-100 hover:bg-slate-50/70"
                      >
                        <td className="p-2 font-semibold text-slate-800">
                          {param.label}
                          {param.isStatistical && (
                            <span className="mr-1.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">
                              آماری
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-slate-500">{catTitle}</td>
                        <td className="p-2">
                          <input
                            type="number"
                            value={param.min}
                            onChange={(e) => {
                              const next = [...distPolicy.parameters];
                              next[idx] = { ...param, min: Number(e.target.value) };
                              setDistPolicy((p) => ({ ...p, parameters: next }));
                            }}
                            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-bold"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            value={param.max}
                            onChange={(e) => {
                              const next = [...distPolicy.parameters];
                              next[idx] = { ...param, max: Number(e.target.value) };
                              setDistPolicy((p) => ({ ...p, parameters: next }));
                            }}
                            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-bold"
                          />
                        </td>
                        {ENV_TYPES.map((et) => (
                          <td key={et} className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(param.enabledByEnvType[et])}
                              onChange={(e) => {
                                const next = [...distPolicy.parameters];
                                next[idx] = {
                                  ...param,
                                  enabledByEnvType: {
                                    ...param.enabledByEnvType,
                                    [et]: e.target.checked,
                                  },
                                };
                                setDistPolicy((p) => ({ ...p, parameters: next }));
                              }}
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: STAT TIERS, PLATFORM/TOPIC BONUSES & DISTRIBUTOR AMIN */}
      {innerTab === 'dist_bonuses' && (
        <div className="space-y-5">
          {/* Platform & Topic Bonus Groups */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                ضرایب افزایشی بستر (پلتفرم) — اعمال ضربی روی امتیاز
              </h3>
              {distPolicy.platformMultipliers.map((grp, idx) => (
                <div
                  key={grp.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{grp.label}</span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-500">+</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={grp.bonusPercent}
                        onChange={(e) => {
                          const next = [...distPolicy.platformMultipliers];
                          next[idx] = { ...grp, bonusPercent: Number(e.target.value) };
                          setDistPolicy((p) => ({ ...p, platformMultipliers: next }));
                        }}
                        className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-emerald-700 text-center"
                      />
                      <span className="text-xs text-slate-500">٪</span>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={grp.items.join('، ')}
                    onChange={(e) => {
                      const next = [...distPolicy.platformMultipliers];
                      next[idx] = {
                        ...grp,
                        items: e.target.value
                          .split(/[،,]/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      };
                      setDistPolicy((p) => ({ ...p, platformMultipliers: next }));
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                ضرایب افزایشی موضوع فعالیت — اعمال ضربی روی امتیاز
              </h3>
              {distPolicy.topicMultipliers.map((grp, idx) => (
                <div
                  key={grp.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{grp.label}</span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-500">+</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={grp.bonusPercent}
                        onChange={(e) => {
                          const next = [...distPolicy.topicMultipliers];
                          next[idx] = { ...grp, bonusPercent: Number(e.target.value) };
                          setDistPolicy((p) => ({ ...p, topicMultipliers: next }));
                        }}
                        className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-indigo-700 text-center"
                      />
                      <span className="text-xs text-slate-500">٪</span>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={grp.items.join('، ')}
                    onChange={(e) => {
                      const next = [...distPolicy.topicMultipliers];
                      next[idx] = {
                        ...grp,
                        items: e.target.value
                          .split(/[،,]/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      };
                      setDistPolicy((p) => ({ ...p, topicMultipliers: next }));
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Member Tiers & View Tiers */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">پله‌های امتیاز تعداد اعضا</h3>
              {distPolicy.memberTiers.map((tier, idx) => (
                <div key={idx} className="grid grid-cols-3 gap-2 text-xs items-center">
                  <input
                    type="number"
                    value={tier.min}
                    onChange={(e) => {
                      const next = [...distPolicy.memberTiers];
                      next[idx] = { ...tier, min: Number(e.target.value) };
                      setDistPolicy((p) => ({ ...p, memberTiers: next }));
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1"
                    placeholder="از"
                  />
                  <input
                    type="number"
                    value={tier.max ?? ''}
                    placeholder="بی‌نهایت"
                    onChange={(e) => {
                      const next = [...distPolicy.memberTiers];
                      next[idx] = {
                        ...tier,
                        max: e.target.value === '' ? null : Number(e.target.value),
                      };
                      setDistPolicy((p) => ({ ...p, memberTiers: next }));
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1"
                  />
                  <input
                    type="number"
                    value={tier.score}
                    onChange={(e) => {
                      const next = [...distPolicy.memberTiers];
                      next[idx] = { ...tier, score: Number(e.target.value) };
                      setDistPolicy((p) => ({ ...p, memberTiers: next }));
                    }}
                    className="rounded-lg border border-indigo-200 bg-indigo-50/40 px-2 py-1 font-bold text-indigo-800"
                    placeholder="نمره"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">پله‌های امتیاز میانگین بازدید</h3>
              {distPolicy.viewTiers.map((tier, idx) => (
                <div key={idx} className="grid grid-cols-3 gap-2 text-xs items-center">
                  <input
                    type="number"
                    value={tier.min}
                    onChange={(e) => {
                      const next = [...distPolicy.viewTiers];
                      next[idx] = { ...tier, min: Number(e.target.value) };
                      setDistPolicy((p) => ({ ...p, viewTiers: next }));
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1"
                    placeholder="از"
                  />
                  <input
                    type="number"
                    value={tier.max ?? ''}
                    placeholder="بی‌نهایت"
                    onChange={(e) => {
                      const next = [...distPolicy.viewTiers];
                      next[idx] = {
                        ...tier,
                        max: e.target.value === '' ? null : Number(e.target.value),
                      };
                      setDistPolicy((p) => ({ ...p, viewTiers: next }));
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1"
                  />
                  <input
                    type="number"
                    value={tier.score}
                    onChange={(e) => {
                      const next = [...distPolicy.viewTiers];
                      next[idx] = { ...tier, score: Number(e.target.value) };
                      setDistPolicy((p) => ({ ...p, viewTiers: next }));
                    }}
                    className="rounded-lg border border-indigo-200 bg-indigo-50/40 px-2 py-1 font-bold text-indigo-800"
                    placeholder="نمره"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Distributor Amin Days & Cycle Settings */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              تنظیمات دوره ارزیابی، سقف امتیاز و روزهای امین توزیع‌گری
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600">سقف امتیاز کل</span>
                <input
                  type="number"
                  value={distPolicy.maxFinalScore}
                  onChange={(e) =>
                    setDistPolicy((p) => ({ ...p, maxFinalScore: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">دوره ارزیابی (ماه)</span>
                <input
                  type="number"
                  value={distPolicy.evaluationCycleMonths}
                  onChange={(e) =>
                    setDistPolicy((p) => ({
                      ...p,
                      evaluationCycleMonths: Number(e.target.value),
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">سقف روز امین در دوره</span>
                <input
                  type="number"
                  value={distPolicy.aminMaxDaysPerActivity}
                  onChange={(e) =>
                    setDistPolicy((p) => ({ ...p, aminMaxDaysPerActivity: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="text-emerald-700 font-semibold">روز هر گزارش (سطح الف)</span>
                <input
                  type="number"
                  value={distPolicy.aminDaysPerReportByGrade.A}
                  onChange={(e) =>
                    setDistPolicy((p) => ({
                      ...p,
                      aminDaysPerReportByGrade: {
                        ...p.aminDaysPerReportByGrade,
                        A: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-emerald-200 px-2.5 py-1.5 font-bold text-emerald-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sky-700 font-semibold">روز هر گزارش (سطح ب)</span>
                <input
                  type="number"
                  value={distPolicy.aminDaysPerReportByGrade.B}
                  onChange={(e) =>
                    setDistPolicy((p) => ({
                      ...p,
                      aminDaysPerReportByGrade: {
                        ...p.aminDaysPerReportByGrade,
                        B: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-sky-200 px-2.5 py-1.5 font-bold text-sky-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-amber-700 font-semibold">روز هر گزارش (سطح ج)</span>
                <input
                  type="number"
                  value={distPolicy.aminDaysPerReportByGrade.C}
                  onChange={(e) =>
                    setDistPolicy((p) => ({
                      ...p,
                      aminDaysPerReportByGrade: {
                        ...p.aminDaysPerReportByGrade,
                        C: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full rounded-xl border border-amber-200 px-2.5 py-1.5 font-bold text-amber-700"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: EXPIRY NOTIFICATIONS & RENEWAL SUBMISSIONS QUEUE */}
      {innerTab === 'expiry_notifications' && (
        <ExpiryNotificationsAdminPanel reviewerName={reviewerName} onNotify={onNotify} />
      )}

      {/* TAB 6: EVALUATOR WEIGHTS, POINTS ECONOMY & SPECIALIST BADGES */}
      {innerTab === 'peer_review_weights' && (
        <PeerReviewConfigAdminPanel reviewerName={reviewerName} onNotify={onNotify} />
      )}

      {/* TAB 7: DYNAMIC UI TEXTS, BUTTONS & CHARTER (DEVELOPER) */}
      {innerTab === 'ui_content' && (
        <UiContentAdminPanel reviewerName={reviewerName} onNotify={onNotify} />
      )}

      {/* TAB: USER ENTITY ROLES & OFFICIAL EXPERTS */}
      {innerTab === 'entity_roles' && (
        <UserEntityRolesAdminPanel reviewerName={reviewerName} onNotify={onNotify} />
      )}

      {/* TAB: SMART DOSSIER 301-SKILL CATALOG & ROLE WEIGHTS */}
      {innerTab === 'smart_dossier' && (
        <SmartDossierCoreSettingsPanel reviewerName={reviewerName} onNotify={onNotify} />
      )}

      {/* TAB 8: AI MODELS */}
      {innerTab === 'ai_models' && <AiModelsAdminWorkspace onNotify={onNotify} />}

      {/* TAB 9: TSMS SMS SETTINGS */}
      {innerTab === 'tsms' && <TsmsAdminWorkspace onNotify={onNotify} />}

      {/* TAB 10: BALE BOT SETTINGS */}
      {innerTab === 'bale' && <BaleAdminWorkspace onNotify={onNotify} />}

      {/* TAB 11: GAMIFICATION MANAGEMENT */}
      {innerTab === 'gamification' && <GamificationAdminWorkspace onNotify={onNotify} />}
    </div>
  );
};
