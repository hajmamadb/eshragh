import React from 'react';
import {
  CloudCheck,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  PlusCircle,
  Search,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { formatPersianTime, toPersianDigits } from '../../lib/normalization';
import { UserProfile } from '../../types/user';
import { EshraghLogo } from '../brand/EshraghLogo';

export type MobileNavTab = 'my-page' | 'explore' | 'direct' | 'dashboard' | 'activity';

interface MobileAppShellProps {
  activeTab: MobileNavTab;
  pageTitle: string;
  lastSavedAt: string | null;
  user: UserProfile | null;
  unreadDirectCount?: number;
  hideBottomNav?: boolean;
  fullBleed?: boolean;
  onSelectTab: (tab: MobileNavTab) => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const MobileAppShell: React.FC<MobileAppShellProps> = ({
  activeTab,
  pageTitle,
  lastSavedAt,
  user,
  unreadDirectCount = 0,
  hideBottomNav = false,
  fullBleed = false,
  onSelectTab,
  onOpenAdmin,
  onLogout,
  children,
}) => {
  return (
    <div className="mobile-viewport-canvas">
      <div className="mobile-app-frame flex flex-col">
        {/* Sticky 64px Mobile AppBar (tokens.json -> layout.appbar: 64, brand-gradient) */}
        <header className="sticky top-0 z-30 h-16 w-full bg-brand-gradient text-brand-surface shadow-sm">
          <div className="flex h-full items-center justify-between gap-2 px-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <EshraghLogo size="sm" variant="onBrand" />
              <span aria-hidden="true" className="text-brand-surface/45 text-xs">
                /
              </span>
              <h1 className="text-sm font-bold text-brand-surface truncate">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {lastSavedAt && (
                <span
                  title="زمان آخرین ذخیره خودکار"
                  className="inline-flex items-center gap-1 rounded-[8px] bg-brand-surface/15 px-2 py-1 text-[11px] font-medium text-brand-surface whitespace-nowrap"
                >
                  <CloudCheck className="h-3.5 w-3.5 shrink-0" />
                  <bdi dir="ltr" className="tabular-nums">
                    {formatPersianTime(lastSavedAt)}
                  </bdi>
                </span>
              )}

              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  aria-label="ورود به داشبورد مدیریت"
                  title="داشبورد مدیریت"
                  className="inline-flex h-10 items-center gap-1 rounded-[10px] bg-brand-surface/15 px-2.5 text-[11px] font-bold text-brand-surface hover:bg-brand-surface/25 active:scale-[0.97] transition-all duration-200 whitespace-nowrap"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>مدیریت</span>
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                aria-label="خروج از حساب کاربری"
                title={user ? `خروج (${user.firstName} ${user.lastName})` : 'خروج'}
                className="flex h-12 w-12 items-center justify-center rounded-[12px] text-brand-surface hover:bg-brand-surface/15 active:scale-[0.97] transition-transform duration-200"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Mobile Scrollable Content */}
        <main
          className={`flex-1 motion-enter ${
            fullBleed
              ? 'p-0'
              : hideBottomNav
              ? 'px-4 pt-4 pb-4'
              : 'px-4 pt-4 pb-24'
          }`}
        >
          {children}
        </main>

        {/* Fixed Thumb-Zone Bottom Tab Bar (450px mobile container, 5 balanced tabs, 48px+ touch targets) */}
        {!hideBottomNav && (
          <nav
            aria-label="ناوبری اصلی سامانه"
            className="fixed bottom-0 inset-x-0 z-40 mx-auto w-full max-w-[450px] border-t border-ui-border bg-brand-surface/95 backdrop-blur-md"
          >
            <div className="grid grid-cols-5 h-16 px-1.5 gap-1 items-center">
              <button
                type="button"
                onClick={() => onSelectTab('my-page')}
                aria-current={activeTab === 'my-page' ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors duration-200 ${
                  activeTab === 'my-page'
                    ? 'bg-ui-primary-soft text-brand-primary font-bold'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                <UserCircle2 className="h-5 w-5" strokeWidth={activeTab === 'my-page' ? 2.4 : 1.9} />
                <span className="text-[10px] leading-none whitespace-nowrap">صفحه من</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('explore')}
                aria-current={activeTab === 'explore' ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors duration-200 ${
                  activeTab === 'explore'
                    ? 'bg-ui-primary-soft text-brand-primary font-bold'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                <Search className="h-5 w-5" strokeWidth={activeTab === 'explore' ? 2.6 : 1.9} />
                <span className="text-[10px] leading-none whitespace-nowrap">اکسپلور</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('direct')}
                aria-current={activeTab === 'direct' ? 'page' : undefined}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors duration-200 ${
                  activeTab === 'direct'
                    ? 'bg-ui-primary-soft text-brand-primary font-bold'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                <div className="relative">
                  <MessageCircle
                    className="h-5 w-5"
                    strokeWidth={activeTab === 'direct' ? 2.4 : 1.9}
                  />
                  {unreadDirectCount > 0 && (
                    <span className="absolute -top-1.5 -end-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-red px-1 text-[9px] font-bold text-brand-surface tabular-nums">
                      {toPersianDigits(unreadDirectCount > 9 ? '۹+' : unreadDirectCount)}
                    </span>
                  )}
                </div>
                <span className="text-[10px] leading-none whitespace-nowrap">دایرکت</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('dashboard')}
                aria-current={activeTab === 'dashboard' ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors duration-200 ${
                  activeTab === 'dashboard'
                    ? 'bg-ui-primary-soft text-brand-primary font-bold'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                <LayoutDashboard
                  className="h-5 w-5"
                  strokeWidth={activeTab === 'dashboard' ? 2.4 : 1.9}
                />
                <span className="text-[10px] leading-none whitespace-nowrap">داشبورد</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('activity')}
                aria-current={activeTab === 'activity' ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors duration-200 ${
                  activeTab === 'activity'
                    ? 'bg-ui-primary-soft text-brand-primary font-bold'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                <PlusCircle className="h-5 w-5" strokeWidth={activeTab === 'activity' ? 2.4 : 1.9} />
                <span className="text-[10px] leading-none whitespace-nowrap">ثبت فعالیت</span>
              </button>
            </div>
          </nav>
        )}
      </div>
    </div>
  );
};
