'use client';

import React, { useEffect, useState } from 'react';
import { Archive, MessageCircle, Plus, Send } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { formatRelativeFa } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function DirectMessagesPage() {
  const { threads, sendDirectMessage, refreshFromGateway, notify } = useEshragh();
  const [selectedId, setSelectedId] = useState(threads[0]?.id || '');
  const [draft, setDraft] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [liveMessages, setLiveMessages] = useState<Array<{ id: string; sender: 'me' | 'peer'; text: string; sentAt: string }> | null>(null);

  const active = threads.find((t) => t.id === selectedId) || threads[0];

  useEffect(() => {
    if (getApiMode() !== 'gateway' || !active?.id) {
      setLiveMessages(null);
      return;
    }
    let cancelled = false;
    void eshraghApi.direct.listMessages(active.id).then((res) => {
      if (cancelled || !res.ok) return;
      setLiveMessages(
        res.data.items.map((m) => ({
          id: m.id,
          sender: m.recipientPhone === active.peerUsername ? 'me' : 'peer',
          text: m.bodyText,
          sentAt: m.sentAtUtc,
        }))
      );
      void eshraghApi.direct.markRead(active.id);
    });
    return () => {
      cancelled = true;
    };
  }, [active?.id, active?.peerUsername]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !draft.trim()) return;
    sendDirectMessage(active.id, draft.trim());
    setDraft('');
  };

  const handleNewThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhone.trim()) return;
    if (getApiMode() !== 'gateway') {
      notify('info', 'ایجاد گفت‌وگوی جدید فقط در حالت Gateway فعال است');
      return;
    }
    const res = await eshraghApi.direct.createThread(newPhone.trim());
    if (!res.ok) {
      notify('error', 'ایجاد گفت‌وگو انجام نشد', res.messageFa);
      return;
    }
    setNewPhone('');
    setSelectedId(res.data.id);
    await refreshFromGateway();
  };

  const handleArchive = async () => {
    if (!active || getApiMode() !== 'gateway') return;
    const res = await eshraghApi.direct.archive(active.id);
    if (!res.ok) notify('error', 'آرشیو گفت‌وگو انجام نشد', res.messageFa);
    else {
      notify('info', 'گفت‌وگو آرشیو شد');
      await refreshFromGateway();
    }
  };

  const renderedMessages = liveMessages ?? active?.messages ?? [];

  return (
    <div className="space-y-4">
      <form onSubmit={handleNewThread} className="flex gap-2">
        <input
          value={newPhone}
          onChange={(e) => setNewPhone(e.target.value)}
          placeholder="شماره همراه برای گفت‌وگوی جدید (09...)"
          dir="ltr"
          className="h-9 flex-1 rounded-xl border border-ui-border-strong bg-white px-3 text-xs"
        />
        <button type="submit" className="inline-flex h-9 items-center gap-1 rounded-xl bg-brand-primary px-3 text-xs font-bold text-white">
          <Plus className="h-3.5 w-3.5" />
          جدید
        </button>
      </form>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {threads.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSelectedId(t.id)}
            className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold ${
              active?.id === t.id
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-ui-border bg-white text-brand-primary'
            }`}
          >
            {t.peerName}
          </button>
        ))}
      </div>

      {active && (
        <section className="rounded-2xl border border-ui-border bg-white overflow-hidden">
          <div className="border-b border-ui-border bg-ui-subtle px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4.5 w-4.5 text-brand-primary" />
              <div>
                <div className="text-xs font-bold text-brand-primary">{active.peerName}</div>
                <div className="text-[10px] text-status-gray">{active.peerRole}</div>
              </div>
            </div>
            <button type="button" onClick={handleArchive} aria-label="آرشیو گفت‌وگو" className="rounded-lg p-1.5 text-status-gray hover:bg-white">
              <Archive className="h-4 w-4" />
            </button>
          </div>

          <div className="min-h-[260px] space-y-2.5 p-4">
            {renderedMessages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-6 ${
                  m.sender === 'me'
                    ? 'ms-auto bg-brand-primary text-white'
                    : 'me-auto bg-ui-subtle text-brand-text'
                }`}
              >
                <div>{m.text}</div>
                <div className={`mt-1 text-[9.5px] ${m.sender === 'me' ? 'text-white/70' : 'text-status-gray'}`}>
                  {formatRelativeFa(m.sentAt)}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSend} className="flex gap-2 border-t border-ui-border p-3">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="پیام خود را بنویسید..."
              className="h-10 flex-1 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <button
              type="submit"
              aria-label="ارسال پیام"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gradient text-white"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
