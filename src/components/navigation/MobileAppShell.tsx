import React from 'react';
import {
  LogOut,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { UserProfile } from '../../types/user';
import { EshraghLogo } from '../brand/EshraghLogo';
import { SmartFooterMenu } from './SmartFooterMenu';
import { NotificationCenter } from './NotificationCenter';

export type MobileNavTab = 'my-page' | 'explore' | 'workspace' | 'direct' | 'dashboard' | 'activity' | 'services';

interface MobileAppShellProps {
  activeTab: MobileNavTab;
  pageTitle: string;
  user: UserProfile | null;
  unreadDirectCount?: number;
  hideBottomNav?: boolean;
  fullBleed?: boolean;
  onSelectTab: (tab: MobileNavTab) => void;
  onOpenPoints?: () => void;
  onOpenNotifications?: () => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const MobileAppShell: React.FC<MobileAppShellProps> = ({
  activeTab,
  pageTitle,
  user,
  unreadDirectCount = 0,
  hideBottomNav = false,
  fullBleed = false,
  onSelectTab,
  onOpenPoints,
  onOpenNotifications,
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
              {onOpenPoints && (
                <button
                  type="button"
                  onClick={onOpenPoints}
                  aria-label="مشاهده امتیازات من"
                  title="امتیازات من"
                  className="inline-flex h-10 items-center gap-1 rounded-[10px] bg-brand-surface/15 px-2.5 text-[11px] font-bold text-brand-surface hover:bg-brand-surface/25 active:scale-[0.97] transition-all duration-200 whitespace-nowrap"
                >
                  <Trophy className="h-4 w-4 text-brand-gold-light shrink-0" />
                  <span>امتیازات</span>
                </button>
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

              <NotificationCenter
                user={user}
                unreadDirectCount={unreadDirectCount}
                onSelectTab={onSelectTab}
                onOpenNotifications={onOpenNotifications}
              />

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
              : 'px-4 pt-4 pb-28'
          }`}
        >
          {children}
        </main>

        {/* Smart Animate Curved-Notch Bottom Footer Menu (450px mobile container, same 5 tabs) */}
        {!hideBottomNav && (
          <SmartFooterMenu
            activeTab={activeTab}
            unreadDirectCount={unreadDirectCount}
            onSelectTab={onSelectTab}
          />
        )}
      </div>
    </div>
  );
};
