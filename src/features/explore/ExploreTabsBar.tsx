import React from 'react';
import {
  Activity,
  Award,
  Building2,
  Globe2,
  Handshake,
  Package,
  Users,
  UsersRound,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';

export type ExploreTabId =
  | 'activities'
  | 'profiles'
  | 'products'
  | 'environments'
  | 'role-skills'
  | 'groups'
  | 'organizations'
  | 'synergy';

export interface ExploreTabMeta {
  id: ExploreTabId;
  label: string;
  fullLabel: string;
  searchPlaceholder: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const EXPLORE_TABS_META: ExploreTabMeta[] = [
  {
    id: 'activities',
    label: 'فعالیت‌ها',
    fullLabel: 'فعالیت‌های در جریان کاربران',
    searchPlaceholder: 'جستجو در نام، شهر، مهارت، تیتر یا لینک...',
    icon: Activity,
  },
  {
    id: 'profiles',
    label: 'کنشگران',
    fullLabel: 'کنشگران سامانه اشراق',
    searchPlaceholder: 'جستجو در نام کنشگر، نام کاربری، استان، تشکل یا مهارت...',
    icon: Users,
  },
  {
    id: 'products',
    label: 'محصولات',
    fullLabel: 'محصولات و تولیدات کاربران',
    searchPlaceholder: 'جستجو در عنوان محصول، نوع رسانه، تولیدکننده یا لینک...',
    icon: Package,
  },
  {
    id: 'environments',
    label: 'محیط‌ها',
    fullLabel: 'محیط‌های احرازشده کاربران',
    searchPlaceholder: 'جستجو در نام کانال، وب‌سایت، پلتفرم، شناسه یا مالک...',
    icon: Globe2,
  },
  {
    id: 'role-skills',
    label: 'نقش‌ـ‌مهارت',
    fullLabel: 'نقش‌ـ‌مهارت‌های کاربران',
    searchPlaceholder: 'جستجو در نقش، تخصص، مهارت، سطح (الف/ب/ج) یا کاربر...',
    icon: Award,
  },
  {
    id: 'groups',
    label: 'گروه‌ها',
    fullLabel: 'گروه‌ها و تیم‌های رسانه‌ای',
    searchPlaceholder: 'جستجو در نام گروه، تیم، حوزه یا اعضای فعال...',
    icon: UsersRound,
  },
  {
    id: 'organizations',
    label: 'تشکل‌ها',
    fullLabel: 'تشکل‌ها، کانون‌ها و مؤسسات',
    searchPlaceholder: 'جستجو در نام تشکل، کانون، مؤسسه یا اعضای فعال...',
    icon: Building2,
  },
  {
    id: 'synergy',
    label: 'هم‌افزایی',
    fullLabel: 'فرصت‌های هم‌افزایی',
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
      className="-mx-4 border-b border-ui-border bg-brand-surface px-4"
    >
      <div className="flex items-end gap-6 overflow-x-auto pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
              aria-label={`${tab.fullLabel} (${toPersianDigits(count)})`}
              title={`${tab.fullLabel} (${toPersianDigits(count)})`}
              onClick={() => onChangeTab(tab.id)}
              className={`group relative flex shrink-0 flex-col items-center justify-end gap-1.5 pb-2.5 transition-colors duration-200 ${
                isActive
                  ? 'text-brand-primary'
                  : 'text-status-gray hover:text-brand-primary'
              }`}
            >
              <Icon
                className="h-6 w-6 shrink-0 transition-transform duration-200 group-active:scale-95"
                strokeWidth={isActive ? 2.1 : 1.65}
              />
              <span
                className={`whitespace-nowrap text-[11px] leading-4 ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 bottom-0 h-[2.5px] rounded-full transition-opacity duration-200 ${
                  isActive
                    ? 'bg-brand-primary opacity-100'
                    : 'bg-ui-border-strong opacity-0 group-hover:opacity-60'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
