import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ExternalLink,
  Handshake,
  Link2,
  MapPin,
  MessageCircle,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { EntityAvatar, OfficialOrgIcon } from '../../components/ui/EntityAvatar';
import { D4StatusChip } from '../../components/ui/StatusBadge';
import { GroupProfile, resolveGroupProfile } from '../../data/groups-catalog';
import { toPersianDigits } from '../../lib/normalization';
import {
  fetchGroupProfileFromDb,
  getReferenceCatalogList,
  saveGroupMediaToDb,
} from '../../services/catalog.service';
import { renderPlatformIcon } from '../activity-registration/LinkActivityIntroSection';

interface GroupProfilePageProps {
  groupName: string;
  backLabel: string;
  isMember: boolean;
  onToggleMembership: (groupName: string) => void;
  onBack: () => void;
  onOpenMemberProfile?: (username: string) => void;
  onOpenDirectWithCoordinator?: (peer: {
    username: string;
    fullName: string;
    initials: string;
    subtitle?: string;
    groupName?: string;
    isVerified?: boolean;
  }) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface StoredGroupMedia {
  headerDataUrl: string | null;
  avatarDataUrl: string | null;
}

type GroupTabId = 'posts' | 'members' | 'about';

const GROUP_SYNERGY_TOPICS = [
  'مشارکت در پویش‌های رسانه‌ای تشکل',
  'تولید محتوای مشترک (ویدئو، گرافیک، متن)',
  'تبادل مخاطب و هم‌رسانی کانال‌ها',
  'برگزاری کارگاه یا نشست تخصصی مشترک',
];

function compressImageFile(
  file: File,
  targetWidth: number,
  targetHeight: number,
  cropSquare = false
): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : null;
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        if (cropSquare) {
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetWidth, targetHeight);
        } else {
          // Cover crop to 3:1 banner ratio (Twitter header proportions)
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }
          const targetRatio = targetWidth / targetHeight;
          const imgRatio = img.width / img.height;
          let sx = 0;
          let sy = 0;
          let sw = img.width;
          let sh = img.height;
          if (imgRatio > targetRatio) {
            sw = img.height * targetRatio;
            sx = (img.width - sw) / 2;
          } else {
            sh = img.width / targetRatio;
            sy = (img.height - sh) / 2;
          }
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
        }
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export const GroupProfilePage: React.FC<GroupProfilePageProps> = ({
  groupName,
  backLabel,
  isMember,
  onToggleMembership,
  onBack,
  onOpenMemberProfile,
  onOpenDirectWithCoordinator,
  onNotify,
}) => {
  const initialGroup = useMemo(() => resolveGroupProfile(groupName), [groupName]);
  const [group, setGroup] = useState<GroupProfile>(initialGroup);
  const [media, setMedia] = useState<StoredGroupMedia>({
    headerDataUrl: initialGroup.headerDataUrl || null,
    avatarDataUrl: initialGroup.avatarDataUrl || null,
  });
  const [activeTab, setActiveTab] = useState<GroupTabId>('posts');
  const [showSynergySheet, setShowSynergySheet] = useState(false);
  const synergyTopics = getReferenceCatalogList<string>(
    'group_synergy_topics',
    GROUP_SYNERGY_TOPICS
  );
  const [selectedTopic, setSelectedTopic] = useState(synergyTopics[0] || GROUP_SYNERGY_TOPICS[0]);
  const [synergyNote, setSynergyNote] = useState('');

  const headerInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const fallback = resolveGroupProfile(groupName);
    setGroup(fallback);
    setMedia({
      headerDataUrl: fallback.headerDataUrl || null,
      avatarDataUrl: fallback.avatarDataUrl || null,
    });
    setActiveTab('posts');

    void fetchGroupProfileFromDb(groupName).then((remote) => {
      if (!active || !remote) return;
      setGroup(remote);
      setMedia({
        headerDataUrl: remote.headerDataUrl || null,
        avatarDataUrl: remote.avatarDataUrl || null,
      });
    });

    return () => {
      active = false;
    };
  }, [groupName, isMember]);

  const updateMedia = (patch: Partial<StoredGroupMedia>) => {
    setMedia((prev) => {
      const next = { ...prev, ...patch };
      void saveGroupMediaToDb(group.id, next);
      return next;
    });
  };

  const handleHeaderUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'فقط فایل تصویری مجاز است');
      return;
    }
    const compressed = await compressImageFile(file, 960, 320, false);
    if (!compressed) {
      onNotify('error', 'خطا در پردازش تصویر هدر');
      return;
    }
    updateMedia({ headerDataUrl: compressed });
    onNotify('success', 'تصویر هدر گروه به‌روزرسانی شد');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'فقط فایل تصویری مجاز است');
      return;
    }
    const compressed = await compressImageFile(file, 240, 240, true);
    if (!compressed) {
      onNotify('error', 'خطا در پردازش تصویر نمایه');
      return;
    }
    updateMedia({ avatarDataUrl: compressed });
    onNotify('success', 'تصویر نمایه گروه به‌روزرسانی شد');
  };

  const displayedMembersCount = Math.max(group.membersCount, isMember ? 1 : 0);
  const primaryChannel = group.officialChannels[0] || null;

  const handleSubmitSynergy = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSynergySheet(false);
    setSynergyNote('');
    onNotify(
      'success',
      `پیشنهاد هم‌افزایی برای «${group.name}» ثبت شد`,
      `محور پیشنهادی: ${selectedTopic}`
    );
  };

  return (
    <div className="motion-enter space-y-3">
      {/* Hidden File Inputs for Header Banner & Group Avatar */}
      <input
        ref={headerInputRef}
        type="file"
        accept="image/*"
        onChange={handleHeaderUpload}
        className="sr-only"
        aria-label="آپلود تصویر هدر گروه"
      />
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        className="sr-only"
        aria-label="آپلود تصویر نمایه گروه"
      />

      {/* =====================================================================
          TWITTER-THEME PROFILE CARD (Banner + Overlapping Circular Avatar + Bio + Tabs)
         ===================================================================== */}
      <section
        aria-label="مشخصات گروه یا تشکل"
        className="overflow-hidden rounded-[18px] border border-ui-border bg-brand-surface shadow-xs"
      >
        {/* 1) Full-Width 3:1 Header / Cover Banner */}
        <div className="relative h-36 w-full overflow-hidden bg-gradient-to-l from-[#1a237e] via-[#1e4b8f] to-[#00897b]">
          {/* Floating Back Button inside Banner (Mobile Twitter Style) */}
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            title={backLabel}
            className="absolute top-2.5 start-2.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs hover:bg-black/65 transition-colors"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          {media.headerDataUrl ? (
            <img
              src={media.headerDataUrl}
              alt={`تصویر هدر ${group.name}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="relative flex h-full w-full items-center justify-center">
              {/* Subtle geometric pattern */}
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-15"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 20% 30%, #ffffff 1.5px, transparent 1.5px), radial-gradient(circle at 80% 70%, #ffffff 1.5px, transparent 1.5px)',
                  backgroundSize: '28px 28px',
                }}
              />
              <button
                type="button"
                onClick={() => headerInputRef.current?.click()}
                className="relative z-10 inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-black/25 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-xs hover:bg-black/40 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>افزودن تصویر هدر تشکل</span>
              </button>
            </div>
          )}

          {/* Header Controls Overlay */}
          {media.headerDataUrl && (
            <div className="absolute top-2.5 end-2.5 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => headerInputRef.current?.click()}
                title="تغییر تصویر هدر"
                aria-label="تغییر تصویر هدر"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs hover:bg-black/75 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMedia({ headerDataUrl: null });
                  onNotify('info', 'تصویر هدر حذف شد');
                }}
                title="حذف تصویر هدر"
                aria-label="حذف تصویر هدر"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs hover:bg-status-red transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 2) Overlapping Entity Avatar (Group: Rounded Square | Official Org: 8-Point Rounded Star) + Action Pills */}
        <div className="px-4 pb-4">
          <div className="flex items-end justify-between gap-2 -mt-11 mb-3">
            <div className="relative shrink-0">
              <EntityAvatar
                entityKind={group.entityKind}
                src={media.avatarDataUrl}
                alt={`نمایه ${group.name}`}
                initials={group.initials}
                size="xl"
                ring
              />

              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label="تغییر تصویر نمایه گروه"
                title="تغییر تصویر نمایه گروه"
                className="absolute -bottom-0.5 -right-0.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-brand-surface bg-brand-primary text-brand-surface shadow-xs hover:opacity-90"
              >
                <Camera className="h-3 w-3" />
              </button>
            </div>

            {/* Action Pills Row (Twitter-Style: Message + Synergy + Follow/Join Pill) */}
            <div className="flex items-center gap-1.5 pt-11">
              <button
                type="button"
                onClick={() => {
                  if (onOpenDirectWithCoordinator) {
                    onOpenDirectWithCoordinator({
                      username: group.coordinator.username,
                      fullName: group.coordinator.fullName,
                      initials: group.coordinator.initials,
                      subtitle: group.coordinator.role,
                      groupName: group.name,
                      isVerified: group.verified,
                    });
                  } else {
                    onNotify('info', `دبیرخانه ${group.name}`, 'بخش دایرکت برای گفتگو در دسترس است.');
                  }
                }}
                title="پیام به دبیرخانه"
                aria-label="پیام به دبیرخانه"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-primary-soft transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowSynergySheet(true)}
                title="پیشنهاد هم‌افزایی"
                aria-label="پیشنهاد هم‌افزایی"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-primary-soft transition-colors"
              >
                <Handshake className="h-4 w-4 text-brand-tertiary" />
              </button>

              <button
                type="button"
                onClick={() => onToggleMembership(group.name)}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-colors whitespace-nowrap ${
                  isMember
                    ? 'border border-ui-border-strong bg-brand-surface text-brand-primary hover:border-status-red/50 hover:bg-ui-red-soft hover:text-status-red'
                    : 'bg-brand-primary text-brand-surface hover:opacity-90'
                }`}
              >
                {isMember ? (
                  <>
                    <UserCheck className="h-3.5 w-3.5 shrink-0 text-status-green" />
                    <span>عضو هستید</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3.5 w-3.5 shrink-0" />
                    <span>عضویت</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 3) Name, Handle, Verified Badge, Bio */}
          <div className="space-y-2">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="text-base font-extrabold text-brand-primary leading-snug">
                  {group.name}
                </h1>
                {group.verified && (
                  <BadgeCheck className="h-4 w-4 shrink-0 text-status-blue" />
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-status-gray">
                <bdi dir="ltr">@{group.handle}</bdi>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-primary">
                  {group.entityKind === 'official_org' ? (
                    <OfficialOrgIcon className="h-3.5 w-3.5 text-brand-gold" />
                  ) : (
                    <Users className="h-3.5 w-3.5 text-brand-tertiary" />
                  )}
                  <span>{group.typeLabel}</span>
                </span>
              </div>
            </div>

            <p className="text-xs font-normal leading-6 text-brand-text">
              {group.description}
            </p>

            {/* 4) Inline Twitter Metadata Line (Location · Link · Joined Date) */}
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px] text-status-gray">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{group.city}</span>
              </span>

              {primaryChannel && (
                <a
                  href={primaryChannel.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-brand-tertiary hover:underline"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" />
                  <bdi dir="ltr">{primaryChannel.handleOrDomain}</bdi>
                </a>
              )}

              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                <span>تأسیس {group.establishedYear}</span>
              </span>
            </div>

            {/* 5) Inline Twitter-Style Follower/Member Counts */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('members')}
                className="inline-flex items-center gap-1 hover:underline"
              >
                <span className="font-extrabold text-brand-primary tabular-nums">
                  {toPersianDigits(displayedMembersCount)}
                </span>
                <span className="text-status-gray">عضو فعال</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('posts')}
                className="inline-flex items-center gap-1 hover:underline"
              >
                <span className="font-extrabold text-brand-primary tabular-nums">
                  {toPersianDigits(group.activeProjectsCount)}
                </span>
                <span className="text-status-gray">برنامه و پویش</span>
              </button>
            </div>
          </div>
        </div>

        {/* 6) Twitter-Style Sticky Profile Tabs */}
        <div
          role="tablist"
          aria-label="بخش‌های پروفایل گروه"
          className="grid grid-cols-3 border-t border-ui-border text-xs font-bold"
        >
          {(
            [
              { id: 'posts', label: 'پویش‌ها و اخبار' },
              { id: 'members', label: 'اعضا و دبیرخانه' },
              { id: 'about', label: 'درگاه‌ها و محورها' },
            ] as Array<{ id: GroupTabId; label: string }>
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-3 text-center transition-colors ${
                  isActive
                    ? 'text-brand-primary'
                    : 'text-status-gray hover:bg-ui-subtle hover:text-brand-primary'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span className="absolute bottom-0 inset-x-4 h-[3px] rounded-full bg-brand-primary" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          TAB CONTENT (Timeline Feed Style)
         ===================================================================== */}
      {activeTab === 'posts' && (
        <section
          aria-label="پویش‌ها و برنامه‌های فعال تشکل"
          className="overflow-hidden rounded-[16px] border border-ui-border bg-brand-surface divide-y divide-ui-border"
        >
          {group.initiatives.length === 0 ? (
            <div className="p-6 text-center text-xs text-status-gray">
              هنوز پویش یا اطلاعیه‌ای برای این تشکل منتشر نشده است.
            </div>
          ) : (
            group.initiatives.map((init) => (
              <article key={init.id} className="p-4 space-y-2.5 hover:bg-ui-subtle/40 transition-colors">
                <div className="flex items-start gap-2.5">
                  <EntityAvatar
                    entityKind={group.entityKind}
                    src={media.avatarDataUrl}
                    alt={group.name}
                    initials={group.initials}
                    size="md"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-xs font-bold text-brand-primary">
                          <span className="truncate">{group.name}</span>
                          {group.verified && (
                            <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-status-blue" />
                          )}
                        </div>
                        <div className="text-[10px] text-status-gray">
                          <bdi dir="ltr">@{group.handle}</bdi>
                        </div>
                      </div>
                      <D4StatusChip
                        status={init.status === 'recruiting' ? 'blue' : 'green'}
                        label={init.statusLabel}
                        compact
                      />
                    </div>

                    <h3 className="text-xs font-bold text-brand-primary leading-6">
                      {init.title}
                    </h3>
                    <p className="text-xs font-normal leading-6 text-brand-text/90">
                      {init.summary}
                    </p>

                    <div className="flex items-center justify-between pt-1.5 text-[11px] font-medium text-status-gray">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Users className="h-3.5 w-3.5 text-brand-tertiary" />
                        <span>{toPersianDigits(init.participantsCount)} مشارکت‌کننده</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTopic(init.title);
                          setShowSynergySheet(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary hover:bg-ui-tertiary-soft transition-colors"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-brand-tertiary" />
                        <span>اعلام آمادگی</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>
      )}

      {activeTab === 'members' && (
        <section
          aria-label="هماهنگ‌کننده و اعضای فعال تشکل"
          className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-2.5">
            <h3 className="text-sm font-bold text-brand-primary">دبیرخانه و اعضای شاخص</h3>
            <span className="text-[11px] font-medium text-status-gray tabular-nums">
              {toPersianDigits(Math.max(1, group.featuredMembers.length))} نفر
            </span>
          </div>

          {group.featuredMembers.length === 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-[12px] bg-ui-subtle p-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <EntityAvatar
                  entityKind="individual"
                  alt={group.coordinator.fullName}
                  initials={group.coordinator.initials}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-brand-primary truncate">
                    {group.coordinator.fullName}
                  </div>
                  <div className="text-[11px] font-normal text-status-gray truncate">
                    {group.coordinator.role}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-ui-border">
              {group.featuredMembers.map((member) => (
                <div
                  key={member.username}
                  className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <EntityAvatar
                      entityKind="individual"
                      alt={member.fullName}
                      initials={member.initials}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-brand-primary truncate">
                        {member.fullName}
                      </div>
                      <div className="text-[11px] font-normal text-status-gray truncate">
                        {member.role} · {member.city}
                      </div>
                    </div>
                  </div>

                  {member.isCommunityProfile && onOpenMemberProfile && (
                    <button
                      type="button"
                      onClick={() => onOpenMemberProfile(member.username)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ui-border bg-ui-subtle px-3 py-1 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
                    >
                      <span>پروفایل</span>
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'about' && (
        <section
          aria-label="درگاه‌ها و محورهای تخصصی تشکل"
          className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
        >
          {/* Focus Areas */}
          {group.focusAreas.length > 0 && (
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <Sparkles className="h-4 w-4 text-brand-gold" />
                <span>محورهای تخصصی و فعالیت</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {group.focusAreas.map((topic) => (
                  <span
                    key={topic}
                    className="inline-flex items-center rounded-full border border-ui-border bg-ui-subtle px-3 py-1 text-[11px] font-medium text-brand-primary"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Official Channels */}
          {group.officialChannels.length > 0 && (
            <div className="space-y-2 border-t border-ui-border pt-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <Link2 className="h-4 w-4 text-brand-tertiary" />
                <span>درگاه‌ها و کانال‌های رسمی تشکل</span>
              </div>
              <div className="space-y-2">
                {group.officialChannels.map((ch) => (
                  <a
                    key={ch.id}
                    href={ch.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border bg-ui-subtle px-3 py-2.5 text-xs font-bold text-brand-primary hover:border-brand-primary/35 transition-colors duration-200"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-ui-border bg-brand-surface text-brand-primary">
                        {renderPlatformIcon(ch.platform, 'h-4 w-4')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{ch.title}</div>
                        <div className="text-[10px] font-normal text-status-gray truncate">
                          {ch.platformLabel} · <bdi dir="ltr">{ch.handleOrDomain}</bdi>
                        </div>
                      </div>
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-status-gray" />
                  </a>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowSynergySheet(true)}
            className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full bg-ui-primary-soft px-4 text-xs font-bold text-brand-primary hover:bg-ui-tertiary-soft transition-colors duration-200"
          >
            <Handshake className="h-4 w-4 text-brand-tertiary" />
            <span>ارسال پیشنهاد هم‌افزایی و همکاری مشترک</span>
          </button>
        </section>
      )}

      {/* Synergy Proposal Modal Sheet */}
      {showSynergySheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-brand-primary/40 p-3 backdrop-blur-xs sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="پیشنهاد هم‌افزایی با تشکل"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSynergySheet(false);
          }}
        >
          <form
            onSubmit={handleSubmitSynergy}
            className="motion-modal w-full max-w-[420px] rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-3">
              <div className="flex items-center gap-2">
                <Handshake className="h-4 w-4 text-brand-tertiary" />
                <h4 className="text-sm font-bold text-brand-primary">
                  پیشنهاد هم‌افزایی با {group.name}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowSynergySheet(false)}
                aria-label="بستن"
                className="flex h-8 w-8 items-center justify-center rounded-full text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-brand-primary">محور همکاری</div>
              <div className="flex flex-wrap gap-1.5">
                {GROUP_SYNERGY_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setSelectedTopic(topic)}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                      selectedTopic === topic
                        ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                        : 'border-ui-border bg-ui-subtle text-status-gray hover:text-brand-primary'
                    }`}
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="group-synergy-note" className="text-xs font-bold text-brand-primary">
                توضیحات پیشنهادی (اختیاری)
              </label>
              <textarea
                id="group-synergy-note"
                rows={3}
                value={synergyNote}
                onChange={(e) => setSynergyNote(e.target.value)}
                placeholder="توانمندی، رسانه یا ایده همکاری خود را کوتاه بنویسید..."
                className="w-full rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs text-brand-text placeholder:text-status-gray/70 focus:border-brand-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-brand-gradient px-4 text-xs font-bold text-brand-surface"
            >
              <Send className="h-4 w-4" />
              <span>ارسال پیشنهاد به دبیرخانه</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
