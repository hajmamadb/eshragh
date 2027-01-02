'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Bug,
  ChevronDown,
  ChevronUp,
  FileText,
  FolderKanban,
  KeyRound,
  Layers,
  LayoutDashboard,
  Megaphone,
  Menu,
  MessageSquareText,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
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
    key: 'verification-eval',
    label: 'احراز و ارزیابی',
    items: [
      { href: '/admin/verification', label: 'میز احراز', badgeKey: 'pending_fields', icon: ShieldCheck },
      { href: '/admin/evaluation', label: 'میز ارزیابی', icon: BarChart3 },
      { href: '/admin/verification/identity', label: 'صف هویت', icon: KeyRound },
      { href: '/admin/verification/ownership', label: 'صف مالکیت', icon: Activity },
      { href: '/admin/verification/roles', label: 'صف نقش‌ها', icon: Award },
      { href: '/admin/verification/skills', label: 'صف مهارت‌ها', icon: ShieldCheck },
    ],
  },
  {
    key: 'users-activities',
    label: 'کاربران و فعالیت‌ها',
    items: [
      { href: '/admin/users', label: 'لیست کاربران', icon: Users },
      { href: '/admin/activity-cards', label: 'کارت‌های فعالیت', icon: FileText },
      { href: '/admin/dossiers', label: 'پرونده‌ها', icon: FolderKanban },
    ],
  },
  {
    key: 'knowledge-skills',
    label: 'دانش و مهارت',
    items: [
      { href: '/admin/skills', label: 'شناسنامه مهارت‌ها', icon: BookOpen },
      { href: '/admin/gamification', label: 'مسیرهای رشد', icon: Trophy },
    ],
  },
  {
    key: 'comms-content',
    label: 'ارتباطات و محتوا',
    items: [
      { href: '/admin/announcements', label: 'پیام‌های عمومی', icon: Megaphone },
      { href: '/admin/hub-services', label: 'خدمات اشراق', icon: Layers },
      { href: '/admin/feedback', label: 'گزارش‌ها و پیشنهادها', badgeKey: 'open_tickets', icon: Bug },
    ],
  },
  {
    key: 'settings',
    label: 'تنظیمات',
    items: [
      { href: '/admin/settings', label: 'تنظیمات اساسی', icon: SlidersHorizontal },
      { href: '/admin/settings/permissions', label: 'دسترسی‌ها', icon: KeyRound },
      { href: '/admin/settings/services', label: 'وضعیت سرویس‌ها', icon: ServerCog },
    ],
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
    subtitle: 'بررسی، فیلتر و تعیین وضعیت پرونده‌های احراز در چهار مرحله',
  },
  '/admin/evaluation': {
    group: 'احراز و ارزیابی',
    title: 'میز ارزیابی و سطح‌بندی مهارت‌ها',
    subtitle: 'سطح‌بندی مهارت‌های احرازشده (الف · ب · ج · د) و ثبت امتیاز',
  },
  '/admin/verification/identity': {
    group: 'احراز و ارزیابی',
    title: 'صف احراز هویت',
    subtitle: 'بررسی هویت پایه، تطبیق شاهکار و مدارک هویتی کاربران',
  },
  '/admin/verification/ownership': {
    group: 'احراز و ارزیابی',
    title: 'صف احراز مالکیت محیط‌ها',
    subtitle: 'بررسی مالکیت کانال‌ها، صفحات، پیام‌رسان‌ها و وب‌سایت‌ها',
  },
  '/admin/verification/roles': {
    group: 'احراز و ارزیابی',
    title: 'صف احراز نقش‌ها',
    subtitle: 'تأیید و اصلاح نقش‌های رسانه‌ای پیشنهادی کاربران',
  },
  '/admin/verification/skills': {
    group: 'احراز و ارزیابی',
    title: 'صف احراز مهارت‌ها',
    subtitle: 'بررسی مستندات و تأیید مهارت‌های تخصصی کاربران',
  },
  '/admin/users': {
    group: 'کاربران و فعالیت‌ها',
    title: 'لیست کاربران',
    subtitle: 'جستجو، فیلتر و مشاهده حساب‌های ثبت‌شده در دیتابیس',
  },
  '/admin/activity-cards': {
    group: 'کاربران و فعالیت‌ها',
    title: 'کارت‌های فعالیت کاربران',
    subtitle: 'مدیریت، بررسی و آرشیو کارت‌های فعالیت ثبت‌شده',
  },
  '/admin/dossiers': {
    group: 'کاربران و فعالیت‌ها',
    title: 'پروفایل‌ها و پرونده‌های کاربران',
    subtitle: 'نمای تجمیعی پرونده چهارمرحله‌ای هر کنشگر فعال',
  },
  '/admin/skills': {
    group: 'دانش و مهارت',
    title: 'شناسنامه نقش‌ها و مهارت‌ها',
    subtitle: 'مدیریت درختواره رسمی نقش، تخصص، گرایش و مهارت (۳۰۱ مهارت)',
  },
  '/admin/gamification': {
    group: 'دانش و مهارت',
    title: 'مسیرهای رشد و گیمیفیکیشن',
    subtitle: 'مدیریت امتیازها، نشان‌ها، مأموریت‌ها و مسیرهای مهارتی',
  },
  '/admin/announcements': {
    group: 'ارتباطات و محتوا',
    title: 'پیام‌های عمومی و اعلان‌ها',
    subtitle: 'انتشار اطلاعیه‌های هدفمند در سامانه و ربات بله',
  },
  '/admin/hub-services': {
    group: 'ارتباطات و محتوا',
    title: 'مدیریت خدمات و فضاهای اشراق',
    subtitle: 'ایجاد، ویرایش و مدیریت خدمات، فضاهای کاری و درخواست‌های اعضا',
  },
  '/admin/feedback': {
    group: 'ارتباطات و محتوا',
    title: 'گزارش اشکال و پیشنهادها',
    subtitle: 'پیگیری بازخورد کاربران و وضعیت دیتابیس یکپارچه',
  },
  '/admin/settings': {
    group: 'تنظیمات',
    title: 'تنظیمات اساسی سامانه',
    subtitle: 'متون رابط کاربری، قوانین ارزیابی، ضرایب و یادآوری‌ها',
  },
  '/admin/settings/permissions': {
    group: 'تنظیمات',
    title: 'مدیریت دسترسی‌ها و نقش‌های سیستمی',
    subtitle: 'تعیین سطح دسترسی مدیران، کارشناسان و ارزیابان سامانه',
  },
  '/admin/settings/services': {
    group: 'تنظیمات',
    title: 'وضعیت و تنظیمات سرویس‌های بیرونی',
    subtitle: 'مدیریت مدل‌های هوش مصنوعی، پیامک TSMS و ربات بله',
  },
  '/admin/ai-models': {
    group: 'تنظیمات',
    title: 'مدل‌های هوش مصنوعی',
    subtitle: 'پیکربندی ارائه‌دهندگان و مدل‌های هوش مصنوعی سامانه',
  },
  '/admin/tsms': {
    group: 'تنظیمات',
    title: 'تنظیمات پیامک TSMS',
    subtitle: 'مدیریت اتصال پیامکی و قالب ارسال کد ورود',
  },
  '/admin/bale': {
    group: 'تنظیمات',
    title: 'تنظیمات ربات بله',
    subtitle: 'پیکربندی توکن، وب‌هوک و ارسال اعلان‌ها در پیام‌رسان بله',
  },
};

const REVIEWER_ALLOWED_PATHS = new Set<string>([
  '/admin',
  '/admin/verification',
  '/admin/verification/identity',
  '/admin/verification/ownership',
  '/admin/verification/roles',
  '/admin/verification/skills',
  '/admin/evaluation',
  '/admin/dossiers',
  '/admin/activity-cards',
]);

const ROLE_TITLE_FA: Record<string, string> = {
  user: 'کنشگر عادی (user)',
  expert: 'کارشناس (expert)',
  reviewer: 'ارزیاب (reviewer)',
  admin: 'مدیر (admin)',
  developer: 'توسعه‌دهنده (developer)',
};

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const normalizedPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const { apiMode, isAuthenticated, user, cards, tickets, gatewayStatus, gatewayAuthRequired } =
    useEshragh();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const userRole = user?.accessRole || 'user';
  const isAdminOrDev = userRole === 'admin' || userRole === 'developer';
  const isReviewerOrAbove =
    isAdminOrDev || userRole === 'reviewer' || userRole === 'expert';
  const isRouteReviewerAllowed = REVIEWER_ALLOWED_PATHS.has(normalizedPath);
  const hasRouteAccess =
    apiMode === 'mock' ||
    (isRouteReviewerAllowed ? isReviewerOrAbove : isAdminOrDev);

  const visibleGroups =
    apiMode === 'mock' || isAdminOrDev
      ? GROUPS
      : GROUPS.map((g) => ({
          ...g,
          items: g.items.filter((item) => REVIEWER_ALLOWED_PATHS.has(item.href)),
        })).filter((g) => g.items.length > 0);

  const pendingFieldsCount = cards.reduce(
    (sum, c) =>
      sum +
      c.fields.filter((f) => f.status !== 'verified_by_human' && f.status !== 'rejected_by_human')
        .length,
    0
  );
  const openTicketsCount = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'rejected').length;

  const meta = ROUTE_META[normalizedPath] || ROUTE_META['/admin'];

  // Fail-closed access gate in gateway mode: NEVER render sidebar or admin content to unauthenticated/unauthorized users.
  if (apiMode === 'gateway') {
    if (gatewayStatus === 'checking') {
      return (
        <div
          dir="rtl"
          className="min-h-dvh w-full bg-brand-bg flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray shadow-xs">
            در حال بررسی نشست و سطح دسترسی...
          </div>
        </div>
      );
    }

    if (!isAuthenticated || !user) {
      return (
        <div
          dir="rtl"
          className="min-h-dvh w-full bg-brand-bg flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-ui-border bg-white p-6 text-center space-y-4 shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 border border-amber-200">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-extrabold text-brand-primary">
                ورود به پنل مدیریت الزامی است
              </h1>
              <p className="text-xs text-status-gray leading-6">
                برای مشاهده این صفحه و تنظیمات سامانه باید با حساب کاربری دارای مجوز وارد شوید.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                href="/auth"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:opacity-95"
              >
                ورود به سامانه
              </Link>
              <Link
                href="/explore"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-ui-border-strong bg-white px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
              >
                مشاهده اکسپلور
              </Link>
            </div>
          </div>
        </div>
      );
    }

    if (!hasRouteAccess || gatewayAuthRequired) {
      return (
        <div
          dir="rtl"
          className="min-h-dvh w-full bg-brand-bg flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center space-y-4 shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700 border border-rose-200">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-base font-extrabold text-brand-primary">
                عدم دسترسی به این بخش — ۴۰۳
              </h1>
              <p className="text-xs text-status-gray leading-6">
                نقش فعلی حساب شما{' '}
                <strong className="text-brand-primary">
                  {ROLE_TITLE_FA[userRole] || userRole}
                </strong>{' '}
                است و مجوز مشاهده این بخش را ندارید.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                href="/auth"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-brand-primary px-5 text-xs font-bold text-white hover:opacity-95"
              >
                ورود با حساب دارای مجوز
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-ui-border-strong bg-white px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
              >
                بازگشت به داشبورد کاربر
              </Link>
            </div>
          </div>
        </div>
      );
    }
  }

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

      {/* Exact 6-Group / 18-Item Legacy Navigation */}
      <nav
        aria-label="ناوبری بخش‌های پنل مدیریت"
        className="flex-1 overflow-y-auto px-3 py-3.5 space-y-3"
      >
        {visibleGroups.map((group) => {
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
                        className={`flex min-h-[36px] w-full items-center justify-between gap-2 rounded-[9px] px-2.5 text-xs transition-colors ${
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

      {/* Sidebar Footer: Quick shortcuts + Return to User Portal */}
      <div className="border-t border-ui-border p-3 space-y-2">
        <div className="grid grid-cols-3 gap-1 text-[10px] font-bold">
          <Link
            href="/admin/ai-models"
            className="flex items-center justify-center gap-1 rounded-lg bg-ui-subtle py-1.5 text-brand-primary hover:bg-ui-primary-soft"
          >
            <Bot className="h-3 w-3" />
            <span>AI</span>
          </Link>
          <Link
            href="/admin/tsms"
            className="flex items-center justify-center gap-1 rounded-lg bg-ui-subtle py-1.5 text-brand-primary hover:bg-ui-primary-soft"
          >
            <MessageSquareText className="h-3 w-3" />
            <span>SMS</span>
          </Link>
          <Link
            href="/admin/bale"
            className="flex items-center justify-center gap-1 rounded-lg bg-ui-subtle py-1.5 text-brand-primary hover:bg-ui-primary-soft"
          >
            <Megaphone className="h-3 w-3" />
            <span>بله</span>
          </Link>
        </div>

        <Link
          href="/dashboard"
          className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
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
              gatewayStatus === 'connected' && !gatewayAuthRequired
                ? 'bg-emerald-50 text-status-green border border-emerald-200'
                : gatewayStatus === 'connected' && gatewayAuthRequired
                  ? 'bg-amber-50 text-amber-900 border border-amber-200'
                  : gatewayStatus === 'offline'
                    ? 'bg-rose-50 text-rose-800 border border-rose-200'
                    : 'bg-ui-primary-soft text-brand-primary'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                gatewayStatus === 'connected' && !gatewayAuthRequired
                  ? 'bg-status-green'
                  : gatewayStatus === 'connected' && gatewayAuthRequired
                    ? 'bg-amber-600'
                    : gatewayStatus === 'offline'
                      ? 'bg-rose-600'
                      : 'bg-brand-tertiary'
              }`}
            />
            <span>
              {gatewayStatus === 'connected' && !gatewayAuthRequired
                ? 'YARP Gateway · متصل'
                : gatewayStatus === 'connected' && gatewayAuthRequired
                  ? 'Gateway متصل · نیازمند ورود مدیر'
                  : gatewayStatus === 'offline'
                    ? 'YARP Gateway · آفلاین'
                    : gatewayStatus === 'checking'
                      ? 'در حال بررسی درگاه...'
                      : 'حالت Mock · بدون دیتابیس'}
            </span>
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-4">
          {children}
        </main>
      </div>
    </div>
  );
}
