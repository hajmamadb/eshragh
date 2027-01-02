'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  Headphones,
  Layers,
  LayoutDashboard,
  Megaphone,
  Menu,
  Settings,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { EshraghLogo } from '@/components/brand/EshraghLogo';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

interface NavGroup {
  key: string;
  label: string;
  items: Array<{
    href: string;
    label: string;
    badgeKey?: 'pending_fields' | 'open_tickets';
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const GROUPS: NavGroup[] = [
  {
    key: 'dashboard',
    label: 'داشبورد',
    items: [{ href: '/admin', label: 'نمای کلی', icon: LayoutDashboard }],
  },
  {
    key: 'verification',
    label: 'احراز و ارزیابی',
    items: [
      { href: '/admin/verification', label: 'میز احراز', badgeKey: 'pending_fields', icon: ShieldCheck },
      { href: '/admin/evaluation', label: 'میز ارزیابی', icon: BarChart3 },
      { href: '/admin/gamification', label: 'گیمیفیکیشن و امتیازات', icon: Trophy },
    ],
  },
  {
    key: 'users',
    label: 'کاربران و فعالیت‌ها',
    items: [
      { href: '/admin/users', label: 'لیست کاربران', icon: Users },
      { href: '/admin/activity-cards', label: 'کارت‌های فعالیت', icon: FileText },
    ],
  },
  {
    key: 'knowledge',
    label: 'دانش و مهارت',
    items: [{ href: '/admin/skills', label: 'کاتالوگ ۳۰۱ مهارت', icon: BookOpen }],
  },
  {
    key: 'comms',
    label: 'ارتباطات و محتوا',
    items: [
      { href: '/admin/hub-services', label: 'خدمات اشراق هاب', icon: Layers },
      { href: '/admin/announcements', label: 'اطلاعیه‌ها', icon: Megaphone },
      { href: '/admin/feedback', label: 'تیکت‌های پشتیبانی', badgeKey: 'open_tickets', icon: Headphones },
    ],
  },
  {
    key: 'settings',
    label: 'تنظیمات',
    items: [{ href: '/admin/settings', label: 'تنظیمات اساسی', icon: Settings }],
  },
];

const ROUTE_META: Record<string, { group: string; title: string; subtitle: string }> = {
  '/admin': {
    group: 'داشبورد',
    title: 'نمای کلی مدیریت',
    subtitle: 'شاخص‌های اصلی سامانه و صف‌های نیازمند اقدام فوری',
  },
  '/admin/verification': {
    group: 'احراز و ارزیابی',
    title: 'میز احراز هویت و نقش‌ها',
    subtitle: 'بررسی، فیلتر و تعیین وضعیت پرونده‌های احراز در سطح فیلد',
  },
  '/admin/evaluation': {
    group: 'احراز و ارزیابی',
    title: 'میز ارزیابی و سطح‌بندی مهارت‌ها',
    subtitle: 'محاسبه چهارشاخصه وزن‌دار و سطح‌بندی (الف · ب · ج · د)',
  },
  '/admin/gamification': {
    group: 'احراز و ارزیابی',
    title: 'گیمیفیکیشن و دفتر امتیازات',
    subtitle: 'مدیریت امتیازات، ثبت امتیاز تشویقی و لغو رکوردهای نامعتبر',
  },
  '/admin/users': {
    group: 'کاربران و فعالیت‌ها',
    title: 'فهرست کاربران',
    subtitle: 'مدیریت کاربران، وضعیت هویت و اتصال ربات بله',
  },
  '/admin/activity-cards': {
    group: 'کاربران و فعالیت‌ها',
    title: 'مدیریت کارت‌های فعالیت',
    subtitle: 'بررسی، آرشیو و حذف کارت‌های منتشرشده کاربران',
  },
  '/admin/skills': {
    group: 'دانش و مهارت',
    title: 'کاتالوگ رسمی ۳۰۱ مهارت',
    subtitle: 'مسیر رسمی نقش ← حوزه ← تخصص ← گرایش / مهارت',
  },
  '/admin/announcements': {
    group: 'ارتباطات و محتوا',
    title: 'اطلاعیه‌های سامانه',
    subtitle: 'انتشار اطلاعیه درون‌برنامه‌ای و دکمه شیشه‌ای امن بله',
  },
  '/admin/hub-services': {
    group: 'ارتباطات و محتوا',
    title: 'مدیریت خدمات اشراق هاب',
    subtitle: 'افزودن، فیلتر و حذف فضاهای کاری و خدمات تخصصی قابل ارائه',
  },
  '/admin/feedback': {
    group: 'ارتباطات و محتوا',
    title: 'تیکت‌ها و پشتیبانی کاربران',
    subtitle: 'بررسی و پاسخ‌گویی به درخواست‌های ثبت‌شده کاربران',
  },
  '/admin/settings': {
    group: 'تنظیمات',
    title: 'تنظیمات اساسی',
    subtitle: 'مدیریت سیاست‌های امتیازدهی، وزن‌ها، OTP چهاررقمی و امنیت بله',
  },
};

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const normalizedPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const { cards, tickets, gatewayStatus } = useEshragh();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const pendingFieldsCount = cards.reduce(
    (sum, c) =>
      sum +
      c.fields.filter((f) => f.status !== 'verified_by_human' && f.status !== 'rejected_by_human')
        .length,
    0
  );
  const openTicketsCount = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'rejected').length;

  const meta = ROUTE_META[normalizedPath] || ROUTE_META['/admin'];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-brand-surface text-brand-text">
      <div className="flex items-center justify-between border-b border-ui-border px-4 py-4">
        <Link href="/admin" className="flex flex-col gap-0.5 min-w-0">
          <EshraghLogo size="sm" />
          <span className="text-[11px] font-medium text-status-gray">پنل مدیریت اشراق</span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="بستن منو"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-subtle lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* 6 Standard Collapsible Navigation Groups (Exact light style from AdminDashboardPage) */}
      <nav
        aria-label="ناوبری بخش‌های پنل مدیریت"
        className="flex-1 overflow-y-auto px-3 py-3.5 space-y-3"
      >
        {GROUPS.map((group) => {
          const isCollapsed = Boolean(collapsed[group.key]);
          return (
            <div key={group.key} className="space-y-1">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() =>
                  setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                }
                className="flex w-full items-center justify-between rounded-[8px] px-2 py-1.5 text-[11px] font-bold text-status-gray hover:bg-ui-subtle/70 hover:text-brand-primary transition-colors"
              >
                <span className="truncate">{group.label}</span>
                {isCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>

              {!isCollapsed && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = normalizedPath === item.href;
                    const Icon = item.icon;
                    const badgeCount =
                      item.badgeKey === 'pending_fields'
                        ? pendingFieldsCount
                        : item.badgeKey === 'open_tickets'
                          ? openTicketsCount
                          : 0;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[9px] px-2.5 text-xs transition-colors ${
                          active
                            ? 'bg-brand-primary font-bold text-brand-surface shadow-xs'
                            : 'font-medium text-brand-text hover:bg-ui-subtle'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badgeCount > 0 && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              active
                                ? 'bg-white/20 text-white'
                                : item.badgeKey === 'open_tickets'
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-amber-500 text-white'
                            }`}
                          >
                            {toPersianDigits(badgeCount)}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Footer: Return to User Portal */}
      <div className="border-t border-ui-border p-3">
        <Link
          href="/dashboard"
          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
        >
          <ArrowRight className="h-4 w-4 shrink-0" />
          <span>بازگشت به سامانه کاربر</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-brand-bg text-brand-text flex flex-col lg:flex-row">
      {/* Desktop / Laptop Persistent Right Sidebar (lg+) */}
      <aside className="hidden lg:block lg:w-[252px] xl:w-[264px] shrink-0 border-e border-ui-border sticky top-0 h-dvh">
        {renderSidebarContent()}
      </aside>

      {/* Mobile & Tablet Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="منوی داشبورد مدیریت"
        >
          <div
            className="fixed inset-0 bg-brand-primary/45 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full border-e border-ui-border bg-brand-surface shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Operations Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-ui-border bg-brand-surface/95 px-4 py-2.5 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="باز کردن منوی مدیریت"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-status-gray">
                <span>مدیریت</span>
                <span>/</span>
                <span>{meta.group}</span>
                <span>/</span>
                <span className="truncate font-bold text-brand-primary">{meta.title}</span>
              </div>
              <h1 className="truncate text-sm font-extrabold text-brand-primary">{meta.title}</h1>
              <p className="hidden sm:block truncate text-[11px] text-status-gray">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <span
            className={`hidden md:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold shrink-0 ${
              gatewayStatus === 'connected'
                ? 'bg-emerald-50 text-status-green border border-emerald-200'
                : gatewayStatus === 'offline'
                  ? 'bg-amber-50 text-amber-900 border border-amber-200'
                  : 'bg-ui-primary-soft text-brand-primary'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                gatewayStatus === 'connected'
                  ? 'bg-status-green'
                  : gatewayStatus === 'offline'
                    ? 'bg-amber-600'
                    : 'bg-brand-tertiary'
              }`}
            />
            <span>
              {gatewayStatus === 'connected'
                ? 'YARP Gateway · متصل'
                : gatewayStatus === 'offline'
                  ? 'YARP Gateway · آفلاین'
                  : gatewayStatus === 'checking'
                    ? 'در حال بررسی درگاه...'
                    : 'حالت Mock · بدون دیتابیس'}
            </span>
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
