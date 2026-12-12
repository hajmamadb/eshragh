import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flag,
  Handshake,
  LayoutGrid,
  Link2,
  List,
  MapPin,
  MessageCircle,
  Send,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ActivityCardSpecs } from '../../components/activity/ActivityCardSpecs';
import { ActivityCoverPreview } from '../../components/activity/ActivityCoverPreview';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { RoleSkillDetailModal } from '../../components/profile/RoleSkillDetailModal';
import { OfficialOrgIcon } from '../../components/ui/EntityAvatar';
import { ExploreActivityItem } from '../../data/explore-activities';
import { resolveGroupProfile } from '../../data/groups-catalog';
import { toPersianDigits } from '../../lib/normalization';
import { loadAdminReviewStore } from '../../services/admin.service';
import {
  resolveUserRoleSkills,
  useRoleSkillsCatalog,
} from '../../services/role-skills.service';
import { ResolvedUserRoleSkill } from '../../types/role';
import { renderPlatformIcon } from '../activity-registration/LinkActivityIntroSection';

interface ExploreUserProfilePageProps {
  ownerUsername: string;
  items: ExploreActivityItem[];
  isFollowing: boolean;
  onToggleFollow: () => void;
  onBack: () => void;
  onSelectActivityCard: (itemId: string) => void;
  onOpenGroupProfile?: (groupName: string) => void;
  onOpenDirectWithUser?: (peer: {
    username: string;
    fullName: string;
    initials: string;
    subtitle?: string;
    groupName?: string;
    isVerified?: boolean;
  }) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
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

const COVER_FALLBACK_GRADIENTS = [
  'from-[#1B2150] via-[#2B3375] to-[#174E63]',
  'from-[#242760] via-[#3A3F8F] to-[#1E5B70]',
  'from-[#1F2557] via-[#2C4A7A] to-[#21646B]',
];

export const ExploreUserProfilePage: React.FC<ExploreUserProfilePageProps> = ({
  ownerUsername,
  items,
  isFollowing,
  onToggleFollow,
  onBack,
  onSelectActivityCard,
  onOpenGroupProfile,
  onOpenDirectWithUser,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'activities' | 'about'>('activities');
  const [activityLayout, setActivityLayout] = useState<'grid' | 'cards'>('grid');
  const [activeSheet, setActiveSheet] = useState<null | 'dm' | 'synergy' | 'report'>(null);
  const [dmInput, setDmInput] = useState('');
  const [selectedSynergyTopic, setSelectedSynergyTopic] = useState(SYNERGY_TOPICS[0]);
  const [synergyNote, setSynergyNote] = useState('');
  const [selectedReportReason, setSelectedReportReason] = useState(REPORT_REASONS[0]);
  const [reportNote, setReportNote] = useState('');
  const [selectedRoleSkill, setSelectedRoleSkill] = useState<ResolvedUserRoleSkill | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const { entries: catalogEntries } = useRoleSkillsCatalog();

  const resolvedRoleSkills = useMemo(() => {
    const reviewStore = loadAdminReviewStore();
    return resolveUserRoleSkills(
      items.map((item) => ({ card: item.card, itemId: item.id })),
      catalogEntries,
      reviewStore
    );
  }, [items, catalogEntries]);

  const primary = items[0];

  const aggregated = useMemo(() => {
    const skillsMap = new Map<string, boolean>();
    const envLinks: Array<{
      id: string;
      platform: ExploreActivityItem['card']['environments'][number]['platform'];
      platformLabel: string;
      title: string;
      url: string;
      handleOrDomain: string;
      verified: boolean;
    }> = [];

    for (const item of items) {
      const hasVerifiedEnv = item.card.environments.some(
        (e) => e.verificationStatus === 'verified'
      );
      for (const skill of item.card.detectedSkills || []) {
        skillsMap.set(skill, (skillsMap.get(skill) || false) || hasVerifiedEnv);
      }
      for (const env of item.card.environments) {
        envLinks.push({
          id: env.id,
          platform: env.platform,
          platformLabel: env.platformLabel,
          title: env.title,
          url: env.url,
          handleOrDomain: env.handleOrDomain,
          verified: env.verificationStatus === 'verified',
        });
      }
    }

    const skills = Array.from(skillsMap.entries()).map(([label, verified]) => ({
      label,
      verified,
    }));
    const primaryEnv = envLinks.find((e) => e.verified) || envLinks[0] || null;
    const isVerifiedAccount = envLinks.some((e) => e.verified);

    return { skills, envLinks, primaryEnv, isVerifiedAccount };
  }, [items]);

  if (!primary) return null;

  const followersDisplayed = primary.followersCount + (isFollowing ? 1 : 0);
  const primaryRoleSubtitle =
    primary.card.detectedRoles?.[0] ||
    primary.card.detectedRole ||
    resolvedRoleSkills[0]?.displayName ||
    'کنشگر رسانه‌ای شبکه اشراق';

  const handleOpenDirect = () => {
    if (onOpenDirectWithUser) {
      onOpenDirectWithUser({
        username: ownerUsername,
        fullName: primary.ownerFullName,
        initials: primary.ownerInitials,
        subtitle: `${primary.card.detectedRole} · ${primary.ownerCity}`,
        groupName: primary.ownerGroup,
        isVerified: aggregated.isVerifiedAccount,
      });
    } else {
      setActiveSheet('dm');
    }
  };

  const handleSendDm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dmInput.trim()) return;
    setDmInput('');
    setActiveSheet(null);
    onNotify('success', `پیام دایرکت به ${primary.ownerFullName} ارسال شد`);
  };

  const handleSendSynergy = (e: React.FormEvent) => {
    e.preventDefault();
    setSynergyNote('');
    setActiveSheet(null);
    onNotify(
      'success',
      `پیشنهاد هم‌افزایی برای ${primary.ownerFullName} ثبت شد`,
      `محور پیشنهادی: ${selectedSynergyTopic}`
    );
  };

  const handleSendReport = (e: React.FormEvent) => {
    e.preventDefault();
    setReportNote('');
    setActiveSheet(null);
    onNotify('info', 'گزارش تخلف ثبت شد', 'برای بررسی کارشناسان شبکه اشراق ارسال گردید.');
  };

  return (
    <div
      data-eshragh-module="ExploreUserProfilePage"
      data-eshragh-section={`UserProfile:${ownerUsername}`}
      className="motion-enter -mx-4 -mt-4 min-h-[calc(100dvh-140px)] bg-white pb-6"
    >
      {/* =====================================================================
          HERO COVER BANNER + CONCENTRIC ARCHED WHITE DOME + RINGED AVATAR
         ===================================================================== */}
      <section aria-label={`هدر پروفایل ${primary.ownerFullName}`} className="relative bg-white">
        <div className="relative h-[182px] w-full overflow-hidden bg-[#1D2356]">
          <div className="relative h-full w-full bg-gradient-to-br from-[#1C2152] via-[#273174] to-[#1A5A6C]">
            <svg
              aria-hidden="true"
              viewBox="0 0 450 182"
              preserveAspectRatio="none"
              className="h-full w-full opacity-20"
            >
              <defs>
                <linearGradient id="publicCoverGlow" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#D4AF37" stopOpacity="0.1" />
                </linearGradient>
              </defs>
              <circle cx="85" cy="30" r="95" fill="url(#publicCoverGlow)" />
              <circle cx="385" cy="125" r="110" fill="url(#publicCoverGlow)" />
              <path
                d="M 40 182 L 40 76 Q 95 26 150 76 L 150 182 M 300 182 L 300 66 Q 355 16 410 66 L 410 182"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="1.2"
                strokeOpacity="0.45"
              />
            </svg>
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/20" />

          {/* Floating top corner actions: Back to Explore + Synergy & Report */}
          <div className="absolute inset-x-3 top-3 flex items-center justify-between">
            <button
              type="button"
              onClick={onBack}
              aria-label="بازگشت به اکسپلور"
              className="inline-flex h-9 items-center gap-1 rounded-full bg-black/35 px-3 text-xs font-bold text-white backdrop-blur-md hover:bg-black/50 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
              <span>بازگشت</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveSheet('synergy')}
                aria-label="ارسال پیشنهاد هم‌افزایی"
                title="پیشنهاد هم‌افزایی"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md hover:bg-black/50 transition-colors"
              >
                <Handshake className="h-[17px] w-[17px]" />
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet('report')}
                aria-label="گزارش تخلف"
                title="گزارش تخلف"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md hover:bg-black/50 transition-colors"
              >
                <Flag className="h-[16px] w-[16px]" />
              </button>
            </div>
          </div>

          {/* Exact Concentric Circular White Arch Cutout (same geometry as MyPage) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 450 86"
            className="pointer-events-none absolute bottom-0 left-1/2 h-[86px] w-[450px] max-w-none -translate-x-1/2"
          >
            <path
              d="M 0,86 L 127.92,86 A 26,26 0 0,0 153.16,66.24 A 74,74 0 0,1 296.84,66.24 A 26,26 0 0,0 322.08,86 L 450,86 L 450,88 L 0,88 Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>

        {/* Centered Ringed Circular Avatar Concentric Inside the White Arch */}
        <div className="relative -mt-[64px] flex flex-col items-center px-5">
          <div className="relative h-[124px] w-[124px] rounded-full bg-white p-[4px] ring-[1.5px] ring-[#242760]/85">
            <div className="flex h-full w-full items-center justify-center rounded-full bg-brand-gradient text-3xl font-extrabold text-white">
              {primary.ownerInitials}
            </div>
          </div>

          {/* Centered Identity Block */}
          <div className="mt-3 flex flex-col items-center text-center">
            <h2 className="text-[19px] font-extrabold text-[#242760]">
              {primary.ownerFullName}
            </h2>
            <p className="mt-0.5 text-[13px] font-medium text-[#6C7182]">
              {primaryRoleSubtitle}
            </p>
            <div className="mt-1 inline-flex flex-wrap items-center justify-center gap-1.5 text-[12px] font-medium text-[#5A5F72]">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 fill-[#5A5F72] text-white shrink-0" />
                <span>{primary.ownerCity}</span>
              </span>
              <span aria-hidden="true">·</span>
              <bdi dir="ltr">@{ownerUsername}</bdi>
            </div>
          </div>

          {/* 3-Column Centered Metrics Row */}
          <div className="mt-5 grid w-full max-w-[300px] grid-cols-3 gap-2 text-center tabular-nums">
            <div className="flex flex-col items-center">
              <span className="text-[22px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(items.length)}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-[#757B8C]">فعالیت‌ها</span>
            </div>

            <div className="flex flex-col items-center">
              <span className="text-[22px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(followersDisplayed)}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-[#757B8C]">دنبال‌کننده</span>
            </div>

            <div className="flex flex-col items-center">
              <span className="text-[22px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(aggregated.envLinks.length)}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-[#757B8C]">محیط‌ها</span>
            </div>
          </div>

          {/* Two Equal-Width Side-by-Side Deep-Navy CTA Buttons */}
          <div className="mt-5 grid w-full max-w-[310px] grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onToggleFollow}
              aria-pressed={isFollowing}
              className={`flex h-[40px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13px] font-bold shadow-xs active:scale-[0.98] transition-all ${
                isFollowing
                  ? 'border border-[#242760] bg-[#F4F4F7] text-[#242760]'
                  : 'bg-[#242760] text-white hover:bg-[#1B1E4E]'
              }`}
            >
              {isFollowing ? (
                <UserCheck className="h-4 w-4 shrink-0" />
              ) : (
                <UserPlus className="h-4 w-4 shrink-0" />
              )}
              <span>{isFollowing ? 'دنبال شده' : 'فالو کردن'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenDirect}
              className="flex h-[40px] items-center justify-center gap-1.5 rounded-[10px] bg-[#242760] px-3 text-[13px] font-bold text-white shadow-xs hover:bg-[#1B1E4E] active:scale-[0.98] transition-all"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>پیام دایرکت</span>
            </button>
          </div>
        </div>

        {/* Horizontal 2-Tab Switcher over Hairline Divider */}
        <div className="mt-6 border-b border-[#E6E7EE] px-5">
          <div className="grid grid-cols-2">
            <button
              type="button"
              onClick={() => setActiveTab('activities')}
              className={`relative pb-2.5 text-center text-[13px] transition-colors ${
                activeTab === 'activities'
                  ? 'font-extrabold text-[#242760]'
                  : 'font-semibold text-[#8E93A4] hover:text-[#242760]/75'
              }`}
            >
              <span>فعالیت‌ها</span>
              {activeTab === 'activities' && (
                <span className="absolute bottom-0 left-1/2 h-[2.5px] w-16 -translate-x-1/2 rounded-full bg-[#242760]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('about')}
              className={`relative pb-2.5 text-center text-[13px] transition-colors ${
                activeTab === 'about'
                  ? 'font-extrabold text-[#242760]'
                  : 'font-semibold text-[#8E93A4] hover:text-[#242760]/75'
              }`}
            >
              <span>مهارت‌ها و پیوندها</span>
              {activeTab === 'about' && (
                <span className="absolute bottom-0 left-1/2 h-[2.5px] w-24 -translate-x-1/2 rounded-full bg-[#242760]" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          TAB 1: PUBLIC USER'S ACTIVITIES (3-Col Grid + Card List Toggle)
         ===================================================================== */}
      {activeTab === 'activities' && (
        <section
          aria-label={`فعالیت‌های ثبت‌شده ${primary.ownerFullName}`}
          className="px-4 pt-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[11px] font-semibold text-[#757B8C]">
              {toPersianDigits(items.length)} فعالیت منتشرشده · برای جزئیات لمس کنید
            </span>
            <div className="inline-flex rounded-[9px] bg-[#F4F4F7] p-0.5">
              <button
                type="button"
                onClick={() => setActivityLayout('grid')}
                aria-label="نمای شبکه‌ای ۳ ستونه"
                title="نمای شبکه‌ای"
                className={`flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors ${
                  activityLayout === 'grid'
                    ? 'bg-white text-[#242760] shadow-xs'
                    : 'text-[#8E93A4]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setActivityLayout('cards')}
                aria-label="نمای کارتی کامل"
                title="نمای کارتی کامل"
                className={`flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors ${
                  activityLayout === 'cards'
                    ? 'bg-white text-[#242760] shadow-xs'
                    : 'text-[#8E93A4]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {activityLayout === 'grid' ? (
            <div className="grid grid-cols-3 gap-2">
              {items.map((item, idx) => {
                const grad =
                  COVER_FALLBACK_GRADIENTS[idx % COVER_FALLBACK_GRADIENTS.length];
                const firstPlatform = item.card.environments[0]?.platform;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectActivityCard(item.id)}
                    className="group relative aspect-[3/3.6] w-full overflow-hidden rounded-[12px] bg-[#F4F4F7] text-start shadow-xs ring-1 ring-black/5 transition-transform active:scale-[0.98]"
                  >
                    {item.card.coverImageDataUrl ? (
                      <img
                        src={item.card.coverImageDataUrl}
                        alt={item.card.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${grad} p-2.5 text-white`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15 backdrop-blur-xs">
                            {firstPlatform ? (
                              renderPlatformIcon(firstPlatform, 'h-3.5 w-3.5 text-white')
                            ) : (
                              <Sparkles className="h-3.5 w-3.5 text-white" />
                            )}
                          </span>
                          <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold tabular-nums">
                            {toPersianDigits(item.card.environments.length)} محیط
                          </span>
                        </div>
                        <div>
                          <div className="line-clamp-2 text-[11px] font-extrabold leading-4">
                            {item.card.title}
                          </div>
                          <div className="mt-1 line-clamp-1 text-[9px] text-white/80">
                            {item.card.detectedRole || 'فعالیت رسانه‌ای'}
                          </div>
                        </div>
                      </div>
                    )}

                    {item.card.coverImageDataUrl && (
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-2 pt-6">
                        <div className="line-clamp-2 text-[10px] font-bold leading-3.5 text-white">
                          {item.card.title}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  onClick={() => onSelectActivityCard(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectActivityCard(item.id);
                    }
                  }}
                  className="cursor-pointer rounded-[14px] border border-[#E6E7EE] bg-white p-3.5 space-y-3 hover:border-[#242760]/40 transition-colors"
                >
                  <h4 className="text-[14px] font-bold text-[#242760] leading-6">
                    {item.card.title}
                  </h4>

                  {item.card.coverImageDataUrl && (
                    <ActivityCoverPreview
                      src={item.card.coverImageDataUrl}
                      title={item.card.title}
                      heightClassName="h-40"
                      onZoom={(src, title) => setLightboxImage({ src, title })}
                    />
                  )}

                  <p className="text-xs font-normal text-[#2D3142] leading-6 line-clamp-3">
                    {item.card.summary}
                  </p>

                  <ActivityCardSpecs card={item.card} showSkillsInline />

                  <div className="flex items-center justify-between gap-2 border-t border-[#ECEEF4] pt-2.5 text-xs font-bold text-[#242760]">
                    <span className="inline-flex items-center gap-1.5">
                      <Handshake className="h-4 w-4 text-brand-tertiary" />
                      <span>مشاهده جزئیات کامل و پیشنهاد همکاری</span>
                    </span>
                    <ChevronLeft className="h-4 w-4 shrink-0" />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =====================================================================
          TAB 2: ROLE-SKILLS, PRIMARY ENVIRONMENT LINK, GROUP & ACTIONS
         ===================================================================== */}
      {activeTab === 'about' && (
        <section aria-label="مهارت‌ها و پیوندهای کاربر" className="px-4 pt-4 space-y-4">
          {/* Quick Interactive Actions Row */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleOpenDirect}
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[12px] bg-[#F4F4F7] px-2 py-2 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>پیام دایرکت</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet('synergy')}
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[12px] bg-[#F4F4F7] px-2 py-2 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <Handshake className="h-4 w-4 shrink-0 text-brand-gold" />
              <span>هم‌افزایی</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet('report')}
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[12px] bg-[#F4F4F7] px-2 py-2 text-[11px] font-bold text-[#5A5F72] hover:text-status-red transition-colors"
            >
              <Flag className="h-4 w-4 shrink-0" />
              <span>گزارش تخلف</span>
            </button>
          </div>

          {/* Role-Skills Carousel */}
          {resolvedRoleSkills.length > 0 && (
            <div className="space-y-2 rounded-[12px] bg-[#F4F4F7] p-3.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#111322]">
                <Award className="h-4 w-4 text-brand-gold" />
                <span>نقش-مهارت‌ها</span>
              </div>
              {(() => {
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
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs hover:bg-[#ECEEF6] transition-colors cursor-pointer"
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
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs hover:bg-[#ECEEF6] transition-colors cursor-pointer"
                          >
                            <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                            <span>{rs.displayName}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Primary Activity Environment Link */}
          {aggregated.primaryEnv && (
            <div className="space-y-2 rounded-[12px] bg-[#F4F4F7] p-3.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#111322]">
                <Link2 className="h-4 w-4 text-[#242760]" />
                <span>محیط فعالیت واقعی</span>
              </div>
              <a
                href={aggregated.primaryEnv.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-[10px] bg-white px-3 py-2.5 text-xs font-bold text-[#242760] shadow-2xs hover:bg-[#FAFBFD]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#F4F4F7] text-[#242760]">
                    {renderPlatformIcon(aggregated.primaryEnv.platform, 'h-4 w-4')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{aggregated.primaryEnv.title}</div>
                    <div className="text-[10px] font-normal text-[#757B8C] truncate">
                      {aggregated.primaryEnv.platformLabel} ·{' '}
                      <bdi dir="ltr">{aggregated.primaryEnv.handleOrDomain}</bdi>
                    </div>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#757B8C]" />
              </a>
            </div>
          )}

          {/* Group Membership */}
          {primary.ownerGroup && (
            <div className="space-y-2 rounded-[12px] bg-[#F4F4F7] p-3.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#111322]">
                <Building2 className="h-4 w-4 text-[#242760]" />
                <span>عضویت در گروه و تشکل</span>
              </div>
              {(() => {
                const isOfficialOrg =
                  resolveGroupProfile(primary.ownerGroup).entityKind === 'official_org';
                return (
                  <button
                    type="button"
                    onClick={() => onOpenGroupProfile?.(primary.ownerGroup)}
                    title={isOfficialOrg ? 'تشکل رسمی' : 'گروه'}
                    className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs transition-colors cursor-pointer ${
                      isOfficialOrg
                        ? 'bg-ui-gold-soft/75 hover:bg-ui-gold-soft'
                        : 'bg-white hover:bg-[#ECEEF6]'
                    }`}
                  >
                    {isOfficialOrg ? (
                      <OfficialOrgIcon className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                    ) : (
                      <Users className="h-3.5 w-3.5 shrink-0 text-[#242760]" />
                    )}
                    <span>{primary.ownerGroup}</span>
                    <ChevronLeft className="h-3 w-3 shrink-0 text-[#757B8C]" />
                  </button>
                );
              })()}
            </div>
          )}
        </section>
      )}

      {/* Centered Modals: DM / Synergy / Report */}
      {activeSheet === 'dm' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242760]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-white p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#242760]">
                ارسال پیام دایرکت به {primary.ownerFullName}
              </h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-[#757B8C] hover:bg-[#F4F4F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSendDm} className="space-y-3">
              <textarea
                rows={3}
                value={dmInput}
                onChange={(e) => setDmInput(e.target.value)}
                placeholder="پیام خود را بنویسید..."
                className="w-full rounded-[10px] border border-[#DFDFEA] bg-white p-3 text-xs text-[#222437]"
              />
              <button
                type="submit"
                disabled={!dmInput.trim()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#242760] px-4 text-sm font-bold text-white disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>ارسال پیام</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {activeSheet === 'synergy' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242760]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-white p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#242760]">پیشنهاد هم‌افزایی</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-[#757B8C] hover:bg-[#F4F4F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSendSynergy} className="space-y-3">
              <div className="space-y-2">
                {SYNERGY_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setSelectedSynergyTopic(topic)}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded-[10px] border px-3 text-xs text-start ${
                      selectedSynergyTopic === topic
                        ? 'border-[#242760] bg-[#F4F4F7] font-bold text-[#242760]'
                        : 'border-[#DFDFEA] bg-white text-[#222437]'
                    }`}
                  >
                    <span>{topic}</span>
                    {selectedSynergyTopic === topic && (
                      <Check className="h-4 w-4 shrink-0 text-[#242760]" />
                    )}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={synergyNote}
                onChange={(e) => setSynergyNote(e.target.value)}
                placeholder="توضیح کوتاه (اختیاری)..."
                className="w-full rounded-[10px] border border-[#DFDFEA] bg-white p-3 text-xs text-[#222437]"
              />
              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#242760] px-4 text-sm font-bold text-white"
              >
                <Handshake className="h-4 w-4" />
                <span>ارسال پیشنهاد هم‌افزایی</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {activeSheet === 'report' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242760]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-white p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-status-red">گزارش تخلف</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-[#757B8C] hover:bg-[#F4F4F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSendReport} className="space-y-3">
              <div className="space-y-2">
                {REPORT_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSelectedReportReason(reason)}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded-[10px] border px-3 text-xs text-start ${
                      selectedReportReason === reason
                        ? 'border-status-red bg-ui-red-soft font-bold text-status-red'
                        : 'border-[#DFDFEA] bg-white text-[#222437]'
                    }`}
                  >
                    <span>{reason}</span>
                    {selectedReportReason === reason && (
                      <Check className="h-4 w-4 shrink-0 text-status-red" />
                    )}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="توضیحات تکمیلی (اختیاری)..."
                className="w-full rounded-[10px] border border-[#DFDFEA] bg-white p-3 text-xs text-[#222437]"
              />
              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-status-red px-4 text-sm font-bold text-white"
              >
                <Flag className="h-4 w-4" />
                <span>ثبت گزارش تخلف</span>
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
            onSelectActivityCard(act.itemId || act.cardId);
          }}
        />
      )}

      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage?.src || null}
        title={lightboxImage?.title || primary.card.title}
        subtitle={`${primary.ownerFullName} · @${ownerUsername}`}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};
