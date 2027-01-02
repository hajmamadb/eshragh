'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  LogOut,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { EshraghLogo } from '@/components/brand/EshraghLogo';
import { SmartFooterMenu } from '@/components/navigation/SmartFooterMenu';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'داشبورد',
  '/workspace': 'میزکار',
  '/my-page': 'صفحه من',
  '/activity': 'ثبت فعالیت',
  '/explore': 'اکسپلور فعالیت‌ها',
  '/services': 'خدمات اشراق',
  '/points': 'امتیازات من',
  '/notifications': 'اطلاعیه‌ها و پیام‌ها',
  '/direct': 'پیام‌های خصوصی',
};

export function MobileAppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const normalizedPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const router = useRouter();
  const { user, notifications, logout } = useEshragh();

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pageTitle = PAGE_TITLES[normalizedPath] || 'سامانه اشراق';

  return (
    <div className="mobile-viewport-canvas">
      <div className="mobile-app-frame flex flex-col">
        {/* Sticky 64px Mobile AppBar — exact 1:1 match with original */}
        <header className="sticky top-0 z-30 h-16 w-full bg-brand-gradient text-brand-surface shadow-sm">
          <div className="flex h-full items-center justify-between gap-1.5 sm:gap-2 px-3 sm:px-4">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
              <Link href="/dashboard" aria-label="داشبورد سامانه اشراق" className="shrink-0">
                <EshraghLogo size="sm" variant="onBrand" />
              </Link>
              <span aria-hidden="true" className="text-brand-surface/45 text-xs shrink-0">
                /
              </span>
              <h1 className="min-w-0 truncate text-[13px] sm:text-sm font-bold text-brand-surface">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <Link
                href="/points"
                aria-label="مشاهده امتیازات من"
                title="امتیازات من"
                className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-brand-surface/15 px-2 min-[420px]:px-2.5 text-[11px] font-bold text-brand-surface hover:bg-brand-surface/25 active:scale-[0.97] transition-all duration-200 whitespace-nowrap"
              >
                <Trophy className="h-4 w-4 text-brand-gold-light shrink-0" />
                <span className="hidden min-[420px]:inline">امتیازات</span>
              </Link>

              <Link
                href="/admin"
                aria-label="ورود به داشبورد مدیریت"
                title="داشبورد مدیریت"
                className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-brand-surface/15 px-2 min-[420px]:px-2.5 text-[11px] font-bold text-brand-surface hover:bg-brand-surface/25 active:scale-[0.97] transition-all duration-200 whitespace-nowrap"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span className="hidden min-[420px]:inline">مدیریت</span>
              </Link>

              <Link
                href="/notifications"
                aria-label="مرکز اطلاعیه‌ها و پیام‌ها"
                title="اطلاعیه‌ها و پیام‌ها"
                className="relative flex h-9 w-9 items-center justify-center rounded-[12px] text-brand-surface hover:bg-brand-surface/15 active:scale-[0.97] transition-transform duration-200"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-0.5 end-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-red px-1 text-[9.5px] font-bold text-white tabular-nums ring-2 ring-brand-primary/25">
                    {toPersianDigits(unreadCount > 9 ? '۹+' : unreadCount)}
                  </span>
                )}
              </Link>

              <button
                type="button"
                onClick={() => {
                  logout();
                  router.push('/auth');
                }}
                aria-label="خروج از حساب کاربری"
                title={user ? `خروج (${user.firstName} ${user.lastName})` : 'خروج'}
                className="flex h-9 w-9 items-center justify-center rounded-[12px] text-brand-surface hover:bg-brand-surface/15 active:scale-[0.97] transition-transform duration-200"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Mobile Scrollable Content */}
        <main className="flex-1 motion-enter px-4 pt-4 pb-28">
          {children}
        </main>

        {/* Exact Curved-Notch Animated 5-Tab Bottom Footer Menu */}
        <SmartFooterMenu />
      </div>
    </div>
  );
}
