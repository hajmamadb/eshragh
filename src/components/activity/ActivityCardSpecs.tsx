import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Eye,
  Layers,
  Paperclip,
  Tag,
  Users,
} from 'lucide-react';
import {
  ACTIVITY_CATEGORIES,
  AUDIENCE_OPTIONS,
  EXPERIENCE_OPTIONS,
  PARTICIPATION_OPTIONS,
} from '../../data/activity-catalog';
import { toPersianDigits } from '../../lib/normalization';
import { ProfileActivityCard } from '../../types/activity';
import { isSocialOrMessengerPlatform } from '../../features/activity-registration/ChannelMetricsDetectorModal';
import { formatPersianMetric } from '../../features/activity-registration/LinkActivityIntroSection';

interface ActivityCardSpecsProps {
  card: ProfileActivityCard;
  defaultExpanded?: boolean;
  showSkillsInline?: boolean;
}

export const ActivityCardSpecs: React.FC<ActivityCardSpecsProps> = ({
  card,
  defaultExpanded = false,
  showSkillsInline = true,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const cardRoles =
    card.detectedRoles && card.detectedRoles.length > 0
      ? card.detectedRoles
      : [card.detectedRole || card.roleHint || 'کنشگر رسانه‌ای'];

  const expLabel = EXPERIENCE_OPTIONS.find((e) => e.id === card.experience)?.label;
  const participationLabels = card.participationTypes
    .map((p) => PARTICIPATION_OPTIONS.find((o) => o.id === p)?.label || p)
    .filter(Boolean);
  const audienceLabels = card.audiences
    .map((a) => AUDIENCE_OPTIONS.find((o) => o.id === a)?.label || a)
    .filter(Boolean);
  const categoryLabels = card.categories
    .map((c) => ACTIVITY_CATEGORIES.find((o) => o.id === c)?.title || c)
    .filter(Boolean);

  const primarySocialEnv = card.environments.find((e) =>
    isSocialOrMessengerPlatform(e.platform)
  );
  const metrics = primarySocialEnv?.metrics || card.channelMetrics;
  const membersFmt = formatPersianMetric(metrics?.membersCount);
  const viewsFmt = formatPersianMetric(metrics?.avgViewsLast30Posts);
  const postsFmt = formatPersianMetric(metrics?.avgPostsLastWeek);
  const hasMetrics = Boolean(membersFmt || viewsFmt || postsFmt);

  const hasExtraSpecs = Boolean(
    card.detectedTendency ||
      categoryLabels.length > 0 ||
      card.outputs.length > 0 ||
      card.contentTopics.length > 0 ||
      card.startDate ||
      card.endDate ||
      (card.mediaAttachments && card.mediaAttachments.length > 0)
  );

  return (
    <div className="space-y-3">
      {/* Unboxed Editorial Role, Specialty & Core Specs */}
      <div className="border-t border-ui-border pt-3 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1 font-bold text-brand-primary">
            <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
            <span>{cardRoles.join(' · ')}</span>
          </span>
          {card.detectedSpecialty && (
            <>
              <span aria-hidden="true" className="text-status-gray">
                ·
              </span>
              <span className="text-[11px] font-medium text-status-gray">
                {card.detectedSpecialty}
              </span>
            </>
          )}
        </div>

        {/* Clean 2-Column Scannable Specs Grid */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-ui-border/70 pt-2.5 text-[11px]">
          {participationLabels.length > 0 && (
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-status-gray">
                <Briefcase className="h-3 w-3 shrink-0 text-brand-tertiary" />
                <span>مشارکت</span>
              </dt>
              <dd className="mt-0.5 truncate font-bold text-brand-text">
                {participationLabels.slice(0, 2).join(' · ')}
              </dd>
            </div>
          )}

          {expLabel && (
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-status-gray">
                <Clock className="h-3 w-3 shrink-0 text-brand-tertiary" />
                <span>سابقه</span>
              </dt>
              <dd className="mt-0.5 truncate font-bold text-brand-text tabular-nums">{expLabel}</dd>
            </div>
          )}

          {audienceLabels.length > 0 && (
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-status-gray">
                <Users className="h-3 w-3 shrink-0 text-brand-tertiary" />
                <span>مخاطبان</span>
              </dt>
              <dd className="mt-0.5 truncate font-bold text-brand-text">
                {audienceLabels.slice(0, 2).join('، ')}
              </dd>
            </div>
          )}

          {(card.outputs.length > 0 || categoryLabels.length > 0) && (
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-status-gray">
                <Layers className="h-3 w-3 shrink-0 text-brand-tertiary" />
                <span>{card.outputs.length > 0 ? 'قالب و خروجی' : 'حوزه'}</span>
              </dt>
              <dd className="mt-0.5 truncate font-bold text-brand-text">
                {card.outputs.length > 0
                  ? card.outputs.slice(0, 2).join('، ')
                  : categoryLabels.slice(0, 2).join('، ')}
              </dd>
            </div>
          )}
        </dl>

        {/* Clean Inline Skills Line (No Pill Soup) */}
        {showSkillsInline && card.detectedSkills.length > 0 && (
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 border-t border-ui-border/70 pt-2 text-[11px]">
            <span className="font-bold text-brand-primary shrink-0">مهارت‌ها:</span>
            <span className="font-medium text-brand-text leading-6">
              {card.detectedSkills.join(' · ')}
            </span>
          </div>
        )}

        {/* Expandable Additional Details */}
        {hasExtraSpecs && (
          <div className="pt-0.5">
            {expanded && (
              <div className="motion-enter space-y-2 border-t border-ui-border/70 pt-2.5 text-[11px]">
                {card.detectedTendency && (
                  <div className="flex items-start gap-1.5 text-brand-text">
                    <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                    <span>
                      <strong className="font-bold text-brand-primary">گرایش: </strong>
                      {card.detectedTendency}
                    </span>
                  </div>
                )}

                {categoryLabels.length > 0 && (
                  <div className="flex items-start gap-1.5 text-brand-text">
                    <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                    <span>
                      <strong className="font-bold text-brand-primary">دسته‌ها: </strong>
                      {categoryLabels.join(' · ')}
                    </span>
                  </div>
                )}

                {card.contentTopics.length > 0 && (
                  <div className="flex items-start gap-1.5 text-brand-text">
                    <Tag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                    <span>
                      <strong className="font-bold text-brand-primary">موضوعات: </strong>
                      {card.contentTopics.join(' · ')}
                    </span>
                  </div>
                )}

                {(card.startDate || card.endDate) && (
                  <div className="flex items-center gap-1.5 text-status-gray tabular-nums">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                    <span>
                      {card.startDate ? `از ${toPersianDigits(card.startDate)}` : 'شروع نامشخص'} تا{' '}
                      {card.endDate ? toPersianDigits(card.endDate) : 'ادامه دارد'}
                    </span>
                  </div>
                )}

                {card.mediaAttachments && card.mediaAttachments.length > 0 && (
                  <div className="flex items-start gap-1.5 text-brand-text">
                    <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                    <span className="tabular-nums">
                      <strong className="font-bold text-brand-primary">
                        {toPersianDigits(card.mediaAttachments.length)} پیوست:{' '}
                      </strong>
                      {card.mediaAttachments.map((a) => a.name).join('، ')}
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => !prev);
              }}
              aria-expanded={expanded}
              className="mt-1 inline-flex min-h-[44px] items-center gap-1 text-[11px] font-bold text-brand-primary hover:underline"
            >
              <span>{expanded ? 'بستن جزئیات تکمیلی' : 'مشاهده جزئیات تکمیلی کارت'}</span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Compact Channel Metrics Hairline Strip */}
      {hasMetrics && (
        <div className="grid grid-cols-3 border-y border-ui-border py-2.5 text-center">
          <div className="px-1">
            <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
              <Users className="h-3 w-3 text-brand-tertiary" />
              <span>ممبرها</span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
              {membersFmt || '—'}
            </div>
          </div>

          <div className="border-x border-ui-border px-1">
            <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
              <Eye className="h-3 w-3 text-brand-tertiary" />
              <span>بازدید ۳۰ پست</span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
              {viewsFmt || '—'}
            </div>
          </div>

          <div className="px-1">
            <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
              <BarChart3 className="h-3 w-3 text-brand-tertiary" />
              <span>پست هفتگی</span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
              {postsFmt || '—'}
              {metrics?.engagementRate ? (
                <span className="ms-1 text-[10px] font-medium text-status-gray">
                  · {toPersianDigits(metrics.engagementRate)}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
