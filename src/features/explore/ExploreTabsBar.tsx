import React from 'react';
import {
  Activity,
  Award,
  Building2,
  Globe2,
  Handshake,
  Package,
  Users,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';

export type ExploreTabId =
  | 'activities'
  | 'profiles'
  | 'products'
  | 'environments'
  | 'role-skills'
  | 'groups'
  | 'synergy';

export interface ExploreTabMeta {
  id: ExploreTabId;
  label: string;
  searchPlaceholder: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const EXPLORE_TABS_META: ExploreTabMeta[] = [
  {
    id: 'activities',
    label: 'فعالیت‌های در جریان',
    searchPlaceholder: 'جستجو در نام، شهر، مهارت، تیتر یا لینک...',
    icon: Activity,
  },
  {
    id: 'profiles',
    label: 'پروفایل کاربران',
    searchPlaceholder: 'جستجو در نام، نام کاربری، استان، تشکل یا مهارت...',
    icon: Users,
  },
  {
    id: 'products',
    label: 'محصولات و تولیدات',
    searchPlaceholder: 'جستجو در عنوان محصول، نوع رسانه، تولیدکننده یا لینک...',
    icon: Package,
  },
  {
    id: 'environments',
    label: 'محیط‌های احرازشده',
    searchPlaceholder: 'جستجو در نام کانال، وب‌سایت، پلتفرم، شناسه یا مالک...',
    icon: Globe2,
  },
  {
    id: 'role-skills',
    label: 'نقش‌ـ‌مهارت‌ها',
    searchPlaceholder: 'جستجو در نقش، تخصص، مهارت، سطح (الف/ب/ج) یا کاربر...',
    icon: Award,
  },
  {
    id: 'groups',
    label: 'گروه‌ها و تشکل‌ها',
    searchPlaceholder: 'جستجو در نام تشکل، گروه، حوزه یا اعضای فعال...',
    icon: Building2,
  },
  {
    id: 'synergy',
    label: 'فرصت‌های هم‌افزایی',
    searchPlaceholder: 'جستجو در پروژه مشترک، نقش مکمل، مهارت یا کنشگر...',
    icon: Handshake,
  },
];

export function parseExploreTabFromUrl(): ExploreTabId {
  try {
    const raw = new URLSearchParams(window.location.search).get('tab')?.trim();
    if (EXPLORE_TABS_META.some((t) => t.id === raw)) {
      return raw as ExploreTabId;
    }
  } catch {
    // ignore
  }
  return 'activities';
}

export function syncExploreTabToUrl(tab: ExploreTabId): void {
  try {
    const url = new URL(window.location.href);
    if (tab === 'activities') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', tab);
    }
    window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    // ignore
  }
}

interface ExploreTabsBarProps {
  activeTab: ExploreTabId;
  counts: Record<ExploreTabId, number>;
  onChangeTab: (tab: ExploreTabId) => void;
}

export const ExploreTabsBar: React.FC<ExploreTabsBarProps> = ({
  activeTab,
  counts,
  onChangeTab,
}) => {
  return (
    <div
      role="tablist"
      aria-label="بخش‌های تفکیک‌شده اکسپلور"
      data-eshragh-section="explore-primary-tabs"
      className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1.5 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {EXPLORE_TABS_META.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        const count = counts[tab.id] ?? 0;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChangeTab(tab.id)}
            className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[12px] border px-3 text-xs transition-all duration-200 ${
              isActive
                ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface shadow-xs'
                : 'border-ui-border bg-brand-surface font-medium text-brand-text hover:border-brand-tertiary/60 hover:bg-ui-subtle'
            }`}
          >
            <Icon
              className={`h-3.5 w-3.5 shrink-0 ${
                isActive ? 'text-brand-surface' : 'text-brand-tertiary'
              }`}
            />
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                isActive
                  ? 'bg-white/20 text-brand-surface'
                  : 'bg-ui-subtle text-status-gray'
              }`}
            >
              {toPersianDigits(count)}
            </span>
          </button>
        );
      })}
    </div>
  );
};
