import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  Loader2,
  Percent,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  detectPlatformFromUrl,
  normalizeSafeHttpUrl,
  sanitizeDigitsOnly,
} from '../../lib/validation';
import { detectChannelMetricsWithAi } from '../../services/activity.service';
import {
  ChannelActivityPulse,
  ChannelMetrics,
  MetricsDetectionSource,
  PlatformChannelType,
} from '../../types/activity';

export const ACTIVITY_PULSE_LABELS: Record<
  ChannelActivityPulse,
  { label: string; toneClass: string }
> = {
  very_active: {
    label: 'بسیار پویا و منظم',
    toneClass: 'border-status-green/30 bg-ui-green-soft text-status-green',
  },
  active: {
    label: 'فعال و مستمر',
    toneClass: 'border-status-blue/30 bg-ui-blue-soft text-brand-primary',
  },
  moderate: {
    label: 'پویایی متوسط',
    toneClass: 'border-ui-border bg-ui-subtle text-brand-text',
  },
  low: {
    label: 'کم‌تحرک',
    toneClass: 'border-status-yellow/60 bg-ui-yellow-soft text-brand-text',
  },
  unknown: {
    label: 'نامشخص',
    toneClass: 'border-status-gray/25 bg-ui-gray-soft text-status-gray',
  },
};

export const DETECTION_SOURCE_LABELS: Record<MetricsDetectionSource, string> = {
  screenshot_vision: 'تحلیل تصویر کانال (بینایی هوشمند)',
  web_and_url: 'بررسی لینک و جستجوی وب',
  description: 'استخراج از توضیحات کاربر',
  manual: 'ثبت دستی توسط کاربر',
  unavailable: 'دسترسی عمومی محدود بود',
};

export function isSocialOrMessengerPlatform(platform: PlatformChannelType): boolean {
  return platform !== 'website';
}

const ALLOWED_FILE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function computeEngagementRateClient(membersRaw: string, viewsRaw: string): string | undefined {
  const m = Number(sanitizeDigitsOnly(membersRaw, 10));
  const v = Number(sanitizeDigitsOnly(viewsRaw, 10));
  if (!Number.isFinite(m) || !Number.isFinite(v) || m <= 0 || v <= 0) return undefined;
  const ratio = (v / m) * 100;
  if (ratio > 500) return undefined;
  return `${ratio.toFixed(1)}%`;
}

function inferPulseFromPosts(postsRaw: string): ChannelActivityPulse {
  const p = Number(sanitizeDigitsOnly(postsRaw, 6));
  if (!Number.isFinite(p) || p <= 0) return 'unknown';
  if (p >= 14) return 'very_active';
  if (p >= 5) return 'active';
  if (p >= 2) return 'moderate';
  return 'low';
}

interface ChannelMetricsDetectorModalProps {
  environmentTitle: string;
  platformLabel: string;
  environmentUrl: string;
  initialDescription?: string;
  initialMetrics?: ChannelMetrics;
  onApplyMetrics: (metrics: ChannelMetrics) => void;
  onClose: () => void;
}

export const ChannelMetricsDetectorModal: React.FC<ChannelMetricsDetectorModalProps> = ({
  environmentTitle,
  platformLabel,
  environmentUrl,
  initialDescription = '',
  initialMetrics,
  onApplyMetrics,
  onClose,
}) => {
  const [targetUrl, setTargetUrl] = useState(environmentUrl);
  const [note, setNote] = useState(initialDescription);
  const [screenshotFile, setScreenshotFile] = useState<{
    name: string;
    sizeKb: number;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    dataBase64: string;
    previewUrl: string;
  } | null>(null);

  const [membersCount, setMembersCount] = useState(initialMetrics?.membersCount || '');
  const [avgViews30, setAvgViews30] = useState(initialMetrics?.avgViewsLast30Posts || '');
  const [avgPostsWeek, setAvgPostsWeek] = useState(initialMetrics?.avgPostsLastWeek || '');
  const [metricsNote, setMetricsNote] = useState(initialMetrics?.metricsNote || '');
  const [detectionSource, setDetectionSource] = useState<MetricsDetectionSource>(
    initialMetrics?.detectionSource || 'manual'
  );
  const [activityPulse, setActivityPulse] = useState<ChannelActivityPulse>(
    initialMetrics?.activityPulse || 'unknown'
  );
  const [confidence, setConfidence] = useState<'high' | 'medium' | 'low' | undefined>(
    initialMetrics?.confidence
  );
  const [sources, setSources] = useState<Array<{ title: string; url: string }>>(
    initialMetrics?.sources || []
  );

  const [isDetecting, setIsDetecting] = useState(false);
  const [hasRunAi, setHasRunAi] = useState(false);
  const [usedModel, setUsedModel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelected = (file: File | null) => {
    setErrorMsg(null);
    if (!file) return;

    if (!ALLOWED_FILE_MIMES.has(file.type)) {
      setErrorMsg('فقط تصاویر PNG، JPG یا WEBP پشتیبانی می‌شوند.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrorMsg('حجم تصویر انتخاب‌شده نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64Part = result.includes(',') ? result.split(',')[1] : result;
      if (!base64Part) {
        setErrorMsg('خواندن فایل تصویر با خطا مواجه شد.');
        return;
      }
      setScreenshotFile({
        name: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        mimeType: file.type as 'image/png' | 'image/jpeg' | 'image/webp',
        dataBase64: base64Part,
        previewUrl: result,
      });
    };
    reader.onerror = () => {
      setErrorMsg('خواندن تصویر با خطا مواجه شد. لطفاً فایل دیگری امتحان کنید.');
    };
    reader.readAsDataURL(file);
  };

  const handleRunDetection = async () => {
    setErrorMsg(null);
    const trimmedUrl = targetUrl.trim();
    const validatedLinks: string[] = [];

    if (trimmedUrl) {
      const safe = normalizeSafeHttpUrl(trimmedUrl);
      if (!safe) {
        setErrorMsg(
          `نشانی «${trimmedUrl}» نامعتبر است. فقط لینک‌های عمومی http/https مجاز هستند.`
        );
        return;
      }
      validatedLinks.push(safe);
    }

    if (validatedLinks.length === 0 && !screenshotFile && !note.trim()) {
      setErrorMsg('لطفاً لینک این شبکه/پیام‌رسان یا تصویر آن را وارد کنید.');
      return;
    }

    setIsDetecting(true);
    const res = await detectChannelMetricsWithAi({
      links: validatedLinks,
      description: note.trim() || undefined,
      screenshot: screenshotFile
        ? {
            mimeType: screenshotFile.mimeType,
            data: screenshotFile.dataBase64,
          }
        : undefined,
      provider: 'auto',
    });
    setIsDetecting(false);

    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }

    const m = res.metrics;
    setMembersCount(m.membersCount || '');
    setAvgViews30(m.avgViewsLast30Posts || '');
    setAvgPostsWeek(m.avgPostsLastWeek || '');
    setMetricsNote(m.metricsNote || '');
    setDetectionSource(m.detectionSource || 'unavailable');
    setActivityPulse(m.activityPulse || 'unknown');
    setConfidence(m.confidence);
    setSources(m.sources || []);
    setUsedModel(res.model);
    setHasRunAi(true);
  };

  const handleManualMetricEdit = (
    field: 'members' | 'views' | 'posts',
    rawVal: string
  ) => {
    const clean = sanitizeDigitsOnly(rawVal, field === 'posts' ? 6 : 10);
    if (field === 'members') setMembersCount(clean);
    if (field === 'views') setAvgViews30(clean);
    if (field === 'posts') {
      setAvgPostsWeek(clean);
      setActivityPulse(inferPulseFromPosts(clean));
    }
    if (!hasRunAi) {
      setDetectionSource('manual');
    }
  };

  const handleSaveMetrics = () => {
    const cleanMembers = sanitizeDigitsOnly(membersCount, 10);
    const cleanViews = sanitizeDigitsOnly(avgViews30, 10);
    const cleanPosts = sanitizeDigitsOnly(avgPostsWeek, 6);
    const hasAny = Boolean(cleanMembers || cleanViews || cleanPosts);

    const nextMetrics: ChannelMetrics = {
      membersCount: cleanMembers,
      avgViewsLast30Posts: cleanViews,
      avgPostsLastWeek: cleanPosts,
      engagementRate: computeEngagementRateClient(cleanMembers, cleanViews),
      activityPulse:
        activityPulse !== 'unknown' ? activityPulse : inferPulseFromPosts(cleanPosts),
      detectionSource: hasAny
        ? detectionSource === 'unavailable'
          ? 'manual'
          : detectionSource
        : detectionSource,
      confidence: confidence || (hasAny ? 'medium' : 'low'),
      metricsNote:
        metricsNote.trim() ||
        (hasAny
          ? `آمار اختصاصی ${platformLabel} ثبت و ذخیره شد.`
          : 'آمار این لینک هنوز تکمیل نشده است.'),
      sources: sources.length > 0 ? sources : undefined,
      detectedAt: new Date().toISOString(),
    };

    const result = buildNextVersionedMetrics({
      previousMetrics: initialMetrics, detectedMetrics: nextMetrics, seedKey: platformLabel,
    });
    onApplyMetrics(result?.metrics || initialMetrics || nextMetrics);
    onClose();
  };

  const detectedPlatform = targetUrl.trim() ? detectPlatformFromUrl(targetUrl) : null;
  const liveEngagementRate = computeEngagementRateClient(membersCount, avgViews30);
  const livePulse =
    activityPulse !== 'unknown' ? activityPulse : inferPulseFromPosts(avgPostsWeek);
  const pulseInfo = ACTIVITY_PULSE_LABELS[livePulse] || ACTIVITY_PULSE_LABELS.unknown;
  const sourceLabel =
    DETECTION_SOURCE_LABELS[detectionSource] || DETECTION_SOURCE_LABELS.manual;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="metrics-detector-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="motion-modal flex max-h-[85dvh] w-full max-w-[418px] flex-col overflow-hidden rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-ui-border px-4 py-3.5">
          <div className="min-w-0">
            <h2
              id="metrics-detector-title"
              className="text-sm font-bold text-brand-primary"
            >
              تشخیص هوشمند آمار لینک ({detectedPlatform?.platformLabel || platformLabel})
            </h2>
            <p className="mt-0.5 text-xs font-normal text-status-gray truncate">
              {environmentTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره ابزار تشخیص آمار"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle hover:text-brand-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Target Link */}
          <div className="space-y-1.5">
            <label
              htmlFor="single-env-metrics-url"
              className="block text-xs font-bold text-brand-primary"
            >
              نشانی اختصاصی کانال / صفحه
            </label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-tertiary" />
              <input
                id="single-env-metrics-url"
                type="text"
                dir="ltr"
                value={targetUrl}
                onChange={(e) => {
                  setTargetUrl(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="https://eitaa.com/channel"
                className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-3 text-end text-xs text-brand-text"
              />
            </div>
          </div>

          {/* Optional Screenshot & AI Trigger */}
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Camera className="h-4 w-4 text-brand-tertiary" />
              <span>اسکرین‌شات کانال (اختیاری)</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                handleFileSelected(file);
                e.target.value = '';
              }}
              className="hidden"
            />

            {screenshotFile ? (
              <div className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border bg-brand-surface p-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={screenshotFile.previewUrl}
                    alt="پیش‌نمایش اسکرین‌شات کانال"
                    className="h-10 w-10 shrink-0 rounded-[8px] border border-ui-border object-cover"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-brand-primary truncate">
                      {screenshotFile.name}
                    </div>
                    <div className="text-[11px] text-status-green tabular-nums">
                      {toPersianDigits(screenshotFile.sizeKb)} کیلوبایت
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setScreenshotFile(null)}
                  aria-label="حذف تصویر"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary"
              >
                <Upload className="h-4 w-4 text-brand-tertiary" />
                <span>بارگذاری تصویر برای استخراج آمار</span>
              </button>
            )}

            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="توضیح کمکی اختیاری درباره آمار این لینک..."
              className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
            />

            <button
              type="button"
              onClick={handleRunDetection}
              disabled={isDetecting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-primary px-4 text-xs font-bold text-brand-surface disabled:opacity-60"
            >
              {isDetecting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال تشخیص هوشمند...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-brand-tertiary" />
                  <span>تشخیص خودکار آمار با هوش مصنوعی</span>
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs font-medium text-status-red"
            >
              <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 3 Editable Metric Inputs */}
          <div className="space-y-3 rounded-[12px] border border-ui-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
              <span className="font-bold text-brand-primary">آمار اختصاصی این لینک</span>
              <span className="text-[11px] font-normal text-status-gray">
                {sourceLabel}
                {usedModel ? ` · ${usedModel}` : ''}
              </span>
            </div>

            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="modal-metric-members"
                  className="flex items-center gap-1.5 text-xs font-bold text-brand-primary mb-1"
                >
                  <Users className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>تعداد ممبرها</span>
                </label>
                <input
                  id="modal-metric-members"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={membersCount}
                  onChange={(e) => handleManualMetricEdit('members', e.target.value)}
                  placeholder="14500"
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-end text-sm font-bold text-brand-primary tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-metric-views"
                  className="flex items-center gap-1.5 text-xs font-bold text-brand-primary mb-1"
                >
                  <Eye className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>میانگین بازدید ۳۰ پست اخیر</span>
                </label>
                <input
                  id="modal-metric-views"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={avgViews30}
                  onChange={(e) => handleManualMetricEdit('views', e.target.value)}
                  placeholder="4200"
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-end text-sm font-bold text-brand-primary tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-metric-posts"
                  className="flex items-center gap-1.5 text-xs font-bold text-brand-primary mb-1"
                >
                  <BarChart3 className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>میانگین پست ۱ هفته اخیر</span>
                </label>
                <input
                  id="modal-metric-posts"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={avgPostsWeek}
                  onChange={(e) => handleManualMetricEdit('posts', e.target.value)}
                  placeholder="12"
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-end text-sm font-bold text-brand-primary tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-[8px] bg-ui-subtle px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1 text-status-gray">
                <Percent className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>نرخ بازدید به عضو</span>
              </span>
              <bdi dir="ltr" className="font-bold text-brand-primary tabular-nums">
                {liveEngagementRate ? toPersianDigits(liveEngagementRate) : '—'}
              </bdi>
            </div>

            <div className="flex items-center justify-between rounded-[8px] bg-ui-subtle px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1 text-status-gray">
                <Activity className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>پویایی انتشار</span>
              </span>
              <span
                className={`rounded-[8px] border px-2 py-0.5 text-[11px] font-bold ${pulseInfo.toneClass}`}
              >
                {pulseInfo.label}
              </span>
            </div>

            {metricsNote && (
              <p className="text-xs font-normal text-status-gray">{metricsNote}</p>
            )}

            {sources.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[11px] font-bold text-brand-primary">
                  <Globe className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>منابع بررسی‌شده:</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-primary underline underline-offset-4 max-w-[240px]"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-ui-border bg-brand-surface p-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleSaveMetrics}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>ذخیره آمار لینک</span>
          </button>
        </div>
      </div>
    </div>
  );
};
import { buildNextVersionedMetrics } from '../../lib/metrics-history';
