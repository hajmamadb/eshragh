import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { useUiContent } from '../../hooks/useUiContent';
import { toPersianDigits } from '../../lib/normalization';

interface PostActivityWelcomeModalProps {
  open: boolean;
  onClose: () => void;
}

export const PostActivityWelcomeModal: React.FC<PostActivityWelcomeModalProps> = ({
  open,
  onClose,
}) => {
  const uiContent = useUiContent();
  const totalSeconds = Math.max(3, Number(uiContent.postActivityModalAutoCloseSeconds ?? 10));
  const [remaining, setRemaining] = useState(totalSeconds);

  useEffect(() => {
    if (!open) return;
    setRemaining(totalSeconds);

    const interval = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          onClose();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [open, totalSeconds, onClose]);

  if (!open) return null;

  const title = uiContent.postActivityModalTitle || 'کارت فعالیت شما با موفقیت ثبت شد';
  const body =
    uiContent.postActivityModalBody ||
    'شما وارد پروفایل شدید؛ تا اتمام مراحل احراز مهارت، محیط و... منتظر بمانید.\nاطلاع‌رسانی‌ها از طریق اعلان‌های سامانه و ربات بله به اطلاع شما می‌رسد.';
  const buttonLabel = uiContent.postActivityModalButtonLabel || 'متوجه شدم';
  const progressPercent = Math.max(0, Math.min(100, (remaining / totalSeconds) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-activity-modal-title"
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[245] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-ui-border bg-brand-surface p-5 shadow-2xl space-y-4 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200">
          <CheckCircle2 className="h-6 w-6" />
        </div>

        <div className="space-y-2">
          <h3
            id="post-activity-modal-title"
            className="text-base font-extrabold text-brand-primary"
          >
            {title}
          </h3>
          <p className="whitespace-pre-line text-xs leading-6 text-brand-text">
            {body}
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-11 rounded-xl bg-brand-primary px-4 text-sm font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.99] transition"
          >
            {buttonLabel}
          </button>

          <div className="space-y-1">
            <div className="flex items-center justify-center gap-1 text-[11px] text-status-gray">
              <Clock className="h-3.5 w-3.5" />
              <span>بسته‌شدن خودکار تا {toPersianDigits(remaining)} ثانیه دیگر</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-ui-subtle">
              <div
                className="h-full bg-brand-tertiary transition-all duration-1000 ease-linear"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
