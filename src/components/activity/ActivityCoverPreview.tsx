import React from 'react';
import { Maximize2 } from 'lucide-react';

interface ActivityCoverPreviewProps {
  src: string;
  title: string;
  compact?: boolean;
  heightClassName?: string;
  onZoom: (src: string, title: string) => void;
}

export const ActivityCoverPreview: React.FC<ActivityCoverPreviewProps> = ({
  src,
  title,
  compact = false,
  heightClassName,
  onZoom,
}) => {
  const heightCls = heightClassName || (compact ? 'h-28' : 'h-44');

  const handleOpen = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    onZoom(src, title);
  };

  return (
    <div
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpen(e);
        }
      }}
      aria-label={`بزرگ‌نمایی تصویر شاخص ${title}`}
      className="group/cover relative overflow-hidden rounded-[12px] border border-ui-border bg-ui-subtle cursor-zoom-in"
    >
      <img
        src={src}
        alt={`تصویر شاخص ${title}`}
        referrerPolicy="no-referrer"
        className={`${heightCls} w-full object-cover transition-transform duration-300 group-hover/cover:scale-[1.03]`}
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-brand-primary/65 via-brand-primary/15 to-transparent"
      />

      <button
        type="button"
        onClick={handleOpen}
        aria-label={`بزرگ‌نمایی تصویر شاخص ${title}`}
        className={`absolute bottom-2 end-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-[10px] border border-brand-surface/25 bg-brand-primary/80 text-brand-surface backdrop-blur-sm transition-colors duration-200 hover:bg-brand-primary ${
          compact ? 'px-2' : 'px-3'
        }`}
      >
        <Maximize2 className="h-4 w-4 shrink-0" />
        {!compact && <span className="text-[11px] font-bold">بزرگ‌نمایی</span>}
      </button>
    </div>
  );
};
