import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  ChevronLeft,
  ExternalLink,
  Flag,
  Handshake,
  Link2,
  MapPin,
  MessageCircle,
  Send,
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
    <div className="motion-enter space-y-4">
      {/* Top Back Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3.5 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
        >
          <ArrowRight className="h-4 w-4" />
          <span>بازگشت به اکسپلور</span>
        </button>

        <span className="text-xs font-medium text-status-gray">
          پروفایل کنشگر
        </span>
      </div>

      {/* Social Profile Header */}
      <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4">
        <div className="flex items-start gap-3">
          <div className="relative shrink-0">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-gradient text-2xl font-bold text-brand-surface">
              {primary.ownerInitials}
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-base font-bold text-brand-primary truncate">
              {primary.ownerFullName}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-status-gray">
              <bdi dir="ltr" className="font-medium">
                @{ownerUsername}
              </bdi>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>{primary.ownerCity}</span>
              </span>
            </div>

            <div className="flex items-center gap-3 pt-1 text-xs text-status-gray tabular-nums">
              <span>
                <strong className="font-bold text-brand-primary">
                  {toPersianDigits(items.length)}
                </strong>{' '}
                فعالیت
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-bold text-brand-primary">
                  {toPersianDigits(followersDisplayed)}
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

        {/* 4 Social Action Buttons */}
        <div className="grid grid-cols-4 gap-2 pt-1">
          <button
            type="button"
            onClick={onToggleFollow}
            aria-pressed={isFollowing}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[12px] border px-1.5 py-2 text-[11px] transition-colors duration-200 ${
              isFollowing
                ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                : 'border-ui-border-strong bg-ui-primary-soft font-bold text-brand-primary'
            }`}
          >
            {isFollowing ? (
              <UserCheck className="h-4 w-4 shrink-0" />
            ) : (
              <UserPlus className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate leading-none">
              {isFollowing ? 'دنبال شده' : 'فالو کردن'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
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
            }}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[12px] border border-ui-border-strong bg-brand-surface px-1.5 py-2 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
          >
            <MessageCircle className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span className="truncate leading-none">پیام دایرکت</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet('synergy')}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[12px] border border-ui-border-strong bg-brand-surface px-1.5 py-2 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
          >
            <Handshake className="h-4 w-4 shrink-0 text-brand-gold" />
            <span className="truncate leading-none">هم‌افزایی</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSheet('report')}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[12px] border border-ui-border bg-brand-surface px-1.5 py-2 text-[11px] font-medium text-status-gray hover:text-status-red transition-colors duration-200"
          >
            <Flag className="h-4 w-4 shrink-0" />
            <span className="truncate leading-none">گزارش تخلف</span>
          </button>
        </div>

        {/* Role-Skills Smooth Right-Sliding Carousel */}
        {resolvedRoleSkills.length > 0 && (
          <div className="space-y-2 border-t border-ui-border pt-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Award className="h-4 w-4 text-brand-gold" />
              <span>نقش مهارت</span>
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
            })()}
          </div>
        )}

        {/* Single Primary Real Activity Environment Link */}
        {aggregated.primaryEnv && (
          <div className="space-y-2 border-t border-ui-border pt-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Link2 className="h-4 w-4 text-brand-tertiary" />
              <span>لینک ارجاع به محیط فعالیت واقعی</span>
            </div>
            <a
              href={aggregated.primaryEnv.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-ui-subtle px-2.5 py-2 text-xs font-bold text-brand-primary hover:underline"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary">
                  {renderPlatformIcon(aggregated.primaryEnv.platform, 'h-3.5 w-3.5')}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate">{aggregated.primaryEnv.title}</div>
                  <div className="text-[10px] font-normal text-status-gray truncate">
                    {aggregated.primaryEnv.platformLabel} ·{' '}
                    <bdi dir="ltr">{aggregated.primaryEnv.handleOrDomain}</bdi>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <ExternalLink className="h-3.5 w-3.5 text-status-gray" />
              </div>
            </a>
          </div>
        )}

        {/* Group Membership */}
        <div className="space-y-2 border-t border-ui-border pt-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
            <Building2 className="h-4 w-4 text-brand-tertiary" />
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
                <span>{primary.ownerGroup}</span>
                <ChevronLeft className="h-3 w-3 shrink-0 text-status-gray" />
              </button>
            );
          })()}
        </div>
      </section>

      {/* Owner's Activity Cards */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-brand-primary">
          فعالیت‌های ثبت‌شده {primary.ownerFullName}
        </h3>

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
            className="cursor-pointer rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3 hover:border-brand-primary/40 transition-colors duration-200"
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-sm font-bold text-brand-primary leading-7">
                {item.card.title}
              </h4>
            </div>

            {item.card.coverImageDataUrl && (
              <ActivityCoverPreview
                src={item.card.coverImageDataUrl}
                title={item.card.title}
                heightClassName="h-44"
                onZoom={(src, title) => setLightboxImage({ src, title })}
              />
            )}

            <p className="text-xs font-normal text-brand-text leading-6 line-clamp-3">
              {item.card.summary}
            </p>

            <ActivityCardSpecs card={item.card} showSkillsInline />

            <div className="flex items-center justify-between gap-2 border-t border-ui-border pt-2.5 text-xs font-bold text-brand-primary">
              <span className="inline-flex items-center gap-1.5">
                <Handshake className="h-4 w-4 text-brand-tertiary" />
                <span>مشاهده جزئیات کامل و پیشنهاد همکاری</span>
              </span>
              <ChevronLeft className="h-4 w-4 shrink-0" />
            </div>
          </article>
        ))}
      </section>

      {/* Centered Modals: DM / Synergy / Report */}
      {activeSheet === 'dm' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brand-primary">
                ارسال پیام دایرکت به {primary.ownerFullName}
              </h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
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
                className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text"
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
      )}

      {activeSheet === 'synergy' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brand-primary">پیشنهاد هم‌افزایی</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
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
                    className={`flex min-h-[44px] w-full items-center rounded-[10px] border px-3 text-xs text-start ${
                      selectedSynergyTopic === topic
                        ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                        : 'border-ui-border bg-brand-surface text-brand-text'
                    }`}
                  >
                    {topic}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={synergyNote}
                onChange={(e) => setSynergyNote(e.target.value)}
                placeholder="توضیح کوتاه (اختیاری)..."
                className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text"
              />
              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-status-red">گزارش تخلف</h3>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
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
                    className={`flex min-h-[44px] w-full items-center rounded-[10px] border px-3 text-xs text-start ${
                      selectedReportReason === reason
                        ? 'border-status-red bg-ui-red-soft font-bold text-status-red'
                        : 'border-ui-border bg-brand-surface text-brand-text'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="توضیحات تکمیلی (اختیاری)..."
                className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text"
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
