'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Search, ShieldCheck } from 'lucide-react';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function ExplorePage() {
  const { cards } = useEshragh();
  const [q, setQ] = useState('');

  // Public explore STRICTLY excludes archived cards
  const publicCards = useMemo(() => {
    const query = q.trim().toLowerCase();
    return cards.filter((c) => {
      if (c.archivedAt) return false;
      if (!query) return true;
      return `${c.title} ${c.summary} ${c.ownerFullName} ${c.roleHint} ${c.skills.join(' ')}`
        .toLowerCase()
        .includes(query);
    });
  }, [cards, q]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="جستجو در فعالیت‌ها، نقش‌ها و مهارت‌ها..."
          className="h-11 w-full rounded-xl border border-ui-border bg-white ps-10 pe-3 text-xs"
        />
      </div>

      <div className="rounded-xl bg-ui-primary-soft px-3 py-2 text-[11px] text-brand-primary flex items-center gap-1.5">
        <ShieldCheck className="h-4 w-4 shrink-0 text-status-green" />
        <span>کارت‌های آرشیوشده در فید عمومی اکسپلور نمایش داده نمی‌شوند.</span>
      </div>

      <div className="space-y-3">
        {publicCards.length === 0 && (
          <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">
            فعالیتی مطابق عبارت جستجو یافت نشد.
          </div>
        )}
        {publicCards.map((card) => (
          <article key={card.id} className="rounded-2xl border border-ui-border bg-white p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] text-status-gray">
                  {card.ownerFullName} · <bdi dir="ltr">@{card.ownerUsername}</bdi>
                </div>
                <h3 className="text-sm font-bold text-brand-primary">{card.title}</h3>
              </div>
              <span className="rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
                {card.roleHint}
              </span>
            </div>
            <p className="text-xs leading-6 text-brand-text">{card.summary}</p>
            <div className="flex flex-wrap gap-1.5">
              {card.skills.map((s) => (
                <span
                  key={s}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-status-green"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{s}</span>
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
