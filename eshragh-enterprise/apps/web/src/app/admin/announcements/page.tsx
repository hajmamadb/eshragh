'use client';

import React, { useState } from 'react';
import { Check, Edit3, Megaphone, Send, Trash2, X } from 'lucide-react';
import { formatRelativeFa } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function AdminAnnouncementsPage() {
  const { notifications, publishAnnouncement, updateAnnouncement, deleteAnnouncement } = useEshragh();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sendViaBale, setSendViaBale] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');

  const announcements = notifications.filter((n) => n.category === 'announcements');

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    publishAnnouncement(title.trim(), body.trim(), sendViaBale);
    setTitle('');
    setBody('');
  };

  const startEdit = (id: string, curTitle: string, curBody: string) => {
    setEditingId(id);
    setEditTitle(curTitle);
    setEditBody(curBody);
  };

  const saveEdit = (id: string) => {
    if (!editTitle.trim() || !editBody.trim()) return;
    updateAnnouncement(id, { title: editTitle.trim(), body: editBody.trim() });
    setEditingId(null);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[420px_1fr]">
      <form
        onSubmit={handlePublish}
        className="rounded-2xl border border-ui-border bg-white p-5 space-y-3 h-fit"
      >
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-brand-tertiary" />
          <h2 className="text-sm font-bold text-brand-primary">انتشار اطلاعیه جدید</h2>
        </div>

        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="عنوان اطلاعیه"
          className="h-11 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
        />

        <textarea
          required
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="متن کامل اطلاعیه..."
          className="w-full rounded-xl border border-ui-border-strong p-3 text-xs leading-6"
        />

        <label className="flex items-center gap-2 rounded-xl bg-ui-subtle p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={sendViaBale}
            onChange={(e) => setSendViaBale(e.target.checked)}
            className="h-4 w-4 accent-[#080A4F]"
          />
          <span>
            ارسال هم‌زمان در ربات بله با <strong>دکمه شیشه‌ای امن</strong> (بدون لینک قابل فوروارد)
          </span>
        </label>

        <button
          type="submit"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand-gradient text-xs font-bold text-white"
        >
          <Send className="h-4 w-4" />
          <span>انتشار فوری در مرکز اطلاعیه‌ها</span>
        </button>
      </form>

      <div className="space-y-3">
        <h3 className="text-sm font-bold text-brand-primary">اطلاعیه‌های منتشرشده</h3>
        {announcements.length === 0 ? (
          <div className="rounded-2xl border border-ui-border bg-white p-8 text-center text-xs text-status-gray">
            هنوز اطلاعیه‌ای منتشر نشده است.
          </div>
        ) : (
          announcements.map((a) => {
            const isEditing = editingId === a.id;
            return (
              <article key={a.id} className="rounded-2xl border border-ui-border bg-white p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-status-gray">
                  <span className="font-bold text-brand-tertiary">{a.sourceLabel}</span>
                  <span>{formatRelativeFa(a.createdAt)}</span>
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold"
                    />
                    <textarea
                      rows={3}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full rounded-xl border border-ui-border-strong p-3 text-xs leading-6"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-ui-border px-3 text-[11px] font-bold text-status-gray"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>انصراف</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(a.id)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-status-green px-3 text-[11px] font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>ذخیره</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h4 className="text-sm font-bold text-brand-primary">{a.title}</h4>
                    <p className="text-xs leading-6 text-brand-text">{a.body}</p>
                    <div className="flex justify-end gap-1.5 border-t border-ui-border pt-2">
                      <button
                        type="button"
                        onClick={() => startEdit(a.id, a.title, a.body)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-ui-border-strong bg-white px-2.5 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>ویرایش</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAnnouncement(a.id)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
