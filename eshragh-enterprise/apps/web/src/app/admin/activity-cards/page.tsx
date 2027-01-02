'use client';

import React, { useState } from 'react';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { ActivityCardDeleteModal } from '@/components/activity/ActivityCardDeleteModal';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { ActivityCard } from '@/lib/types';

export default function AdminActivityCardsPage() {
  const { cards, toggleArchiveCard, deleteCard } = useEshragh();
  const [target, setTarget] = useState<ActivityCard | null>(null);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-ui-border bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-start text-xs">
            <thead className="bg-ui-subtle text-status-gray">
              <tr>
                <th className="px-4 py-3 text-start font-bold">عنوان کارت</th>
                <th className="px-4 py-3 text-start font-bold">مالک</th>
                <th className="px-4 py-3 text-start font-bold">نقش</th>
                <th className="px-4 py-3 text-start font-bold">وضعیت نمایش</th>
                <th className="px-4 py-3 text-start font-bold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {cards.map((c) => {
                const isArchived = Boolean(c.archivedAt);
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-bold text-brand-primary">{c.title}</td>
                    <td className="px-4 py-3">{c.ownerFullName}</td>
                    <td className="px-4 py-3">{c.roleHint}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          isArchived
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-50 text-status-green'
                        }`}
                      >
                        {isArchived ? 'آرشیو شده (مخفی از اکسپلور)' : 'فعال در اکسپلور'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleArchiveCard(c.id)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-ui-border px-2.5 text-[10.5px] font-bold text-brand-primary"
                        >
                          {isArchived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                          <span>{isArchived ? 'خروج از آرشیو' : 'آرشیو'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTarget(c)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[10.5px] font-bold text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ActivityCardDeleteModal
        card={target}
        onClose={() => setTarget(null)}
        onConfirmDelete={deleteCard}
        onArchiveInstead={toggleArchiveCard}
      />
    </div>
  );
}
