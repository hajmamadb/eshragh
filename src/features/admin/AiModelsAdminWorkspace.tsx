import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  Plus,
  Power,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { normalizePersianText, toPersianDigits } from '../../lib/normalization';
import {
  createAiModel,
  deleteAiModel,
  discoverAiModels,
  fetchAiModels,
  setDefaultAiModel,
  testAiModel,
  toggleAiModel,
  updateAiModel,
} from '../../services/ai-models.service';
import {
  AiApiMode,
  AiDiscoveredModel,
  AiModelPreset,
  AiModelProvider,
  AiModelPublicConfig,
  AiModelsSummary,
  GAPGPT_DEFAULT_BASE_URL,
  GAPGPT_MODEL_PRESETS,
  ISMC_DEFAULT_BASE_URL,
  OPENAI_DEFAULT_BASE_URL,
} from '../../types/ai-model';

interface AiModelsAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

type ModelFilterTab = 'all' | 'enabled' | 'disabled' | 'gapgpt';

interface ModelFormState {
  name: string;
  provider: AiModelProvider;
  modelId: string;
  baseUrl: string;
  apiMode: AiApiMode;
  apiKey: string;
  clearApiKey: boolean;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  temperature: number;
  maxTokens: number;
  supportsVision: boolean;
  supportsJsonMode: boolean;
  disableThinking: boolean;
  notes: string;
}

const PROVIDER_META: Record<
  AiModelProvider,
  { label: string; badgeClass: string; defaultBaseUrl: string }
> = {
  gapgpt: {
    label: 'گپ‌جی‌پی‌تی (GapGPT v2)',
    badgeClass: 'bg-brand-tertiary/15 text-brand-primary border-brand-tertiary/40',
    defaultBaseUrl: GAPGPT_DEFAULT_BASE_URL,
  },
  openai: {
    label: 'OpenAI رسمی',
    badgeClass: 'bg-ui-primary-soft text-brand-primary border-ui-border-strong',
    defaultBaseUrl: OPENAI_DEFAULT_BASE_URL,
  },
  ismc: {
    label: 'ISMC (قدیمی)',
    badgeClass: 'bg-ui-subtle text-status-gray border-ui-border',
    defaultBaseUrl: ISMC_DEFAULT_BASE_URL,
  },
  custom: {
    label: 'درگاه سفارشی OpenAI',
    badgeClass: 'bg-ui-gold-soft text-brand-primary border-brand-gold-light',
    defaultBaseUrl: 'https://api.gapgpt.ir/v1',
  },
};

function createEmptyForm(preset?: AiModelPreset): ModelFormState {
  if (preset) {
    return {
      name: preset.name,
      provider: preset.provider,
      modelId: preset.modelId,
      baseUrl: preset.baseUrl,
      apiMode: preset.apiMode,
      apiKey: '',
      clearApiKey: false,
      enabled: true,
      isDefault: false,
      priority: 20,
      temperature: preset.temperature,
      maxTokens: preset.maxTokens,
      supportsVision: preset.supportsVision,
      supportsJsonMode: preset.supportsJsonMode,
      disableThinking: preset.disableThinking,
      notes: preset.notes,
    };
  }
  return {
    name: '',
    provider: 'gapgpt',
    modelId: 'gpt-4o-mini',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'chat_completions',
    apiKey: '',
    clearApiKey: false,
    enabled: true,
    isDefault: false,
    priority: 20,
    temperature: 0.2,
    maxTokens: 2048,
    supportsVision: true,
    supportsJsonMode: true,
    disableThinking: false,
    notes: '',
  };
}

export const AiModelsAdminWorkspace: React.FC<AiModelsAdminWorkspaceProps> = ({ onNotify }) => {
  const [models, setModels] = useState<AiModelPublicConfig[]>([]);
  const [summary, setSummary] = useState<AiModelsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<ModelFilterTab>('all');

  const [busyIds, setBusyIds] = useState<Record<string, string>>({});
  const [deleteCandidate, setDeleteCandidate] = useState<AiModelPublicConfig | null>(null);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<AiModelPublicConfig | null>(null);
  const [form, setForm] = useState<ModelFormState>(() => createEmptyForm());
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Remote /v1/models discovery state inside modal
  const [discovering, setDiscovering] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<AiDiscoveredModel[]>([]);
  const [discoverSearch, setDiscoverSearch] = useState('');

  const loadModels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAiModels();
      setModels(data.models);
      setSummary(data.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت مدل‌های هوش مصنوعی.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  const filteredModels = useMemo(() => {
    const normQ = normalizePersianText(searchQuery);
    return models.filter((m) => {
      if (filterTab === 'enabled' && !m.enabled) return false;
      if (filterTab === 'disabled' && m.enabled) return false;
      if (filterTab === 'gapgpt' && m.provider !== 'gapgpt') return false;
      if (normQ) {
        const hay = normalizePersianText(
          `${m.name} ${m.modelId} ${m.baseUrl} ${m.provider} ${m.notes}`
        );
        if (!hay.includes(normQ)) return false;
      }
      return true;
    });
  }, [models, searchQuery, filterTab]);

  const filteredDiscovered = useMemo(() => {
    const q = discoverSearch.trim().toLowerCase();
    if (!q) return discoveredModels.slice(0, 60);
    return discoveredModels
      .filter(
        (m) =>
          m.id.toLowerCase().includes(q) ||
          (m.ownedBy && m.ownedBy.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [discoveredModels, discoverSearch]);

  const openAddModal = (preset?: AiModelPreset) => {
    setEditingModel(null);
    setForm(createEmptyForm(preset));
    setShowApiKey(false);
    setDiscoveredModels([]);
    setDiscoverSearch('');
    setModalOpen(true);
  };

  const openEditModal = (model: AiModelPublicConfig) => {
    setEditingModel(model);
    setForm({
      name: model.name,
      provider: model.provider,
      modelId: model.modelId,
      baseUrl: model.baseUrl,
      apiMode: model.apiMode,
      apiKey: '',
      clearApiKey: false,
      enabled: model.enabled,
      isDefault: model.isDefault,
      priority: model.priority,
      temperature: model.temperature,
      maxTokens: model.maxTokens,
      supportsVision: model.supportsVision,
      supportsJsonMode: model.supportsJsonMode,
      disableThinking: model.disableThinking,
      notes: model.notes,
    });
    setShowApiKey(false);
    setDiscoveredModels([]);
    setDiscoverSearch('');
    setModalOpen(true);
  };

  const handleProviderChange = (nextProvider: AiModelProvider) => {
    setForm((prev) => {
      const prevDefault = PROVIDER_META[prev.provider].defaultBaseUrl;
      const shouldReplaceBase =
        !prev.baseUrl.trim() || prev.baseUrl.trim() === prevDefault;
      return {
        ...prev,
        provider: nextProvider,
        baseUrl: shouldReplaceBase
          ? PROVIDER_META[nextProvider].defaultBaseUrl
          : prev.baseUrl,
        disableThinking: nextProvider === 'ismc' ? true : prev.disableThinking,
      };
    });
  };

  const handleDiscoverModels = async () => {
    const hasKeyInInput = form.apiKey.trim().length > 0;
    const canUseStoredKey = Boolean(editingModel?.hasApiKey && !form.clearApiKey);
    if (!hasKeyInInput && !canUseStoredKey) {
      onNotify(
        'error',
        'کلید API لازم است',
        'ابتدا کلید API گپ‌جی‌پی‌تی یا OpenAI را وارد کنید تا لیست مدل‌ها از /v1/models دریافت شود.'
      );
      return;
    }

    setDiscovering(true);
    try {
      const res = await discoverAiModels({
        baseUrl: form.baseUrl.trim() || GAPGPT_DEFAULT_BASE_URL,
        apiKey: hasKeyInInput ? form.apiKey.trim() : undefined,
        modelRecordId: !hasKeyInInput && editingModel ? editingModel.id : undefined,
      });
      setDiscoveredModels(res.models);
      onNotify(
        'success',
        'فهرست مدل‌ها دریافت شد',
        `${toPersianDigits(res.count)} مدل از درگاه ${res.baseUrl} بارگذاری شد.`
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در دریافت لیست مدل‌ها',
        err instanceof Error ? err.message : 'اتصال به /v1/models ناموفق بود.'
      );
    } finally {
      setDiscovering(false);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.modelId.trim() || !form.baseUrl.trim()) {
      onNotify(
        'error',
        'فیلدهای الزامی ناقص هستند',
        'عنوان نمایشی، شناسه مدل (Model ID) و آدرس پایه (Base URL) را تکمیل کنید.'
      );
      return;
    }

    setIsSaving(true);
    try {
      if (editingModel) {
        const res = await updateAiModel(editingModel.id, {
          name: form.name.trim(),
          provider: form.provider,
          modelId: form.modelId.trim(),
          baseUrl: form.baseUrl.trim(),
          apiMode: form.apiMode,
          apiKey: form.apiKey.trim() ? form.apiKey.trim() : undefined,
          clearApiKey: form.clearApiKey,
          enabled: form.enabled,
          isDefault: form.isDefault,
          priority: form.priority,
          temperature: form.temperature,
          maxTokens: form.maxTokens,
          supportsVision: form.supportsVision,
          supportsJsonMode: form.supportsJsonMode,
          disableThinking: form.disableThinking,
          notes: form.notes.trim(),
        });
        setModels(res.models);
        setSummary(res.summary);
        onNotify('success', 'مدل ویرایش شد', `تنظیمات «${res.model.name}» با موفقیت ذخیره شد.`);
      } else {
        const res = await createAiModel({
          name: form.name.trim(),
          provider: form.provider,
          modelId: form.modelId.trim(),
          baseUrl: form.baseUrl.trim(),
          apiMode: form.apiMode,
          apiKey: form.apiKey.trim(),
          enabled: form.enabled,
          isDefault: form.isDefault,
          priority: form.priority,
          temperature: form.temperature,
          maxTokens: form.maxTokens,
          supportsVision: form.supportsVision,
          supportsJsonMode: form.supportsJsonMode,
          disableThinking: form.disableThinking,
          notes: form.notes.trim(),
        });
        setModels(res.models);
        setSummary(res.summary);
        onNotify('success', 'مدل جدید اضافه شد', `مدل «${res.model.name}» در سامانه ثبت شد.`);
      }
      setModalOpen(false);
    } catch (err) {
      onNotify(
        'error',
        'خطا در ذخیره مدل',
        err instanceof Error ? err.message : 'عملیات ذخیره ناموفق بود.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleEnabled = async (model: AiModelPublicConfig) => {
    setBusyIds((prev) => ({ ...prev, [model.id]: 'toggle' }));
    try {
      const nextEnabled = !model.enabled;
      const res = await toggleAiModel(model.id, nextEnabled);
      setModels(res.models);
      setSummary(res.summary);
      onNotify(
        nextEnabled ? 'success' : 'info',
        nextEnabled ? 'مدل فعال شد' : 'مدل غیرفعال شد',
        `وضعیت مدل «${model.name}» به ${nextEnabled ? 'فعال' : 'غیرفعال'} تغییر یافت.`
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در تغییر وضعیت',
        err instanceof Error ? err.message : 'تغییر وضعیت مدل انجام نشد.'
      );
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[model.id];
        return next;
      });
    }
  };

  const handleSetDefault = async (model: AiModelPublicConfig) => {
    setBusyIds((prev) => ({ ...prev, [model.id]: 'default' }));
    try {
      const res = await setDefaultAiModel(model.id);
      setModels(res.models);
      setSummary(res.summary);
      onNotify(
        'success',
        'مدل پیش‌فرض تغییر کرد',
        `«${model.name}» به‌عنوان مدل پیش‌فرض تحلیل‌های سامانه تنظیم شد.`
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در تنظیم پیش‌فرض',
        err instanceof Error ? err.message : 'امکان تنظیم مدل پیش‌فرض نبود.'
      );
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[model.id];
        return next;
      });
    }
  };

  const handleTestConnection = async (model: AiModelPublicConfig) => {
    setBusyIds((prev) => ({ ...prev, [model.id]: 'test' }));
    try {
      const res = await testAiModel(model.id);
      setModels(res.models);
      setSummary(res.summary);
      if (res.result.ok) {
        onNotify('success', `اتصال «${model.modelId}» موفق بود`, res.result.message);
      } else {
        onNotify('error', `خطا در اتصال «${model.modelId}»`, res.result.message);
      }
    } catch (err) {
      onNotify(
        'error',
        'خطا در تست اتصال',
        err instanceof Error ? err.message : 'امکان بررسی اتصال مدل فراهم نشد.'
      );
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[model.id];
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;
    const target = deleteCandidate;
    setBusyIds((prev) => ({ ...prev, [target.id]: 'delete' }));
    try {
      const res = await deleteAiModel(target.id);
      setModels(res.models);
      setSummary(res.summary);
      setDeleteCandidate(null);
      onNotify('info', 'مدل حذف شد', `مدل «${target.name}» از فهرست حذف گردید.`);
    } catch (err) {
      onNotify(
        'error',
        'خطا در حذف مدل',
        err instanceof Error ? err.message : 'حذف مدل با خطا مواجه شد.'
      );
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }
  };

  return (
    <div className="space-y-5" data-eshragh-module="AiModelsAdminWorkspace" data-eshragh-section="ai-models-workspace">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-status-gray">کل مدل‌های ثبت‌شده</div>
            <div className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
              {toPersianDigits(summary?.totalCount ?? models.length)}
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-ui-primary-soft text-brand-primary">
            <Cpu className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-status-gray">مدل‌های فعال و آماده</div>
            <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
              {toPersianDigits(summary?.readyCount ?? 0)}{' '}
              <span className="text-xs font-medium text-status-gray">
                / {toPersianDigits(summary?.enabledCount ?? 0)} فعال
              </span>
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-emerald-50 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-status-gray">مدل پیش‌فرض فعلی</div>
            <div className="mt-1 text-sm font-extrabold text-brand-primary truncate" dir="ltr">
              {summary?.defaultModelId || 'تنظیم نشده'}
            </div>
            {summary?.defaultModelName && (
              <div className="text-[11px] text-status-gray truncate">
                {summary.defaultModelName}
              </div>
            )}
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ui-gold-soft text-brand-gold">
            <Star className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-status-gray">وضعیت مدل پیشین qwen38</div>
            <div
              className={`mt-1 text-sm font-extrabold ${
                summary?.qwen38Enabled ? 'text-amber-700' : 'text-status-gray'
              }`}
            >
              {summary?.qwen38Enabled ? 'فعال (توصیه نمی‌شود)' : 'غیرفعال شده'}
            </div>
          </div>
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${
              summary?.qwen38Enabled
                ? 'bg-amber-50 text-amber-700'
                : 'bg-ui-subtle text-status-gray'
            }`}
          >
            <Power className="h-5 w-5" />
          </div>
        </div>
      </section>

      {/* GapGPT Platform v2 & OpenAI Docs Quick Presets Panel */}
      <section className="rounded-[14px] border border-brand-tertiary/30 bg-brand-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-brand-tertiary" />
              <h2 className="text-sm font-extrabold text-brand-primary">
                اتصال سریع به پلتفرم گپ‌جی‌پی‌تی (GapGPT v2) و استاندارد OpenAI API
              </h2>
            </div>
            <p className="text-xs text-status-gray leading-6">
              مدل <code className="rounded bg-ui-subtle px-1.5 py-0.5 font-mono text-[11px]">qwen38</code> به‌صورت پیش‌فرض غیرفعال شده است.
              برای فعال‌سازی تحلیل هوشمند فعالیت‌ها، کلید API خود را از پنل گپ‌جی‌پی‌تی دریافت کرده و یکی از الگوهای آماده زیر را اضافه یا ویرایش کنید.
              آدرس پایه رسمی گپ‌جی‌پی‌تی:{' '}
              <code dir="ltr" className="rounded bg-ui-primary-soft px-1.5 py-0.5 font-mono text-[11px] text-brand-primary">
                {GAPGPT_DEFAULT_BASE_URL}
              </code>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="https://gapgpt.ir/platform-v2"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-ui-primary-soft px-3 text-xs font-bold text-brand-primary hover:opacity-90 transition-opacity"
            >
              <span>مستندات GapGPT v2</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="https://developers.openai.com/api/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-text hover:bg-ui-subtle transition-colors"
            >
              <span>مستندات OpenAI API</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Preset Quick-Add Chips */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-status-gray">
            افزودن سریع مدل‌های پیشنهادی گپ‌جی‌پی‌تی:
          </div>
          <div className="flex flex-wrap gap-2">
            {GAPGPT_MODEL_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => openAddModal(preset)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-ui-border bg-ui-subtle/70 px-3 py-1.5 text-xs font-semibold text-brand-primary hover:border-brand-tertiary hover:bg-ui-primary-soft transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>{preset.name.replace('گپ‌جی‌پی‌تی — ', '')}</span>
                <span
                  dir="ltr"
                  className="rounded bg-brand-surface px-1.5 py-0.5 font-mono text-[10px] text-status-gray"
                >
                  {preset.modelId}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Warning if no active model has API key */}
      {!loading && summary && summary.readyCount === 0 && (
        <div className="rounded-[12px] border border-amber-300 bg-amber-50/90 p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
          <div className="space-y-1">
            <div className="font-extrabold">
              هنوز هیچ مدل فعال با کلید API معتبر تنظیم نشده است
            </div>
            <p className="leading-5">
              برای اینکه تحلیل هوشمند فعالیت‌ها، تشخیص آمار کانال و پرسش و پاسخ تعاملی با مدل‌های گپ‌جی‌پی‌تی کار کند، روی دکمه «ویرایش» در کارت مدل گپ‌جی‌پی‌تی کلیک کنید (یا مدل جدید بسازید)، کلید API خود را ثبت کرده و وضعیت آن را روی «فعال» قرار دهید.
            </p>
          </div>
        </div>
      )}

      {/* Search, Filter & Primary Add Toolbar */}
      <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[210px] sm:w-[270px]">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در نام، شناسه مدل یا آدرس..."
              className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg ps-9 pe-3 text-xs text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-[10px] border border-ui-border bg-ui-subtle p-1">
            {(
              [
                ['all', 'همه'],
                ['enabled', 'فعال'],
                ['disabled', 'غیرفعال'],
                ['gapgpt', 'گپ‌جی‌پی‌تی'],
              ] as Array<[ModelFilterTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`h-8 rounded-[7px] px-3 text-xs font-bold transition-colors ${
                  filterTab === key
                    ? 'bg-brand-surface text-brand-primary shadow-xs'
                    : 'text-status-gray hover:text-brand-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadModels()}
            disabled={loading}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-text hover:bg-ui-subtle transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>بروزرسانی</span>
          </button>

          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface hover:opacity-95 transition-opacity"
          >
            <Plus className="h-4 w-4" />
            <span>افزودن مدل جدید</span>
          </button>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div className="rounded-[12px] border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadModels()}
            className="rounded-[8px] bg-red-600 px-3 py-1.5 font-bold text-white"
          >
            تلاش مجدد
          </button>
        </div>
      )}

      {/* Models List */}
      {loading ? (
        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-10 flex flex-col items-center justify-center gap-3 text-xs text-status-gray">
          <Loader2 className="h-6 w-6 animate-spin text-brand-primary" />
          <span>در حال بارگذاری تنظیمات مدل‌های هوش مصنوعی...</span>
        </div>
      ) : filteredModels.length === 0 ? (
        <div className="rounded-[12px] border border-ui-border bg-brand-surface p-10 text-center space-y-3">
          <Bot className="mx-auto h-8 w-8 text-status-gray" />
          <div className="text-sm font-bold text-brand-primary">مدلی با این فیلتر یافت نشد</div>
          <p className="text-xs text-status-gray">
            می‌توانید فیلترها را پاک کنید یا یک مدل گپ‌جی‌پی‌تی جدید اضافه نمایید.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filteredModels.map((model) => {
            const busyAction = busyIds[model.id];
            const providerInfo = PROVIDER_META[model.provider] || PROVIDER_META.custom;
            return (
              <article
                key={model.id}
                className={`rounded-[14px] border p-4 sm:p-5 transition-colors ${
                  model.enabled
                    ? model.isDefault
                      ? 'border-brand-tertiary bg-brand-surface shadow-xs'
                      : 'border-ui-border bg-brand-surface'
                    : 'border-ui-border bg-ui-subtle/50 opacity-85'
                }`}
              >
                <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                  {/* Left / Primary Info */}
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-extrabold text-brand-primary">
                        {model.name}
                      </h3>
                      <span
                        dir="ltr"
                        className="rounded-[8px] border border-ui-border bg-ui-subtle px-2 py-0.5 font-mono text-xs font-semibold text-brand-text"
                      >
                        {model.modelId}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${providerInfo.badgeClass}`}
                      >
                        {providerInfo.label}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-ui-border bg-brand-bg px-2 py-0.5 text-[11px] font-medium text-status-gray">
                        {model.apiMode === 'responses'
                          ? 'OpenAI Responses API'
                          : 'Chat Completions'}
                      </span>
                      {model.isDefault && model.enabled && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-ui-gold-soft border border-brand-gold-light px-2.5 py-0.5 text-[11px] font-extrabold text-brand-primary">
                          <Star className="h-3 w-3 text-brand-gold fill-brand-gold" />
                          <span>پیش‌فرض فعال</span>
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          model.enabled
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-200/80 text-slate-600 border border-slate-300'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            model.enabled ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {model.enabled ? 'فعال' : 'غیرفعال'}
                      </span>
                    </div>

                    {/* Endpoint & API Key Status */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 text-status-gray">
                        <span className="font-semibold">آدرس پایه:</span>
                        <code
                          dir="ltr"
                          className="rounded bg-brand-bg px-1.5 py-0.5 font-mono text-[11px] text-brand-text"
                        >
                          {model.baseUrl}
                        </code>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <KeyRound
                          className={`h-3.5 w-3.5 ${
                            model.hasApiKey ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        />
                        {model.hasApiKey ? (
                          <span className="text-emerald-700 font-semibold">
                            کلید API ثبت شده (
                            <code dir="ltr" className="font-mono text-[11px]">
                              {model.apiKeyMasked}
                            </code>
                            )
                          </span>
                        ) : (
                          <span className="text-amber-700 font-bold">
                            کلید API ثبت نشده است (برای استفاده ویرایش کنید)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Technical Badges */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray">
                      <span className="rounded-[7px] bg-brand-bg px-2 py-0.5 border border-ui-border">
                        سقف توکن: <strong className="text-brand-text">{toPersianDigits(model.maxTokens)}</strong>
                      </span>
                      <span className="rounded-[7px] bg-brand-bg px-2 py-0.5 border border-ui-border">
                        دما: <strong className="text-brand-text">{toPersianDigits(model.temperature)}</strong>
                      </span>
                      <span className="rounded-[7px] bg-brand-bg px-2 py-0.5 border border-ui-border">
                        اولویت: <strong className="text-brand-text">{toPersianDigits(model.priority)}</strong>
                      </span>
                      {model.supportsVision && (
                        <span className="rounded-[7px] bg-ui-primary-soft px-2 py-0.5 text-brand-primary font-semibold">
                          پشتیبانی تصویر (Vision)
                        </span>
                      )}
                      {model.supportsJsonMode && (
                        <span className="rounded-[7px] bg-ui-primary-soft px-2 py-0.5 text-brand-primary font-semibold">
                          JSON ساختاریافته
                        </span>
                      )}
                      {model.disableThinking && (
                        <span className="rounded-[7px] bg-ui-subtle px-2 py-0.5 text-status-gray font-semibold">
                          Thinking غیرفعال
                        </span>
                      )}
                    </div>

                    {model.notes && (
                      <p className="text-xs text-status-gray leading-5">{model.notes}</p>
                    )}

                    {/* Last Connectivity Test Result */}
                    {model.lastTestStatus && (
                      <div
                        className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[11px] font-medium ${
                          model.lastTestStatus === 'ok'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {model.lastTestStatus === 'ok' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="break-all">
                          آخرین تست اتصال: {model.lastTestMessage}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Right / Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 xl:justify-end">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleToggleEnabled(model)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-[9px] border px-3 text-xs font-bold transition-colors disabled:opacity-50 ${
                        model.enabled
                          ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      {busyAction === 'toggle' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Power className="h-3.5 w-3.5" />
                      )}
                      <span>{model.enabled ? 'غیرفعال کردن' : 'فعال کردن'}</span>
                    </button>

                    {!model.isDefault && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleSetDefault(model)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-brand-gold-light bg-ui-gold-soft px-3 text-xs font-bold text-brand-primary hover:opacity-90 transition-opacity disabled:opacity-50"
                      >
                        {busyAction === 'default' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Star className="h-3.5 w-3.5 text-brand-gold" />
                        )}
                        <span>پیش‌فرض</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyAction) || !model.hasApiKey}
                      onClick={() => void handleTestConnection(model)}
                      title={!model.hasApiKey ? 'ابتدا کلید API را ثبت کنید' : 'تست اتصال زنده به مدل'}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors disabled:opacity-45"
                    >
                      {busyAction === 'test' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-brand-tertiary" />
                      )}
                      <span>تست اتصال</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => openEditModal(model)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-text hover:bg-ui-subtle transition-colors disabled:opacity-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>ویرایش</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setDeleteCandidate(model)}
                      aria-label={`حذف مدل ${model.name}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-red-200 bg-red-50/80 px-2.5 text-xs font-bold text-red-700 hover:bg-red-100 transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">حذف</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Model Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/45 p-3 sm:p-5 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={editingModel ? 'ویرایش مدل هوش مصنوعی' : 'افزودن مدل هوش مصنوعی جدید'}
        >
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-[16px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-ui-border bg-brand-surface px-5 py-4">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-brand-tertiary" />
                <h3 className="text-sm sm:text-base font-extrabold text-brand-primary">
                  {editingModel ? `ویرایش مدل: ${editingModel.name}` : 'افزودن مدل هوش مصنوعی جدید'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-5 space-y-4 text-xs">
              {/* Provider Selector */}
              <div className="space-y-1.5">
                <label className="block font-bold text-brand-primary">ارائه‌دهنده (Provider)</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(PROVIDER_META) as AiModelProvider[]).map((provKey) => (
                    <button
                      key={provKey}
                      type="button"
                      onClick={() => handleProviderChange(provKey)}
                      className={`rounded-[10px] border px-2.5 py-2 text-xs font-bold transition-colors ${
                        form.provider === provKey
                          ? 'border-brand-primary bg-brand-primary text-brand-surface'
                          : 'border-ui-border bg-brand-bg text-brand-text hover:bg-ui-subtle'
                      }`}
                    >
                      {PROVIDER_META[provKey].label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Name & Base URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block font-bold text-brand-primary">عنوان نمایشی مدل *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="مثلاً: گپ‌جی‌پی‌تی — GPT-4o Mini"
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-brand-primary">
                    آدرس پایه (Base URL) *
                  </label>
                  <input
                    type="url"
                    required
                    dir="ltr"
                    value={form.baseUrl}
                    onChange={(e) => setForm((p) => ({ ...p, baseUrl: e.target.value }))}
                    placeholder="https://api.gapgpt.ir/v1"
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 font-mono text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* API Key */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-brand-primary">
                    کلید دسترسی (API Key — Bearer Token)
                  </label>
                  {editingModel?.hasApiKey && (
                    <span className="text-[11px] text-emerald-700 font-semibold">
                      کلید فعلی ذخیره شده ({editingModel.apiKeyMasked})
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    dir="ltr"
                    value={form.apiKey}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, apiKey: e.target.value, clearApiKey: false }))
                    }
                    placeholder={
                      editingModel?.hasApiKey
                        ? 'برای حفظ کلید فعلی خالی بگذارید یا کلید جدید وارد کنید...'
                        : 'sk-...'
                    }
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg ps-3 pe-10 font-mono text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label="نمایش یا مخفی کردن کلید"
                    className="absolute end-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-[7px] text-status-gray hover:bg-ui-subtle"
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {editingModel?.hasApiKey && (
                  <label className="inline-flex items-center gap-2 text-[11px] text-red-700 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={form.clearApiKey}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          clearApiKey: e.target.checked,
                          apiKey: e.target.checked ? '' : p.apiKey,
                        }))
                      }
                      className="rounded border-ui-border"
                    />
                    <span>پاک کردن کلید API فعلی</span>
                  </label>
                )}
              </div>

              {/* Model ID + Live Discovery */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-brand-primary">
                    شناسه مدل (Model ID) *
                  </label>
                  <button
                    type="button"
                    disabled={discovering}
                    onClick={() => void handleDiscoverModels()}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary hover:opacity-90 disabled:opacity-50"
                  >
                    {discovering ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 text-brand-tertiary" />
                    )}
                    <span>دریافت لیست مدل‌ها از درگاه (/v1/models)</span>
                  </button>
                </div>

                <input
                  type="text"
                  required
                  dir="ltr"
                  value={form.modelId}
                  onChange={(e) => setForm((p) => ({ ...p, modelId: e.target.value }))}
                  placeholder="gpt-4o-mini, gpt-4o, claude-sonnet-4-6, gemini-2.5-flash ..."
                  className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 font-mono text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                />

                {discoveredModels.length > 0 && (
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle/60 p-2.5 space-y-2">
                    <input
                      type="text"
                      value={discoverSearch}
                      onChange={(e) => setDiscoverSearch(e.target.value)}
                      placeholder="فیلتر سریع مدل‌های دریافت‌شده..."
                      className="h-8 w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 text-[11px] focus:border-brand-primary focus:outline-none"
                    />
                    <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5">
                      {filteredDiscovered.map((dm) => (
                        <button
                          key={dm.id}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              modelId: dm.id,
                              name: p.name.trim()
                                ? p.name
                                : `${PROVIDER_META[p.provider].label.split(' ')[0]} — ${dm.id}`,
                            }))
                          }
                          dir="ltr"
                          className={`rounded-[7px] border px-2 py-1 font-mono text-[11px] transition-colors ${
                            form.modelId === dm.id
                              ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                              : 'border-ui-border bg-brand-surface text-brand-text hover:border-brand-tertiary'
                          }`}
                        >
                          {dm.id}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* API Mode & Tuning */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block font-bold text-brand-primary">
                    پروتکل API (طبق مستندات OpenAI)
                  </label>
                  <select
                    value={form.apiMode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, apiMode: e.target.value as AiApiMode }))
                    }
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                  >
                    <option value="chat_completions">
                      Chat Completions (/v1/chat/completions) — پیشنهادی GapGPT
                    </option>
                    <option value="responses">
                      Responses API (/v1/responses) — استاندارد جدید OpenAI
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-brand-primary">سقف توکن خروجی</label>
                  <input
                    type="number"
                    min={128}
                    max={32768}
                    value={form.maxTokens}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, maxTokens: Number(e.target.value) || 2048 }))
                    }
                    dir="ltr"
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 font-mono text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-brand-primary">دما (0 تا 2)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={2}
                    value={form.temperature}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, temperature: Number(e.target.value) }))
                    }
                    dir="ltr"
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 font-mono text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Priority & Feature Checkboxes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[12px] border border-ui-border bg-ui-subtle/50 p-3.5">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-brand-primary">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        enabled: e.target.checked,
                        isDefault: e.target.checked ? p.isDefault : false,
                      }))
                    }
                  />
                  <span>مدل فعال باشد</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-semibold text-brand-primary">
                  <input
                    type="checkbox"
                    checked={form.isDefault}
                    disabled={!form.enabled}
                    onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))}
                  />
                  <span>تنظیم به‌عنوان مدل پیش‌فرض تحلیل‌ها</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-brand-text">
                  <input
                    type="checkbox"
                    checked={form.supportsVision}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, supportsVision: e.target.checked }))
                    }
                  />
                  <span>پشتیبانی از تصویر / اسکرین‌شات (Vision)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-brand-text">
                  <input
                    type="checkbox"
                    checked={form.supportsJsonMode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, supportsJsonMode: e.target.checked }))
                    }
                  />
                  <span>ارسال response_format: json_object</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-brand-text">
                  <input
                    type="checkbox"
                    checked={form.disableThinking}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, disableThinking: e.target.checked }))
                    }
                  />
                  <span>غیرفعال‌سازی Thinking (برای Qwen3/ISMC)</span>
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-status-gray font-semibold">اولویت پشتیبان:</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    dir="ltr"
                    value={form.priority}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, priority: Number(e.target.value) || 50 }))
                    }
                    className="h-8 w-20 rounded-[8px] border border-ui-border bg-brand-surface px-2 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="block font-bold text-brand-primary">یادداشت / توضیحات</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="توضیح اختیاری درباره کاربرد یا هزینه این مدل..."
                  className="w-full rounded-[10px] border border-ui-border bg-brand-bg p-2.5 text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                />
              </div>

              {/* Footer Buttons */}
              <div className="flex items-center justify-end gap-2 border-t border-ui-border pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-[10px] border border-ui-border bg-brand-surface px-4 text-xs font-bold text-brand-text hover:bg-ui-subtle"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface hover:opacity-95 disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{editingModel ? 'ذخیره تغییرات' : 'افزودن مدل'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/45 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="تأیید حذف مدل"
        >
          <div className="w-full max-w-md rounded-[14px] border border-ui-border bg-brand-surface p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-2.5 text-red-700">
              <Trash2 className="h-5 w-5" />
              <h3 className="text-sm font-extrabold">حذف مدل هوش مصنوعی</h3>
            </div>
            <p className="text-xs text-brand-text leading-6">
              آیا از حذف مدل <strong>«{deleteCandidate.name}»</strong> (
              <code dir="ltr" className="font-mono text-[11px]">
                {deleteCandidate.modelId}
              </code>
              ) مطمئن هستید؟ این عملیات قابل بازگشت نیست.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="h-9 rounded-[9px] border border-ui-border bg-brand-surface px-4 text-xs font-bold text-brand-text hover:bg-ui-subtle"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={Boolean(busyIds[deleteCandidate.id])}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busyIds[deleteCandidate.id] === 'delete' && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>بله، حذف شود</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
