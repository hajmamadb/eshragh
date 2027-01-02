'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Image as ImageIcon, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { eshraghApi } from '@/lib/api/client';
import { useEshragh } from '@/lib/store/eshragh-store';

interface GroupDetailsData {
  group: {
    id: string;
    slug: string;
    name: string;
    description: string;
    category: string;
    province: string;
    coverPreset: string;
    ownerUserId: string;
    ownerPhone: string;
  };
  members: Array<{
    id: string;
    userId: string;
    userPhone: string;
    fullName: string;
    memberRole: string;
    joinedAtUtc: string;
  }>;
  media: Array<{
    id: string;
    title: string;
    mediaType: string;
    url: string;
    uploadedBy: string;
    createdAtUtc: string;
  }>;
  activities: Array<{
    id: string;
    title: string;
    summary: string;
    primaryRole: string;
    ownerPhone: string;
    createdAtUtc: string;
  }>;
}

export function GroupProfileClient({ groupName }: { groupName: string }) {
  const { user, notify } = useEshragh();
  const [data, setData] = useState<GroupDetailsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaUrl, setNewMediaUrl] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await eshraghApi.groups.get(groupName);
    if (!res.ok) {
      setError(res.messageFa);
      setLoading(false);
      return;
    }
    setData(res.data);
    setLoading(false);
  }, [groupName]);

  useEffect(() => {
    void load();
  }, [load]);

  const isManager = Boolean(
    data &&
      user &&
      (user.accessRole === 'admin' ||
        user.accessRole === 'developer' ||
        data.group.ownerUserId === user.id ||
        data.group.ownerPhone === user.phone ||
        data.members.some((m) => (m.userId === user.id || m.userPhone === user.phone) && m.memberRole === 'manager'))
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !newMemberId.trim()) return;
    const res = await eshraghApi.groups.addMember(data.group.id, {
      userId: newMemberId.trim(),
      fullName: newMemberName.trim() || newMemberId.trim(),
      memberRole: 'member',
    });
    if (!res.ok) {
      notify('error', 'افزودن عضو انجام نشد', res.messageFa);
      return;
    }
    setNewMemberId('');
    setNewMemberName('');
    notify('success', 'عضو جدید به گروه اضافه شد');
    await load();
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!data) return;
    const res = await eshraghApi.groups.removeMember(data.group.id, memberUserId);
    if (!res.ok) {
      notify('error', 'حذف عضو انجام نشد', res.messageFa);
      return;
    }
    notify('info', 'عضو از گروه حذف شد');
    await load();
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !newMediaUrl.trim()) return;
    const res = await eshraghApi.groups.addMedia(data.group.id, {
      title: newMediaTitle.trim() || 'رسانه گروه',
      mediaType: 'image',
      url: newMediaUrl.trim(),
    });
    if (!res.ok) {
      notify('error', 'ثبت رسانه انجام نشد', res.messageFa);
      return;
    }
    setNewMediaTitle('');
    setNewMediaUrl('');
    notify('success', 'رسانه جدید ثبت شد');
    await load();
  };

  if (loading) {
    return <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">در حال بارگذاری پروفایل گروه...</div>;
  }
  if (error || !data) {
    return <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">{error || 'گروه یافت نشد.'}</div>;
  }

  return (
    <div className="space-y-4 pb-6">
      <section className="overflow-hidden rounded-2xl border border-ui-border bg-white">
        <div className="h-24 bg-gradient-to-br from-[#1C2152] via-[#273174] to-[#1A5A6C]" />
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-bold text-brand-primary">{data.group.name}</h1>
            <span className="rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
              {data.members.length} عضو
            </span>
          </div>
          {data.group.description && <p className="mt-1.5 text-xs text-status-gray">{data.group.description}</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <Users className="h-4 w-4" />
          <span>اعضای گروه</span>
        </div>
        <div className="space-y-2">
          {data.members.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-xl border border-ui-border px-3 py-2 text-xs">
              <div>
                <div className="font-bold text-brand-primary">{m.fullName}</div>
                <div className="text-[11px] text-status-gray">نقش: {m.memberRole === 'manager' ? 'مدیر گروه' : 'عضو'}</div>
              </div>
              {isManager && m.memberRole !== 'manager' && (
                <button type="button" onClick={() => handleRemoveMember(m.userId)} className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50" aria-label="حذف عضو">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        {isManager && (
          <form onSubmit={handleAddMember} className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-[1fr_1fr_auto]">
            <input value={newMemberId} onChange={(e) => setNewMemberId(e.target.value)} placeholder="شناسه کاربر" className="h-9 rounded-lg border border-ui-border-strong px-2.5 text-xs" />
            <input value={newMemberName} onChange={(e) => setNewMemberName(e.target.value)} placeholder="نام نمایشی" className="h-9 rounded-lg border border-ui-border-strong px-2.5 text-xs" />
            <button type="submit" className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg bg-brand-primary px-3 text-[11px] font-bold text-white">
              <UserPlus className="h-3.5 w-3.5" />
              افزودن
            </button>
          </form>
        )}
      </section>

      <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <ImageIcon className="h-4 w-4" />
          <span>رسانه‌های گروه</span>
        </div>
        {data.media.length === 0 ? (
          <p className="text-xs text-status-gray">رسانه‌ای ثبت نشده است.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {data.media.map((md) => (
              <a key={md.id} href={md.url} target="_blank" rel="noreferrer" className="rounded-xl border border-ui-border p-3 text-xs hover:bg-ui-subtle">
                <div className="truncate font-bold text-brand-primary">{md.title}</div>
                <div className="truncate text-[10px] text-status-gray">{md.url}</div>
              </a>
            ))}
          </div>
        )}
        {isManager && (
          <form onSubmit={handleAddMedia} className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-[1fr_1fr_auto]">
            <input value={newMediaTitle} onChange={(e) => setNewMediaTitle(e.target.value)} placeholder="عنوان رسانه" className="h-9 rounded-lg border border-ui-border-strong px-2.5 text-xs" />
            <input value={newMediaUrl} onChange={(e) => setNewMediaUrl(e.target.value)} placeholder="https://..." dir="ltr" className="h-9 rounded-lg border border-ui-border-strong px-2.5 text-xs" />
            <button type="submit" className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg bg-brand-primary px-3 text-[11px] font-bold text-white">
              <Plus className="h-3.5 w-3.5" />
              ثبت
            </button>
          </form>
        )}
      </section>

      <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-2.5">
        <h2 className="text-sm font-bold text-brand-primary">فعالیت‌های گروه</h2>
        {data.activities.length === 0 ? (
          <p className="text-xs text-status-gray">هنوز فعالیتی از اعضای این گروه ثبت نشده است.</p>
        ) : (
          data.activities.map((a) => (
            <div key={a.id} className="rounded-xl border border-ui-border p-3 text-xs">
              <div className="font-bold text-brand-primary">{a.title}</div>
              <div className="mt-0.5 text-[11px] text-status-gray">{a.summary}</div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
