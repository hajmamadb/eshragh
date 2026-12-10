import React from 'react';
import { Check } from 'lucide-react';

interface SelectableTileProps {
  selected: boolean;
  onClick: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  compact?: boolean;
  disabled?: boolean;
  metaText?: string;
}

export const SelectableTile: React.FC<SelectableTileProps> = ({
  selected,
  onClick,
  title,
  subtitle,
  icon,
  compact = false,
  disabled = false,
  metaText,
}) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={`group relative flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[12px] border text-start transition-colors duration-200 ${
        compact ? 'px-3 py-2.5' : 'p-3.5'
      } ${
        selected
          ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
          : 'border-ui-border bg-brand-surface text-brand-text hover:border-ui-border-strong'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && (
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border transition-colors duration-200 ${
              selected
                ? 'border-brand-primary/25 bg-brand-surface text-brand-primary'
                : 'border-ui-border bg-ui-subtle text-brand-primary'
            }`}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="text-sm font-bold leading-snug text-brand-primary">
            {title}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs font-normal text-status-gray leading-relaxed">
              {subtitle}
            </p>
          )}
          {metaText && (
            <div className="mt-1 text-[11px] font-medium text-brand-tertiary">
              {metaText}
            </div>
          )}
        </div>
      </div>

      <span
        aria-hidden="true"
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors duration-200 ${
          selected
            ? 'border-brand-primary bg-brand-primary text-brand-surface'
            : 'border-ui-border-strong bg-brand-surface text-transparent'
        }`}
      >
        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
      </span>
    </button>
  );
};
