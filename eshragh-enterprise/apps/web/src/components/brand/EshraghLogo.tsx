import React from 'react';

interface EshraghLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  variant?: 'default' | 'onBrand';
}

export const EshraghLogo: React.FC<EshraghLogoProps> = ({
  size = 'md',
  showTagline = false,
  variant = 'default',
}) => {
  const iconSize = size === 'lg' ? 44 : size === 'sm' ? 32 : 36;
  const wordmarkClass =
    size === 'lg'
      ? 'text-2xl font-bold'
      : size === 'sm'
      ? 'text-base font-bold'
      : 'text-lg font-bold';

  const isOnBrand = variant === 'onBrand';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="42"
          height="42"
          rx="12"
          fill={isOnBrand ? 'var(--color-surface)' : 'var(--color-primary)'}
          fillOpacity={isOnBrand ? '0.18' : '1'}
        />
        <path
          d="M22 8.5L25.4 15.6L32.5 11.5L28.4 18.6L35.5 22L28.4 25.4L32.5 32.5L25.4 28.4L22 35.5L18.6 28.4L11.5 32.5L15.6 25.4L8.5 22L15.6 18.6L11.5 11.5L18.6 15.6L22 8.5Z"
          stroke="var(--color-surface)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle
          cx="22"
          cy="22"
          r="4.2"
          fill={isOnBrand ? 'var(--color-surface)' : 'var(--color-tertiary)'}
        />
      </svg>
      <div className="flex flex-col">
        <span
          className={`${wordmarkClass} leading-none whitespace-nowrap ${
            isOnBrand ? 'text-brand-surface' : 'text-brand-primary'
          }`}
        >
          اشراق
        </span>
        {showTagline && (
          <span
            className={`mt-1 text-xs font-normal whitespace-nowrap ${
              isOnBrand ? 'text-brand-surface/85' : 'text-status-gray'
            }`}
          >
            شبکه کنشگری دینی در رسانه‌های نوین
          </span>
        )}
      </div>
    </div>
  );
};
