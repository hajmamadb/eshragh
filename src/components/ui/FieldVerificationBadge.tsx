import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileWarning,
  MinusCircle,
  RotateCcw,
  Share2,
  X,
  XCircle,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import { smartDossierService } from '../../services/smart-dossier.service';
import type { FieldAssessmentRecord, FieldEvidenceStatus } from '../../types/smart-dossier';

export interface FieldBadgeVisual {
  label: string;
  shortLabel: string;
  cls: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function getFieldBadgeVisual(status: FieldEvidenceStatus): FieldBadgeVisual {
  switch (status) {
    case 'verified_by_human':
      return {
        label: 'احراز شده توسط کارشناس',
        shortLabel: 'احرازشده',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: CheckCircle2,
      };
    case 'needs_document':
    case 'needs_revision':
    case 'conflicting':
      return {
        label:
          status === 'needs_document'
            ? 'نیازمند بارگذاری مدرک'
            : status === 'needs_revision'
            ? 'نیازمند اصلاح اطلاعات'
            : 'دارای تناقض (نیازمند اصلاح)',
        shortLabel: status === 'needs_document' ? 'نیازمند مدرک' : 'نیازمند اصلاح',
        cls: 'bg-orange-50 text-orange-800 border-orange-200',
        icon: FileWarning,
      };
    case 'referred_to_specialist':
      return {
        label: 'ارجاع‌شده به کارشناس تخصصی',
        shortLabel: 'ارجاع تخصصی',
        cls: 'bg-blue-50 text-blue-700 border-blue-200',
        icon: Share2,
      };
    case 'rejected_by_human':
      return {
        label: 'ردشده توسط کارشناس',
        shortLabel: 'ردشده',
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
        icon: XCircle,
      };
    case 'closed_by_user':
    case 'not_applicable':
      return {
        label: status === 'closed_by_user' ? 'مختومه به درخواست کاربر' : 'غیرقابل‌احراز / موضوعیت ندارد',
        shortLabel: status === 'closed_by_user' ? 'مختومه' : 'غیرقابل‌احراز',
        cls: 'bg-slate-100 text-slate-600 border-slate-300',
        icon: MinusCircle,
      };
    default:
      return {
        label: 'در انتظار بررسی کارشناس',
        shortLabel: 'در انتظار بررسی',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
        icon: AlertCircle,
      };
  }
}

interface FieldVerificationBadgeProps {
  field: FieldAssessmentRecord;
  caseId?: string;
  allowUserOptOut?: boolean;
  onStatusChanged?: (nextStatus: FieldEvidenceStatus) => void;
  onNotify?: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const FieldVerificationBadge: React.FC<FieldVerificationBadgeProps> = ({
  field,
  caseId,
  allowUserOptOut = false,
  onStatusChanged,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const visual = getFieldBadgeVisual(field.status);
  const Icon = visual.icon;

  const originFa =
    field.origin === 'crawler'
      ? 'خزنده عمومی'
      : field.origin === 'file'
      ? 'فایل و پیوست'
      : field.origin === 'human'
      ? 'کارشناس انسانی'
      : field.origin === 'user'
      ? 'خوداظهاری کاربر'
      : 'پیشنهاد هوش مصنوعی';

  const handleCloseByUser = async () => {
    if (!caseId) return;
    if (!window.confirm('آیا مطمئن هستید که تمایلی به تکمیل این احراز ندارید؟ کارت همچنان منتشر باقی می‌ماند و در آینده می‌توانید دوباره آن را باز کنید.')) {
      return;
    }
    setBusy(true);
    try {
      await smartDossierService.closeFieldByUser(caseId, field.fieldKey);
      onStatusChanged?.('closed_by_user');
      onNotify?.('info', 'مختومه به درخواست کاربر', `احراز «${field.label}» مختومه شد.`);
      setOpen(false);
    } catch (err) {
      onNotify?.('error', 'خطا', err instanceof Error ? err.message : 'عملیات ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!caseId) return;
    setBusy(true);
    try {
      await smartDossierService.reopenFieldByUser(caseId, field.fieldKey);
      onStatusChanged?.('pending_human_review');
      onNotify?.('success', 'پرونده دوباره باز شد', `«${field.label}» مجدداً در صف بررسی کارشناس قرار گرفت.`);
      setOpen(false);
    } catch (err) {
      onNotify?.('error', 'خطا', err instanceof Error ? err.message : 'بازگشایی ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-opacity hover:opacity-85 ${visual.cls}`}
        title={visual.label}
      >
        <Icon className="h-3 w-3 shrink-0" />
        <span>{visual.shortLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
          role="dialog"
          aria-modal="true"
          aria-label={`جزئیات احراز ${field.label}`}
        >
          <div className="w-full max-w-[420px] rounded-[18px] bg-brand-surface p-4 shadow-xl space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-ui-border pb-2.5">
              <div>
                <h4 className="text-sm font-extrabold text-brand-primary">{field.label}</h4>
                <span className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${visual.cls}`}>
                  <Icon className="h-3 w-3" />
                  <span>{visual.label}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="بستن جزئیات"
                className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-ui-bg text-brand-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 rounded-[12px] bg-ui-bg/50 p-3 text-[11px]">
              <p>
                <span className="font-bold text-brand-primary">مقدار ثبت‌شده: </span>
                {field.value || 'ثبت نشده'}
              </p>
              <p>
                <span className="font-bold text-brand-primary">منبع شواهد: </span>
                {originFa}
              </p>
              {field.reviewerName && (
                <p>
                  <span className="font-bold text-brand-primary">کارشناس بررسی‌کننده: </span>
                  {field.reviewerName}
                </p>
              )}
              {field.reviewedAt && (
                <p className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-ui-muted" />
                  <span className="font-bold text-brand-primary">تاریخ بررسی: </span>
                  {new Date(field.reviewedAt).toLocaleDateString('fa-IR')}
                </p>
              )}
              {typeof field.pointsAwarded === 'number' && field.pointsAwarded > 0 && (
                <p className="font-bold text-emerald-700">
                  امتیاز احراز دریافت‌شده: +{toPersianDigits(field.pointsAwarded)} امتیاز
                </p>
              )}
              {(field.reviewerNote || field.missingEvidenceNote) && (
                <p className="pt-1 text-slate-700">
                  <span className="font-bold text-brand-primary">توضیح / اقدام بعدی: </span>
                  {field.reviewerNote || field.missingEvidenceNote}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {field.actionUrl &&
                (field.status === 'needs_document' || field.status === 'needs_revision') && (
                  <a
                    href={field.actionUrl}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                  >
                    <span>
                      {field.status === 'needs_document' ? 'بارگذاری مدرک لازم' : 'اصلاح اطلاعات کارت'}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}

              {allowUserOptOut &&
                caseId &&
                field.status !== 'verified_by_human' &&
                field.status !== 'closed_by_user' &&
                field.status !== 'not_applicable' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCloseByUser()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <MinusCircle className="h-3.5 w-3.5" />
                    <span>تمایلی به تکمیل این احراز ندارم</span>
                  </button>
                )}

              {allowUserOptOut && caseId && field.status === 'closed_by_user' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReopen()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-indigo-300 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>بازگشایی مجدد برای بررسی کارشناس</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
