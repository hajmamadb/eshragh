'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  IdCard,
  Layers,
  MessageSquareText,
  Plus,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function DashboardPage() {
  const { user, cards, points, notifications } = useEshragh();
  const [view, setView] = useState<'overview' | 'role-qa' | 'gamification'>('overview');

  const ownCards = cards.filter((c) => c.ownerId === user?.id && !c.archivedAt);
  const totalEnvs = ownCards.reduce((sum, c) => sum + c.environments.length, 0);
  const totalSkills = Array.from(new Set(ownCards.flatMap((c) => c.skills))).length;
  const pendingDocs = ownCards.reduce(
    (sum, c) => sum + c.fields.filter((f) => f.status === 'needs_document').length,
    0
  );
  const activePoints = points
    .filter((p) => p.status === 'active')
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="space-y-4">
      {/* Top 3-tab segmented switcher — exact 1:1 match with UserDashboardPage */}
      <div className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-ui-border bg-brand-surface p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setView('overview')}
          className={`flex h-10 items-center justify-center gap-1 rounded-[9px] px-1 text-[10.5px] font-bold transition-colors ${
            view === 'overview'
              ? 'bg-brand-primary text-brand-surface'
              : 'text-status-gray hover:text-brand-primary'
          }`}
        >
          <Activity className="h-4 w-4" />
          <span>فعالیت‌ها</span>
        </button>
        <button
          type="button"
          onClick={() => setView('role-qa')}
          className={`flex h-10 items-center justify-center gap-1 rounded-[9px] px-1 text-[10.5px] font-bold transition-colors ${
            view === 'role-qa'
              ? 'bg-brand-primary text-brand-surface'
              : 'text-status-gray hover:text-brand-primary'
          }`}
        >
          <MessageSquareText className="h-4 w-4" />
          <span>ابزار نقش</span>
        </button>
        <button
          type="button"
          onClick={() => setView('gamification')}
          className={`flex h-10 items-center justify-center gap-1 rounded-[9px] px-1 text-[10.5px] font-bold transition-colors ${
            view === 'gamification'
              ? 'bg-brand-primary text-brand-surface'
              : 'text-status-gray hover:text-brand-primary'
          }`}
        >
          <Award className="h-4 w-4 text-brand-gold-light" />
          <span>مسیر رشد</span>
        </button>
      </div>

      {view === 'role-qa' ? (
        <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
          <h2 className="text-sm font-bold text-brand-primary">ابزار رفع ابهام نقش و مهارت</h2>
          <p className="text-xs leading-6 text-status-gray">
            همیار هوشمند فقط بر اساس شواهد و خروجی‌های واقعی سؤال تکمیلی می‌پرسد و تأیید نهایی
            منحصراً توسط کارشناس انسانی صادر می‌شود.
          </p>
          <Link
            href="/activity"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] bg-brand-gradient text-xs font-bold text-white"
          >
            <Sparkles className="h-4 w-4" />
            <span>ثبت فعالیت جدید و آغاز پیش‌بررسی</span>
          </Link>
        </section>
      ) : view === 'gamification' ? (
        <section className="rounded-[16px] bg-brand-gradient p-4 text-white space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold">
              <Trophy className="h-4 w-4 text-brand-gold-light" />
              <span>خلاصه مسیر رشد و امتیازات</span>
            </span>
            <span className="text-xl font-extrabold tabular-nums">
              {toPersianDigits(activePoints)} امتیاز
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div className="h-full w-2/5 rounded-full bg-brand-gold-light" />
          </div>
          <Link
            href="/points"
            className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[10px] bg-white/15 text-xs font-bold hover:bg-white/25"
          >
            مشاهده کارنامه کامل امتیازات
          </Link>
        </section>
      ) : (
        <>
          {/* Exact 2×2 Clickable Overview KPI Strip */}
          <section aria-label="خلاصه وضعیت داشبورد" className="grid grid-cols-2 gap-2.5">
            <Link
              href="/my-page"
              className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 transition-all"
            >
              <div className="flex items-center justify-between text-xs font-medium text-status-gray">
                <span>محیط‌های فعالیت</span>
                <Layers className="h-4 w-4 text-brand-tertiary" />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-1">
                <div className="text-xl font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(totalEnvs)}
                  <span className="ms-1 text-xs font-normal text-status-gray">محیط</span>
                </div>
                <ChevronLeft className="h-3.5 w-3.5 text-status-gray group-hover:text-brand-primary" />
              </div>
            </Link>

            <Link
              href="/my-page"
              className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 transition-all"
            >
              <div className="flex items-center justify-between text-xs font-medium text-status-gray">
                <span>نقش و مهارت‌ها</span>
                <Award className="h-4 w-4 text-brand-gold" />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-1">
                <div className="text-xl font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(totalSkills)}
                  <span className="ms-1 text-xs font-normal text-status-gray">مهارت</span>
                </div>
                <ChevronLeft className="h-3.5 w-3.5 text-status-gray group-hover:text-brand-primary" />
              </div>
            </Link>

            <Link
              href="/workspace"
              className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 transition-all"
            >
              <div className="flex items-center justify-between text-xs font-medium text-status-gray">
                <span>وضعیت هویت</span>
                <IdCard className="h-4 w-4 text-status-green" />
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-ui-green-soft px-2 py-0.5 text-[11px] font-bold text-status-green">
                  <CheckCircle2 className="h-3 w-3" />
                  {user?.identityVerified ? 'تأییدشده' : 'در انتظار'}
                </span>
                <ChevronLeft className="h-3.5 w-3.5 text-status-gray group-hover:text-brand-primary" />
              </div>
            </Link>

            <Link
              href="/workspace"
              className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 transition-all"
            >
              <div className="flex items-center justify-between text-xs font-medium text-status-gray">
                <span>مدارک در انتظار</span>
                <ClipboardCheck className="h-4 w-4 text-status-blue" />
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-1">
                <div className="text-xl font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(pendingDocs)}
                  <span className="ms-1 text-xs font-normal text-status-gray">مورد</span>
                </div>
                <ChevronLeft className="h-3.5 w-3.5 text-status-gray group-hover:text-brand-primary" />
              </div>
            </Link>
          </section>

          {/* Gamification Quick Summary */}
          <section className="rounded-[16px] bg-brand-gradient p-4 text-brand-surface shadow-sm flex items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-white/85">
                <Trophy className="h-4 w-4 text-brand-gold-light" />
                <span>کارنامه امتیازات من</span>
              </div>
              <div className="mt-0.5 text-2xl font-extrabold tabular-nums">
                {toPersianDigits(activePoints)}{' '}
                <span className="text-xs font-medium text-white/85">امتیاز فعال</span>
              </div>
            </div>
            <Link
              href="/points"
              className="inline-flex min-h-[40px] items-center rounded-[10px] bg-white/15 px-3.5 text-xs font-bold text-white hover:bg-white/25"
            >
              جزئیات
            </Link>
          </section>

          {/* Quick Registration Banner */}
          <Link
            href="/activity"
            className="flex items-center justify-between gap-3 rounded-[16px] border border-dashed border-brand-primary/35 bg-brand-surface p-4 hover:bg-ui-primary-soft/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-brand-primary text-white">
                <Plus className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-brand-primary">ثبت فعالیت جدید</div>
                <div className="text-[11px] text-status-gray">پیش‌بررسی هوشمند + انتشار فوری</div>
              </div>
            </div>
            <ChevronLeft className="h-4 w-4 text-brand-primary" />
          </Link>

          {/* Latest Announcements */}
          <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold text-brand-primary">آخرین اطلاعیه‌ها و پیام‌ها</h2>
              <Link href="/notifications" className="text-[11px] font-bold text-brand-tertiary hover:underline">
                مرکز اطلاعیه‌ها
              </Link>
            </div>
            <div className="space-y-2">
              {notifications.slice(0, 2).map((n) => (
                <div key={n.id} className="rounded-[12px] bg-ui-subtle p-3">
                  <div className="text-xs font-bold text-brand-primary">{n.title}</div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-status-gray">{n.body}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
