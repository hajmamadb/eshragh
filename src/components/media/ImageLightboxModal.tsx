import React, { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';

interface ImageLightboxModalProps {
  isOpen: boolean;
  src: string | null;
  title: string;
  subtitle?: string;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  isOpen,
  src,
  title,
  subtitle,
  onClose,
}) => {
  const [isZoomed, setIsZoomed] = useState(false);

  useEffect(() => {
    setIsZoomed(false);
  }, [src, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-brand-primary/92 text-brand-surface backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`پیش‌نمایش تصویر شاخص ${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-brand-surface/15 px-3 py-2.5">
        <div className="min-w-0 flex-1 text-start">
          <h3 className="truncate text-sm font-bold text-brand-surface">{title}</h3>
          {subtitle && (
            <p className="truncate text-[11px] font-medium text-brand-surface/75">{subtitle}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsZoomed((prev) => !prev)}
            aria-pressed={isZoomed}
            aria-label={isZoomed ? 'کوچک‌نمایی تصویر' : 'بزرگ‌نمایی تصویر'}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-brand-surface/20 bg-brand-surface/10 px-3 text-xs font-bold text-brand-surface hover:bg-brand-surface/20 transition-colors duration-200 tabular-nums"
          >
            {isZoomed ? <ZoomOut className="h-4 w-4 shrink-0" /> : <ZoomIn className="h-4 w-4 shrink-0" />}
            <span>{isZoomed ? toPersianDigits('100%') : toPersianDigits('175%')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پیش‌نمایش تصویر"
            className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-brand-surface/20 bg-brand-surface/10 text-brand-surface hover:bg-brand-surface/20 transition-colors duration-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div
        className="flex flex-1 items-center justify-center overflow-auto p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <button
          type="button"
          onClick={() => setIsZoomed((prev) => !prev)}
          aria-label={isZoomed ? 'بازگشت به اندازه عادی تصویر' : 'بزرگ‌نمایی بیشتر تصویر'}
          className={`relative flex items-center justify-center rounded-[16px] focus:outline-none ${
            isZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
          }`}
        >
          <img
            src={src}
            alt={`تصویر شاخص ${title}`}
            referrerPolicy="no-referrer"
            className={`max-h-[76dvh] w-auto max-w-full rounded-[14px] object-contain shadow-2xl transition-transform duration-300 ${
              isZoomed ? 'scale-150 sm:scale-175' : 'scale-100'
            }`}
          />
        </button>
      </div>

      <footer className="shrink-0 border-t border-brand-surface/10 px-4 py-2.5 text-center text-[11px] font-medium text-brand-surface/80">
        برای {isZoomed ? 'کوچک‌نمایی' : 'بزرگ‌نمایی'} روی تصویر بزنید یا دکمه بستن را لمس کنید
      </footer>
    </div>
  );
};
