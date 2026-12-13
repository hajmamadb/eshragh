import React, { useState } from 'react';
import {
  Activity,
  Archive,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  Paperclip,
  Percent,
  Sparkles,
  Tag,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  AUDIENCE_OPTIONS,
  EXPERIENCE_OPTIONS,
  PARTICIPATION_OPTIONS,
} from '../../data/activity-catalog';
import { toPersianDigits } from '../../lib/normalization';
import {
  ActivityEnvironmentItem,
  ProfileActivityCard,
} from '../../types/activity';
import {
  ACTIVITY_PULSE_LABELS,
  isSocialOrMessengerPlatform,
} from './ChannelMetricsDetectorModal';
import {
  formatPersianMetric,
  getMediaCategoryLabel,
  renderMediaCategoryIcon,
  renderPlatformIcon,
} from './LinkActivityIntroSection';

interface ProfileActivityCardsSectionProps {
  cards: ProfileActivityCard[];
  onOpenMetricsDetector?: (cardId: string, environmentId: string) => void;
  onArchiveCard?: (cardId: string) => void;
  onRestoreCard?: (cardId: string) => void;
}

export const ProfileActivityCardsSection: React.FC<ProfileActivityCardsSectionProps> = ({
  cards,
  onOpenMetricsDetector,
  onArchiveCard,
  onRestoreCard,
}) => {
  const [showArchived, setShowArchived] = useState(false);
  if (cards.length === 0) return null;

  const activeCards = cards.filter((card) => !card.archivedAt);
  const archivedCount = cards.length - activeCards.length;
  const visibleCards = showArchived ? cards : activeCards;
  const allEnvironments: Array<{
    cardId: string;
    cardTitle: string;
    env: ActivityEnvironmentItem;
  }> = activeCards.flatMap((card) =>
    card.environments.map((env) => ({
      cardId: card.id,
      cardTitle: card.title,
      env,
    }))
  );

  return (
    <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4">
      {/* Header */}
      <div className="border-b border-ui-border pb-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-brand-primary">
            کارت‌های فعالیت ثبت‌شده
          </h2>
          <span className="text-xs font-medium text-status-gray tabular-nums">
            {toPersianDigits(activeCards.length)} کارت فعال · {toPersianDigits(allEnvironments.length)} محیط
          </span>
        </div>
        {archivedCount > 0 && (
          <button
            type="button"
            aria-pressed={showArchived}
            onClick={() => setShowArchived((current) => !current)}
            className="mt-2 rounded-[8px] border border-ui-border px-2.5 py-1.5 text-[11px] font-bold text-status-gray hover:bg-ui-subtle"
          >
            {showArchived ? 'پنهان‌کردن بایگانی' : `نمایش بایگانی (${toPersianDigits(archivedCount)})`}
          </button>
        )}
        <p className="mt-1 text-xs font-normal text-status-gray">
          اطلاعات استاندارد هر کارت فعالیت شامل عنوان، توضیحات، مهارت و قالب، مخاطب، لینک و بازه
          زمانی به‌صورت یکجا نگهداری می‌شود.
        </p>
      </div>

      {/* Activity Cards Stack */}
      <div className="divide-y divide-ui-border">
        {visibleCards.map((card) => {
          const detectedRole = card.detectedRole || card.roleHint || 'کنشگر رسانه‌ای';
          const detectedSkills = Array.isArray(card.detectedSkills)
            ? card.detectedSkills
            : [];
          const contentTopics = Array.isArray(card.contentTopics)
            ? card.contentTopics
            : [];
          const outputs = Array.isArray(card.outputs) ? card.outputs : [];
          const audienceLabels = Array.isArray(card.audiences)
            ? card.audiences
                .map((a) => AUDIENCE_OPTIONS.find((opt) => opt.id === a)?.label || a)
                .filter(Boolean)
            : [];
          const mediaAttachments = Array.isArray(card.mediaAttachments)
            ? card.mediaAttachments
            : [];
          const expLabel =
            EXPERIENCE_OPTIONS.find((e) => e.id === card.experience)?.label ||
            'ثبت نشده';

          const firstSocialEnvId = card.environments.find((e) =>
            isSocialOrMessengerPlatform(e.platform)
          )?.id;

          return (
            <article
              key={card.id}
              className={`py-4 first:pt-0 last:pb-0 space-y-3 ${card.archivedAt ? 'opacity-75' : ''}`}
            >
              {/* Top Row */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-status-gray">
                    {card.archivedAt
                      ? 'بایگانی‌شده · '
                      : ''}
                    {card.source === 'ai_approved'
                      ? 'تأیید مستقیم پیش‌نمایش هوشمند'
                      : 'اصلاح و منتشرشده توسط شما'}
                    {card.roleHint ? ` · ${card.roleHint}` : ''}
                  </div>
                  <h3 className="mt-0.5 text-sm font-bold text-brand-primary">
                    {card.title}
                  </h3>
                </div>

                {card.archivedAt && onRestoreCard ? (
                  <button
                    type="button"
                    onClick={() => onRestoreCard(card.id)}
                    aria-label={`بازیابی کارت ${card.title} از بایگانی`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-primary-soft hover:text-brand-primary transition-colors duration-200"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                ) : !card.archivedAt && onArchiveCard ? (
                  <button
                    type="button"
                    onClick={() => onArchiveCard(card.id)}
                    aria-label={`بایگانی کارت ${card.title}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle hover:text-brand-primary transition-colors duration-200"
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              {card.coverImageDataUrl && (
                <div className="overflow-hidden rounded-[12px] border border-ui-border bg-ui-subtle">
                  <img
                    src={card.coverImageDataUrl}
                    alt={`تصویر شاخص ${card.title}`}
                    className="h-40 w-full object-cover"
                  />
                </div>
              )}

              <p className="text-xs font-normal text-brand-text">{card.summary}</p>

              {/* Tile 1: Role, Specialty, Tendency & Skills */}
              <div className="rounded-[12px] bg-ui-subtle p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Award className="h-4 w-4 text-brand-gold" />
                  <span>نقش، تخصص، گرایش و مهارت</span>
                </div>

                <div className="space-y-1 text-xs">
                  <div>
                    <span className="font-bold text-brand-primary">نقش‌ها: </span>
                    <span className="font-bold text-brand-text">
                      {(card.detectedRoles && card.detectedRoles.length > 0
                        ? card.detectedRoles
                        : [detectedRole]
                      ).join(' · ')}
                    </span>
                  </div>
                  {card.detectedSpecialty && (
                    <div>
                      <span className="font-bold text-brand-primary">تخصص: </span>
                      <span className="font-medium text-brand-text">
                        {card.detectedSpecialty}
                      </span>
                    </div>
                  )}
                  {card.detectedTendency && (
                    <div className="flex items-center gap-1">
                      <Compass className="h-3.5 w-3.5 text-brand-tertiary shrink-0" />
                      <span className="font-bold text-brand-primary">گرایش: </span>
                      <span className="font-medium text-brand-text">
                        {card.detectedTendency}
                      </span>
                    </div>
                  )}
                  {detectedSkills.length > 0 && (
                    <p className="pt-1 text-xs font-normal text-status-gray">
                      <strong className="font-bold text-brand-primary">مهارت‌ها: </strong>
                      {detectedSkills.join(' · ')}
                    </p>
                  )}
                  {outputs.length > 0 && (
                    <p className="text-xs font-normal text-status-gray">
                      <strong className="font-bold text-brand-primary">قالب و خروجی‌ها: </strong>
                      {outputs.join(' · ')}
                    </p>
                  )}
                  {audienceLabels.length > 0 && (
                    <p className="text-xs font-normal text-status-gray">
                      <strong className="font-bold text-brand-primary">مخاطب: </strong>
                      {audienceLabels.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              {(card.startDate || card.endDate) && (
                <div className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                    <Calendar className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>تاریخ شروع و پایان</span>
                  </span>
                  <span className="font-bold text-brand-text tabular-nums">
                    {card.startDate ? `از ${toPersianDigits(card.startDate)}` : 'شروع نامشخص'} تا{' '}
                    {card.endDate ? toPersianDigits(card.endDate) : 'ادامه دارد'}
                  </span>
                </div>
              )}

              {/* Attached Media Files */}
              {mediaAttachments.length > 0 && (
                <div className="rounded-[12px] bg-ui-subtle p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                    <Paperclip className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>پیوست‌های رسانه‌ای ({toPersianDigits(mediaAttachments.length)})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {mediaAttachments.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-ui-border bg-brand-surface px-2 py-1 text-[11px] text-brand-text"
                      >
                        {renderMediaCategoryIcon(att.category, 'h-3 w-3 text-brand-tertiary')}
                        <span className="max-w-[140px] truncate">{att.name}</span>
                        <span className="text-status-gray">
                          ({getMediaCategoryLabel(att.category)})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Tile 2: Content Topics */}
              <div className="rounded-[12px] bg-ui-subtle p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Tag className="h-4 w-4 text-brand-tertiary" />
                  <span>موضوع محتوایی فعالیت</span>
                </div>
                <p className="text-xs font-medium text-brand-text">
                  {contentTopics.length > 0 ? contentTopics.join(' · ') : 'ثبت نشده'}
                </p>
              </div>

              {/* Tile 3 & 4: Separated Experience (+ basis) & Participation (+ basis) */}
              <div className="grid grid-cols-1 gap-2.5">
                <div className="rounded-[12px] border border-ui-border p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-brand-primary">
                      <Clock className="h-3.5 w-3.5 text-brand-tertiary" />
                      <span>سابقه فعالیت</span>
                    </span>
                    <span className="font-bold text-brand-primary">{expLabel}</span>
                  </div>
                  {card.experienceBasis && (
                    <p className="text-[11px] font-normal text-status-gray">
                      <strong className="font-bold text-brand-text">مبنای تشخیص: </strong>
                      {card.experienceBasis}
                    </p>
                  )}
                </div>

                <div className="rounded-[12px] border border-ui-border p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-brand-primary">
                      <Briefcase className="h-3.5 w-3.5 text-brand-tertiary" />
                      <span>نوع مشارکت</span>
                    </span>
                    <span className="font-bold text-brand-primary">
                      {card.participationTypes
                        .map((p) => PARTICIPATION_OPTIONS.find((o) => o.id === p)?.label || p)
                        .join(' · ')}
                    </span>
                  </div>
                  {card.participationBasis && (
                    <p className="text-[11px] font-normal text-status-gray">
                      <strong className="font-bold text-brand-text">مبنای تشخیص: </strong>
                      {card.participationBasis}
                    </p>
                  )}
                </div>
              </div>

              {/* Card Environments & Per-Link Metrics */}
              {card.environments.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-ui-border">
                  <div className="text-xs font-bold text-brand-primary">
                    محیط‌های فعالیت و آمار اختصاصی هر لینک
                  </div>

                  {card.environments.map((env) => {
                    const isSocial = isSocialOrMessengerPlatform(env.platform);
                    const envMetrics =
                      env.metrics ||
                      (isSocial && env.id === firstSocialEnvId
                        ? card.channelMetrics
                        : undefined);

                    const membersFormatted = formatPersianMetric(envMetrics?.membersCount);
                    const viewsFormatted = formatPersianMetric(
                      envMetrics?.avgViewsLast30Posts
                    );
                    const postsFormatted = formatPersianMetric(
                      envMetrics?.avgPostsLastWeek
                    );
                    const pulseInfo =
                      envMetrics?.activityPulse && envMetrics.activityPulse !== 'unknown'
                        ? ACTIVITY_PULSE_LABELS[envMetrics.activityPulse]
                        : null;

                    return (
                      <div
                        key={env.id}
                        className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-brand-surface text-brand-primary border border-ui-border">
                            {renderPlatformIcon(env.platform, 'h-4 w-4')}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-brand-primary truncate">
                              {env.title}
                            </div>
                            <a
                              href={env.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-status-gray hover:text-brand-primary max-w-full"
                            >
                              <bdi dir="ltr" className="truncate max-w-[190px]">
                                {env.handleOrDomain}
                              </bdi>
                              <span>· {env.platformLabel}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          </div>
                        </div>

                        {isSocial && (
                          <>
                            <div className="grid grid-cols-3 gap-2 rounded-[8px] bg-brand-surface p-2 text-center border border-ui-border">
                              <div>
                                <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                                  <Users className="h-3 w-3 text-brand-tertiary" />
                                  <span>ممبرها</span>
                                </div>
                                <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                                  {membersFormatted || '—'}
                                </div>
                              </div>
                              <div className="border-x border-ui-border">
                                <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                                  <Eye className="h-3 w-3 text-brand-tertiary" />
                                  <span>بازدید ۳۰ پست</span>
                                </div>
                                <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                                  {viewsFormatted || '—'}
                                </div>
                              </div>
                              <div>
                                <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                                  <BarChart3 className="h-3 w-3 text-brand-tertiary" />
                                  <span>پست هفتگی</span>
                                </div>
                                <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                                  {postsFormatted || '—'}
                                </div>
                              </div>
                            </div>

                            {(envMetrics?.engagementRate || pulseInfo) && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray">
                                {envMetrics?.engagementRate && (
                                  <span className="inline-flex items-center gap-1 font-medium text-brand-primary tabular-nums">
                                    <Percent className="h-3 w-3 text-brand-tertiary" />
                                    <span>
                                      تعامل:{' '}
                                      <bdi dir="ltr">
                                        {toPersianDigits(envMetrics.engagementRate)}
                                      </bdi>
                                    </span>
                                  </span>
                                )}
                                {pulseInfo && (
                                  <span className="inline-flex items-center gap-1 font-medium text-brand-text">
                                    <Activity className="h-3 w-3 text-brand-tertiary" />
                                    <span>{pulseInfo.label}</span>
                                  </span>
                                )}
                              </div>
                            )}

                            {onOpenMetricsDetector && (
                              <button
                                type="button"
                                onClick={() => onOpenMetricsDetector(card.id, env.id)}
                                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
                              >
                                <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
                                <span>تشخیص هوشمند / ثبت آمار</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
