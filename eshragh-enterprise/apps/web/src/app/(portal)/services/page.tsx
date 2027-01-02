'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Coins, Layers, Search, Users } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { HubServiceItem } from '@/lib/types';

export default function ServicesPage() {
  const { hubServices, notify } = useEshragh();
  const [cat, setCat] = useState<'همه' | HubServiceItem['category']>('همه');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return hubServices.filter((s) => {
      if (cat !== 'همه' && s.category !== cat) return false;
      if (!query) return true;
      return `${s.title} ${s.summary} ${s.tags.join(' ')}`.toLowerCase().includes(query);
    });
  }, [cat, hubServices, q]);

  const spaces = filtered.filter((s) => s.category === 'فضاهای کاری');
  const services = filtered.filter((s) => s.category !== 'فضاهای کاری');

  const renderCard = (item: HubServiceItem) => {
    const isSpace = item.category === 'فضاهای کاری';
    return (
      <article
        key={item.id}
        className="rounded-[18px] border border-ui-border bg-brand-surface p-4 shadow-sm flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary/8 px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
            {isSpace ? <Building2 className="h-3 w-3" /> : <Layers className="h-3 w-3" />}
            {item.category}
          </span>
          <div className="flex items-center gap-1.5">
            {item.capacityLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] font-bold text-status-gray">
                <Users className="h-3 w-3" />
                {item.capacityLabel}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-ui-tertiary-soft px-2.5 py-0.5 text-[11px] font-extrabold text-brand-primary tabular-nums">
              <Coins className="h-3 w-3 text-brand-tertiary" />
              {toPersianDigits(item.costBaha)} بها
            </span>
          </div>
        </div>

        <h3 className="text-sm font-extrabold text-brand-primary">{item.title}</h3>
        <p className="text-xs leading-6 text-brand-text">{item.summary}</p>

        <div className="flex flex-wrap gap-1.5">
          {item.tags.map((t) => (
            <span
              key={t}
              className="rounded-full bg-ui-subtle px-2.5 py-0.5 text-[10px] font-medium text-status-gray"
            >
              {t}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => notify('info', item.title, item.summary)}
            className="min-h-[40px] rounded-[12px] border border-ui-border-strong bg-brand-surface text-xs font-bold text-brand-primary hover:bg-ui-subtle"
          >
            مشاهده جزئیات
          </button>
          <button
            type="button"
            onClick={() =>
              notify('success', isSpace ? 'درخواست رزرو ثبت شد' : 'درخواست خدمت ثبت شد', `برای «${item.title}» ثبت گردید.`)
            }
            className="min-h-[40px] rounded-[12px] bg-brand-gradient text-xs font-bold text-white shadow-xs"
          >
            {isSpace ? 'رزرو سانس' : 'ثبت درخواست'}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-[18px] bg-brand-gradient p-4 text-white shadow-sm space-y-1">
        <h2 className="text-sm font-extrabold flex items-center gap-1.5">
          <Layers className="h-4.5 w-4.5 text-brand-gold-light" />
          <span>اشراق هاب — مرکز خدمات و امکانات</span>
        </h2>
        <p className="text-[11px] text-white/85">
          فضاهای کاری، سالن‌های همایش، هاست و میزبانی و تسهیلات تخصصی کنشگران
        </p>
      </section>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جستجو در فضاها و خدمات اشراق هاب..."
          className="h-11 w-full rounded-[12px] border border-ui-border bg-brand-surface ps-9 pe-3 text-xs"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['همه', 'فضاهای کاری', 'هاست و میزبانی', 'سایر خدمات'] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`min-h-[34px] rounded-[10px] border px-3 text-[11px] font-bold ${
              cat === c
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-ui-border bg-brand-surface text-status-gray'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {spaces.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-extrabold text-brand-primary">
            فضاهای کاری و سالن‌های همایش منتخب
          </h3>
          <div className="space-y-3">{spaces.map(renderCard)}</div>
        </section>
      )}

      {services.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-extrabold text-brand-primary">
            خدمات تخصصی و تسهیلات اشراق
          </h3>
          <div className="space-y-3">{services.map(renderCard)}</div>
        </section>
      )}
    </div>
  );
}
