'use client';

import React from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Award,
  KeyRound,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type StageKey = 'identity' | 'ownership' | 'roles' | 'skills';

function classifyFieldStage(fieldKey: string): StageKey {
  const k = fieldKey.toLowerCase();
  if (k.includes('identity') || k.includes('shahkar') || k.includes('national')) return 'identity';
  if (k.includes('environment') || k.includes('ownership') || k.includes('platform')) return 'ownership';
  if (k.includes('role') || k === 'title' || k === 'summary') return 'roles';
  return 'skills';
}

export default function AdminOverviewPage() {
  const {
    apiMode,
    gatewayStatus,
    gatewayAuthRequired,
    cards,
    tickets,
    notifications,
    catalog,
    users,
    hubServices,
    points,
    resetDemoState,
  } = useEshragh();

  const allFields = cards.flatMap((c) => c.fields);
  const pendingFields = allFields.filter(
    (f) => f.status !== 'verified_by_human' && f.status !== 'rejected_by_human' && f.status !== 'closed_by_user'
  ).length;
  const verifiedSkillsCount = allFields.filter(
    (f) => classifyFieldStage(f.fieldKey) === 'skills' && f.status === 'verified_by_human'
  ).length;
  const pendingEvaluationCount = allFields.filter(
    (f) => classifyFieldStage(f.fieldKey) === 'skills' && f.status !== 'verified_by_human'
  ).length;
  const openTickets = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'rejected').length;
  const activePointsTotal = points.filter((p) => p.status === 'active').reduce((s, p) => s + p.amount, 0);

  const stageQueues: Array<{
    key: StageKey;
    label: string;
    subtitle: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: 'identity',
      label: 'صف هویت',
      subtitle: 'بررسی هویت پایه، تطبیق شاهکار و مدارک هویتی کاربران',
      href: '/admin/verification/identity',
      icon: KeyRound,
    },
    {
      key: 'ownership',
      label: 'صف مالکیت',
      subtitle: 'بررسی مالکیت کانال‌ها، صفحات، پیام‌رسان‌ها و وب‌سایت‌ها',
      href: '/admin/verification/ownership',
      icon: Activity,
    },
    {
      key: 'roles',
      label: 'صف نقش‌ها',
      subtitle: 'تأیید و اصلاح نقش‌های رسانه‌ای پیشنهادی کاربران',
      href: '/admin/verification/roles',
      icon: Award,
    },
    {
      key: 'skills',
      label: 'صف مهارت‌ها',
      subtitle: 'بررسی مستندات و تأیید مهارت‌های تخصصی کاربران',
      href: '/admin/verification/skills',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top 4 KPI Cards (Exact Legacy AdminDashboardPage layout & color coding) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link
          href="/admin/users"
          className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
        >
          <div className="text-xs font-semibold text-status-gray">کاربران ثبت‌شده</div>
          <div className="mt-2 text-2xl font-bold text-brand-primary tabular-nums">
            {toPersianDigits(users.length)}
          </div>
          <div className="mt-1 text-[11px] text-status-gray">مشاهده لیست کامل</div>
        </Link>

        <Link
          href="/admin/verification"
          className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
        >
          <div className="text-xs font-semibold text-status-gray">در انتظار احراز</div>
          <div className="mt-2 text-2xl font-bold text-[#A16207] tabular-nums">
            {toPersianDigits(pendingFields)}
          </div>
          <div className="mt-1 text-[11px] text-status-gray">
            از مجموع {toPersianDigits(allFields.length)} ردیف
          </div>
        </Link>

        <Link
          href="/admin/evaluation"
          className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
        >
          <div className="text-xs font-semibold text-status-gray">در انتظار سطح‌بندی</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {toPersianDigits(pendingEvaluationCount)}
          </div>
          <div className="mt-1 text-[11px] text-status-gray">
            {toPersianDigits(verifiedSkillsCount)} مهارت احرازشده
          </div>
        </Link>

        <Link
          href="/admin/feedback"
          className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
        >
          <div className="text-xs font-semibold text-status-gray">گزارش‌های جدید</div>
          <div className="mt-2 text-2xl font-bold text-rose-600 tabular-nums">
            {toPersianDigits(openTickets)}
          </div>
          <div className="mt-1 text-[11px] text-status-gray">نیازمند بررسی پشتیبانی</div>
        </Link>
      </section>

      {/* Action Queues (Exact Legacy 4-Stage Grid) */}
      <section
        aria-label="صف‌های نیازمند اقدام"
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 sm:p-5 space-y-3.5"
      >
        <div>
          <h2 className="text-sm font-bold text-brand-primary">صف‌های نیازمند اقدام</h2>
          <p className="text-xs text-status-gray">
            دسترسی مستقیم به هر مرحله از فرآیند احراز با آدرس اختصاصی
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stageQueues.map((q) => {
            const Icon = q.icon;
            const stageItems = allFields.filter((f) => classifyFieldStage(f.fieldKey) === q.key);
            const stagePending = stageItems.filter(
              (f) => f.status !== 'verified_by_human' && f.status !== 'rejected_by_human' && f.status !== 'closed_by_user'
            ).length;

            return (
              <Link
                key={q.key}
                href={q.href}
                className="flex flex-col justify-between rounded-[12px] border border-ui-border bg-ui-subtle/40 p-4 hover:border-brand-primary/40 hover:bg-ui-primary-soft/30 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-brand-primary">
                    <Icon className="h-4 w-4 text-brand-tertiary" />
                    <span>{q.label}</span>
                  </span>
                  {stagePending > 0 && (
                    <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                      {toPersianDigits(stagePending)} در انتظار
                    </span>
                  )}
                </div>
                <div className="mt-2 text-xs text-status-gray leading-5">{q.subtitle}</div>
                <div className="mt-3 text-[11px] font-bold text-brand-primary tabular-nums">
                  مجموع {toPersianDigits(stageItems.length)} مورد ←
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Operational Architecture & Summary */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-ui-border bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-brand-primary">وضعیت زیرساخت میکروسرویس‌های .NET 9</h2>
          <p className="text-xs leading-6 text-status-gray">
            {apiMode === 'gateway' ? (
              <>
                متصل به ۸ میکروسرویس .NET 9، درگاه YARP API Gateway و دیتابیس‌های مجزای PostgreSQL 16 (Database-per-Service) —{' '}
                {gatewayStatus === 'offline'
                  ? 'وضعیت فعلی: آفلاین'
                  : gatewayAuthRequired
                    ? 'متصل (داده‌های مدیریتی نیازمند ورود)'
                    : 'وضعیت فعلی: متصل'}.
              </>
            ) : (
              <>
                حالت توسعه محلی (Mock / localStorage). در production به‌صورت اجباری روی YARP API Gateway اجرا می‌شود.
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/verification"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
            >
              <span>ورود به میز احراز انسانی</span>
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={resetDemoState}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-ui-border-strong bg-ui-subtle px-4 text-xs font-bold text-brand-primary"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{apiMode === 'gateway' ? 'همگام‌سازی مجدد با سرور' : 'بازنشانی داده‌های نمونه'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-ui-border bg-white p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-brand-primary">خلاصه وضعیت انطباق اصول کسب‌وکار</h2>
          <ul className="space-y-1.5 text-xs text-brand-text list-disc ps-5">
            <li>تأیید نهایی هر مؤلفه منحصراً انسانی است (AI مجوز تأیید نهایی / approved ندارد).</li>
            <li>کارت‌های فعالیت: {toPersianDigits(cards.length)} · خدمات اشراق: {toPersianDigits(hubServices.length)} · امتیاز فعال: {toPersianDigits(activePointsTotal)}</li>
            <li>پیام‌های عمومی: {toPersianDigits(notifications.filter((n) => n.category === 'announcements').length)} مورد · کاتالوگ: {toPersianDigits(catalog.length)} از ۳۰۱ مهارت</li>
            <li>کد ورود OTP پیامک و بله: دقیقاً ۴ رقمی · لینک بله: یک‌بارمصرف ۶۰ ثانیه‌ای.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
