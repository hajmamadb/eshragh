'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  Award,
  Camera,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  Edit3,
  ExternalLink,
  Handshake,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { ActivityCardDeleteModal } from '@/components/activity/ActivityCardDeleteModal';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { ActivityCard } from '@/lib/types';

const COVER_FALLBACK_GRADIENTS = [
  'from-[#1B2150] via-[#2B3375] to-[#174E63]',
  'from-[#242760] via-[#3A3F8F] to-[#1E5B70]',
  'from-[#1F2557] via-[#2C4A7A] to-[#21646B]',
];

export default function MyPage() {
  const { user, cards, toggleArchiveCard, deleteCard, closeFieldByUser, resubmitFieldEvidence, reopenField, notify, refreshFromGateway } = useEshragh();
  const [activeTab, setActiveTab] = useState<'grid' | 'details'>('grid');
  const [isFollowing, setIsFollowing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ActivityCard | null>(null);
  const [evidenceDraft, setEvidenceDraft] = useState<Record<string, string>>({});
  const [coverPreset, setCoverPreset] = useState<string>(user?.coverPreset || 'classic-navy');

  const handleCycleCover = async () => {
    const presets = ['classic-navy', 'emerald-night', 'royal-teal'];
    const nextPreset = presets[(presets.indexOf(coverPreset) + 1) % presets.length];
    if (getApiMode() === 'gateway') {
      const res = await eshraghApi.identity.updateProfile({ coverPreset: nextPreset });
      if (!res.ok) {
        notify('error', 'تغییر کاور ذخیره نشد', res.messageFa);
        return;
      }
      setCoverPreset(nextPreset);
      await refreshFromGateway();
      notify('success', 'تصویر کاور پروفایل به‌روزرسانی شد');
      return;
    }
    setCoverPreset(nextPreset);
    notify('success', 'تصویر کاور پروفایل به‌روزرسانی شد');
  };

  const handleRequestCollaboration = async () => {
    if (getApiMode() === 'gateway') {
      const res = await eshraghApi.collaboration.create({
        targetUserId: user?.id,
        targetPhone: user?.phone,
        message: 'درخواست هم‌افزایی و همکاری رسانه‌ای',
      });
      if (!res.ok) {
        notify('error', 'ثبت درخواست هم‌افزایی انجام نشد', res.messageFa);
        return;
      }
      notify('success', 'درخواست هم‌افزایی با موفقیت ثبت شد');
      return;
    }
    notify('success', 'درخواست هم‌افزایی ثبت شد');
  };

  const ownCards = useMemo(() => {
    const mine = cards.filter((c) => c.ownerId === user?.id);
    return [
      ...mine.filter((c) => !c.archivedAt),
      ...mine.filter((c) => Boolean(c.archivedAt)),
    ];
  }, [cards, user?.id]);

  const activeOwnCards = ownCards.filter((c) => !c.archivedAt);
  const totalEnvs = activeOwnCards.reduce((sum, c) => sum + c.environments.length, 0);
  const uniqueSkills = Array.from(new Set(activeOwnCards.flatMap((c) => c.skills)));

  const fullName = user ? `${user.firstName} ${user.lastName}` : 'کنشگر اشراق';
  const initials = user?.avatarInitials || 'م ب';

  return (
    <div className="-mx-4 -mt-4 min-h-[calc(100dvh-140px)] bg-white pb-6">
      {/* HERO COVER BANNER + CONCENTRIC ARCHED WHITE DOME + RINGED AVATAR */}
      <section aria-label="هدر صفحه شخصی" className="relative bg-white">
        <div className="relative h-[136px] w-full overflow-hidden bg-[#1D2356]">
          <div className="relative h-full w-full bg-gradient-to-br from-[#1C2152] via-[#273174] to-[#1A5A6C]">
            <svg
              aria-hidden="true"
              viewBox="0 0 450 136"
              preserveAspectRatio="none"
              className="h-full w-full opacity-20"
            >
              <defs>
                <linearGradient id="eshraghCoverGlow" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#D4AF37" stopOpacity="0.1" />
                </linearGradient>
              </defs>
              <circle cx="85" cy="24" r="80" fill="url(#eshraghCoverGlow)" />
              <circle cx="385" cy="95" r="95" fill="url(#eshraghCoverGlow)" />
              <path
                d="M 40 136 L 40 58 Q 95 16 150 58 L 150 136 M 300 136 L 300 48 Q 355 10 410 48 L 410 136"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="1.2"
                strokeOpacity="0.45"
              />
            </svg>
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/20" />

          {/* Translucent Floating Corner Actions */}
          <div className="absolute inset-x-3 top-2.5 flex items-center justify-between">
            <Link
              href="/profile-completion"
              aria-label="تنظیمات صفحه من"
              title="ویرایش پروفایل"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md hover:bg-black/45 transition-colors"
            >
              <Settings className="h-[16px] w-[16px]" />
            </Link>

            <div className="flex items-center gap-1.5">
              <Link
                href="/direct"
                aria-label="پیام‌های دایرکت"
                title="پیام‌های دایرکت"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md hover:bg-black/45 transition-colors"
              >
                <MessageCircle className="h-[15px] w-[15px]" />
              </Link>
              <button
                type="button"
                onClick={handleCycleCover}
                aria-label="تغییر تصویر کاور"
                title="تغییر کاور"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md hover:bg-black/45 transition-colors"
              >
                <Camera className="h-[15px] w-[15px]" />
              </button>
            </div>
          </div>

          {/* Exact Concentric Circular White Arch Cutout */}
          <svg
            aria-hidden="true"
            viewBox="0 0 450 68"
            className="pointer-events-none absolute bottom-0 left-1/2 h-[68px] w-[450px] max-w-none -translate-x-1/2"
          >
            <path
              d="M 0,68 L 146.51,68 A 22,22 0 0,0 167.83,51.43 A 59,59 0 0,1 282.17,51.43 A 22,22 0 0,0 303.49,68 L 450,68 L 450,70 L 0,70 Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>

        {/* 96px Centered Ringed Avatar */}
        <div className="relative -mt-[50px] flex flex-col items-center px-5">
          <div className="relative h-[96px] w-[96px] rounded-full bg-white p-[3px] ring-[1.5px] ring-[#242760]/85">
            <div className="flex h-full w-full items-center justify-center rounded-full bg-brand-gradient text-2xl font-extrabold text-white">
              {initials}
            </div>
          </div>

          {/* Name + Role · Location */}
          <div className="mt-1.5 flex flex-col items-center text-center">
            <h2 className="text-[17px] font-extrabold leading-tight text-[#242760]">
              {fullName}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[11.5px] font-medium text-[#64697B]">
              <span>{user?.roleLabel || 'کنشگر رسانه‌ای'}</span>
              <span aria-hidden="true" className="text-[#C5C8D4]">·</span>
              <span className="inline-flex items-center gap-0.5 text-[#5A5F72]">
                <MapPin className="h-3 w-3 fill-[#5A5F72] text-white shrink-0" />
                <span>{user?.province || 'تهران'}</span>
              </span>
            </div>
          </div>

          {/* 3-Column Metrics Row */}
          <div className="mt-2.5 grid w-full max-w-[270px] grid-cols-3 gap-1 text-center tabular-nums">
            <div className="flex flex-col items-center">
              <span className="text-[18px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(activeOwnCards.length)}
              </span>
              <span className="text-[10.5px] font-medium text-[#757B8C]">فعالیت‌ها</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-[18px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(isFollowing ? 1 : 0)}
              </span>
              <span className="text-[10.5px] font-medium text-[#757B8C]">دنبال‌کننده</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-[18px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(totalEnvs)}
              </span>
              <span className="text-[10.5px] font-medium text-[#757B8C]">محیط‌ها</span>
            </div>
          </div>
        </div>

        {/* 4-Column Quick Social Actions + Role Skills Card */}
        <section className="mt-3 px-4 space-y-2">
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => setIsFollowing((v) => !v)}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] px-1.5 py-1.5 text-[11px] font-bold transition-colors ${
                isFollowing
                  ? 'bg-[#242760] text-white'
                  : 'bg-[#F4F4F7] text-[#242760] hover:bg-[#EAEBF2]'
              }`}
            >
              {isFollowing ? <UserCheck className="h-4 w-4 shrink-0" /> : <UserPlus className="h-4 w-4 shrink-0" />}
              <span className="truncate leading-none">{isFollowing ? 'دنبال شده' : 'فالو کردن'}</span>
            </button>

            <Link
              href="/direct"
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] bg-[#F4F4F7] px-1.5 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span className="truncate leading-none">دایرکت</span>
            </Link>

            <button
              type="button"
              onClick={handleRequestCollaboration}
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] bg-[#F4F4F7] px-1.5 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <Handshake className="h-4 w-4 shrink-0 text-brand-gold" />
              <span className="truncate leading-none">هم‌افزایی</span>
            </button>

            <Link
              href="/security-setup"
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] bg-[#F4F4F7] px-1.5 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span className="truncate leading-none">امنیت و تنظیمات</span>
            </Link>
          </div>

          {/* Role-Skills Box */}
          <div className="space-y-1.5 rounded-[11px] bg-[#F4F4F7] p-2.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#111322]">
              <Award className="h-4 w-4 text-brand-gold" />
              <span>نقش-مهارت‌های من</span>
            </div>
            {uniqueSkills.length === 0 ? (
              <p className="text-xs font-normal text-[#6C7182]">
                نقش-مهارت‌های شما پس از ثبت اولین فعالیت هوشمند به‌صورت خودکار اینجا نمایش داده می‌شود.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {uniqueSkills.map((sk) => (
                  <span
                    key={sk}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DCE0EC] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#242760]"
                  >
                    <Sparkles className="h-3 w-3 text-brand-tertiary" />
                    {sk}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Horizontal 2-Tab Underline Switcher */}
        <div className="mt-3.5 border-b border-[#E6E7EE] px-5">
          <div className="grid grid-cols-2">
            <button
              type="button"
              onClick={() => setActiveTab('grid')}
              className={`relative inline-flex items-center justify-center gap-1.5 pb-2.5 text-center text-[13px] transition-colors ${
                activeTab === 'grid'
                  ? 'font-extrabold text-[#242760]'
                  : 'font-semibold text-[#8E93A4] hover:text-[#242760]/75'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>فعالیت‌ها</span>
              {activeTab === 'grid' && (
                <span className="absolute bottom-0 left-1/2 h-[2.5px] w-20 -translate-x-1/2 rounded-full bg-[#242760]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`relative inline-flex items-center justify-center gap-1.5 pb-2.5 text-center text-[13px] transition-colors ${
                activeTab === 'details'
                  ? 'font-extrabold text-[#242760]'
                  : 'font-semibold text-[#8E93A4] hover:text-[#242760]/75'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>نمای کامل و آمار</span>
              {activeTab === 'details' && (
                <span className="absolute bottom-0 left-1/2 h-[2.5px] w-24 -translate-x-1/2 rounded-full bg-[#242760]" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* ACTIVITIES GALLERY (3-Column Visual Grid OR Detailed Cards) */}
      <section aria-label="فعالیت‌های صفحه من" className="px-4 pt-4 space-y-3.5">
        {ownCards.length === 0 ? (
          <div className="rounded-[14px] bg-[#F4F4F7] p-6 text-center space-y-2.5">
            <Sparkles className="mx-auto h-7 w-7 text-[#242760]" />
            <div className="text-sm font-bold text-[#242760]">
              هنوز کارت فعالیتی در صفحه شما منتشر نشده است
            </div>
            <Link
              href="/activity"
              className="mt-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#242760] px-4 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>ثبت اولین فعالیت</span>
            </Link>
          </div>
        ) : activeTab === 'grid' ? (
          <div className="grid grid-cols-3 gap-2">
            {ownCards.map((card, idx) => {
              const grad = COVER_FALLBACK_GRADIENTS[idx % COVER_FALLBACK_GRADIENTS.length];
              const isArchived = Boolean(card.archivedAt);
              return (
                <div
                  key={card.id}
                  className={`group relative aspect-[3/3.6] w-full overflow-hidden rounded-[12px] bg-[#F4F4F7] text-start shadow-xs ring-1 transition-transform active:scale-[0.98] ${
                    isArchived ? 'opacity-80 grayscale-[45%] ring-amber-400/70' : 'ring-black/5'
                  }`}
                >
                  {/* Quick Archive & Delete Controls */}
                  <div className="absolute top-1.5 end-1.5 z-20 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleArchiveCard(card.id)}
                      aria-label={isArchived ? `خروج از آرشیو ${card.title}` : `آرشیو کردن ${card.title}`}
                      title={isArchived ? 'خروج از آرشیو' : 'آرشیو کردن کارت'}
                      className={`flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-xs shadow-xs transition-colors ${
                        isArchived
                          ? 'bg-amber-500 text-white hover:bg-amber-600'
                          : 'bg-black/45 text-white hover:bg-amber-600'
                      }`}
                    >
                      {isArchived ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(card)}
                      aria-label={`حذف کارت ${card.title}`}
                      title="حذف کارت"
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs shadow-xs hover:bg-rose-600 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  <div
                    className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${grad} p-2.5 pt-8 text-white`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 backdrop-blur-xs">
                        <Sparkles className="h-3.5 w-3.5 text-white" />
                      </span>
                      <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold tabular-nums whitespace-nowrap">
                        {toPersianDigits(card.environments.length)} محیط
                      </span>
                    </div>
                    <div>
                      {isArchived && (
                        <span className="mb-1 inline-flex items-center gap-0.5 rounded-full bg-amber-500/95 px-1.5 py-0.5 text-[8.5px] font-extrabold text-white shadow-xs">
                          <Archive className="h-2.5 w-2.5 shrink-0" />
                          <span>آرشیو شده</span>
                        </span>
                      )}
                      <div className="line-clamp-2 text-[11px] font-extrabold leading-4">
                        {card.title}
                      </div>
                      <div className="mt-1 line-clamp-1 text-[9px] text-white/80">
                        {card.roleHint}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Dashed + فعالیت جدید tile */}
            <Link
              href="/activity"
              className="flex aspect-[3/3.6] w-full flex-col items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-[#242760]/30 bg-[#F4F4F7] p-2 text-center text-[#242760] hover:bg-[#ECEEF6] transition-colors"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#242760] text-white shadow-xs">
                <Plus className="h-5 w-5" />
              </span>
              <span className="text-[10px] font-bold">فعالیت جدید</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {ownCards.map((card) => {
              const isArchived = Boolean(card.archivedAt);
              const verifiedCount = card.fields.filter((f) => f.status === 'verified_by_human').length;
              return (
                <article
                  key={card.id}
                  className={`rounded-[14px] border bg-white p-3.5 space-y-3 transition-colors ${
                    isArchived ? 'border-amber-300/80 bg-amber-50/25 opacity-90' : 'border-[#E6E7EE]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-medium text-[#757B8C] tabular-nums">
                      <span>
                        {toPersianDigits(card.skills.length)} مهارت ·{' '}
                        {toPersianDigits(card.environments.length)} محیط
                      </span>
                      {isArchived ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                          <Archive className="h-3 w-3" />
                          آرشیو شده (مخفی از دیگران)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          {toPersianDigits(verifiedCount)} از {toPersianDigits(card.fields.length)} احراز‌شده
                        </span>
                      )}
                    </div>
                    <h4 className="text-[14px] font-bold text-[#242760] leading-6">{card.title}</h4>
                  </div>

                  <p className="text-xs font-normal text-[#2D3142] leading-6 line-clamp-3">
                    {card.summary}
                  </p>

                  <div className="space-y-1.5">
                    {card.fields.map((f) => {
                      const draftKey = `${card.id}:${f.fieldKey}`;
                      const statusLabel =
                        f.status === 'verified_by_human'
                          ? 'احراز‌شده توسط کارشناس'
                          : f.status === 'closed_by_user'
                            ? 'مختومه به درخواست کاربر'
                            : f.status === 'rejected_by_human'
                              ? 'ردشده'
                              : f.status === 'needs_document'
                                ? 'نیازمند مدرک'
                                : f.status === 'needs_revision'
                                  ? 'نیازمند اصلاح'
                                  : 'در انتظار بررسی انسانی';
                      const canActOnField =
                        f.status !== 'verified_by_human' && f.status !== 'closed_by_user';
                      return (
                        <div
                          key={f.fieldKey}
                          className="rounded-[9px] bg-[#F4F4F7] p-2.5 text-[11px] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-bold text-[#242760]">
                              {f.label}: {f.value}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold text-[#5A5F72]">
                              {f.status === 'verified_by_human' ? (
                                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Clock3 className="h-3 w-3 text-amber-600" />
                              )}
                              {statusLabel}
                            </span>
                          </div>
                          {f.reviewerNote && (
                            <p className="text-[10px] text-[#5A5F72]">{f.reviewerNote}</p>
                          )}
                          {canActOnField && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <input
                                type="text"
                                value={evidenceDraft[draftKey] || ''}
                                onChange={(e) =>
                                  setEvidenceDraft((prev) => ({
                                    ...prev,
                                    [draftKey]: e.target.value,
                                  }))
                                }
                                placeholder="لینک/توضیح مدرک یا اصلاح..."
                                className="h-8 min-w-[140px] flex-1 rounded-lg border border-[#DCE0EC] bg-white px-2 text-[10px]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  resubmitFieldEvidence(
                                    card.id,
                                    f.fieldKey,
                                    evidenceDraft[draftKey] || ''
                                  );
                                  setEvidenceDraft((prev) => ({ ...prev, [draftKey]: '' }));
                                }}
                                className="h-8 rounded-lg bg-[#242760] px-2.5 text-[10px] font-bold text-white"
                              >
                                اصلاح / ارسال مدرک
                              </button>
                              <button
                                type="button"
                                onClick={() => closeFieldByUser(card.id, f.fieldKey)}
                                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[10px] font-bold text-slate-700"
                              >
                                تمایلی به تکمیل این احراز ندارم
                              </button>
                              <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-brand-primary/30 bg-white px-2 text-[10px] font-bold text-brand-primary">
                                بارگذاری فایل
                                <input
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const fd = new FormData();
                                    fd.append('file', file);
                                    fd.append('cardId', card.id);
                                    fd.append('caseId', card.dossierCaseId);
                                    fd.append('fieldKey', f.fieldKey);
                                    const upRes = await eshraghApi.roleDocuments.upload(fd);
                                    if (!upRes.ok) {
                                      notify('error', 'بارگذاری مدرک ناموفق بود', upRes.messageFa);
                                      return;
                                    }
                                    await eshraghApi.dossierAdmin.attachDocument(card.dossierCaseId, f.fieldKey, {
                                      documentId: upRes.data.id,
                                      note: `مدرک بارگذاری‌شده: ${upRes.data.fileName}`,
                                    });
                                    notify('success', 'مدرک با موفقیت ثبت و به صف کارشناس ارسال شد');
                                    await refreshFromGateway();
                                  }}
                                />
                              </label>
                            </div>
                          )}
                          {f.status === 'closed_by_user' && (
                            <button
                              type="button"
                              onClick={() => reopenField(card.id, f.fieldKey)}
                              className="h-7 rounded-lg border border-brand-primary/30 bg-white px-2.5 text-[10px] font-bold text-brand-primary"
                            >
                              بازگشایی مجدد احراز
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {card.environments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {card.environments.map((env) => (
                        <a
                          key={env.id}
                          href={env.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#242760] hover:underline"
                        >
                          <span>{env.platformLabel}</span>
                          <bdi dir="ltr" className="text-[#757B8C]">{env.handle}</bdi>
                          <ExternalLink className="h-3 w-3 text-[#757B8C]" />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEEF4] pt-2.5 text-xs">
                    <Link
                      href="/admin/verification"
                      className="inline-flex items-center gap-1 font-bold text-[#242760] hover:underline"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>پیگیری در میز احراز</span>
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleArchiveCard(card.id)}
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border px-2.5 text-[11px] font-bold transition-colors ${
                          isArchived
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : 'border-[#DCE0EC] bg-[#F8F9FC] text-[#242760]'
                        }`}
                      >
                        {isArchived ? (
                          <>
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            <span>خروج از آرشیو</span>
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5" />
                            <span>آرشیو</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(card)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border border-rose-200 bg-rose-50/70 px-2.5 text-[11px] font-bold text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ActivityCardDeleteModal
        card={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={deleteCard}
        onArchiveInstead={toggleArchiveCard}
      />
    </div>
  );
}
