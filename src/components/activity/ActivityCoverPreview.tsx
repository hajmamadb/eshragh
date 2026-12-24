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
        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-brand-primary/35 via-transparent to-transparent"
      />
    </div>
  );
};
