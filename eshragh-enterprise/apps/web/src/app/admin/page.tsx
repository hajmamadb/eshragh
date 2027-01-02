'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, Headphones, Layers, Megaphone, RotateCcw, ShieldCheck, Trophy, Users } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function AdminOverviewPage() {
  const {
    apiMode,
    gatewayStatus,
    cards,
    tickets,
    notifications,
    catalog,
    users,
    hubServices,
    points,
    resetDemoState,
  } = useEshragh();

  const pendingFields = cards.reduce(
    (sum, c) =>
      sum + c.fields.filter((f) => f.status !== 'verified_by_human' && f.status !== 'rejected_by_human').length,
    0
  );
  const archivedCount = cards.filter((c) => Boolean(c.archivedAt)).length;
  const openTickets = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'rejected').length;
  const activePointsTotal = points.filter((p) => p.status === 'active').reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: 'فیلدهای در صف احراز انسانی', value: pendingFields, href: '/admin/verification', icon: ShieldCheck },
          { label: 'کل کارت‌های فعالیت', value: cards.length, sub: `${toPersianDigits(archivedCount)} آرشیوشده`, href: '/admin/activity-cards', icon: FileText },
          { label: 'تیکت‌های باز پشتیبانی', value: openTickets, href: '/admin/feedback', icon: Headphones },
          { label: 'کاربران ثبت‌شده', value: users.length, href: '/admin/users', icon: Users },
          { label: 'خدمات فعال اشراق هاب', value: hubServices.length, href: '/admin/hub-services', icon: Layers },
          { label: 'مجموع امتیازات فعال', value: activePointsTotal, href: '/admin/gamification', icon: Trophy },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              href={kpi.href}
              className="rounded-2xl border border-ui-border bg-white p-4 hover:border-brand-primary/40 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between text-status-gray">
                <span className="text-xs font-bold">{kpi.label}</span>
                <Icon className="h-4.5 w-4.5 text-brand-tertiary" />
              </div>
              <div className="text-2xl font-bold text-brand-primary tabular-nums">
                {toPersianDigits(kpi.value)}
              </div>
              {kpi.sub && <div className="text-[11px] text-status-gray">{kpi.sub}</div>}
            </Link>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-ui-border bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-brand-primary">معماری میکروسرویس‌های .NET 9 متصل به این پنل</h2>
          <p className="text-xs leading-6 text-status-gray">
            {apiMode === 'gateway' ? (
              <>
                متصل به ۸ میکروسرویس .NET 9، درگاه YARP API Gateway و دیتابیس‌های مجزای PostgreSQL 16 (Database-per-Service)
                {gatewayStatus === 'offline' ? ' — وضعیت فعلی: آفلاین' : gatewayStatus === 'checking' ? ' — در حال بررسی اتصال...' : ' — وضعیت فعلی: متصل'}.
              </>
            ) : (
              <>
                در فاز ۱ تمام داده‌ها به‌صورت محلی (Mock / localStorage) نگهداری می‌شوند تا تمرکز کامل روی بررسی تجربه کاربری Next.js 15 باشد.
                اسکلت کامل ۸ میکروسرویس و YARP API Gateway در مسیر <code className="rounded bg-ui-subtle px-1.5 py-0.5">backend/</code> آماده فاز ۲ است.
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
            <li>اطلاعیه‌های منتشرشده: {toPersianDigits(notifications.filter((n) => n.category === 'announcements').length)} مورد.</li>
            <li>نمونه کاتالوگ بارگذاری‌شده: {toPersianDigits(catalog.length)} ردیف (منطبق بر کاتالوگ رسمی ۳۰۱ مهارت).</li>
            <li>کد ورود OTP پیامک و بله: دقیقاً ۴ رقمی.</li>
            <li>ورود از اطلاعیه‌های بله: دکمه شیشه‌ای احرازشده + لینک یک‌بارمصرف ۶۰ ثانیه‌ای.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
