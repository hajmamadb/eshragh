import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  Edit3,
  ExternalLink,
  Flag,
  Handshake,
  Link2,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ActivityCardSpecs } from '../../components/activity/ActivityCardSpecs';
import { ActivityCoverPreview } from '../../components/activity/ActivityCoverPreview';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { RoleSkillDetailModal } from '../../components/profile/RoleSkillDetailModal';
import { OfficialOrgIcon } from '../../components/ui/EntityAvatar';
import { IRAN_PROVINCES } from '../../data/activity-catalog';
import { resolveGroupProfile } from '../../data/groups-catalog';
import { getNormalizedMetricsHistory } from '../../lib/metrics-history';
import { toPersianDigits } from '../../lib/normalization';
import {
  getAccountScopeKey,
  readScopedStorage,
  STORAGE_KEYS,
  writeScopedStorage,
} from '../../lib/storage';
import { loadAdminReviewStore } from '../../services/admin.service';
import {
  resolveUserRoleSkills,
  useRoleSkillsCatalog,
} from '../../services/role-skills.service';
import { ActivityRecord, ProfileActivityCard } from '../../types/activity';
import { ResolvedUserRoleSkill } from '../../types/role';
import { UserProfile } from '../../types/user';
import { renderPlatformIcon } from '../activity-registration/LinkActivityIntroSection';
import { ActivityDetailPage } from './ActivityDetailPage';

interface MyPageProps {
  user: UserProfile | null;
  activity: ActivityRecord;
  onChangeActivity: (next: ActivityRecord) => void;
  onUpdateProfile?: (
    patch: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'province'>>
  ) => void;
  onNavigateToAddActivity: () => void;
  onOpenGroupProfile?: (groupName: string) => void;
  onOpenDirect?: () => void;
  unreadDirectCount?: number;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface StoredSocialProfile {
  username: string;
  avatarDataUrl: string | null;
  groups: string[];
  isFollowing: boolean;
  followersCount: number;
  directMessages: Array<{ id: string; text: string; sentAt: string }>;
  collaboratedCardIds: string[];
}

const SYNERGY_TOPICS = [
  'تولید و انتشار پویش رسانه‌ای مشترک',
  'تبادل مخاطب و هم‌افزایی کانال‌ها',
  'تشکیل کارگروه تخصصی محتوا و پژوهش',
  'اشتراک‌گذاری تجهیزات، استودیو یا توان فنی',
];

const REPORT_REASONS = [
  'اطلاعات نادرست یا انتساب غیرواقعی محیط فعالیت',
  'محتوای مغایر با اخلاق و چارچوب رسانه‌ای شبکه اشراق',
  'ارسال پیام‌های مزاحم یا سوءاستفاده از صفحه',
  'نقض حقوق پدیدآورندگان و مالکیت معنوی آثار',
];

const QUICK_GROUPS_SUGGESTIONS = [
  'شبکه کنشگری رسانه‌ای اشراق',
  'مجمع فعالان فضای مجازی',
  'نهضت تولید محتوای دیجیتال',
  'گروه رسانه‌ای تبیین',
  'اتحادیه انجمن‌های فرهنگی و هنری',
];

function buildDefaultUsername(user: UserProfile | null): string {
  if (!user) return 'eshragh_member';
  const suffix = (user.phone || user.identifierValue || '1404').slice(-4);
  return `eshragh_${suffix}`;
}

function createDefaultSocialProfile(user: UserProfile | null): StoredSocialProfile {
  return {
    username: buildDefaultUsername(user),
    avatarDataUrl: null,
    groups: [],
    isFollowing: false,
    followersCount: 0,
    directMessages: [],
    collaboratedCardIds: [],
  };
}

function compressAvatarFile(file: File): Promise<string | null> {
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
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.82));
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

export const MyPage: React.FC<MyPageProps> = ({
  user,
  activity,
  onChangeActivity,
  onUpdateProfile,
  onNavigateToAddActivity,
  onOpenGroupProfile,
  onOpenDirect,
  unreadDirectCount = 0,
  onNotify,
}) => {
  const accountScopeKey = useMemo(() => getAccountScopeKey(user), [user]);

  const loadSocialForAccount = (targetUser: UserProfile | null, scope: string): StoredSocialProfile => {
    const saved = readScopedStorage<Partial<StoredSocialProfile>>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      {},
      scope
    );
    const defaults = createDefaultSocialProfile(targetUser);
    return {
      ...defaults,
      ...saved,
      username: saved.username?.trim() || defaults.username,
      groups: Array.isArray(saved.groups) ? saved.groups : defaults.groups,
      followersCount:
        typeof saved.followersCount === 'number' ? saved.followersCount : defaults.followersCount,
      directMessages: Array.isArray(saved.directMessages) ? saved.directMessages : [],
      collaboratedCardIds: Array.isArray(saved.collaboratedCardIds)
        ? saved.collaboratedCardIds
        : [],
    };
  };

  const [social, setSocial] = useState<StoredSocialProfile>(() =>
    loadSocialForAccount(user, accountScopeKey)
  );

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedRoleSkill, setSelectedRoleSkill] = useState<ResolvedUserRoleSkill | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const { entries: catalogEntries } = useRoleSkillsCatalog();

  const resolvedRoleSkills = useMemo(() => {
    const reviewStore = loadAdminReviewStore();
    return resolveUserRoleSkills(
      activity.profileCards.map((card) => ({ card })),
      catalogEntries,
      reviewStore
    );
  }, [activity.profileCards, catalogEntries]);
  const [activeSheet, setActiveSheet] = useState<
    null | 'dm' | 'synergy' | 'report' | 'edit_profile'
  >(null);

  // Sheet form states
  const [dmInput, setDmInput] = useState('');
  const [selectedSynergyTopic, setSelectedSynergyTopic] = useState(SYNERGY_TOPICS[0]);
  const [synergyNote, setSynergyNote] = useState('');
  const [selectedReportReason, setSelectedReportReason] = useState(REPORT_REASONS[0]);
  const [reportNote, setReportNote] = useState('');

  // Edit profile sheet state
  const [editFirstName, setEditFirstName] = useState(user?.firstName || '');
  const [editLastName, setEditLastName] = useState(user?.lastName || '');
  const [editProvince, setEditProvince] = useState(user?.province || '');
  const [editUsername, setEditUsername] = useState(social.username);
  const [editGroups, setEditGroups] = useState<string[]>(social.groups);
  const [newGroupInput, setNewGroupInput] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSocial(loadSocialForAccount(user, accountScopeKey));
    setSelectedCardId(null);
  }, [accountScopeKey, user]);

  useEffect(() => {
    writeScopedStorage(STORAGE_KEYS.SOCIAL_PROFILE, social, accountScopeKey);
  }, [social, accountScopeKey]);

  const fullName = user ? `${user.firstName} ${user.lastName}`.trim() : 'کنشگر اشراق';
  const initials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim() || 'ا'
    : 'ا';

  // Aggregate unique skills & real activity environments across all confirmed profile cards
  const aggregated = useMemo(() => {
    const skillsMap = new Map<string, boolean>(); // skill -> verified (at least one verified env on its card)
    const envLinks: Array<{
      cardId: string;
      envId: string;
      platform: ProfileActivityCardEnv['platform'];
      platformLabel: string;
      title: string;
      url: string;
      handleOrDomain: string;
      verified: boolean;
    }> = [];

    for (const card of activity.profileCards) {
      const cardHasVerifiedEnv = card.environments.some(
        (e) => e.verificationStatus === 'verified'
      );
      for (const skill of card.detectedSkills || []) {
        const prev = skillsMap.get(skill) || false;
        skillsMap.set(skill, prev || cardHasVerifiedEnv);
      }
      for (const env of card.environments) {
        envLinks.push({
          cardId: card.id,
          envId: env.id,
          platform: env.platform,
          platformLabel: env.platformLabel,
          title: env.title,
          url: env.url,
          handleOrDomain: env.handleOrDomain,
          verified: env.verificationStatus === 'verified',
        });
      }
    }

    return {
      skills: Array.from(skillsMap.entries()).map(([label, verified]) => ({
        label,
        verified,
      })),
      envLinks,
      verifiedEnvsCount: envLinks.filter((e) => e.verified).length,
      unverifiedEnvsCount: envLinks.filter((e) => !e.verified).length,
    };
  }, [activity.profileCards]);

  type ProfileActivityCardEnv = ActivityRecord['profileCards'][number]['environments'][number];

  const selectedCard = useMemo(
    () => activity.profileCards.find((c) => c.id === selectedCardId) || null,
    [activity.profileCards, selectedCardId]
  );

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'لطفاً یک فایل تصویری معتبر انتخاب کنید');
      return;
    }
    const compressed = await compressAvatarFile(file);
    if (!compressed) {
      onNotify('error', 'خوانش تصویر پروفایل با خطا مواجه شد');
      return;
    }
    setSocial((prev) => ({ ...prev, avatarDataUrl: compressed }));
    onNotify('success', 'عکس پروفایل به‌روزرسانی شد');
  };

  const handleToggleFollow = () => {
    setSocial((prev) => {
      const nextFollow = !prev.isFollowing;
      return {
        ...prev,
        isFollowing: nextFollow,
        followersCount: Math.max(0, prev.followersCount + (nextFollow ? 1 : -1)),
      };
    });
    onNotify(
      social.isFollowing ? 'info' : 'success',
      social.isFollowing ? 'دنبال کردن صفحه لغو شد' : 'صفحه با موفقیت دنبال شد'
    );
  };

  const handleSendDirectMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = dmInput.trim();
    if (!clean) return;
    setSocial((prev) => ({
      ...prev,
      directMessages: [
        ...prev.directMessages.slice(-14),
        {
          id: `dm-${Date.now()}`,
          text: clean,
          sentAt: new Date().toLocaleTimeString('fa-IR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    }));
    setDmInput('');
    onNotify('success', 'پیام دایرکت ارسال شد');
  };

  const handleSendSynergy = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSheet(null);
    setSynergyNote('');
    onNotify(
      'success',
      'پیشنهاد هم‌افزایی ثبت و ارسال شد',
      `محور پیشنهادی: ${selectedSynergyTopic}`
    );
  };

  const handleSendReport = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSheet(null);
    setReportNote('');
    onNotify(
      'info',
      'گزارش تخلف ثبت شد',
      'گزارش شما برای بررسی کارشناسان شبکه اشراق ارسال گردید.'
    );
  };

  const handleSaveProfileMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFirst = editFirstName.trim().slice(0, 60);
    const cleanLast = editLastName.trim().slice(0, 60);
    const cleanProvince = editProvince.trim().slice(0, 60);
    if (!cleanFirst && !cleanLast) {
      onNotify('error', 'لطفاً حداقل نام یا نام خانوادگی خود را وارد کنید');
      return;
    }

    const cleanUser = editUsername
      .trim()
      .replace(/^@+/, '')
      .replace(/[^A-Za-z0-9._-]/g, '')
      .slice(0, 32);

    onUpdateProfile?.({
      firstName: cleanFirst || user?.firstName || 'کاربر',
      lastName: cleanLast,
      province: cleanProvince,
    });

    setSocial((prev) => ({
      ...prev,
      username: cleanUser || buildDefaultUsername(user),
      groups: editGroups,
    }));
    setActiveSheet(null);
    onNotify('success', 'نام و تنظیمات صفحه من با موفقیت در دیتابیس ذخیره شد');
  };

  const handleAddGroup = () => {
    const clean = newGroupInput.trim().slice(0, 60);
    if (!clean) return;
    if (!editGroups.includes(clean)) {
      setEditGroups((prev) => [...prev, clean]);
    }
    setNewGroupInput('');
  };

  const handleSubmitCollaboration = (payload: {
    cardId: string;
    cardTitle: string;
    types: string[];
    note: string;
  }) => {
    setSocial((prev) => ({
      ...prev,
      collaboratedCardIds: Array.from(
        new Set([...prev.collaboratedCardIds, payload.cardId])
      ),
    }));
    onNotify(
      'success',
      'پیشنهاد همکاری با موفقیت ارسال شد',
      `${payload.cardTitle} · ${payload.types.join('، ')}`
    );
  };

  if (selectedCard) {
    const handleUpdateCard = (updatedCard: ProfileActivityCard) => {
      onChangeActivity({
        ...activity,
        profileCards: activity.profileCards.map((c) =>
          c.id === updatedCard.id ? updatedCard : c
        ),
        updatedAt: new Date().toISOString(),
      });
      onNotify('success', 'تغییرات کارت فعالیت ذخیره شد');
    };

    return (
      <ActivityDetailPage
        card={selectedCard}
        ownerFullName={fullName}
        ownerUsername={social.username}
        hasSentCollaboration={social.collaboratedCardIds.includes(selectedCard.id)}
        isOwner
        onBack={() => {
          setSelectedCardId(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onUpdateCard={handleUpdateCard}
        onSubmitCollaboration={handleSubmitCollaboration}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* =====================================================================
          SOCIAL PROFILE HEADER (هدر صفحه من)
         ===================================================================== */}
      <section
        aria-label="هدر صفحه شخصی"
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
      >
        {/* Top Identity Row: Avatar + Name + Username + Owner Edit */}
        <div className="flex items-start gap-3">
          <div className="relative shrink-0">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="sr-only"
              aria-label="تغییر عکس پروفایل"
            />
            {social.avatarDataUrl ? (
              <img
                src={social.avatarDataUrl}
                alt={`عکس پروفایل ${fullName}`}
                className="h-20 w-20 avatar-shape-individual object-cover border-2 border-brand-primary/20"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center avatar-shape-individual bg-brand-gradient text-2xl font-bold text-brand-surface">
                {initials}
              </div>
            )}

            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              aria-label="ویرایش عکس پروفایل"
              title="تغییر عکس پروفایل"
              className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-brand-surface bg-brand-primary text-brand-surface shadow-sm"
            >
              <Camera className="h-3 w-3" />
            </button>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-1.5">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditFirstName(user?.firstName || '');
                    setEditLastName(user?.lastName || '');
                    setEditProvince(user?.province || '');
                    setEditUsername(social.username);
                    setEditGroups(social.groups);
                    setActiveSheet('edit_profile');
                  }}
                  title="برای ویرایش نام و مشخصات کلیک کنید"
                  className="group flex max-w-full items-center gap-1.5 text-start"
                >
                  <h2 className="text-base font-bold text-brand-primary truncate group-hover:underline">
                    {fullName}
                  </h2>
                </button>
                <div className="text-xs font-medium text-status-gray">
                  <bdi dir="ltr">@{social.username}</bdi>
                  {user?.province ? ` · ${user.province}` : ''}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditFirstName(user?.firstName || '');
                  setEditLastName(user?.lastName || '');
                  setEditProvince(user?.province || '');
                  setEditUsername(social.username);
                  setEditGroups(social.groups);
                  setActiveSheet('edit_profile');
                }}
                aria-label="ویرایش نام، یوزرنیم و تشکل‌ها"
                title="ویرایش نام و تنظیمات صفحه من"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-ui-border bg-ui-subtle text-brand-primary hover:bg-ui-primary-soft"
              >
                <Edit3 className="h-4 w-4" />
              </button>
            </div>

            {/* Compact Social Counters */}
            <div className="flex items-center gap-3 pt-1 text-xs text-status-gray tabular-nums">
              <span>
                <strong className="font-bold text-brand-primary">
                  {toPersianDigits(activity.profileCards.length)}
                </strong>{' '}
                فعالیت
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-bold text-brand-primary">
                  {toPersianDigits(social.followersCount)}
                </strong>{' '}
                دنبال‌کننده
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-bold text-brand-primary">
                  {toPersianDigits(aggregated.envLinks.length)}
                </strong>{' '}
                محیط
              </span>
            </div>
          </div>
        </div>

        {/* 4 Social Action Icons Bar (فالو، دایرکت، هم‌افزایی، گزارش تخلف) */}
        <div
          aria-label="اکشن‌های تعاملی صفحه"
          className="grid grid-cols-4 gap-2 pt-1"
        >
          <button
            type="button"
            onClick={handleToggleFollow}
            aria-pressed={social.isFollowing}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-[12px] border px-1.5 py-2 text-[11px] transition-colors duration-200 ${
              social.isFollowing
                ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                : 'border-ui-border-strong bg-ui-primary-soft text-brand-primary font-bold'
            }`}
          >
            {social.isFollowing ? (
              <UserCheck className="h-4 w-4 shrink-0" />
            ) : (
              <UserPlus className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate leading-none">
              {social.isFollowing ? 'دنبال شده' : 'فالو کردن'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenDirect) {
                onOpenDirect();
              } else {
                setActiveSheet('dm');
              }
            }}
            className="relative flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-[12px] border border-ui-border-strong bg-brand-surface px-1.5 py-2 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
          >
            <div className="relative">
              <MessageCircle className="h-4 w-4 shrink-0 text-brand-tertiary" />
              {unreadDirectCount > 0 && (
                <span className="absolute -top-1.5 -end-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-red px-1 text-[9px] font-bold text-brand-surface tabular-nums">
                  {toPersianDigits(unreadDirectCount > 9 ? '۹+' : unreadDirectCount)}
                </span>
              )}
            </div>
            <span className="truncate leading-none">پیام دایرکت</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet('synergy')}
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-[12px] border border-ui-border-strong bg-brand-surface px-1.5 py-2 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
          >
            <Handshake className="h-4 w-4 shrink-0 text-brand-gold" />
            <span className="truncate leading-none">هم‌افزایی</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet('report')}
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-[12px] border border-ui-border bg-brand-surface px-1.5 py-2 text-[11px] font-medium text-status-gray hover:border-status-red/40 hover:text-status-red transition-colors duration-200"
          >
            <Flag className="h-4 w-4 shrink-0" />
            <span className="truncate leading-none">گزارش تخلف</span>
          </button>
        </div>

        {/* User Role-Skills Section inside Header */}
        <div className="space-y-2 border-t border-ui-border pt-3">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-brand-primary">
            <span className="inline-flex items-center gap-1.5">
              <Award className="h-4 w-4 text-brand-gold" />
              <span>نقش مهارت</span>
            </span>
          </div>

          {resolvedRoleSkills.length === 0 ? (
            <p className="text-xs font-normal text-status-gray">
              نقش-مهارت‌های شما پس از ثبت اولین فعالیت هوشمند به‌صورت خودکار اینجا نمایش داده می‌شود.
            </p>
          ) : (
            (() => {
              const repeatFactor = Math.max(1, Math.ceil(6 / resolvedRoleSkills.length));
              const carouselUnit = Array.from({ length: repeatFactor }).flatMap((_, repIdx) =>
                resolvedRoleSkills.map((rs, idx) => ({
                  rs,
                  key: `${repIdx}-${idx}-${rs.id}`,
                }))
              );
              const durationSeconds = Math.max(28, Math.round(carouselUnit.length * 7));

              return (
                <div
                  dir="ltr"
                  className="skills-carousel-viewport w-full py-0.5"
                  aria-label="کاروسل نقش مهارت"
                >
                  <div
                    className="skills-carousel-track"
                    style={
                      {
                        '--skills-carousel-duration': `${durationSeconds}s`,
                      } as React.CSSProperties
                    }
                  >
                    <div className="flex shrink-0 items-center gap-1.5 pe-1.5">
                      {carouselUnit.map(({ rs, key }) => (
                        <button
                          key={`a-${key}`}
                          type="button"
                          dir="rtl"
                          onClick={() => setSelectedRoleSkill(rs)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] border border-ui-border bg-ui-subtle px-2.5 py-1 text-xs font-medium text-brand-primary hover:border-brand-primary/35 hover:bg-ui-primary-soft transition-colors duration-200 cursor-pointer"
                        >
                          <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                          <span>{rs.displayName}</span>
                        </button>
                      ))}
                    </div>
                    <div
                      className="flex shrink-0 items-center gap-1.5 pe-1.5"
                      aria-hidden="true"
                    >
                      {carouselUnit.map(({ rs, key }) => (
                        <button
                          key={`b-${key}`}
                          type="button"
                          tabIndex={-1}
                          dir="rtl"
                          onClick={() => setSelectedRoleSkill(rs)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] border border-ui-border bg-ui-subtle px-2.5 py-1 text-xs font-medium text-brand-primary hover:border-brand-primary/35 hover:bg-ui-primary-soft transition-colors duration-200 cursor-pointer"
                        >
                          <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                          <span>{rs.displayName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>

        {/* Single Primary Real Activity Environment Link inside Header */}
        <div className="space-y-2 border-t border-ui-border pt-3">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-brand-primary">
            <span className="inline-flex items-center gap-1.5">
              <Link2 className="h-4 w-4 text-brand-tertiary" />
              <span>لینک ارجاع به محیط فعالیت واقعی</span>
            </span>
          </div>

          {(() => {
            const primaryEnv =
              aggregated.envLinks.find((e) => e.verified) || aggregated.envLinks[0];

            if (!primaryEnv) {
              return (
                <p className="text-xs font-normal text-status-gray">
                  هنوز لینکی به محیط فعالیت واقعی (کانال، سایت یا صفحه شبکه اجتماعی) متصل نشده است.
                </p>
              );
            }

            return (
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle px-2.5 py-2">
                <a
                  href={primaryEnv.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 flex-1 items-center gap-2 text-xs font-bold text-brand-primary hover:underline"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-brand-surface text-brand-primary border border-ui-border">
                    {renderPlatformIcon(primaryEnv.platform, 'h-3.5 w-3.5')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{primaryEnv.title}</div>
                    <div className="text-[10px] font-normal text-status-gray truncate">
                      {primaryEnv.platformLabel} · <bdi dir="ltr">{primaryEnv.handleOrDomain}</bdi>
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-status-gray" />
                </a>
              </div>
            );
          })()}
        </div>

        {/* Memberships in Groups & Organizations inside Header */}
        <div className="space-y-2 border-t border-ui-border pt-3">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-brand-primary">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-4 w-4 text-brand-tertiary" />
              <span>عضویت در گروه‌ها و تشکل‌ها</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setEditUsername(social.username);
                setEditGroups(social.groups);
                setActiveSheet('edit_profile');
              }}
              className="text-[11px] font-bold text-brand-primary underline underline-offset-4"
            >
              ویرایش
            </button>
          </div>

          {social.groups.length === 0 ? (
            <p className="text-xs font-normal text-status-gray">
              هنوز عضویتی در گروه یا تشکلی ثبت نشده است.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {social.groups.map((grp) => {
                const isOfficialOrg = resolveGroupProfile(grp).entityKind === 'official_org';
                return (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => onOpenGroupProfile?.(grp)}
                    title={isOfficialOrg ? 'تشکل رسمی' : 'گروه'}
                    className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs font-medium text-brand-primary transition-colors duration-200 cursor-pointer ${
                      isOfficialOrg
                        ? 'border-brand-gold/30 bg-ui-gold-soft/55 hover:border-brand-gold/60 hover:bg-ui-gold-soft'
                        : 'border-transparent bg-ui-primary-soft hover:border-brand-primary/25 hover:bg-ui-tertiary-soft'
                    }`}
                  >
                    {isOfficialOrg ? (
                      <OfficialOrgIcon className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                    ) : (
                      <Users className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                    )}
                    <span>{grp}</span>
                    <ChevronLeft className="h-3 w-3 shrink-0 text-status-gray" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          PROFILE GROWTH CHART (نمودار رشد نسخه‌های آمار محیط‌های پروفایل)
         ===================================================================== */}
      {(() => {
        const trackedEnvs = activity.profileCards.flatMap((card) =>
          card.environments
            .map((env) => {
              const m = env.metrics || card.channelMetrics;
              const history = getNormalizedMetricsHistory(m, env.id);
              return history.length > 0 ? { env, history } : null;
            })
            .filter((x): x is { env: typeof card.environments[number]; history: ReturnType<typeof getNormalizedMetricsHistory> } => Boolean(x))
        );
        if (trackedEnvs.length === 0) return null;
        return (
          <section aria-label="نمودار رشد آمار محیط‌های فعالیت" className="space-y-2.5">
            {trackedEnvs.slice(0, 2).map(({ env, history }) => (
              <MetricsGrowthChart
                key={env.id}
                history={history}
                title={`روند رشد ${env.title}`}
                compact
              />
            ))}
          </section>
        );
      })()}

      {/* =====================================================================
          MAIN PROFILE BODY (بخش اصلی پروفایل: دکمه افزودن فعالیت + کارت‌های فعالیت)
         ===================================================================== */}
      <section aria-label="کارت‌های فعالیت صفحه من" className="space-y-3">
        {/* Owner CTA: Add New Activity */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-brand-primary">فعالیت‌های ثبت‌شده در صفحه من</h3>
            <p className="text-[11px] font-normal text-status-gray">
              با لمس هر کارت، جزئیات کامل و گزینه پیشنهاد همکاری نمایش داده می‌شود.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateToAddActivity}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface shadow-sm"
        >
          <Plus className="h-5 w-5" />
          <span>افزودن فعالیت جدید</span>
        </button>

        {activity.profileCards.length === 0 ? (
          <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2.5">
            <Sparkles className="mx-auto h-7 w-7 text-brand-tertiary" />
            <div className="text-sm font-bold text-brand-primary">
              هنوز کارت فعالیتی در صفحه شما منتشر نشده است
            </div>
            <p className="text-xs font-normal text-status-gray">
              از دکمه «افزودن فعالیت جدید» لینک‌ها و پیوست‌های رسانه‌ای خود را ارسال کنید تا پس از
              تشخیص هوشمند و تأیید شما در این صفحه نمایش داده شود.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {activity.profileCards.map((card) => {
              const cardRoles =
                card.detectedRoles && card.detectedRoles.length > 0
                  ? card.detectedRoles
                  : [card.detectedRole || card.roleHint || 'کنشگر رسانه‌ای'];

              return (
                <article
                  key={card.id}
                  onClick={() => {
                    setSelectedCardId(card.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCardId(card.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className="cursor-pointer rounded-[18px] border border-ui-border bg-brand-surface p-4 space-y-3 hover:border-brand-primary/40 transition-colors duration-200"
                >
                  {/* Card Top Row: Scope Metadata & Title */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-status-gray tabular-nums">
                      <span>
                        {card.source === 'ai_approved'
                          ? 'تأییدشده از پیشنهاد هوشمند'
                          : 'تکمیل و منتشرشده توسط کاربر'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {toPersianDigits(cardRoles.length)} نقش ·{' '}
                        {toPersianDigits(card.detectedSkills.length)} مهارت ·{' '}
                        {toPersianDigits(card.environments.length)} محیط
                      </span>
                    </div>
                    <h4 className="text-[15px] font-bold text-brand-primary leading-7">
                      {card.title}
                    </h4>
                  </div>

                  {/* Interactive Zoomable Cover Image */}
                  {card.coverImageDataUrl && (
                    <ActivityCoverPreview
                      src={card.coverImageDataUrl}
                      title={card.title}
                      heightClassName="h-44"
                      onZoom={(src, title) => setLightboxImage({ src, title })}
                    />
                  )}

                  {/* Summary */}
                  <p className="text-xs font-normal text-brand-text leading-6 line-clamp-3">
                    {card.summary}
                  </p>

                  {/* Rich Unboxed Card Specs & Metrics */}
                  <ActivityCardSpecs card={card} showSkillsInline />

                  {/* Direct External Environment Links */}
                  {card.environments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
                      {card.environments.map((env) => (
                        <a
                          key={env.id}
                          href={env.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex min-h-[32px] items-center gap-1.5 font-medium text-brand-primary hover:underline"
                        >
                          {renderPlatformIcon(env.platform, 'h-3.5 w-3.5 text-brand-tertiary shrink-0')}
                          <span className="font-bold">{env.platformLabel}</span>
                          <bdi dir="ltr" className="max-w-[130px] truncate text-status-gray">
                            {env.handleOrDomain}
                          </bdi>
                          <ExternalLink className="h-3 w-3 shrink-0 text-status-gray" />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 border-t border-ui-border pt-2.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                      <Edit3 className="h-4 w-4 text-brand-tertiary" />
                      <span>مشاهده جزئیات کامل و ویرایش</span>
                    </span>
                    <ChevronLeft className="h-4 w-4 text-brand-primary shrink-0" />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* =====================================================================
          CENTERED MODALS (DM, SYNERGY, REPORT, EDIT PROFILE)
         ===================================================================== */}

      {/* Direct Message Modal */}
      {activeSheet === 'dm' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dm-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5 text-brand-primary" />
                <h3 id="dm-sheet-title" className="text-sm font-bold text-brand-primary">
                  ارسال پیام دایرکت به {fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-11 w-11 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {social.directMessages.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {social.directMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-[12px] bg-ui-primary-soft px-3 py-2 text-xs text-brand-primary"
                    >
                      <p className="font-medium">{msg.text}</p>
                      <div className="mt-1 text-[10px] text-status-gray text-end">
                        {msg.sentAt}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-[12px] bg-ui-subtle p-3 text-xs text-status-gray">
                  پیام خود را برای گفت‌وگو با <strong className="text-brand-primary">{fullName}</strong>{' '}
                  (<bdi dir="ltr">@{social.username}</bdi>) بنویسید.
                </p>
              )}

              <form onSubmit={handleSendDirectMessage} className="space-y-3">
                <textarea
                  rows={3}
                  value={dmInput}
                  onChange={(e) => setDmInput(e.target.value)}
                  placeholder="متن پیام دایرکت خود را بنویسید..."
                  className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
                />
                <button
                  type="submit"
                  disabled={!dmInput.trim()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>ارسال پیام</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Synergy Proposal Modal */}
      {activeSheet === 'synergy' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="synergy-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Handshake className="h-5 w-5 text-brand-gold" />
                <h3 id="synergy-sheet-title" className="text-sm font-bold text-brand-primary">
                  پیشنهاد هم‌افزایی
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-11 w-11 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSendSynergy} className="p-4 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-brand-primary">
                  محور هم‌افزایی را انتخاب کنید
                </div>
                {SYNERGY_TOPICS.map((topic) => {
                  const selected = selectedSynergyTopic === topic;
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSelectedSynergyTopic(topic)}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[12px] border px-3 text-xs text-start ${
                        selected
                          ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                          : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                      }`}
                    >
                      <span>{topic}</span>
                      {selected && <Check className="h-4 w-4 shrink-0 text-brand-primary" />}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={3}
                value={synergyNote}
                onChange={(e) => setSynergyNote(e.target.value)}
                placeholder="توضیح کوتاه درباره ایده هم‌افزایی (اختیاری)..."
                className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
              />

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
              >
                <Send className="h-4 w-4" />
                <span>ارسال پیشنهاد هم‌افزایی</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Report Violation Modal */}
      {activeSheet === 'report' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Flag className="h-5 w-5 text-status-red" />
                <h3 id="report-sheet-title" className="text-sm font-bold text-brand-primary">
                  گزارش تخلف صفحه
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-11 w-11 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSendReport} className="p-4 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-brand-primary">علت گزارش را انتخاب کنید</div>
                {REPORT_REASONS.map((reason) => {
                  const selected = selectedReportReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedReportReason(reason)}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[12px] border px-3 text-xs text-start ${
                        selected
                          ? 'border-status-red bg-ui-red-soft font-bold text-status-red'
                          : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                      }`}
                    >
                      <span>{reason}</span>
                      {selected && <Check className="h-4 w-4 shrink-0 text-status-red" />}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={2}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="توضیحات تکمیلی برای تیم بررسی (اختیاری)..."
                className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
              />

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-status-red px-4 text-sm font-bold text-brand-surface"
              >
                <Flag className="h-4 w-4" />
                <span>ثبت گزارش تخلف</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Owner Edit Profile Meta Modal (Username & Groups) */}
      {activeSheet === 'edit_profile' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Edit3 className="h-5 w-5 text-brand-primary" />
                <h3 id="edit-profile-sheet-title" className="text-sm font-bold text-brand-primary">
                  تنظیمات صفحه من
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-11 w-11 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfileMeta} className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="edit-firstname-input"
                    className="block text-xs font-bold text-brand-primary mb-1.5"
                  >
                    نام
                  </label>
                  <input
                    id="edit-firstname-input"
                    type="text"
                    value={editFirstName}
                    onChange={(e) => setEditFirstName(e.target.value)}
                    placeholder="مثلاً: محمد"
                    className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-lastname-input"
                    className="block text-xs font-bold text-brand-primary mb-1.5"
                  >
                    نام خانوادگی
                  </label>
                  <input
                    id="edit-lastname-input"
                    type="text"
                    value={editLastName}
                    onChange={(e) => setEditLastName(e.target.value)}
                    placeholder="مثلاً: بختیاری"
                    className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-province-select"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  استان محل فعالیت
                </label>
                <select
                  id="edit-province-select"
                  value={editProvince}
                  onChange={(e) => setEditProvince(e.target.value)}
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-medium text-brand-text"
                >
                  <option value="">انتخاب استان (اختیاری)</option>
                  {IRAN_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-username-input"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  یوزرنیم صفحه (حروف انگلیسی و عدد)
                </label>
                <input
                  id="edit-username-input"
                  type="text"
                  dir="ltr"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  placeholder="eshragh_media"
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-end text-xs font-bold text-brand-primary"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-brand-primary">
                  عضویت در گروه‌ها و تشکل‌ها
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_GROUPS_SUGGESTIONS.map((grp) => {
                    const active = editGroups.includes(grp);
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() =>
                          setEditGroups((prev) =>
                            prev.includes(grp)
                              ? prev.filter((item) => item !== grp)
                              : [...prev, grp]
                          )
                        }
                        className={`min-h-[40px] rounded-[8px] border px-2.5 text-xs ${
                          active
                            ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                            : 'border-ui-border-strong bg-brand-surface text-brand-text font-medium'
                        }`}
                      >
                        {active && <Check className="inline h-3.5 w-3.5 me-1" />}
                        {grp}
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newGroupInput}
                    onChange={(e) => setNewGroupInput(e.target.value)}
                    placeholder="نام گروه یا تشکل دلخواه..."
                    className="min-h-[48px] flex-1 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                  />
                  <button
                    type="button"
                    onClick={handleAddGroup}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-[12px] border border-brand-primary bg-brand-surface px-3.5 text-xs font-bold text-brand-primary"
                  >
                    افزودن
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>ذخیره تغییرات</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {selectedRoleSkill && (
        <RoleSkillDetailModal
          roleSkill={selectedRoleSkill}
          onClose={() => setSelectedRoleSkill(null)}
          onSelectActivity={(act) => {
            setSelectedCardId(act.cardId);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage?.src || null}
        title={lightboxImage?.title || ''}
        subtitle={`${fullName} · @${social.username}`}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};
