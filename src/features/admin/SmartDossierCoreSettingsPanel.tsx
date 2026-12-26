import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  FileText,
  History,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Trash2,
} from 'lucide-react';
import { smartDossierService } from '../../services/smart-dossier.service';
import {
  DEFAULT_CARD_PREVIEW_PARAMETERS,
  DEFAULT_SMART_CLARIFICATION_PLAYBOOK,
  DEFAULT_SMART_DOSSIER_POLICY,
  getCardPreviewParameters,
  validateWeightsSum100,
} from '../../lib/smart-dossier-engine';
import type {
  AiClassificationFeedbackRecord,
  CardParameterExtractionMode,
  CardPreviewComponentKey,
  CardPreviewParameterPolicy,
  CertaintyQuestionRule,
  CertaintyRuleScopeType,
  SmartClarificationPlaybook,
  SmartDossierAuditLogEntry,
  SmartDossierPolicyConfig,
  SmartDossierPolicyVersionSnapshot,
  SmartSkillCatalogEntry,
  WeightedCriteriaWeights,
} from '../../types/smart-dossier';

const CERTAINTY_SCOPE_LABELS: Record<CertaintyRuleScopeType, string> = {
  skill: 'مهارت',
  domain: 'حوزه تخصصی',
  role: 'نقش',
  environment: 'محیط فعالیت',
  date_experience: 'تاریخ و سابقه فعالیت',
  audience: 'مخاطب و گستره جغرافیایی',
  format: 'قالب و خروجی',
  participation: 'نوع مشارکت (فردی/گروهی)',
  topic: 'موضوع محتوایی',
};

const ALL_CERTAINTY_SCOPES: CertaintyRuleScopeType[] = [
  'skill',
  'domain',
  'role',
  'environment',
  'date_experience',
  'audience',
  'format',
  'participation',
  'topic',
];

interface SmartDossierCoreSettingsPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

type SubTab = 'weights' | 'catalog' | 'certainty_playbook' | 'templates_ai' | 'feedback';

export const SmartDossierCoreSettingsPanel: React.FC<SmartDossierCoreSettingsPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('weights');
  const [policy, setPolicy] = useState<SmartDossierPolicyConfig>(DEFAULT_SMART_DOSSIER_POLICY);
  const [catalog, setCatalog] = useState<SmartSkillCatalogEntry[]>([]);
  const [feedback, setFeedback] = useState<AiClassificationFeedbackRecord[]>([]);
  const [policyVersions, setPolicyVersions] = useState<SmartDossierPolicyVersionSnapshot[]>([]);
  const [auditLogs, setAuditLogs] = useState<SmartDossierAuditLogEntry[]>([]);
  const [rollingBackVersion, setRollingBackVersion] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changeReason, setChangeReason] = useState('');

  // Skill weight override draft
  const [overrideSkillId, setOverrideSkillId] = useState('');
  const [overrideWeights, setOverrideWeights] = useState<WeightedCriteriaWeights>({
    content: 30,
    medium: 15,
    quality: 35,
    impact: 20,
  });
  const [overrideReason, setOverrideReason] = useState('');

  // Catalog filter & inline editor
  const [catRoleFilter, setCatRoleFilter] = useState('all');
  const [catQuery, setCatQuery] = useState('');
  const [editingSkill, setEditingSkill] = useState<SmartSkillCatalogEntry | null>(null);
  const [savingSkill, setSavingSkill] = useState(false);

  // Certainty playbook filter
  const [playbookScopeFilter, setPlaybookScopeFilter] = useState<'all' | CertaintyRuleScopeType>('all');
  const [playbookSearch, setPlaybookSearch] = useState('');

  const playbook: SmartClarificationPlaybook =
    policy.clarificationPlaybook || DEFAULT_SMART_CLARIFICATION_PLAYBOOK;

  const cardPreviewParameters: CardPreviewParameterPolicy[] = useMemo(
    () => getCardPreviewParameters(policy),
    [policy]
  );

  const updatePlaybook = (patch: Partial<SmartClarificationPlaybook>) => {
    setPolicy((prev) => ({
      ...prev,
      clarificationPlaybook: {
        ...(prev.clarificationPlaybook || DEFAULT_SMART_CLARIFICATION_PLAYBOOK),
        ...patch,
      },
    }));
  };

  const updateCardPreviewParameter = (
    key: CardPreviewComponentKey,
    patch: Partial<CardPreviewParameterPolicy>
  ) => {
    const current = getCardPreviewParameters(policy);
    updatePlaybook({
      cardPreviewParameters: current.map((item) =>
        item.key === key ? { ...item, ...patch } : item
      ),
    });
  };

  const updatePlaybookRule = (ruleId: string, patch: Partial<CertaintyQuestionRule>) => {
    updatePlaybook({
      rules: playbook.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    });
  };

  const addNewPlaybookRule = (scopeType: CertaintyRuleScopeType) => {
    const defaultTargetByScope: Record<CertaintyRuleScopeType, string> = {
      role: 'آفرینشگر',
      domain: 'حوزه تخصصی جدید',
      skill: 'عنوان مهارت از کاتالوگ ۳۰۱',
      environment: 'محیط فعالیت جدید',
      date_experience: 'تاریخ و بازه فعالیت',
      audience: 'مخاطب و گستره جغرافیایی',
      format: 'قالب تولید و خروجی',
      participation: 'نوع مشارکت (فردی/گروهی)',
      topic: 'موضوع محتوایی فعالیت',
    };
    const newRule: CertaintyQuestionRule = {
      id: `rule-${scopeType}-${Date.now()}`,
      scopeType,
      targetName: defaultTargetByScope[scopeType],
      questionText: `برای تکمیل بخش «${CERTAINTY_SCOPE_LABELS[scopeType]}»، کدام گزینه با فعالیت شما مطابقت دارد؟`,
      reasonHint: 'با انتخاب گزینه دقیق، پیش‌نمایش کارت فعالیت شما کامل‌تر و دقیق‌تر ثبت می‌شود.',
      multiSelect: scopeType !== 'date_experience' && scopeType !== 'participation',
      options: [
        { id: `o-${Date.now()}-1`, label: 'گزینه اول', hint: 'توضیح کوتاه', mapsToFieldValue: '' },
        { id: `o-${Date.now()}-2`, label: 'گزینه دوم', hint: 'توضیح کوتاه', mapsToFieldValue: '' },
      ],
      evidencePrompt: playbook.defaultEvidencePrompt,
      enabled: true,
    };
    updatePlaybook({ rules: [newRule, ...playbook.rules] });
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [adminPol, cat, fb, logs] = await Promise.all([
        smartDossierService.getAdminPolicy(),
        smartDossierService.listCatalog(),
        smartDossierService.listAiFeedback(),
        smartDossierService.listAuditLogs().catch(() => [] as SmartDossierAuditLogEntry[]),
      ]);
      setPolicy(adminPol.policy);
      setPolicyVersions(adminPol.versions || []);
      setCatalog(cat);
      setFeedback(fb);
      setAuditLogs(logs);
    } catch (err) {
      onNotify(
        'error',
        'خطا در بارگذاری تنظیمات پرونده هوشمند',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRollbackToVersion = async (targetVersion: number) => {
    setRollingBackVersion(targetVersion);
    try {
      const res = await smartDossierService.rollbackPolicy(
        targetVersion,
        reviewerName || 'مدیر سامانه',
        `بازگشت دستی مدیر به نسخه ${targetVersion}`
      );
      setPolicy(res.policy);
      setPolicyVersions(res.versions || []);
      const logs = await smartDossierService.listAuditLogs().catch(() => []);
      setAuditLogs(logs);
      onNotify(
        'success',
        `بازگشت به نسخه ${targetVersion} انجام شد`,
        `نسخه جدید سیاست: ${res.policy.version} (پرامپت نسخه ${res.policy.promptVersion || 1})`
      );
    } catch (err) {
      onNotify(
        'error',
        'بازگشت نسخه ناموفق بود',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setRollingBackVersion(null);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (catRoleFilter !== 'all' && item.role !== catRoleFilter) return false;
      if (q) {
        const hay = `${item.id} ${item.role} ${item.domain} ${item.specialty} ${item.tendency} ${item.userLabel} ${item.searchKeywords} ${item.synonyms}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, catRoleFilter, catQuery]);

  const handleSavePolicy = async () => {
    if (!validateWeightsSum100(policy.baseWeights)) {
      onNotify('error', 'جمع وزن‌های پایه باید دقیقاً ۱۰۰ باشد');
      return;
    }
    for (const [role, w] of Object.entries(policy.roleWeights)) {
      if (!validateWeightsSum100(w)) {
        onNotify('error', `جمع وزن‌های نقش «${role}» باید دقیقاً ۱۰۰ باشد`);
        return;
      }
    }
    setSaving(true);
    try {
      const saved = await smartDossierService.savePolicy(
        policy,
        reviewerName || 'سوپرادمین',
        changeReason.trim() || undefined
      );
      setPolicy(saved);
      setChangeReason('');
      onNotify(
        'success',
        'تنظیمات پرونده هوشمند ذخیره شد',
        `نسخه فعلی: ${saved.version}`
      );
    } catch (err) {
      onNotify('error', 'خطا در ذخیره تنظیمات', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPolicy = async () => {
    if (!window.confirm('تمامی وزن‌ها، قالب‌های گزارش ۸ نقش و قواعد پرونده هوشمند به پیش‌فرض رسمی بازنشانی شوند؟')) {
      return;
    }
    setSaving(true);
    try {
      const saved = await smartDossierService.resetPolicy(reviewerName || 'سوپرادمین');
      setPolicy(saved);
      onNotify('info', 'تنظیمات پرونده هوشمند به پیش‌فرض رسمی بازنشانی شد');
    } catch (err) {
      onNotify('error', 'خطا در بازنشانی', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSkillOverride = () => {
    const sk = catalog.find((c) => c.id === overrideSkillId);
    if (!sk) {
      onNotify('error', 'لطفاً یک مهارت از کاتالوگ انتخاب کنید');
      return;
    }
    if (!validateWeightsSum100(overrideWeights)) {
      onNotify('error', 'جمع وزن‌های استثنای مهارت باید دقیقاً ۱۰۰ باشد');
      return;
    }
    if (!overrideReason.trim()) {
      onNotify('error', 'ذکر دلیل تعیین وزن اختصاصی برای مهارت الزامی است');
      return;
    }
    const nextOv = {
      id: `skov-${Date.now()}`,
      skillId: sk.id,
      skillLabel: sk.userLabel || sk.officialTitle,
      role: sk.role,
      weights: { ...overrideWeights },
      reason: overrideReason.trim(),
      version: policy.version + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: reviewerName || 'سوپرادمین',
    };
    setPolicy((prev) => ({
      ...prev,
      skillWeightOverrides: [
        nextOv,
        ...prev.skillWeightOverrides.filter((item) => item.skillId !== sk.id),
      ],
    }));
    setOverrideReason('');
    onNotify('info', 'استثنای وزن مهارت اضافه شد', 'برای ثبت نهایی دکمه «ذخیره تنظیمات پرونده هوشمند» را بزنید.');
  };

  const handleSaveEditedSkill = async () => {
    if (!editingSkill) return;
    setSavingSkill(true);
    try {
      const updated = await smartDossierService.updateCatalogEntry(editingSkill.id, editingSkill);
      setCatalog((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingSkill(null);
      onNotify('success', `مهارت ${updated.id} (${updated.userLabel}) ذخیره شد`);
    } catch (err) {
      onNotify('error', 'خطا در ویرایش مهارت', err instanceof Error ? err.message : '');
    } finally {
      setSavingSkill(false);
    }
  };

  const handleResetCatalog = async () => {
    if (!window.confirm('کاتالوگ مهارت‌ها به ۳۰۱ ردیف رسمی فایل اکسل بازنشانی شود؟')) return;
    setSaving(true);
    try {
      const entries = await smartDossierService.resetCatalog();
      setCatalog(entries);
      onNotify('success', `کاتالوگ رسمی با ${entries.length} مهارت بازنشانی شد`);
    } catch (err) {
      onNotify('error', 'خطا در بازنشانی کاتالوگ', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        در حال بارگذاری کاتالوگ ۳۰۱ مهارت و تنظیمات پرونده هوشمند...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-indigo-950">
            مدیریت پرونده هوشمند احراز و ارزیابی (کاتالوگ ۳۰۱ مهارت + وزن‌های نقش‌محور)
          </h3>
          <p className="text-xs text-indigo-800/80 mt-0.5">
            نسخه سیاست: {policy.version} · تعداد مهارت‌های کاتالوگ: {catalog.length} · آخرین ویرایش: {policy.updatedBy}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetPolicy}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            بازنشانی پیش‌فرض
          </button>
          <button
            type="button"
            onClick={handleSavePolicy}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات پرونده هوشمند'}
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['weights', 'جدول وزن‌های نقش/مهارت و بازه‌های سطح', Sliders],
            ['catalog', `کاتالوگ ۳۰۱ مهارت (${catalog.length})`, BookOpen],
            ['certainty_playbook', `فرآیند و سوالات قطعیت AI (${playbook.rules.length})`, Search],
            ['templates_ai', 'فرم گزارش ۸ نقش، قواعد مدارک و موتور AI', FileText],
            ['feedback', `بازخوردهای اصلاح هوش مصنوعی (${feedback.length})`, History],
          ] as Array<[SubTab, string, React.ElementType]>
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === key
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: WEIGHTS & LEVEL THRESHOLDS */}
      {subTab === 'weights' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-slate-900">
                جدول وزن‌های پایه و ۸ نقش رسمی (جمع هر ردیف باید دقیقاً ۱۰۰ باشد)
              </h4>
              <input
                type="text"
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                placeholder="دلیل تغییر وزن (برای ثبت در تاریخچه نسخه‌ها)..."
                className="w-full sm:w-72 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="p-2">سطح / نقش</th>
                    <th className="p-2">محتوا</th>
                    <th className="p-2">مدیوم</th>
                    <th className="p-2">کیفیت / مهارت</th>
                    <th className="p-2">اثرگذاری</th>
                    <th className="p-2">جمع</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Base Row */}
                  {(() => {
                    const sum =
                      policy.baseWeights.content +
                      policy.baseWeights.medium +
                      policy.baseWeights.quality +
                      policy.baseWeights.impact;
                    return (
                      <tr className="border-b border-slate-200 bg-indigo-50/40 font-bold">
                        <td className="p-2 text-indigo-900">پایه سامانه</td>
                        {(['content', 'medium', 'quality', 'impact'] as const).map((k) => (
                          <td key={k} className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={policy.baseWeights[k]}
                              onChange={(e) =>
                                setPolicy((p) => ({
                                  ...p,
                                  baseWeights: { ...p.baseWeights, [k]: Number(e.target.value) || 0 },
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center"
                            />
                          </td>
                        ))}
                        <td className={`p-2 font-extrabold ${sum === 100 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {sum}
                        </td>
                      </tr>
                    );
                  })()}

                  {/* 8 Roles */}
                  {Object.entries(policy.roleWeights).map(([roleName, w]) => {
                    const sum = w.content + w.medium + w.quality + w.impact;
                    return (
                      <tr key={roleName} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="p-2 font-bold text-slate-800">{roleName}</td>
                        {(['content', 'medium', 'quality', 'impact'] as const).map((k) => (
                          <td key={k} className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={w[k]}
                              onChange={(e) =>
                                setPolicy((p) => ({
                                  ...p,
                                  roleWeights: {
                                    ...p.roleWeights,
                                    [roleName]: {
                                      ...p.roleWeights[roleName],
                                      [k]: Number(e.target.value) || 0,
                                    },
                                  },
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center"
                            />
                          </td>
                        ))}
                        <td className={`p-2 font-extrabold ${sum === 100 ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {sum}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Skill-specific weight overrides */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-slate-900">
              استثنای وزن در سطح مهارت خاص (مثلاً شعر کلاسیک: محتوا ۳۰، مدیوم ۱۵، کیفیت ۳۵، اثرگذاری ۲۰)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-6 gap-2 text-xs">
              <select
                value={overrideSkillId}
                onChange={(e) => setOverrideSkillId(e.target.value)}
                className="md:col-span-2 rounded-xl border border-slate-300 px-2.5 py-2"
              >
                <option value="">انتخاب مهارت از کاتالوگ...</option>
                {catalog.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.id} · {sk.role} ← {sk.userLabel}
                  </option>
                ))}
              </select>
              {(['content', 'medium', 'quality', 'impact'] as const).map((k) => (
                <input
                  key={k}
                  type="number"
                  min={0}
                  max={100}
                  value={overrideWeights[k]}
                  onChange={(e) =>
                    setOverrideWeights((prev) => ({ ...prev, [k]: Number(e.target.value) || 0 }))
                  }
                  placeholder={k}
                  className="rounded-xl border border-slate-300 px-2 py-2 text-center font-bold"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="دلیل علمی/کارشناسی جداکردن وزن این مهارت از وزن نقش..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleAddSkillOverride}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                افزودن استثنای مهارت
              </button>
            </div>

            {policy.skillWeightOverrides.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {policy.skillWeightOverrides.map((ov) => (
                  <div
                    key={ov.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <strong>{ov.skillId} · {ov.skillLabel}</strong> ({ov.role}) — محتوا {ov.weights.content} / مدیوم {ov.weights.medium} / کیفیت {ov.weights.quality} / اثرگذاری {ov.weights.impact}
                      <div className="text-[11px] text-slate-500">دلیل: {ov.reason}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPolicy((p) => ({
                          ...p,
                          skillWeightOverrides: p.skillWeightOverrides.filter((x) => x.id !== ov.id),
                        }))
                      }
                      className="text-rose-600 hover:text-rose-800 p-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Level Thresholds */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-slate-900">بازه‌های سطح نتیجه (۰ تا ۱۰۰)</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-rose-700 font-bold">سقف احراز نشد (سطح د)</span>
                <input
                  type="number"
                  value={policy.levelThresholds.rejectMax}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      levelThresholds: { ...p.levelThresholds, rejectMax: Number(e.target.value) || 0 },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="text-amber-700 font-bold">سقف متوسط (سطح ج)</span>
                <input
                  type="number"
                  value={policy.levelThresholds.mediumMax}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      levelThresholds: { ...p.levelThresholds, mediumMax: Number(e.target.value) || 0 },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sky-700 font-bold">سقف خوب (سطح ب)</span>
                <input
                  type="number"
                  value={policy.levelThresholds.goodMax}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      levelThresholds: { ...p.levelThresholds, goodMax: Number(e.target.value) || 0 },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="text-emerald-700 font-bold">سقف عالی (سطح الف)</span>
                <input
                  type="number"
                  value={policy.levelThresholds.excellentMax}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      levelThresholds: { ...p.levelThresholds, excellentMax: Number(e.target.value) || 100 },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </label>
            </div>
          </div>

          {/* Weight Change Audit History */}
          {policy.weightHistory.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <h4 className="text-xs font-extrabold text-slate-900">تاریخچه تغییرات وزن (نسخه، دلیل و تاریخ)</h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                {policy.weightHistory.map((h) => (
                  <div key={h.id} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                    <strong>نسخه {h.version}</strong> · {h.target} · توسط {h.changedBy} ·{' '}
                    <span className="text-slate-600">{h.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: 301-SKILL CATALOG */}
      {subTab === 'catalog' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-2.5" />
                <input
                  type="text"
                  value={catQuery}
                  onChange={(e) => setCatQuery(e.target.value)}
                  placeholder="جستجو در ۳۰۱ مهارت (شناسه، عنوان، کلیدواژه، مترادف)..."
                  className="w-full rounded-xl border border-slate-300 pr-8 pl-3 py-1.5 text-xs"
                />
              </div>
              <select
                value={catRoleFilter}
                onChange={(e) => setCatRoleFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="all">همه نقش‌ها ({catalog.length})</option>
                {Object.keys(policy.roleWeights).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleResetCatalog}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              بازنشانی ۳۰۱ مهارت رسمی
            </button>
          </div>

          {editingSkill && (
            <div className="rounded-xl border-2 border-indigo-400 bg-indigo-50/40 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <strong className="text-indigo-950">
                  ویرایش کامل مهارت {editingSkill.id} — {editingSkill.userLabel}
                </strong>
                <button
                  type="button"
                  onClick={() => setEditingSkill(null)}
                  className="text-slate-500 hover:text-slate-800 font-bold"
                >
                  بستن ✕
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(
                  [
                    ['role', 'نقش'],
                    ['domain', 'حوزه تخصص'],
                    ['specialty', 'تخصص'],
                    ['tendency', 'گرایش / مهارت'],
                    ['officialTitle', 'عنوان رسمی'],
                    ['userLabel', 'نام قابل فهم برای کاربر'],
                    ['colloquialNames', 'نام‌های عامیانه'],
                    ['synonyms', 'مترادف‌ها'],
                    ['commonTypos', 'غلط‌های رایج املایی'],
                    ['searchKeywords', 'کلیدواژه‌های جستجو'],
                    ['followUpQuestion', 'سؤال تکمیلی رفع ابهام'],
                    ['requiredPortfolio', 'نمونه کار مورد نیاز'],
                  ] as Array<[keyof SmartSkillCatalogEntry, string]>
                ).map(([field, lbl]) => (
                  <label key={field} className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-700">{lbl}</span>
                    <input
                      type="text"
                      value={String(editingSkill[field] ?? '')}
                      onChange={(e) =>
                        setEditingSkill((prev) =>
                          prev ? { ...prev, [field]: e.target.value } : null
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    ['searchPriority', 'اولویت جستجو'],
                    ['revisionTier', 'رده (شیت ۹)'],
                    ['gradeAValue', 'مقدار سطح الف'],
                    ['gradeBValue', 'مقدار سطح ب'],
                    ['gradeCValue', 'مقدار سطح ج'],
                  ] as Array<[keyof SmartSkillCatalogEntry, string]>
                ).map(([field, lbl]) => (
                  <label key={field} className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-700">{lbl}</span>
                    <input
                      type="number"
                      value={editingSkill[field] === null || editingSkill[field] === undefined ? '' : Number(editingSkill[field])}
                      onChange={(e) =>
                        setEditingSkill((prev) =>
                          prev
                            ? {
                                ...prev,
                                [field]: e.target.value === '' ? null : Number(e.target.value),
                              }
                            : null
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSkill(null)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 font-semibold"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditedSkill}
                  disabled={savingSkill}
                  className="rounded-xl bg-indigo-600 px-4 py-1.5 font-bold text-white hover:bg-indigo-700"
                >
                  {savingSkill ? 'در حال ذخیره...' : 'ذخیره تغییرات مهارت'}
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-xs text-right border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-2">شناسه</th>
                  <th className="p-2">نقش</th>
                  <th className="p-2">مسیر (حوزه ← تخصص ← گرایش)</th>
                  <th className="p-2">نام کاربر</th>
                  <th className="p-2">رده / الف-ب-ج</th>
                  <th className="p-2">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filteredCatalog.slice(0, 120).map((sk) => (
                  <tr key={sk.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="p-2 font-mono font-bold text-indigo-700">{sk.id}</td>
                    <td className="p-2 font-semibold">{sk.role}</td>
                    <td className="p-2 text-slate-600">
                      {sk.domain} {sk.specialty ? `← ${sk.specialty}` : ''} {sk.tendency ? `← ${sk.tendency}` : ''}
                    </td>
                    <td className="p-2 font-bold text-slate-900">{sk.userLabel}</td>
                    <td className="p-2 text-[11px] text-slate-600">
                      رده {sk.revisionTier ?? '—'} ({sk.gradeAValue ?? '—'} / {sk.gradeBValue ?? '—'} / {sk.gradeCValue ?? '—'})
                    </td>
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() => setEditingSkill(sk)}
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-indigo-600 hover:text-white transition"
                      >
                        ویرایش
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredCatalog.length > 120 && (
              <p className="text-[11px] text-slate-500 p-2 text-center">
                نمایش ۱۲۰ مورد اول از {filteredCatalog.length} مهارت — برای دیدن بقیه از فیلتر نقش یا جستجو استفاده کنید.
              </p>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: 8 ROLE REPORT TEMPLATES, PRIVACY & AI CONFIG */}
      {subTab === 'templates_ai' && (
        <div className="space-y-4">
          {/* AI & Global switches */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <h4 className="font-extrabold text-slate-900">قواعد عمومی، حریم خصوصی و آستانه‌های هوش مصنوعی</h4>
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">متن هشدار حریم خصوصی پیش از بارگذاری مدارک</span>
              <input
                type="text"
                value={policy.privacyNoticeText}
                onChange={(e) => setPolicy((p) => ({ ...p, privacyNoticeText: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">حداقل اطمینان AI بدون سؤال تکمیلی (0..1)</span>
                <input
                  type="number"
                  step={0.05}
                  min={0.1}
                  max={0.99}
                  value={policy.aiMatching.minConfidence}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      aiMatching: { ...p.aiMatching, minConfidence: Number(e.target.value) || 0.72 },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">حاشیه ابهام بین دو مهارت نزدیک</span>
                <input
                  type="number"
                  step={0.02}
                  min={0.02}
                  max={0.5}
                  value={policy.aiMatching.ambiguityMargin}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      aiMatching: { ...p.aiMatching, ambiguityMargin: Number(e.target.value) || 0.12 },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </label>
              <div className="flex flex-col justify-center gap-2 pt-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={policy.skipInitialVerificationOnRenewal}
                    onChange={(e) =>
                      setPolicy((p) => ({
                        ...p,
                        skipInitialVerificationOnRenewal: e.target.checked,
                      }))
                    }
                  />
                  عدم نیاز به احراز اولیه مجدد در تمدید
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={policy.allowSharedMultiSkillReport}
                    onChange={(e) =>
                      setPolicy((p) => ({ ...p, allowSharedMultiSkillReport: e.target.checked }))
                    }
                  />
                  مجاز بودن گزارش مشترک چند مهارت
                </label>
              </div>
            </div>
          </div>

          {/* 8 Role Report Templates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {policy.roleReportTemplates.map((tpl, idx) => (
              <div key={tpl.role} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <strong className="text-indigo-900">{tpl.role}</strong>
                  <span className="text-[11px] text-slate-500">حداقل مدرک: {tpl.minDocuments}</span>
                </div>
                <input
                  type="text"
                  value={tpl.mainReportTitle}
                  onChange={(e) => {
                    const next = [...policy.roleReportTemplates];
                    next[idx] = { ...tpl, mainReportTitle: e.target.value };
                    setPolicy((p) => ({ ...p, roleReportTemplates: next }));
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-bold"
                />
                <textarea
                  rows={3}
                  value={tpl.requiredDocuments.join('\n')}
                  onChange={(e) => {
                    const next = [...policy.roleReportTemplates];
                    next[idx] = {
                      ...tpl,
                      requiredDocuments: e.target.value.split('\n').filter((line) => line.trim()),
                    };
                    setPolicy((p) => ({ ...p, roleReportTemplates: next }));
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px]"
                />
                <input
                  type="text"
                  value={tpl.verificationNote}
                  onChange={(e) => {
                    const next = [...policy.roleReportTemplates];
                    next[idx] = { ...tpl, verificationNote: e.target.value };
                    setPolicy((p) => ({ ...p, roleReportTemplates: next }));
                  }}
                  placeholder="توضیح احراز کارشناس..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 2.5: EDITABLE AI HYPOTHESIS-TO-CERTAINTY PLAYBOOK */}
      {subTab === 'certainty_playbook' && (
        <div className="space-y-4">
          {/* Global AI Process Settings */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">
                  فرآیند هوش مصنوعی برای تبدیل حدسیات به قطعیات
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  قوانین زیر مستقیماً در پرامپت و فیلتر سرور همیار هوشمند ثبت فعالیت اعمال می‌شوند. پس از ویرایش، دکمه «ذخیره تنظیمات پرونده هوشمند» را بزنید.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
                <span>حداکثر سوالات مرحله اول:</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={playbook.maxQuestions}
                  onChange={(e) =>
                    updatePlaybook({
                      maxQuestions: Math.max(1, Math.min(4, Number(e.target.value) || 2)),
                    })
                  }
                  className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.forbidRoleNameQuestions}
                  onChange={(e) => updatePlaybook({ forbidRoleNameQuestions: e.target.checked })}
                />
                <span>ممنوعیت پرسیدن نام نقش یا کاتالوگ از کاربر («نقش تو چیه؟»)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.preferLinkOverPlatformQuestion}
                  onChange={(e) =>
                    updatePlaybook({ preferLinkOverPlatformQuestion: e.target.checked })
                  }
                />
                <span>دریافت لینک محیط به‌جای سؤال چندگزینه‌ای پلتفرم (ایتا/اینستا...)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.forbidExperienceQuestions}
                  onChange={(e) => updatePlaybook({ forbidExperienceQuestions: e.target.checked })}
                />
                <span>حذف سوالات کلیشه‌ای سابقه فعالیت (کمتر از ۱ سال / ۱ تا ۵ سال)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.autoCrawlSubmittedLinks}
                  onChange={(e) => updatePlaybook({ autoCrawlSubmittedLinks: e.target.checked })}
                />
                <span>بررسی خودکار لینک‌های ارسالی کاربر با کرالر (پلتفرم، اعضا، نرخ انتشار)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.stripEnglishEnumLeaks !== false}
                  onChange={(e) => updatePlaybook({ stripEnglishEnumLeaks: e.target.checked })}
                />
                <span>پاکسازی و فارسی‌سازی خودکار کدهای انگلیسی (art_production، SK-xxx و...)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.forbidFabricatedExperience !== false}
                  onChange={(e) => updatePlaybook({ forbidFabricatedExperience: e.target.checked })}
                />
                <span>جلوگیری از حدس سابقه جعلی («کمتر از یک سال») در نبود تاریخ یا شاهد واقعی</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.requireExplicitOwnershipDisclaimer !== false}
                  onChange={(e) =>
                    updatePlaybook({ requireExplicitOwnershipDisclaimer: e.target.checked })
                  }
                />
                <span>تفکیک صریح شناسایی لینک توسط کرالر از «احراز مالکیت محیط» در میزکار</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={playbook.showVerificationChecklistInPreview !== false}
                  onChange={(e) =>
                    updatePlaybook({ showVerificationChecklistInPreview: e.target.checked })
                  }
                />
                <span>نمایش چک‌لیست گام بعدی احراز مالکیت و مهارت در کارت پیش‌نمایش</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-700">
                  آستانه ممبر کانال برای افزودن خودکار نقش «توزیعگر»:
                </span>
                <input
                  type="number"
                  min={0}
                  value={playbook.minChannelMembersForDistributorRole ?? 500}
                  onChange={(e) =>
                    updatePlaybook({
                      minChannelMembersForDistributorRole: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-700">
                  آستانه پست هفتگی کانال برای افزودن خودکار نقش «توزیعگر»:
                </span>
                <input
                  type="number"
                  min={0}
                  value={playbook.minWeeklyPostsForDistributorRole ?? 3}
                  onChange={(e) =>
                    updatePlaybook({
                      minWeeklyPostsForDistributorRole: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-700">
                پرامپت سیستمی مرحله ۱ (تحلیل اولیه، استخراج استاندارد فارسی و مسیر ۴ سطحی کاتالوگ ۳۰۱):
              </label>
              <textarea
                rows={5}
                value={
                  playbook.systemPromptPass1 ??
                  DEFAULT_SMART_CLARIFICATION_PLAYBOOK.systemPromptPass1 ??
                  ''
                }
                onChange={(e) => updatePlaybook({ systemPromptPass1: e.target.value })}
                className="w-full rounded-xl border border-indigo-200 bg-indigo-50/20 p-2.5 text-xs leading-6"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-700">
                پرامپت سیستمی مرحله ۲ (قطعی‌سازی کارت پس از پاسخ‌های کاربر و کرال لینک‌ها):
              </label>
              <textarea
                rows={3}
                value={
                  playbook.systemPromptPass2 ??
                  DEFAULT_SMART_CLARIFICATION_PLAYBOOK.systemPromptPass2 ??
                  ''
                }
                onChange={(e) => updatePlaybook({ systemPromptPass2: e.target.value })}
                className="w-full rounded-xl border border-indigo-200 bg-indigo-50/20 p-2.5 text-xs leading-6"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-700">
                دستورالعمل فرآیند تبدیل حدسیات به قطعیات (تزریق مستقیم به پرامپت سیستم):
              </label>
              <textarea
                rows={4}
                value={playbook.processPromptRules}
                onChange={(e) => updatePlaybook({ processPromptRules: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs leading-6"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-700">
                متن پیش‌فرض درخواست لینک/مستندات (وقتی کاربر لینک یا فایلی نداده است):
              </label>
              <input
                type="text"
                value={playbook.defaultEvidencePrompt}
                onChange={(e) => updatePlaybook({ defaultEvidencePrompt: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Card Preview Parameters Matrix (All 9 Components Shown on Activity Card Preview) */}
          <div className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">
                  ماتریس پارامترهای همه مؤلفه‌های پیش‌نمایش کارت فعالیت ({cardPreviewParameters.length} مؤلفه)
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  تنظیم دقیق نحوه استخراج، حد اطمینان، الزامی‌بودن و سؤال تکمیلی برای نقش‌ـ‌مهارت، محیط، تاریخ فعالیت، مخاطب، قالب، مشارکت، موضوع، مستندات و آمار.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updatePlaybook({
                    cardPreviewParameters: DEFAULT_CARD_PREVIEW_PARAMETERS.map((p) => ({
                      ...p,
                      defaultOptions: [...p.defaultOptions],
                    })),
                  })
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>بازنشانی پیش‌فرض مؤلفه‌ها</span>
              </button>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {cardPreviewParameters.map((param) => (
                <div
                  key={param.key}
                  className={`rounded-xl border p-3 space-y-2.5 ${
                    param.enabled
                      ? 'border-slate-200 bg-slate-50/70'
                      : 'border-slate-200 bg-slate-100/60 opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-brand-primary">{param.label}</div>
                    <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                      <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={param.enabled}
                          onChange={(e) =>
                            updateCardPreviewParameter(param.key, { enabled: e.target.checked })
                          }
                        />
                        <span>فعال</span>
                      </label>
                      <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={param.requiredForPreview}
                          onChange={(e) =>
                            updateCardPreviewParameter(param.key, {
                              requiredForPreview: e.target.checked,
                            })
                          }
                        />
                        <span>الزامی در کارت</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600">
                        روش استخراج و قطعیت:
                      </label>
                      <select
                        value={param.extractionMode}
                        onChange={(e) =>
                          updateCardPreviewParameter(param.key, {
                            extractionMode: e.target.value as CardParameterExtractionMode,
                          })
                        }
                        className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                      >
                        <option value="auto_only">فقط استخراج خودکار (بدون سؤال)</option>
                        <option value="auto_then_ask">خودکار؛ در نبود/ابهام از کاربر بپرس</option>
                        <option value="always_confirm">همیشه از کاربر تأیید بگیر</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600">
                        حداقل اطمینان عبور بدون سؤال (٪):
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={param.minConfidencePercent}
                        onChange={(e) =>
                          updateCardPreviewParameter(param.key, {
                            minConfidencePercent: Math.max(
                              0,
                              Math.min(100, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-600">
                      دستورالعمل استخراج برای همیار هوشمند (Prompt):
                    </label>
                    <input
                      type="text"
                      value={param.aiExtractionHint}
                      onChange={(e) =>
                        updateCardPreviewParameter(param.key, {
                          aiExtractionHint: e.target.value,
                        })
                      }
                      className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[11px]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-600">
                      متن سؤال تکمیلی (در صورت نیاز به پرسش از کاربر):
                    </label>
                    <input
                      type="text"
                      value={param.fallbackQuestionText}
                      onChange={(e) =>
                        updateCardPreviewParameter(param.key, {
                          fallbackQuestionText: e.target.value,
                        })
                      }
                      className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[11px]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-slate-600">
                      گزینه‌های پیشنهادی (با «،» جدا کنید):
                    </label>
                    <input
                      type="text"
                      value={param.defaultOptions.join('، ')}
                      onChange={(e) =>
                        updateCardPreviewParameter(param.key, {
                          defaultOptions: e.target.value
                            .split(/[،,]/)
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[11px]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Per-Role / Domain / Skill / Environment / Date / Audience / Format / Participation / Topic Certainty Questions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-slate-900">
                  سوالات رسیدن به قطعیت به تفکیک نقش، مهارت، محیط، تاریخ، مخاطب و سایر مؤلفه‌ها
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  اولویت انتخاب خودکار در سرور: مهارت → حوزه تخصصی → نقش، به‌علاوه قوانین اختصاصی محیط، تاریخ فعالیت، مخاطب، قالب، مشارکت و موضوع.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['skill', 'مهارت', 'bg-indigo-600 text-white hover:bg-indigo-700'],
                    ['domain', 'حوزه', 'border border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'],
                    ['role', 'نقش', 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'],
                    ['environment', 'محیط', 'border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100'],
                    ['date_experience', 'تاریخ/سابقه', 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'],
                    ['audience', 'مخاطب', 'border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'],
                    ['participation', 'مشارکت', 'border border-violet-300 bg-violet-50 text-violet-900 hover:bg-violet-100'],
                    ['format', 'قالب', 'border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'],
                    ['topic', 'موضوع', 'border border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'],
                  ] as Array<[CertaintyRuleScopeType, string, string]>
                ).map(([scopeKey, label, cls]) => (
                  <button
                    key={scopeKey}
                    type="button"
                    onClick={() => addNewPlaybookRule(scopeKey)}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-colors ${cls}`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={playbookSearch}
                onChange={(e) => setPlaybookSearch(e.target.value)}
                aria-label="جستجو در سوالات قطعیت"
                placeholder="جستجو در عنوان نقش، مهارت، محیط، مخاطب، تاریخ یا متن سؤال..."
                className="h-9 flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 text-xs"
              />
              <select
                value={playbookScopeFilter}
                onChange={(e) =>
                  setPlaybookScopeFilter(e.target.value as 'all' | CertaintyRuleScopeType)
                }
                aria-label="فیلتر سطح قانون"
                className="h-9 rounded-xl border border-slate-300 px-2.5 text-xs font-semibold"
              >
                <option value="all">همه مؤلفه‌ها ({playbook.rules.length})</option>
                {ALL_CERTAINTY_SCOPES.map((sc) => (
                  <option key={sc} value={sc}>
                    {CERTAINTY_SCOPE_LABELS[sc]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              {playbook.rules
                .filter((rule) => {
                  if (playbookScopeFilter !== 'all' && rule.scopeType !== playbookScopeFilter) {
                    return false;
                  }
                  const q = playbookSearch.trim().toLowerCase();
                  if (q) {
                    const hay = `${rule.targetName} ${rule.questionText} ${rule.evidencePrompt} ${CERTAINTY_SCOPE_LABELS[rule.scopeType] || ''}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                  }
                  return true;
                })
                .map((rule) => (
                  <div
                    key={rule.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      rule.enabled
                        ? 'border-slate-200 bg-slate-50/70'
                        : 'border-slate-200 bg-slate-100/60 opacity-65'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={rule.scopeType}
                        onChange={(e) =>
                          updatePlaybookRule(rule.id, {
                            scopeType: e.target.value as CertaintyRuleScopeType,
                          })
                        }
                        aria-label="نوع مؤلفه قانون"
                        className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-bold"
                      >
                        {ALL_CERTAINTY_SCOPES.map((sc) => (
                          <option key={sc} value={sc}>
                            {CERTAINTY_SCOPE_LABELS[sc]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={rule.targetName}
                        onChange={(e) =>
                          updatePlaybookRule(rule.id, { targetName: e.target.value })
                        }
                        placeholder="نام نقش، حوزه یا مهارت دقیق..."
                        className="h-8 flex-1 min-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900"
                      />
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={rule.multiSelect}
                          onChange={(e) =>
                            updatePlaybookRule(rule.id, { multiSelect: e.target.checked })
                          }
                        />
                        <span>چندانتخابی</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) =>
                            updatePlaybookRule(rule.id, { enabled: e.target.checked })
                          }
                        />
                        <span>فعال</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlaybook({
                            rules: playbook.rules.filter((r) => r.id !== rule.id),
                          })
                        }
                        aria-label={`حذف قانون ${rule.targetName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={rule.questionText}
                        onChange={(e) =>
                          updatePlaybookRule(rule.id, { questionText: e.target.value })
                        }
                        placeholder="متن سؤال رفتاری برای رسیدن به قطعیت..."
                        className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        value={rule.reasonHint}
                        onChange={(e) =>
                          updatePlaybookRule(rule.id, { reasonHint: e.target.value })
                        }
                        placeholder="توضیح کوتاه زیر سؤال..."
                        className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-600">
                          گزینه‌های رفتاری ({rule.options.length}):
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updatePlaybookRule(rule.id, {
                              options: [
                                ...rule.options,
                                { id: `o-${Date.now()}`, label: '', hint: '' },
                              ],
                            })
                          }
                          className="text-[11px] font-bold text-indigo-700 hover:underline"
                        >
                          + افزودن گزینه
                        </button>
                      </div>
                      {rule.options.map((opt, oIdx) => (
                        <div key={opt.id || oIdx} className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={opt.label}
                            onChange={(e) => {
                              const nextOpts = [...rule.options];
                              nextOpts[oIdx] = { ...opt, label: e.target.value };
                              updatePlaybookRule(rule.id, { options: nextOpts });
                            }}
                            placeholder="متن گزینه..."
                            className="h-8 flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-2 text-[11px]"
                          />
                          <input
                            type="text"
                            value={opt.hint || ''}
                            onChange={(e) => {
                              const nextOpts = [...rule.options];
                              nextOpts[oIdx] = { ...opt, hint: e.target.value };
                              updatePlaybookRule(rule.id, { options: nextOpts });
                            }}
                            placeholder="راهنمای کوتاه (اختیاری)"
                            className="h-8 flex-1 min-w-[140px] rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updatePlaybookRule(rule.id, {
                                options: rule.options.filter((_, i) => i !== oIdx),
                              })
                            }
                            aria-label="حذف گزینه"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-600">
                        متن درخواست لینک/مستندات اختصاصی این نقش/حوزه/مهارت:
                      </span>
                      <input
                        type="text"
                        value={rule.evidencePrompt}
                        onChange={(e) =>
                          updatePlaybookRule(rule.id, { evidencePrompt: e.target.value })
                        }
                        className="h-9 w-full rounded-lg border border-indigo-200 bg-white px-2.5 text-[11px]"
                      />
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: AI CLASSIFICATION FEEDBACK + POLICY VERSIONS / ROLLBACK + AUDIT LOG */}
      {subTab === 'feedback' && (
        <div className="space-y-4">
          {/* Policy & Prompt Versions + Rollback */}
          <div className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <History className="h-4 w-4 text-indigo-600" />
                <span>تاریخچه نسخه‌های سیاست و پرامپت (امکان Rollback ایمن)</span>
              </h4>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                نسخه فعلی: v{policy.version} · پرامپت: p{policy.promptVersion || 1}
              </span>
            </div>
            {policyVersions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                هنوز نسخه ذخیره‌شده‌ای ثبت نشده است. با اولین ذخیره سیاست، اسنپ‌شات نسخه برای بازگشت ایجاد می‌شود.
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {policyVersions.map((pv) => (
                  <div
                    key={pv.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-800">
                        نسخه {pv.version} (پرامپت نسخه {pv.promptVersion}) — {pv.changedBy}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {pv.changeReason || 'بدون توضیح'} ·{' '}
                        {new Date(pv.createdAt).toLocaleString('fa-IR')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={rollingBackVersion !== null}
                      onClick={() => void handleRollbackToVersion(pv.version)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-300 bg-white px-3 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>
                        {rollingBackVersion === pv.version ? 'در حال بازگشت...' : 'بازگشت به این نسخه'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Log */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-slate-900">
              گزارش ممیزی (Audit Log) تصمیم‌های AI، پاسخ کاربران، مالکیت و کارشناسان
            </h4>
            {auditLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                هنوز رویداد ممیزی ثبت نشده است.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto text-[11px]">
                {auditLogs.slice(0, 30).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="text-slate-800">
                      <span className="font-bold text-indigo-700">[{log.eventType}]</span>{' '}
                      {log.summary}
                    </div>
                    <div className="text-slate-500">
                      {log.actorId} · v{log.policyVersion}/p{log.promptVersion} ·{' '}
                      {new Date(log.createdAt).toLocaleString('fa-IR')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-slate-900">
              بازخوردهای اصلاح مسیر مهارت توسط کارشناسان (جهت آموزش و بهبود مدل هوش مصنوعی)
            </h4>
            {feedback.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                هنوز اصلاحیه‌ای روی خروجی هوش مصنوعی ثبت نشده است. هر زمان کارشناس مسیر مهارت یک پرونده را اصلاح کند، اینجا ذخیره می‌شود.
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {feedback.map((fb) => (
                  <div key={fb.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>پرونده: {fb.caseId} · کارشناس: {fb.expertName}</span>
                      <span>{new Date(fb.createdAt).toLocaleDateString('fa-IR')}</span>
                    </div>
                    <div className="text-slate-800">ورودی کاربر: «{fb.inputText}»</div>
                    <div className="text-[11px]">
                      <span className="text-rose-700">پیش‌بینی AI: {fb.aiPredictedSkillId} ({fb.aiPredictedPath})</span>
                      {' ← '}
                      <span className="text-emerald-700 font-bold">اصلاح کارشناس: {fb.expertCorrectedSkillId} ({fb.expertCorrectedPath})</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
