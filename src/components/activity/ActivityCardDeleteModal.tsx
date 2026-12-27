import React, { useEffect } from 'react';
import { AlertTriangle, Archive, Loader2, Trash2, X } from 'lucide-react';
import type { ProfileActivityCard } from '../../types/activity';

interface ActivityCardDeleteModalProps {
  card: ProfileActivityCard | null;
  isDeleting?: boolean;
  onClose: () => void;
  onConfirmDelete: (card: ProfileActivityCard) => void;
  onArchiveInstead?: (card: ProfileActivityCard) => void;
}

export const ActivityCardDeleteModal: React.FC<ActivityCardDeleteModalProps> = ({
  card,
  isDeleting = false,
  onClose,
  onConfirmDelete,
  onArchiveInstead,
}) => {
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [card, isDeleting, onClose]);

  if (!card) return null;

  const isAlreadyArchived = Boolean(card.archivedAt);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181B3A]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-card-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose();
      }}
    >
      <div className="motion-modal w-full max-w-[420px] overflow-hidden rounded-[20px] border border-rose-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-rose-100 bg-rose-50/80 px-4 py-3.5">
          <div className="flex items-center gap-2 text-rose-800">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <AlertTriangle className="h-4.5 w-4.5" />
            </span>
            <h3 id="delete-card-modal-title" className="text-sm font-extrabold">
              هشدار حذف کارت فعالیت
            </h3>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            aria-label="بستن پنجره هشدار حذف"
            className="flex h-9 w-9 items-center justify-center rounded-full text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          <div className="rounded-[12px] border border-[#E6E7EE] bg-[#F8F9FC] px-3 py-2.5">
            <div className="text-[11px] font-medium text-[#757B8C]">کارت انتخاب‌شده:</div>
            <div className="mt-0.5 text-xs font-extrabold text-[#242760] leading-5">
              {card.title}
            </div>
          </div>

          <div className="rounded-[12px] border border-rose-200 bg-rose-50/70 p-3 text-xs leading-6 text-rose-900 space-y-1.5">
            <p className="font-bold">
              با حذف این کارت، این کارت از صفحه شما حذف می‌شود و همه آثار، لوازم، پیوست‌ها،
              سوابق احراز و امتیازات مربوط به این کارت حذف یا غیرفعال خواهد شد.
            </p>
            <p className="text-[11px] text-rose-800/90">
              این عملیات قابل بازگشت نیست.
            </p>
          </div>

          {!isAlreadyArchived && onArchiveInstead && (
            <div className="rounded-[12px] border border-amber-200 bg-amber-50/70 p-3 text-[11px] leading-5 text-amber-900 space-y-2">
              <p>
                اگر فقط می‌خواهید این کارت از دید کاربران دیگر پنهان و غیرفعال شود اما همچنان در
                صفحه شما با برچسب «آرشیو شده» باقی بماند، می‌توانید آن را آرشیو کنید.
              </p>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => onArchiveInstead(card)}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-[10px] border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900 hover:bg-amber-100/70 disabled:opacity-50 transition-colors"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>به‌جای حذف، این کارت را آرشیو کن</span>
              </button>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isDeleting}
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-[#D8DBE7] bg-white px-4 text-xs font-bold text-[#242760] hover:bg-[#F4F4F7] disabled:opacity-50"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => onConfirmDelete(card)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-rose-600 px-4 text-xs font-extrabold text-white shadow-xs hover:bg-rose-700 disabled:opacity-60 transition-colors"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال حذف و غیرفعال‌سازی امتیازات...</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  <span>تأیید و حذف کامل کارت</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
