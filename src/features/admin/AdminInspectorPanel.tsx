import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  History,
  MessageSquarePlus,
  Save,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { formatPhoneDisplay, toPersianDigits } from '../../lib/normalization';
import {
  getAdminStageLabel,
  getQuickNoteTemplates,
} from '../../services/admin.service';
import {
  AdminVerificationItem,
  AdminVerificationStatus,
} from '../../types/admin';
import {
  ADMIN_STAGE_CONFIG,
  ADMIN_STATUS_CONFIG,
  AdminQuickStatusButtons,
  AdminStatusDisplay,
} from './AdminStatusConfig';

interface AdminInspectorPanelProps {
  item: AdminVerificationItem | null;
  currentIndex: number;
  totalFiltered: number;
  onNavigateItem: (direction: 'prev' | 'next') => void;
  onSaveDecision: (
    itemId: string,
    nextStatus: AdminVerificationStatus,
    noteText: string
  ) => void;
  onCloseMobile?: () => void;
  isDrawerMode?: boolean;
}

function formatPersianDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const time = d.toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const date = d.toLocaleDateString('fa-IR', {
      month: 'short',
      day: 'numeric',
    });
    return `${date} · ${time}`;
  } catch {
    return '—';
  }
}

export const AdminInspectorPanel: React.FC<AdminInspectorPanelProps> = ({
  item,
  currentIndex,
  totalFiltered,
  onNavigateItem,
  onSaveDecision,
  onCloseMobile,
  isDrawerMode = false,
}) => {
  const [draftStatus, setDraftStatus] = useState<AdminVerificationStatus>('pending');
  const [noteInput, setNoteInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!item) return;
    setDraftStatus(item.status);
    setNoteInput(item.latestNote || '');
    setCopiedCode(false);
  }, [item?.id, item?.status, item?.latestNote]);

  if (!item) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-ui-primary-soft text-brand-primary">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-sm font-bold text-brand-primary">
          ردیفی برای بررسی انتخاب نشده است
        </h3>
        <p className="mt-1 max-w-[260px] text-xs text-status-gray">
          روی هر ردیف از جدول احراز هویت، مالکیت، نقش‌ها یا مهارت‌ها کلیک کنید تا جزئیات،
          شواهد و ابزار تعیین وضعیت و یادداشت در اینجا باز شود.
        </p>
      </div>
    );
  }

  const stageMeta = ADMIN_STAGE_CONFIG[item.stage];
  const StageIcon = stageMeta.icon;
  const templates = getQuickNoteTemplates(item.stage, draftStatus);
  const hasUnsavedChanges =
    draftStatus !== item.status || noteInput.trim() !== (item.latestNote || '').trim();

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveDecision(item.id, draftStatus, noteInput.trim());
  };

  return (
    <div className="flex h-full flex-col bg-brand-surface">
      {/* Inspector Sticky Header */}
      <div className="flex items-center justify-between gap-2 border-b border-ui-border px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
            <StageIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-status-gray truncate">
              {getAdminStageLabel(item.stage)}
              {totalFiltered > 0 && currentIndex >= 0
                ? ` · ردیف ${toPersianDigits(currentIndex + 1)} از ${toPersianDigits(totalFiltered)}`
                : ''}
            </div>
            <h2 className="text-sm font-bold text-brand-primary truncate">
              میز بررسی و تعیین وضعیت
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateItem('prev')}
            disabled={currentIndex <= 0}
            aria-label="ردیف قبلی"
            title="ردیف قبلی"
            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle disabled:opacity-40 transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateItem('next')}
            disabled={currentIndex < 0 || currentIndex >= totalFiltered - 1}
            aria-label="ردیف بعدی"
            title="ردیف بعدی"
            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {isDrawerMode && onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="بستن پنل بررسی"
              className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-status-gray hover:text-brand-primary transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* User Identity Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ui-border pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-primary text-xs font-bold text-brand-surface">
              {item.userInitials}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-brand-primary truncate">
                {item.userFullName}
              </div>
              <div className="text-xs text-status-gray truncate">
                {item.userProvince} ·{' '}
                <bdi dir="ltr" className="tabular-nums">
                  {formatPhoneDisplay(item.userPhone)}
                </bdi>
              </div>
            </div>
          </div>
          <AdminStatusDisplay status={item.status} compact />
        </div>

        {/* Item Under Review */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-status-gray">مورد در حال بررسی</div>
          <div className="text-sm font-bold text-brand-primary leading-snug">
            {item.title}
          </div>
          <p className="text-xs text-status-gray leading-6">{item.subtitle}</p>
        </div>

        {/* Contextual Evidence Details */}
        <div className="rounded-[12px] border border-ui-border bg-ui-subtle/60 p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-brand-primary">
            <User className="h-3.5 w-3.5 text-brand-tertiary" />
            <span>شواهد و مستندات ثبت‌شده</span>
          </div>

          <dl className="divide-y divide-ui-border/80">
            {item.evidence.nationalCode && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">کد ملی / شناسه</dt>
                <dd className="font-bold text-brand-text tabular-nums">
                  <bdi dir="ltr">{toPersianDigits(item.evidence.nationalCode)}</bdi>
                </dd>
              </div>
            )}

            {item.evidence.education && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">وضعیت تحصیلی</dt>
                <dd className="font-medium text-brand-text text-end">
                  {item.evidence.education}
                </dd>
              </div>
            )}

            {typeof item.evidence.shahkarMatched === 'boolean' && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">استعلام شاهکار</dt>
                <dd
                  className={`font-bold ${
                    item.evidence.shahkarMatched ? 'text-[#15803D]' : 'text-[#C2410C]'
                  }`}
                >
                  {item.evidence.shahkarMatched ? 'منطبق و تأییدشده' : 'عدم تطابق / نیاز به بررسی'}
                </dd>
              </div>
            )}

            {item.evidence.shahkarTrackingId && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">کد رهگیری شاهکار</dt>
                <dd className="font-medium text-brand-primary tabular-nums">
                  <bdi dir="ltr">{item.evidence.shahkarTrackingId}</bdi>
                </dd>
              </div>
            )}

            {item.evidence.url && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">نشانی رسانه</dt>
                <dd className="min-w-0">
                  <a
                    href={item.evidence.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-brand-primary hover:underline max-w-[210px]"
                  >
                    <bdi dir="ltr" className="truncate">
                      {item.evidence.handleOrDomain || item.evidence.url}
                    </bdi>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                  </a>
                </dd>
              </div>
            )}

            {item.evidence.verificationCode && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">کد احراز مالکیت</dt>
                <dd className="flex items-center gap-1.5">
                  <bdi
                    dir="ltr"
                    className="font-bold text-brand-primary tabular-nums"
                  >
                    {item.evidence.verificationCode}
                  </bdi>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(item.evidence.verificationCode!)}
                    className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-ui-border bg-brand-surface px-2 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3 w-3 text-[#16A34A]" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>کپی</span>
                      </>
                    )}
                  </button>
                </dd>
              </div>
            )}

            {item.evidence.verificationMethodLabel && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">روش احراز</dt>
                <dd className="font-medium text-brand-text">
                  {item.evidence.verificationMethodLabel}
                </dd>
              </div>
            )}

            {(item.evidence.membersCount ||
              item.evidence.avgViews ||
              item.evidence.weeklyPosts) && (
              <div className="grid grid-cols-3 gap-2 pt-2.5 text-center">
                <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border/70">
                  <div className="text-[10px] text-status-gray">مخاطب</div>
                  <div className="text-xs font-bold text-brand-primary tabular-nums">
                    {item.evidence.membersCount
                      ? toPersianDigits(Number(item.evidence.membersCount).toLocaleString('en-US'))
                      : '—'}
                  </div>
                </div>
                <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border/70">
                  <div className="text-[10px] text-status-gray">بازدید میانگین</div>
                  <div className="text-xs font-bold text-brand-primary tabular-nums">
                    {item.evidence.avgViews
                      ? toPersianDigits(Number(item.evidence.avgViews).toLocaleString('en-US'))
                      : '—'}
                  </div>
                </div>
                <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border/70">
                  <div className="text-[10px] text-status-gray">پست هفتگی</div>
                  <div className="text-xs font-bold text-brand-primary tabular-nums">
                    {item.evidence.weeklyPosts ? toPersianDigits(item.evidence.weeklyPosts) : '—'}
                  </div>
                </div>
              </div>
            )}

            {item.evidence.metricsHistory && item.evidence.metricsHistory.length > 0 && (
              <div className="pt-2.5">
                <MetricsGrowthChart
                  history={item.evidence.metricsHistory}
                  title="تاریخچه نسخه‌های آمار و روند رشد"
                  compact
                />
              </div>
            )}

            {item.evidence.roleHierarchy && (
              <div className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                <dt className="text-status-gray">مسیر در بانک رسمی نقش‌ها</dt>
                <dd className="font-medium text-brand-primary">
                  {item.evidence.roleHierarchy}
                </dd>
              </div>
            )}

            {typeof item.evidence.aiConfidencePercent === 'number' && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">اطمینان تحلیل اولیه</dt>
                <dd className="font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(item.evidence.aiConfidencePercent)}٪
                </dd>
              </div>
            )}

            {item.evidence.documentName && (
              <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <dt className="text-status-gray">فایل / نمونه‌کار پیوست</dt>
                <dd className="inline-flex items-center gap-1 font-bold text-brand-primary truncate max-w-[200px]">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                  <span className="truncate">{item.evidence.documentName}</span>
                </dd>
              </div>
            )}

            {item.evidence.aiReasoning && (
              <div className="pt-2 space-y-1">
                <dt className="text-status-gray">خلاصه شواهد فعالیت</dt>
                <dd className="text-[11px] leading-6 text-brand-text">
                  {item.evidence.aiReasoning}
                </dd>
              </div>
            )}
          </dl>
        </div>

        {/* Decision & Note Form */}
        <form onSubmit={handleSubmit} className="space-y-4 border-t border-ui-border pt-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-brand-primary">
              تعیین وضعیت احراز این ردیف
            </div>
            <AdminQuickStatusButtons
              currentStatus={draftStatus}
              onSelect={setDraftStatus}
              showLabels
              ariaGroupLabel="انتخاب وضعیت جدید ردیف"
            />
            <p className="text-[11px] text-status-gray">
              {ADMIN_STATUS_CONFIG[draftStatus].description}
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="admin-inspector-note"
              className="flex items-center gap-1.5 text-xs font-bold text-brand-primary"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>یادداشت کارشناس ارزیابی</span>
            </label>
            <textarea
              id="admin-inspector-note"
              rows={3}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="دلیل تأیید، نواقص مدارک، نتیجه تماس یا علت رد را برای ثبت در پرونده بنویسید..."
              className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/65"
            />

            {/* Quick Note Templates */}
            {templates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-status-gray">
                  الگوهای آماده یادداشت برای «{ADMIN_STATUS_CONFIG[draftStatus].label}»:
                </div>
                <div className="flex flex-col gap-1.5">
                  {templates.map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setNoteInput(tpl)}
                      className="rounded-[8px] border border-ui-border bg-ui-subtle/70 px-2.5 py-2 text-start text-[11px] font-medium text-brand-text hover:border-brand-primary/35 hover:bg-ui-primary-soft/50 transition-colors"
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface hover:opacity-95 active:scale-[0.99] transition-all duration-150"
          >
            <Save className="h-4 w-4" />
            <span>
              {hasUnsavedChanges ? 'ثبت وضعیت و ذخیره یادداشت' : 'به‌روزرسانی یادداشت ردیف'}
            </span>
          </button>
        </form>

        {/* Audit & Note History */}
        <div className="space-y-2.5 border-t border-ui-border pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-bold text-brand-primary">
              <History className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>سابقه تغییرات و یادداشت‌ها</span>
            </span>
            <span className="text-[11px] text-status-gray tabular-nums">
              {toPersianDigits(item.notesHistory.length)} مورد
            </span>
          </div>

          {item.notesHistory.length === 0 ? (
            <p className="text-xs text-status-gray">هنوز یادداشتی برای این ردیف ثبت نشده است.</p>
          ) : (
            <ol className="space-y-2.5">
              {item.notesHistory.map((entry) => {
                const toCfg = ADMIN_STATUS_CONFIG[entry.toStatus];
                const ToIcon = toCfg.icon;
                return (
                  <li
                    key={entry.id}
                    className="rounded-[10px] border border-ui-border bg-ui-subtle/50 p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1 font-bold ${toCfg.textColorClass}`}>
                        <ToIcon className={`h-3.5 w-3.5 shrink-0 ${toCfg.iconColorClass}`} />
                        <span>{toCfg.label}</span>
                      </span>
                      <span className="text-[10px] text-status-gray tabular-nums">
                        {formatPersianDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] leading-6 text-brand-text">{entry.note}</p>
                    <div className="text-[10px] text-status-gray">ثبت توسط: {entry.author}</div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
};
