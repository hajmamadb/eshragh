import React from 'react';

export const AppRouteSkeleton: React.FC = () => (
  <div
    dir="rtl"
    role="status"
    aria-busy="true"
    aria-label="در حال بارگذاری صفحه"
    className="min-h-dvh w-full bg-brand-bg px-4 py-6"
  >
    <span className="sr-only">در حال بارگذاری صفحه…</span>
    <div className="mx-auto max-w-[450px] space-y-4 animate-pulse">
      <div className="h-12 w-full rounded-[14px] bg-brand-surface border border-ui-border" />
      <div className="h-28 w-full rounded-[16px] bg-brand-surface border border-ui-border p-4 space-y-2.5">
        <div className="h-4 w-2/5 rounded bg-ui-subtle" />
        <div className="h-3 w-4/5 rounded bg-ui-subtle" />
        <div className="h-3 w-3/5 rounded bg-ui-subtle" />
      </div>
      <div className="h-36 w-full rounded-[16px] bg-brand-surface border border-ui-border p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-ui-subtle" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/3 rounded bg-ui-subtle" />
            <div className="h-3 w-1/2 rounded bg-ui-subtle" />
          </div>
        </div>
        <div className="h-3 w-full rounded bg-ui-subtle" />
        <div className="h-3 w-5/6 rounded bg-ui-subtle" />
      </div>
    </div>
  </div>
);

export const ExploreFeedSkeleton: React.FC = () => (
  <div
    dir="rtl"
    role="status"
    aria-busy="true"
    aria-label="در حال بارگذاری اکسپلور فعالیت‌ها"
    className="space-y-3.5 py-2 animate-pulse"
  >
    <span className="sr-only">در حال بارگذاری فعالیت‌های اکسپلور…</span>
    {[0, 1, 2].map((idx) => (
      <div
        key={idx}
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3"
      >
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-full bg-ui-subtle" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-36 rounded bg-ui-subtle" />
            <div className="h-3 w-24 rounded bg-ui-subtle" />
          </div>
          <div className="h-6 w-16 rounded-full bg-ui-subtle" />
        </div>
        <div className="space-y-2">
          <div className="h-4 w-3/4 rounded bg-ui-subtle" />
          <div className="h-3 w-full rounded bg-ui-subtle" />
          <div className="h-3 w-2/3 rounded bg-ui-subtle" />
        </div>
        <div className="flex items-center gap-2 pt-1">
          <div className="h-7 w-20 rounded-[8px] bg-ui-subtle" />
          <div className="h-7 w-24 rounded-[8px] bg-ui-subtle" />
          <div className="h-7 w-16 rounded-[8px] bg-ui-subtle" />
        </div>
      </div>
    ))}
  </div>
);

export const AdminTableSkeleton: React.FC<{ label?: string; rows?: number }> = ({
  label = 'در حال بارگذاری داده‌های مدیریت',
  rows = 6,
}) => (
  <div
    dir="rtl"
    role="status"
    aria-busy="true"
    aria-label={label}
    className="space-y-4 animate-pulse"
  >
    <span className="sr-only">{label}…</span>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[0, 1, 2, 3].map((k) => (
        <div
          key={k}
          className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-2"
        >
          <div className="h-3 w-20 rounded bg-ui-subtle" />
          <div className="h-6 w-14 rounded bg-ui-subtle" />
        </div>
      ))}
    </div>

    <div className="rounded-[16px] border border-ui-border bg-brand-surface overflow-hidden">
      <div className="border-b border-ui-border bg-ui-subtle/60 px-4 py-3.5 flex items-center gap-3">
        <div className="h-4 w-28 rounded bg-ui-border" />
        <div className="h-4 w-24 rounded bg-ui-border hidden sm:block" />
        <div className="h-4 w-36 rounded bg-ui-border hidden lg:block" />
        <div className="ms-auto h-4 w-20 rounded bg-ui-border" />
      </div>
      <div className="divide-y divide-ui-border">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-4 flex items-center gap-3">
            <div className="h-9 w-9 shrink-0 rounded-full bg-ui-subtle" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3.5 w-40 max-w-full rounded bg-ui-subtle" />
              <div className="h-3 w-28 max-w-full rounded bg-ui-subtle" />
            </div>
            <div className="hidden md:block h-6 w-20 rounded-full bg-ui-subtle" />
            <div className="hidden lg:block h-8 w-28 rounded-[8px] bg-ui-subtle" />
            <div className="h-8 w-20 rounded-[8px] bg-ui-subtle" />
          </div>
        ))}
      </div>
    </div>
  </div>
);
