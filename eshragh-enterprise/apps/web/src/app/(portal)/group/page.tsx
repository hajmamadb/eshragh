'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Users } from 'lucide-react';
import { eshraghApi } from '@/lib/api/client';
import { useEshragh } from '@/lib/store/eshragh-store';

interface GroupListItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  province: string;
  membersCount: number;
}

export default function GroupsDirectoryPage() {
  const { notify } = useEshragh();
  const [items, setItems] = useState<GroupListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await eshraghApi.groups.list();
    if (res.ok) setItems(res.data.items);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    const res = await eshraghApi.groups.create({ name: name.trim(), description: description.trim() });
    setCreating(false);
    if (!res.ok) {
      notify('error', 'ایجاد گروه انجام نشد', res.messageFa);
      return;
    }
    setName('');
    setDescription('');
    notify('success', 'گروه جدید ایجاد شد');
    await load();
  };

  return (
    <div className="space-y-4 pb-6">
      <header className="rounded-2xl border border-ui-border bg-white p-4">
        <div className="flex items-center gap-2 text-brand-primary">
          <Users className="h-5 w-5" />
          <h1 className="text-base font-bold">گروه‌ها و تشکل‌های اشراق</h1>
        </div>
      </header>

      <form onSubmit={handleCreate} className="rounded-2xl border border-ui-border bg-white p-4 space-y-2.5">
        <div className="text-xs font-bold text-brand-primary">ایجاد گروه جدید</div>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="نام گروه یا تشکل"
          className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="توضیح کوتاه"
          className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
        />
        <button type="submit" disabled={creating} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white">
          <Plus className="h-4 w-4" />
          ایجاد گروه
        </button>
      </form>

      {loading ? (
        <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">در حال دریافت گروه‌ها...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">هنوز گروهی ثبت نشده است.</div>
      ) : (
        <div className="space-y-2.5">
          {items.map((g) => (
            <Link
              key={g.id}
              href={`/group/${encodeURIComponent(g.slug || g.name)}`}
              className="block rounded-2xl border border-ui-border bg-white p-4 hover:border-brand-primary/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-brand-primary">{g.name}</span>
                <span className="rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
                  {g.membersCount} عضو
                </span>
              </div>
              {g.description && <p className="mt-1 text-xs text-status-gray">{g.description}</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
