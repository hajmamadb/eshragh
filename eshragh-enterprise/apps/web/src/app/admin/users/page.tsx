'use client';

import React, { useMemo, useState } from 'react';
import { Search, ShieldCheck, Users } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { ManagedUser } from '@/lib/types';

type UserFilter = 'all' | 'verified' | 'pending' | 'bale_linked';

const ACCESS_ROLE_LABELS: Record<ManagedUser['accessRole'], string> = {
  user: 'کاربر عادی',
  expert: 'کارشناس احراز',
  reviewer: 'ارزیاب',
  admin: 'مدیر سامانه',
  developer: 'توسعه‌دهنده',
};

export default function AdminUsersPage() {
  const { users, cards, updateManagedUser } = useEshragh();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'verified' && !u.identityVerified) return false;
      if (filter === 'pending' && u.identityVerified) return false;
      if (filter === 'bale_linked' && !u.baleLinked) return false;
      if (!query) return true;
      return `${u.fullName} ${u.phone} ${u.username} ${u.province} ${u.roleLabel}`
        .toLowerCase()
        .includes(query);
    });
  }, [filter, q, users]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو بر اساس نام، شماره همراه، نام کاربری یا استان..."
            className="h-10 w-full rounded-xl border border-ui-border bg-white ps-10 pe-3 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { k: 'all', l: 'همه' },
              { k: 'verified', l: 'احرازشده' },
              { k: 'pending', l: 'در انتظار احراز' },
              { k: 'bale_linked', l: 'بله متصل' },
            ] as Array<{ k: UserFilter; l: string }>
          ).map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setFilter(item.k)}
              className={`min-h-[34px] rounded-full border px-3 text-[11px] font-bold transition-colors ${
                filter === item.k
                  ? 'border-brand-primary bg-brand-primary text-white'
                  : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
              }`}
            >
              {item.l}
            </button>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-ui-border bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-ui-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-4.5 w-4.5 text-brand-primary" />
            <h2 className="text-sm font-bold text-brand-primary">فهرست کاربران سامانه</h2>
          </div>
          <span className="text-[11px] font-bold text-status-gray tabular-nums">
            {toPersianDigits(filtered.length)} کاربر
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-start text-xs">
            <thead className="bg-ui-subtle text-status-gray">
              <tr>
                <th className="px-4 py-3 text-start font-bold">کاربر</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">شماره همراه</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">استان</th>
                <th className="px-4 py-3 text-start font-bold">سطح دسترسی</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">وضعیت بله و هویت</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">کارت‌ها</th>
                <th className="px-4 py-3 text-end font-bold whitespace-nowrap">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-status-gray">
                    کاربری مطابق فیلتر انتخاب‌شده یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const cardsCount = cards.filter((c) => c.ownerId === r.id).length;
                  return (
                    <tr key={r.id} className="hover:bg-ui-subtle/40">
                      <td className="px-4 py-3">
                        <div className="font-bold text-brand-primary">{r.fullName}</div>
                        <div className="text-[10.5px] text-status-gray">{r.roleLabel}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums" dir="ltr">
                        {r.phone}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{r.province}</td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`سطح دسترسی ${r.fullName}`}
                          value={r.accessRole}
                          onChange={(e) =>
                            updateManagedUser(r.id, {
                              accessRole: e.target.value as ManagedUser['accessRole'],
                            })
                          }
                          className="h-8 rounded-lg border border-ui-border-strong bg-white px-2 text-[11px] font-bold text-brand-primary"
                        >
                          {(Object.keys(ACCESS_ROLE_LABELS) as Array<ManagedUser['accessRole']>).map(
                            (roleKey) => (
                              <option key={roleKey} value={roleKey}>
                                {ACCESS_ROLE_LABELS[roleKey]}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold whitespace-nowrap ${
                            r.identityVerified
                              ? 'bg-emerald-50 text-status-green'
                              : 'bg-amber-50 text-amber-900'
                          }`}
                        >
                          <ShieldCheck className="h-3 w-3 shrink-0" />
                          <span>
                            {r.identityVerified ? 'احراز هویت' : 'در انتظار'} /{' '}
                            {r.baleLinked ? 'بله متصل' : 'بله غیرمتصل'}
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums whitespace-nowrap">
                        {toPersianDigits(cardsCount)}
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            updateManagedUser(r.id, { identityVerified: !r.identityVerified })
                          }
                          className={`min-h-[32px] rounded-lg border px-2.5 text-[10.5px] font-bold transition-colors ${
                            r.identityVerified
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-emerald-300 bg-emerald-50 text-status-green'
                          }`}
                        >
                          {r.identityVerified ? 'لغو احراز' : 'تأیید هویت'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
