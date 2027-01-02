'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, Archive, Trash2, X } from 'lucide-react';
import type { ActivityCard } from '@/lib/types';

interface Props {
  card: ActivityCard | null;
  onClose: () => void;
  onConfirmDelete: (cardId: string) => void;
  onArchiveInstead: (cardId: string) => void;
}

export function ActivityCardDeleteModal({ card, onClose, onConfirmDelete, onArchiveInstead }: Props) {
  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, onClose]);

  if (!card) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[410px] overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50 px-4 py-3">
          <div className="flex items-center gap-2 text-rose-800">
            <AlertTriangle className="h-5 w-5" />
            <h3 id="delete-modal-title" className="text-sm font-bold">
              هشدار حذف کارت فعالیت
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره"
            className="flex h-9 w-9 items-center justify-center rounded-full text-rose-700 hover:bg-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div className="rounded-xl border border-ui-border bg-ui-subtle px-3 py-2 text-xs font-bold text-brand-primary">
            {card.title}
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs leading-6 text-rose-900">
            با حذف این کارت، این کارت از صفحه شما حذف می‌شود و همه آثار، لوازم، سوابق احراز و
            امتیازات مربوط به این کارت حذف یا غیرفعال خواهد شد.
          </div>

          {!card.archivedAt && (
            <button
              type="button"
              onClick={() => {
                onArchiveInstead(card.id);
                onClose();
              }}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              <Archive className="h-4 w-4" />
              <span>به‌جای حذف، این کارت را آرشیو کن</span>
            </button>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-xl border border-ui-border-strong bg-white text-xs font-bold text-brand-primary hover:bg-ui-subtle"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirmDelete(card.id);
                onClose();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 text-xs font-bold text-white hover:bg-rose-700"
            >
              <Trash2 className="h-4 w-4" />
              <span>تأیید و حذف</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
