import React, { useMemo, useState } from 'react';
import {
  Award,
  BadgeCheck,
  Building2,
  Check,
  ExternalLink,
  FileText,
  Film,
  Globe2,
  Handshake,
  Image as ImageIcon,
  Link2,
  MapPin,
  MessageCircle,
  Mic,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  UsersRound,
} from 'lucide-react';
import { ExploreActivityItem } from '../../data/explore-activities';
import { toPersianDigits } from '../../lib/normalization';
import {
  ExplorePeerEvaluationRecord,
  PublicExploreProfileEntry,
  PublicExploreSkillEvaluation,
} from '../../services/state-sync.service';
import {
  EvaluatorIdentity,
  ExploreItemEvaluationAccordion,
  ExploreItemEvaluationTrigger,
} from './ExploreItemEvaluationAccordion';
import {
  formatPersianMetric,
  renderPlatformIcon,
} from '../activity-registration/LinkActivityIntroSection';

export interface DirectPeerTarget {
  username: string;
  fullName: string;
  initials: string;
  subtitle?: string;
  groupName?: string;
  isVerified?: boolean;
}

export interface DiscoveredProductItem {
  id: string;
  title: string;
  description: string;
  kind: 'image' | 'video' | 'audio' | 'document' | 'link';
  kindLabel: string;
  sourceLabel: string;
  url?: string;
  previewDataUrl?: string;
  fileSizeLabel?: string;
  activityItemId: string;
  activityTitle: string;
  ownerFullName: string;
  ownerUsername: string;
  ownerInitials: string;
  ownerIdentityVerified: boolean;
  ownerProvince: string;
  createdAt?: string;
}

export interface DiscoveredEnvironmentItem {
  id: string;
  platform: string;
  platformLabel: string;
  title: string;
  url: string;
  handleOrDomain: string;
  verified: boolean;
  membersCount?: string;
  avgViews?: string;
  activityPulse?: string;
  activityItemId: string;
  activityTitle: string;
  ownerFullName: string;
  ownerUsername: string;
  ownerInitials: string;
  ownerIdentityVerified: boolean;
  ownerProvince: string;
}

export interface DiscoveredRoleSkillItem {
  id: string;
  roleTitle: string;
  skillTitle: string;
  specialty?: string;
  verified: boolean;
  grade: 'A' | 'B' | 'C' | 'D' | null;
  gradeLabel: string | null;
  scorePercent: number | null;
  remainingDays: number | null;
  evaluatorNote?: string;
  activityItemId: string;
  activityTitle: string;
  ownerFullName: string;
  ownerUsername: string;
  ownerInitials: string;
  ownerIdentityVerified: boolean;
  ownerProvince: string;
}

export interface DiscoveredGroupItem {
  name: string;
  entityKind: 'group' | 'organization';
  members: Array<{
    username: string;
    fullName: string;
    initials: string;
    identityVerified: boolean;
  }>;
  activitiesCount: number;
  environmentsCount: number;
  topSkills: string[];
  provinces: string[];
}

const ORGANIZATION_NAME_PATTERN =
  /(تشکل|کانون|مؤسسه|موسسه|بنیاد|مرکز|انجمن|اتحادیه|سازمان|قرارگاه|حوزه|هیئت|هیات|شبکه|مجمع|نهضت|پژوهشگاه|ستاد|انجمن)/;

export function classifyGroupEntityKind(name: string): 'group' | 'organization' {
  return ORGANIZATION_NAME_PATTERN.test(name.trim()) ? 'organization' : 'group';
}

export function formatGradeLabel(grade?: string | null): string | null {
  switch (grade) {
    case 'A':
      return 'سطح الف (ممتاز)';
    case 'B':
      return 'سطح ب (خوب)';
    case 'C':
      return 'سطح ج (مقدماتی)';
    case 'D':
      return 'رد شده';
    default:
      return null;
  }
}

export function getGradeBadgeClass(grade?: string | null): string {
  switch (grade) {
    case 'A':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'B':
      return 'border-sky-300 bg-sky-50 text-sky-800';
    case 'C':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    default:
      return 'border-ui-border bg-ui-subtle text-brand-primary';
  }
}

export function computeRemainingDays(expiresAt?: string): number | null {
  if (!expiresAt) return null;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return null;
  const diff = Math.ceil((ts - Date.now()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diff);
}

function normalizePublicProductUrl(raw?: string): string | undefined {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return undefined;
  const full = /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')
    ? trimmed
    : `https://${trimmed}`;
  return full;
}

function isOldPrivateDashboardUrl(url?: string): boolean {
  return Boolean(url && /my\.eshragh\.ir\/dashboard\//i.test(url));
}

function detectDirectMediaType(url?: string): 'image' | 'video' | 'audio' | null {
  if (!url) return null;
  const lower = url.toLowerCase();
  if (lower.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/.test(lower)) {
    return 'image';
  }
  if (lower.startsWith('data:video/') || /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/.test(lower)) {
    return 'video';
  }
  if (lower.startsWith('data:audio/') || /\.(mp3|wav|ogg|m4a|aac)(\?.*)?$/.test(lower)) {
    return 'audio';
  }
  return null;
}

export function extractProductsFromActivities(
  items: ExploreActivityItem[]
): DiscoveredProductItem[] {
  const products: DiscoveredProductItem[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const { card } = item;
    // Find best public work URL on this card (e.g. telewebion, aparat, eitaa, website)
    const fallbackPublicUrl = (() => {
      const envUrls = (card.environments || [])
        .map((e) => normalizePublicProductUrl(e.url))
        .filter((u): u is string => Boolean(u && !isOldPrivateDashboardUrl(u)));
      const mediaFirst = envUrls.find((u) =>
        /telewebion|aparat|youtube|eitaa|bale|instagram|t\.me|rubika/i.test(u)
      );
      return mediaFirst || envUrls[0];
    })();

    // 1. Attached media files
    for (const media of card.mediaAttachments || []) {
      const key = `media-${card.id}-${media.id || media.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const kind: DiscoveredProductItem['kind'] =
        media.category === 'image' ||
        media.category === 'video' ||
        media.category === 'audio' ||
        media.category === 'document'
          ? media.category
          : 'document';
      const kindLabel =
        kind === 'image'
          ? 'تصویر / پوستر'
          : kind === 'video'
          ? 'ویدئو'
          : kind === 'audio'
          ? 'صوت / پادکست'
          : 'سند / نوشتار';
      const mediaUrl =
        (media as unknown as { url?: string; fileUrl?: string }).url ||
        (media as unknown as { url?: string; fileUrl?: string }).fileUrl ||
        fallbackPublicUrl;
      products.push({
        id: key,
        title: media.name || card.title,
        description: media.textExcerpt || card.summary || `پیوست رسانه‌ای از فعالیت «${card.title}»`,
        kind,
        kindLabel,
        sourceLabel: 'پیوست فعالیت',
        url: normalizePublicProductUrl(mediaUrl),
        previewDataUrl: kind === 'image' ? card.coverImageDataUrl : undefined,
        fileSizeLabel: media.sizeKb ? `${Math.round(media.sizeKb)} KB` : undefined,
        activityItemId: item.id,
        activityTitle: card.title,
        ownerFullName: item.ownerFullName,
        ownerUsername: item.ownerUsername,
        ownerInitials: item.ownerInitials,
        ownerIdentityVerified: Boolean(item.ownerIdentityVerified),
        ownerProvince: item.ownerProvince,
        createdAt: card.createdAt,
      });
    }

    // 2. Discovered outputs & productions from activity reports (outputs[])
    for (let idx = 0; idx < (card.outputs || []).length; idx++) {
      const outputTitle = String((card.outputs || [])[idx] || '').trim();
      if (!outputTitle) continue;
      const key = `output-${card.id}-${idx}-${outputTitle}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const lower = outputTitle.toLowerCase();
      const directMediaFromOutput = /^https?:\/\//i.test(outputTitle)
        ? normalizePublicProductUrl(outputTitle)
        : undefined;
      const directType = detectDirectMediaType(directMediaFromOutput);
      const kind: DiscoveredProductItem['kind'] =
        directType ||
        (/پوستر|تصویر|گرافیک|اینفوگرافیک|عکس/.test(lower)
          ? 'image'
          : /ویدئو|فیلم|کلیپ|موشن|مستند|تیزر|انیمیشن/.test(lower)
          ? 'video'
          : /پادکست|صوت|آوا|نریشن|شنیداری/.test(lower)
          ? 'audio'
          : directMediaFromOutput
          ? 'link'
          : 'document');
      products.push({
        id: key,
        title: directMediaFromOutput ? card.title : outputTitle,
        description: card.summary || `خروجی و محصول کشف‌شده از فعالیت «${card.title}»`,
        kind,
        kindLabel:
          kind === 'image'
            ? 'تصویر / پوستر'
            : kind === 'video'
            ? 'ویدئو'
            : kind === 'audio'
            ? 'صوت / پادکست'
            : 'محصول و تولید',
        sourceLabel: 'کشف‌شده از فعالیت',
        url: directMediaFromOutput || fallbackPublicUrl,
        previewDataUrl:
          directType === 'image'
            ? directMediaFromOutput
            : kind === 'image'
            ? card.coverImageDataUrl
            : undefined,
        activityItemId: item.id,
        activityTitle: card.title,
        ownerFullName: item.ownerFullName,
        ownerUsername: item.ownerUsername,
        ownerInitials: item.ownerInitials,
        ownerIdentityVerified: Boolean(item.ownerIdentityVerified),
        ownerProvince: item.ownerProvince,
        createdAt: card.createdAt,
      });
    }

    // 3. Submitted documents / links in roleSkillVerdicts & continuationLogs
    for (const verdict of card.roleSkillVerdicts || []) {
      if (!verdict.submittedDocumentName && !verdict.submittedDocumentUrl) continue;
      const key = `verdict-doc-${card.id}-${verdict.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rawUrl = normalizePublicProductUrl(verdict.submittedDocumentUrl);
      const bestUrl =
        rawUrl && !isOldPrivateDashboardUrl(rawUrl)
          ? rawUrl
          : fallbackPublicUrl || rawUrl;
      const directType = detectDirectMediaType(bestUrl);
      products.push({
        id: key,
        title: verdict.submittedDocumentName || `مستند ${verdict.name}`,
        description: verdict.submittedDocumentNote || `مستند ارائه‌شده برای «${verdict.name}»`,
        kind: directType || (bestUrl ? 'link' : 'document'),
        kindLabel:
          directType === 'image'
            ? 'تصویر / پوستر'
            : directType === 'video'
            ? 'ویدئو'
            : directType === 'audio'
            ? 'صوت / پادکست'
            : bestUrl
            ? 'لینک اثر / مستند'
            : 'مستند مهارتی',
        sourceLabel: 'مستند نقش‌ـ‌مهارت',
        url: bestUrl,
        previewDataUrl: directType === 'image' ? bestUrl : undefined,
        activityItemId: item.id,
        activityTitle: card.title,
        ownerFullName: item.ownerFullName,
        ownerUsername: item.ownerUsername,
        ownerInitials: item.ownerInitials,
        ownerIdentityVerified: Boolean(item.ownerIdentityVerified),
        ownerProvince: item.ownerProvince,
        createdAt: verdict.submittedAt || card.createdAt,
      });
    }

    for (const log of card.continuationLogs || []) {
      if (!log.link && !log.note) continue;
      const key = `cont-${card.id}-${log.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rawUrl = normalizePublicProductUrl(log.link);
      const bestUrl =
        rawUrl && !isOldPrivateDashboardUrl(rawUrl)
          ? rawUrl
          : fallbackPublicUrl || rawUrl;
      const directType = detectDirectMediaType(bestUrl);
      products.push({
        id: key,
        title: log.skillName ? `گزارش استمرار ${log.skillName}` : `گزارش فعالیت · ${card.title}`,
        description: log.note,
        kind: directType || (bestUrl ? 'link' : 'document'),
        kindLabel:
          directType === 'image'
            ? 'تصویر / پوستر'
            : directType === 'video'
            ? 'ویدئو'
            : directType === 'audio'
            ? 'صوت / پادکست'
            : bestUrl
            ? 'لینک گزارش فعالیت'
            : 'گزارش استمرار',
        sourceLabel: 'گزارش فعالیت',
        url: bestUrl,
        previewDataUrl: directType === 'image' ? bestUrl : undefined,
        activityItemId: item.id,
        activityTitle: card.title,
        ownerFullName: item.ownerFullName,
        ownerUsername: item.ownerUsername,
        ownerInitials: item.ownerInitials,
        ownerIdentityVerified: Boolean(item.ownerIdentityVerified),
        ownerProvince: item.ownerProvince,
        createdAt: log.createdAt || card.createdAt,
      });
    }
  }

  return products;
}

export function extractEnvironmentsFromActivities(
  items: ExploreActivityItem[],
  reviewStatuses: Record<string, string>
): DiscoveredEnvironmentItem[] {
  const envs: DiscoveredEnvironmentItem[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const { card } = item;
    for (const env of card.environments || []) {
      const key = `${item.ownerUsername}-${env.id || env.url || env.title}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const hasVerifiedReview = Object.entries(reviewStatuses).some(
        ([k, status]) =>
          status === 'verified' &&
          k.includes(card.id) &&
          (k.includes(env.id) || k.startsWith('live-env-'))
      );
      const verified = env.verificationStatus === 'verified' || hasVerifiedReview;
      const cleanUrl = env.url
        ? /^https?:\/\//i.test(env.url)
          ? env.url
          : `https://${env.url}`
        : '';

      envs.push({
        id: `${card.id}-${env.id}`,
        platform: env.platform || 'other',
        platformLabel: env.platformLabel || 'محیط فعالیت',
        title: env.title || env.handleOrDomain || card.title,
        url: cleanUrl,
        handleOrDomain: env.handleOrDomain || env.url || '',
        verified,
        membersCount: env.metrics?.membersCount,
        avgViews: env.metrics?.avgViewsLast30Posts,
        activityPulse: env.metrics?.activityPulse,
        activityItemId: item.id,
        activityTitle: card.title,
        ownerFullName: item.ownerFullName,
        ownerUsername: item.ownerUsername,
        ownerInitials: item.ownerInitials,
        ownerIdentityVerified: Boolean(item.ownerIdentityVerified),
        ownerProvince: item.ownerProvince,
      });
    }
  }

  // Verified environments first
  return envs.sort((a, b) => Number(b.verified) - Number(a.verified));
}

export function extractRoleSkillsFromActivities(
  items: ExploreActivityItem[],
  reviewStatuses: Record<string, string>,
  skillEvaluations: Record<string, PublicExploreSkillEvaluation>
): DiscoveredRoleSkillItem[] {
  const evalValues = Object.values(skillEvaluations || {});
  const results: DiscoveredRoleSkillItem[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const { card } = item;
    const primaryRole =
      (card.detectedRoles && card.detectedRoles[0]) || card.detectedRole || 'کنشگر رسانه‌ای';
    const skills =
      card.detectedSkills && card.detectedSkills.length > 0
        ? card.detectedSkills
        : [primaryRole];

    for (const rawSkill of skills) {
      const skillTitle = String(rawSkill || '').trim();
      if (!skillTitle) continue;
      const dedupeKey = `${item.ownerUsername}::${card.id}::${skillTitle}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const matchedEval = evalValues.find(
        (ev) =>
          ev.cardId === card.id &&
          ev.skillName.trim().toLowerCase() === skillTitle.toLowerCase()
      );
      const verdictMatch = (card.roleSkillVerdicts || []).find(
        (v) => v.name?.trim().toLowerCase() === skillTitle.toLowerCase()
      );
      const reviewVerified = Object.entries(reviewStatuses).some(
        ([k, st]) =>
          st === 'verified' &&
          k.includes(card.id) &&
          k.toLowerCase().includes(skillTitle.toLowerCase())
      );

      const verified =
        verdictMatch?.status === 'confirmed_ai' ||
        reviewVerified ||
        Boolean(matchedEval && matchedEval.grade !== 'D');

      const grade =
        matchedEval && (matchedEval.grade === 'A' || matchedEval.grade === 'B' || matchedEval.grade === 'C' || matchedEval.grade === 'D')
          ? matchedEval.grade
          : null;

      results.push({
        id: dedupeKey,
        roleTitle: primaryRole,
        skillTitle,
        specialty: card.detectedSpecialty,
        verified,
        grade,
        gradeLabel: formatGradeLabel(grade),
        scorePercent: typeof matchedEval?.scorePercent === 'number' ? matchedEval.scorePercent : null,
        remainingDays: computeRemainingDays(matchedEval?.expiresAt),
        evaluatorNote: matchedEval?.evaluatorNote,
        activityItemId: item.id,
        activityTitle: card.title,
        ownerFullName: item.ownerFullName,
        ownerUsername: item.ownerUsername,
        ownerInitials: item.ownerInitials,
        ownerIdentityVerified: Boolean(item.ownerIdentityVerified),
        ownerProvince: item.ownerProvince,
      });
    }
  }

  const gradeRank = (g: string | null) => (g === 'A' ? 3 : g === 'B' ? 2 : g === 'C' ? 1 : 0);
  return results.sort(
    (a, b) =>
      gradeRank(b.grade) - gradeRank(a.grade) || Number(b.verified) - Number(a.verified)
  );
}

export function extractGroupsFromExplore(
  profiles: PublicExploreProfileEntry[],
  items: ExploreActivityItem[]
): DiscoveredGroupItem[] {
  const map = new Map<
    string,
    {
      name: string;
      membersMap: Map<
        string,
        { username: string; fullName: string; initials: string; identityVerified: boolean }
      >;
      activitiesCount: number;
      environmentsCount: number;
      skills: Set<string>;
      provinces: Set<string>;
    }
  >();

  const ensureGroup = (rawName: string) => {
    const name = rawName.trim();
    if (!name || name === 'کنشگر مستقل') return null;
    let entry = map.get(name);
    if (!entry) {
      entry = {
        name,
        membersMap: new Map(),
        activitiesCount: 0,
        environmentsCount: 0,
        skills: new Set(),
        provinces: new Set(),
      };
      map.set(name, entry);
    }
    return entry;
  };

  for (const p of profiles) {
    for (const g of p.groups || []) {
      const entry = ensureGroup(g);
      if (!entry) continue;
      entry.membersMap.set(p.username, {
        username: p.username,
        fullName: p.fullName,
        initials: p.initials,
        identityVerified: p.identityVerified,
      });
      if (p.province && p.province !== 'ثبت نشده') entry.provinces.add(p.province);
      for (const s of p.skills || []) entry.skills.add(s);
    }
  }

  for (const item of items) {
    const entry = ensureGroup(item.ownerGroup);
    if (!entry) continue;
    entry.membersMap.set(item.ownerUsername, {
      username: item.ownerUsername,
      fullName: item.ownerFullName,
      initials: item.ownerInitials,
      identityVerified: Boolean(item.ownerIdentityVerified),
    });
    entry.activitiesCount += 1;
    entry.environmentsCount += (item.card.environments || []).length;
    if (item.ownerProvince && item.ownerProvince !== 'ثبت نشده') {
      entry.provinces.add(item.ownerProvince);
    }
    for (const s of item.card.detectedSkills || []) entry.skills.add(s);
  }

  return Array.from(map.values())
    .map((g) => ({
      name: g.name,
      entityKind: classifyGroupEntityKind(g.name),
      members: Array.from(g.membersMap.values()),
      activitiesCount: g.activitiesCount,
      environmentsCount: g.environmentsCount,
      topSkills: Array.from(g.skills).slice(0, 4),
      provinces: Array.from(g.provinces).slice(0, 3),
    }))
    .sort((a, b) => b.members.length - a.members.length || b.activitiesCount - a.activitiesCount);
}

/* ============================================================================
   TAB 2: PROFILES TAB
   ============================================================================ */
interface ExploreProfilesTabProps {
  profiles: PublicExploreProfileEntry[];
  searchQuery: string;
  followedUsernames: string[];
  skillEvaluations: Record<string, PublicExploreSkillEvaluation>;
  onToggleFollow: (username: string, fullName: string) => void;
  onOpenProfile: (username: string) => void;
  onOpenDirect?: (peer: DirectPeerTarget) => void;
}

export const ExploreProfilesTab: React.FC<ExploreProfilesTabProps> = ({
  profiles,
  searchQuery,
  followedUsernames,
  skillEvaluations,
  onToggleFollow,
  onOpenProfile,
  onOpenDirect,
}) => {
  const [filter, setFilter] = useState<'all' | 'verified' | 'graded' | 'following'>('all');

  const gradedUserIds = useMemo(() => {
    const set = new Set<string>();
    for (const ev of Object.values(skillEvaluations || {})) {
      if (ev.grade && ev.grade !== 'D' && ev.userId) set.add(ev.userId);
    }
    return set;
  }, [skillEvaluations]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filter === 'verified' && !p.identityVerified) return false;
      if (filter === 'graded' && !gradedUserIds.has(p.userId)) return false;
      if (filter === 'following' && !followedUsernames.includes(p.username)) return false;
      if (!q) return true;
      const blob = [
        p.fullName,
        p.username,
        p.province,
        p.bio,
        ...(p.groups || []),
        ...(p.roles || []),
        ...(p.skills || []),
      ]
        .join(' ')
        .toLowerCase();
      return blob.includes(q);
    });
  }, [profiles, searchQuery, filter, gradedUserIds, followedUsernames]);

  return (
    <div className="space-y-3" data-eshragh-section="explore-profiles-tab">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'همه کنشگران' },
            { id: 'verified', label: 'احراز هویت‌شده' },
            { id: 'graded', label: 'دارای سطح مهارت' },
            { id: 'following', label: 'دنبال‌شده‌ها' },
          ] as const
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setFilter(chip.id)}
            className={`min-h-[36px] shrink-0 rounded-[10px] border px-3 text-xs transition-colors ${
              filter === chip.id
                ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                : 'border-ui-border bg-brand-surface font-medium text-brand-text hover:border-ui-border-strong'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="text-xs font-medium text-status-gray tabular-nums">
        <strong className="font-bold text-brand-primary">{toPersianDigits(filtered.length)}</strong>{' '}
        کنشگر فعال در سامانه
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
          <Users className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">کنشگری با این فیلتر پیدا نشد</div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const isFollowing = followedUsernames.includes(p.username);
            const hasGrade = gradedUserIds.has(p.userId);
            return (
              <article
                key={p.userId}
                className="rounded-[16px] border border-ui-border bg-brand-surface p-3.5 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(p.username)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start"
                  >
                    {p.avatarDataUrl ? (
                      <img
                        src={p.avatarDataUrl}
                        alt={p.fullName}
                        className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-ui-border"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-primary text-sm font-bold text-brand-surface">
                        {p.initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-brand-primary">
                          {p.fullName}
                        </span>
                        {p.identityVerified && (
                          <BadgeCheck
                            className="h-4 w-4 shrink-0 text-status-green"
                            aria-label="هویت احرازشده"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-status-gray">
                        <bdi dir="ltr">@{p.username}</bdi>
                        {p.province && p.province !== 'ثبت نشده' && (
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin className="h-3 w-3" />
                            {p.province}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {hasGrade && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      <Award className="h-3 w-3" />
                      سطح‌بندی‌شده
                    </span>
                  )}
                </div>

                {p.bio && (
                  <p className="line-clamp-2 text-xs leading-5 text-brand-text/90">{p.bio}</p>
                )}

                <div className="grid grid-cols-3 gap-2 rounded-[12px] bg-ui-subtle px-2.5 py-2 text-center">
                  <div>
                    <div className="text-xs font-bold text-brand-primary tabular-nums">
                      {toPersianDigits(p.activitiesCount)}
                    </div>
                    <div className="text-[10px] text-status-gray">فعالیت‌ها</div>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-brand-primary tabular-nums">
                      {toPersianDigits(p.verifiedEnvironmentsCount)}
                    </div>
                    <div className="text-[10px] text-status-gray">محیط احرازشده</div>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-brand-primary tabular-nums">
                      {toPersianDigits(p.followersCount)}
                    </div>
                    <div className="text-[10px] text-status-gray">دنبال‌کننده</div>
                  </div>
                </div>

                {(p.skills.length > 0 || p.groups.length > 0) && (
                  <div className="flex flex-wrap gap-1.5">
                    {p.skills.slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-ui-border bg-brand-surface px-2.5 py-0.5 text-[11px] font-medium text-brand-primary"
                      >
                        {skill}
                      </span>
                    ))}
                    {p.groups.slice(0, 2).map((group) => (
                      <span
                        key={group}
                        className="inline-flex items-center gap-1 rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-primary"
                      >
                        <Building2 className="h-3 w-3" />
                        {group}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(p.username)}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                  >
                    <span>مشاهده پروفایل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFollow(p.username, p.fullName)}
                    className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-[10px] border px-3 text-xs font-bold transition-colors ${
                      isFollowing
                        ? 'border-status-green/40 bg-emerald-50 text-status-green'
                        : 'border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-subtle'
                    }`}
                  >
                    {isFollowing ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    <span>{isFollowing ? 'دنبال شده' : 'دنبال کردن'}</span>
                  </button>
                  {onOpenDirect && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDirect({
                          username: p.username,
                          fullName: p.fullName,
                          initials: p.initials,
                          subtitle: p.roles[0] || p.province,
                          groupName: p.groups[0],
                          isVerified: p.identityVerified,
                        })
                      }
                      aria-label={`ارسال دایرکت به ${p.fullName}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-subtle"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   TAB 3: PRODUCTS & PRODUCTIONS TAB
   ============================================================================ */
interface ExploreProductsTabProps {
  products: DiscoveredProductItem[];
  searchQuery: string;
  evaluator: EvaluatorIdentity;
  peerEvaluations: Record<string, ExplorePeerEvaluationRecord[]>;
  onPeerEvaluationsUpdated: (
    targetKey: string,
    updatedList: ExplorePeerEvaluationRecord[]
  ) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onOpenActivity: (itemId: string) => void;
  onOpenProfile: (username: string) => void;
  onOpenLightbox: (img: { src: string; title: string; subtitle?: string }) => void;
  onOpenDirect?: (peer: DirectPeerTarget) => void;
}

export const ExploreProductsTab: React.FC<ExploreProductsTabProps> = ({
  products,
  searchQuery,
  evaluator,
  peerEvaluations,
  onPeerEvaluationsUpdated,
  onNotify,
  onOpenActivity,
  onOpenProfile,
  onOpenLightbox,
  onOpenDirect,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | DiscoveredProductItem['kind']>('all');
  const [openEvalId, setOpenEvalId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((prod) => {
      if (kindFilter !== 'all' && prod.kind !== kindFilter) return false;
      if (!q) return true;
      return [
        prod.title,
        prod.description,
        prod.kindLabel,
        prod.ownerFullName,
        prod.ownerUsername,
        prod.activityTitle,
        prod.url || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, searchQuery, kindFilter]);

  const renderKindIcon = (kind: DiscoveredProductItem['kind']) => {
    switch (kind) {
      case 'image':
        return <ImageIcon className="h-4 w-4 text-brand-tertiary" />;
      case 'video':
        return <Film className="h-4 w-4 text-brand-tertiary" />;
      case 'audio':
        return <Mic className="h-4 w-4 text-brand-tertiary" />;
      case 'link':
        return <Link2 className="h-4 w-4 text-brand-tertiary" />;
      default:
        return <FileText className="h-4 w-4 text-brand-tertiary" />;
    }
  };

  return (
    <div className="space-y-3" data-eshragh-section="explore-products-tab">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'همه تولیدات' },
            { id: 'image', label: 'تصویر و پوستر' },
            { id: 'video', label: 'ویدئو' },
            { id: 'audio', label: 'صوت و پادکست' },
            { id: 'document', label: 'سند و نمونه‌کار' },
            { id: 'link', label: 'لینک اثر' },
          ] as const
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setKindFilter(chip.id)}
            className={`min-h-[36px] shrink-0 rounded-[10px] border px-3 text-xs transition-colors ${
              kindFilter === chip.id
                ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                : 'border-ui-border bg-brand-surface font-medium text-brand-text hover:border-ui-border-strong'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="text-xs font-medium text-status-gray tabular-nums">
        <strong className="font-bold text-brand-primary">{toPersianDigits(filtered.length)}</strong>{' '}
        محصول و اثر کشف‌شده از فعالیت کاربران
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
          <Package className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            محصول یا تولیدی با این فیلتر یافت نشد
          </div>
          <p className="text-xs text-status-gray">
            محصولات به‌صورت خودکار از فایل‌های پیوست، نمونه‌کارها و لینک‌های ثبت‌شده در فعالیت‌های کاربران استخراج می‌شوند.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((prod) => {
            const directMediaType = detectDirectMediaType(prod.url);
            const inlineImageSrc =
              prod.previewDataUrl || (directMediaType === 'image' ? prod.url : undefined);
            const inlineVideoSrc = directMediaType === 'video' ? prod.url : undefined;
            const inlineAudioSrc = directMediaType === 'audio' ? prod.url : undefined;

            return (
            <article
              key={prod.id}
              className="overflow-hidden rounded-[16px] border border-ui-border bg-brand-surface shadow-xs"
            >
              {inlineImageSrc && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox({
                      src: inlineImageSrc,
                      title: prod.title,
                      subtitle: `اثر ${prod.ownerFullName} · ${prod.activityTitle}`,
                    })
                  }
                  className="block max-h-56 w-full overflow-hidden bg-ui-subtle"
                >
                  <img
                    src={inlineImageSrc}
                    alt={prod.title}
                    loading="lazy"
                    className="h-52 w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
                  />
                </button>
              )}

              {inlineVideoSrc && (
                <div className="bg-black">
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    src={inlineVideoSrc}
                    className="max-h-60 w-full"
                  />
                </div>
              )}

              {inlineAudioSrc && (
                <div className="border-b border-ui-border bg-ui-subtle px-3.5 py-2.5">
                  <audio controls preload="metadata" src={inlineAudioSrc} className="w-full" />
                </div>
              )}

              <div className="space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-ui-subtle">
                      {renderKindIcon(prod.kind)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-brand-primary">{prod.title}</h3>
                      <div className="flex items-center gap-1.5 text-[11px] text-status-gray">
                        <span>{prod.kindLabel}</span>
                        <span>·</span>
                        <span>{prod.sourceLabel}</span>
                        {prod.fileSizeLabel && (
                          <>
                            <span>·</span>
                            <span dir="ltr">{prod.fileSizeLabel}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {prod.description && (
                  <p className="line-clamp-2 text-xs leading-5 text-brand-text/90">
                    {prod.description}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 rounded-[10px] bg-ui-subtle px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(prod.ownerUsername)}
                    className="flex min-w-0 items-center gap-2 text-start"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-primary text-[11px] font-bold text-brand-surface">
                      {prod.ownerInitials}
                    </span>
                    <span className="truncate text-xs font-bold text-brand-primary">
                      {prod.ownerFullName}
                    </span>
                    {prod.ownerIdentityVerified && (
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-status-green" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenActivity(prod.activityItemId)}
                    className="shrink-0 text-[11px] font-bold text-brand-tertiary hover:underline"
                  >
                    مشاهده فعالیت مرجع
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {prod.url ? (
                    <a
                      href={prod.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>مشاهده اثر</span>
                    </a>
                  ) : inlineImageSrc ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLightbox({
                          src: inlineImageSrc,
                          title: prod.title,
                          subtitle: `اثر ${prod.ownerFullName} · ${prod.activityTitle}`,
                        })
                      }
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>مشاهده تصویر اثر</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenActivity(prod.activityItemId)}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                    >
                      <span>مشاهده جزئیات</span>
                    </button>
                  )}
                  <ExploreItemEvaluationTrigger
                    evaluations={peerEvaluations[`product:${prod.id}`] || []}
                    evaluatorScopeKey={evaluator.scopeKey}
                    isOpen={openEvalId === prod.id}
                    onToggle={() =>
                      setOpenEvalId((prev) => (prev === prod.id ? null : prod.id))
                    }
                  />
                  {onOpenDirect && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDirect({
                          username: prod.ownerUsername,
                          fullName: prod.ownerFullName,
                          initials: prod.ownerInitials,
                          subtitle: `تولیدکننده: ${prod.title}`,
                          isVerified: prod.ownerIdentityVerified,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>تعامل</span>
                    </button>
                  )}
                </div>

                <ExploreItemEvaluationAccordion
                  targetType="product"
                  targetId={prod.id}
                  targetTitle={prod.title}
                  activityItemId={prod.activityItemId}
                  ownerUsername={prod.ownerUsername}
                  evaluator={evaluator}
                  evaluations={peerEvaluations[`product:${prod.id}`] || []}
                  isOpen={openEvalId === prod.id}
                  onToggle={() =>
                    setOpenEvalId((prev) => (prev === prod.id ? null : prod.id))
                  }
                  onEvaluationsUpdated={onPeerEvaluationsUpdated}
                  onNotify={onNotify}
                />
              </div>
            </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   TAB 4: VERIFIED ENVIRONMENTS TAB
   ============================================================================ */
interface ExploreEnvironmentsTabProps {
  environments: DiscoveredEnvironmentItem[];
  searchQuery: string;
  evaluator: EvaluatorIdentity;
  peerEvaluations: Record<string, ExplorePeerEvaluationRecord[]>;
  onPeerEvaluationsUpdated: (
    targetKey: string,
    updatedList: ExplorePeerEvaluationRecord[]
  ) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onOpenActivity: (itemId: string) => void;
  onOpenProfile: (username: string) => void;
  onOpenDirect?: (peer: DirectPeerTarget) => void;
}

export const ExploreEnvironmentsTab: React.FC<ExploreEnvironmentsTabProps> = ({
  environments,
  searchQuery,
  evaluator,
  peerEvaluations,
  onPeerEvaluationsUpdated,
  onNotify,
  onOpenActivity,
  onOpenProfile,
  onOpenDirect,
}) => {
  const [onlyVerified, setOnlyVerified] = useState(true);
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [openEvalId, setOpenEvalId] = useState<string | null>(null);

  const availablePlatforms = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of environments) {
      if (!map.has(e.platform)) map.set(e.platform, e.platformLabel);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [environments]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return environments.filter((env) => {
      if (onlyVerified && !env.verified) return false;
      if (platformFilter !== 'all' && env.platform !== platformFilter) return false;
      if (!q) return true;
      return [
        env.title,
        env.platformLabel,
        env.handleOrDomain,
        env.url,
        env.ownerFullName,
        env.ownerUsername,
        env.activityTitle,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [environments, searchQuery, onlyVerified, platformFilter]);

  return (
    <div className="space-y-3" data-eshragh-section="explore-environments-tab">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setOnlyVerified((prev) => !prev)}
          className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] border px-3 text-xs font-bold transition-colors ${
            onlyVerified
              ? 'border-status-green bg-emerald-50 text-status-green'
              : 'border-ui-border bg-brand-surface text-status-gray'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{onlyVerified ? 'فقط احرازشده‌ها' : 'همه محیط‌ها'}</span>
        </button>

        <button
          type="button"
          onClick={() => setPlatformFilter('all')}
          className={`min-h-[36px] shrink-0 rounded-[10px] border px-3 text-xs transition-colors ${
            platformFilter === 'all'
              ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
              : 'border-ui-border bg-brand-surface font-medium text-brand-text'
          }`}
        >
          همه پلتفرم‌ها
        </button>

        {availablePlatforms.map((pl) => (
          <button
            key={pl.id}
            type="button"
            onClick={() => setPlatformFilter(pl.id)}
            className={`min-h-[36px] shrink-0 rounded-[10px] border px-3 text-xs transition-colors ${
              platformFilter === pl.id
                ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                : 'border-ui-border bg-brand-surface font-medium text-brand-text'
            }`}
          >
            {pl.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between text-xs font-medium text-status-gray tabular-nums">
        <span>
          <strong className="font-bold text-brand-primary">{toPersianDigits(filtered.length)}</strong>{' '}
          محیط فعالیت {onlyVerified ? 'احرازشده' : 'شناسایی‌شده'}
        </span>
        {onlyVerified && environments.length > filtered.length && (
          <button
            type="button"
            onClick={() => setOnlyVerified(false)}
            className="text-brand-tertiary font-bold hover:underline"
          >
            نمایش همه ({toPersianDigits(environments.length)})
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2.5">
          <Globe2 className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            محیطی با این فیلتر پیدا نشد
          </div>
          {onlyVerified && environments.length > 0 && (
            <button
              type="button"
              onClick={() => setOnlyVerified(false)}
              className="inline-flex min-h-[40px] items-center justify-center rounded-[10px] bg-ui-primary-soft px-4 text-xs font-bold text-brand-primary"
            >
              نمایش همه محیط‌های شناسایی‌شده ({toPersianDigits(environments.length)})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((env) => (
            <article
              key={env.id}
              className="rounded-[16px] border border-ui-border bg-brand-surface p-3.5 shadow-xs space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ui-subtle text-brand-primary">
                    {renderPlatformIcon(env.platform as never)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-brand-primary">{env.title}</h3>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-status-gray">
                      <span>{env.platformLabel}</span>
                      {env.handleOrDomain && (
                        <>
                          <span>·</span>
                          <bdi dir="ltr" className="truncate max-w-[160px]">
                            {env.handleOrDomain}
                          </bdi>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    env.verified
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-700'
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {env.verified ? 'احرازشده' : 'در نوبت احراز'}
                </span>
              </div>

              {(env.membersCount || env.avgViews) && (
                <div className="flex flex-wrap gap-2 text-[11px] text-brand-text">
                  {env.membersCount && (
                    <span className="rounded-lg bg-ui-subtle px-2.5 py-1 font-medium tabular-nums">
                      اعضا: <strong>{formatPersianMetric(env.membersCount)}</strong>
                    </span>
                  )}
                  {env.avgViews && (
                    <span className="rounded-lg bg-ui-subtle px-2.5 py-1 font-medium tabular-nums">
                      میانگین بازدید: <strong>{formatPersianMetric(env.avgViews)}</strong>
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 rounded-[10px] bg-ui-subtle px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(env.ownerUsername)}
                  className="flex min-w-0 items-center gap-2 text-start"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-primary text-[11px] font-bold text-brand-surface">
                    {env.ownerInitials}
                  </span>
                  <span className="truncate text-xs font-bold text-brand-primary">
                    {env.ownerFullName}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActivity(env.activityItemId)}
                  className="shrink-0 text-[11px] font-bold text-brand-tertiary hover:underline"
                >
                  کارت فعالیت
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {env.url && (
                  <a
                    href={env.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>ورود به محیط</span>
                  </a>
                )}
                <ExploreItemEvaluationTrigger
                  evaluations={peerEvaluations[`environment:${env.id}`] || []}
                  evaluatorScopeKey={evaluator.scopeKey}
                  isOpen={openEvalId === env.id}
                  onToggle={() =>
                    setOpenEvalId((prev) => (prev === env.id ? null : env.id))
                  }
                />
                {onOpenDirect && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDirect({
                        username: env.ownerUsername,
                        fullName: env.ownerFullName,
                        initials: env.ownerInitials,
                        subtitle: `مدیر محیط: ${env.title}`,
                        isVerified: env.ownerIdentityVerified,
                      })
                    }
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                  >
                    <Handshake className="h-3.5 w-3.5" />
                    <span>هم‌افزایی</span>
                  </button>
                )}
              </div>

              <ExploreItemEvaluationAccordion
                targetType="environment"
                targetId={env.id}
                targetTitle={env.title}
                activityItemId={env.activityItemId}
                ownerUsername={env.ownerUsername}
                evaluator={evaluator}
                evaluations={peerEvaluations[`environment:${env.id}`] || []}
                isOpen={openEvalId === env.id}
                onToggle={() =>
                  setOpenEvalId((prev) => (prev === env.id ? null : env.id))
                }
                onEvaluationsUpdated={onPeerEvaluationsUpdated}
                onNotify={onNotify}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   TAB 5: ROLE-SKILLS TAB
   ============================================================================ */
interface ExploreRoleSkillsTabProps {
  roleSkills: DiscoveredRoleSkillItem[];
  searchQuery: string;
  onOpenActivity: (itemId: string) => void;
  onOpenProfile: (username: string) => void;
  onOpenDirect?: (peer: DirectPeerTarget) => void;
}

export const ExploreRoleSkillsTab: React.FC<ExploreRoleSkillsTabProps> = ({
  roleSkills,
  searchQuery,
  onOpenActivity,
  onOpenProfile,
  onOpenDirect,
}) => {
  const [gradeFilter, setGradeFilter] = useState<'all' | 'A' | 'B' | 'C' | 'verified'>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  const availableRoles = useMemo(() => {
    const set = new Set<string>();
    for (const item of roleSkills) {
      if (item.roleTitle) set.add(item.roleTitle);
    }
    return Array.from(set);
  }, [roleSkills]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roleSkills.filter((rs) => {
      if (gradeFilter === 'verified' && !rs.verified) return false;
      if ((gradeFilter === 'A' || gradeFilter === 'B' || gradeFilter === 'C') && rs.grade !== gradeFilter) {
        return false;
      }
      if (roleFilter !== 'all' && rs.roleTitle !== roleFilter) return false;
      if (!q) return true;
      return [
        rs.roleTitle,
        rs.skillTitle,
        rs.specialty || '',
        rs.gradeLabel || '',
        rs.ownerFullName,
        rs.ownerUsername,
        rs.activityTitle,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [roleSkills, searchQuery, gradeFilter, roleFilter]);

  return (
    <div className="space-y-3" data-eshragh-section="explore-role-skills-tab">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'همه سطوح' },
            { id: 'A', label: 'سطح الف' },
            { id: 'B', label: 'سطح ب' },
            { id: 'C', label: 'سطح ج' },
            { id: 'verified', label: 'تأییدشده' },
          ] as const
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setGradeFilter(chip.id)}
            className={`min-h-[36px] shrink-0 rounded-[10px] border px-3 text-xs transition-colors ${
              gradeFilter === chip.id
                ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                : 'border-ui-border bg-brand-surface font-medium text-brand-text'
            }`}
          >
            {chip.label}
          </button>
        ))}

        {availableRoles.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => setRoleFilter((prev) => (prev === role ? 'all' : role))}
            className={`min-h-[36px] shrink-0 rounded-[10px] border px-3 text-xs transition-colors ${
              roleFilter === role
                ? 'border-brand-tertiary bg-ui-primary-soft font-bold text-brand-primary'
                : 'border-ui-border bg-brand-surface font-medium text-status-gray'
            }`}
          >
            {role}
          </button>
        ))}
      </div>

      <div className="text-xs font-medium text-status-gray tabular-nums">
        <strong className="font-bold text-brand-primary">{toPersianDigits(filtered.length)}</strong>{' '}
        نقش‌ـ‌مهارت ثبت‌شده کاربران
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
          <Award className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            نقش‌ـ‌مهارتی با این فیلتر پیدا نشد
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((rs) => (
            <article
              key={rs.id}
              className="rounded-[16px] border border-ui-border bg-brand-surface p-3.5 shadow-xs space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-ui-primary-soft px-2 py-0.5 text-[11px] font-bold text-brand-primary">
                      {rs.roleTitle}
                    </span>
                    <h3 className="text-sm font-bold text-brand-primary">{rs.skillTitle}</h3>
                  </div>
                  {rs.specialty && (
                    <div className="mt-1 text-[11px] text-status-gray">تخصص: {rs.specialty}</div>
                  )}
                </div>

                {rs.gradeLabel ? (
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getGradeBadgeClass(
                      rs.grade
                    )}`}
                  >
                    {rs.gradeLabel}
                  </span>
                ) : rs.verified ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    <ShieldCheck className="h-3 w-3" />
                    تأییدشده
                  </span>
                ) : null}
              </div>

              {(rs.scorePercent !== null || rs.remainingDays !== null) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray tabular-nums">
                  {rs.scorePercent !== null && (
                    <span className="rounded-lg bg-ui-subtle px-2 py-0.5 font-bold text-brand-primary">
                      امتیاز ارزیابی: {toPersianDigits(rs.scorePercent)} از ۱۰۰
                    </span>
                  )}
                  {rs.remainingDays !== null && (
                    <span className="rounded-lg bg-ui-subtle px-2 py-0.5">
                      فعال تا {toPersianDigits(rs.remainingDays)} روز دیگر
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 rounded-[10px] bg-ui-subtle px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(rs.ownerUsername)}
                  className="flex min-w-0 items-center gap-2 text-start"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-primary text-[11px] font-bold text-brand-surface">
                    {rs.ownerInitials}
                  </span>
                  <span className="truncate text-xs font-bold text-brand-primary">
                    {rs.ownerFullName}
                  </span>
                  {rs.ownerIdentityVerified && (
                    <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-status-green" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActivity(rs.activityItemId)}
                  className="shrink-0 text-[11px] font-bold text-brand-tertiary hover:underline"
                >
                  مستند فعالیت
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProfile(rs.ownerUsername)}
                  className="flex min-h-[38px] flex-1 items-center justify-center rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                >
                  پروفایل متخصص
                </button>
                {onOpenDirect && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDirect({
                        username: rs.ownerUsername,
                        fullName: rs.ownerFullName,
                        initials: rs.ownerInitials,
                        subtitle: `${rs.roleTitle} · ${rs.skillTitle}`,
                        isVerified: rs.ownerIdentityVerified,
                      })
                    }
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>درخواست همکاری</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   TAB 6 & 7: GROUPS & ORGANIZATIONS TABS (SEPARATED)
   ============================================================================ */
interface ExploreGroupsTabProps {
  kind: 'group' | 'organization';
  groups: DiscoveredGroupItem[];
  searchQuery: string;
  onOpenGroup?: (groupName: string) => void;
  onOpenProfile: (username: string) => void;
}

export const ExploreGroupsTab: React.FC<ExploreGroupsTabProps> = ({
  kind,
  groups,
  searchQuery,
  onOpenGroup,
  onOpenProfile,
}) => {
  const isOrg = kind === 'organization';
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (g.entityKind !== kind) return false;
      if (!q) return true;
      return [
        g.name,
        ...g.topSkills,
        ...g.provinces,
        ...g.members.map((m) => `${m.fullName} ${m.username}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [groups, kind, searchQuery]);

  const HeaderIcon = isOrg ? Building2 : UsersRound;

  return (
    <div
      className="space-y-3"
      data-eshragh-section={isOrg ? 'explore-organizations-tab' : 'explore-groups-tab'}
    >
      <div className="text-xs font-medium text-status-gray tabular-nums">
        <strong className="font-bold text-brand-primary">{toPersianDigits(filtered.length)}</strong>{' '}
        {isOrg ? 'تشکل و کانون فعال در شبکه اشراق' : 'گروه و تیم رسانه‌ای فعال در شبکه اشراق'}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
          <HeaderIcon className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            {isOrg ? 'تشکل یا کانونی با این عبارت یافت نشد' : 'گروه یا تیمی با این عبارت یافت نشد'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((g) => (
            <article
              key={g.name}
              className="rounded-[16px] border border-ui-border bg-brand-surface p-4 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-ui-primary-soft text-brand-primary">
                    <HeaderIcon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-brand-primary">{g.name}</h3>
                    <div className="mt-0.5 text-[11px] text-status-gray tabular-nums">
                      {toPersianDigits(g.members.length)} عضو · {toPersianDigits(g.activitiesCount)} فعالیت ·{' '}
                      {toPersianDigits(g.environmentsCount)} محیط
                    </div>
                  </div>
                </div>
              </div>

              {g.topSkills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {g.topSkills.map((s) => (
                    <span
                      key={s}
                      className="rounded-full border border-ui-border bg-ui-subtle px-2.5 py-0.5 text-[11px] font-medium text-brand-primary"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {g.members.slice(0, 5).map((m) => (
                  <button
                    key={m.username}
                    type="button"
                    onClick={() => onOpenProfile(m.username)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ui-border bg-brand-surface px-2.5 py-1 text-[11px] font-medium text-brand-primary hover:bg-ui-subtle"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary text-[9px] font-bold text-brand-surface">
                      {m.initials}
                    </span>
                    <span>{m.fullName}</span>
                  </button>
                ))}
              </div>

              {onOpenGroup && (
                <button
                  type="button"
                  onClick={() => onOpenGroup(g.name)}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
                >
                  <span>{isOrg ? 'مشاهده صفحه تشکل و اعضا' : 'مشاهده صفحه گروه و اعضا'}</span>
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   TAB 7: SYNERGY OPPORTUNITIES TAB
   ============================================================================ */
interface ExploreSynergyTabProps {
  items: ExploreActivityItem[];
  searchQuery: string;
  collaboratedCardIds: string[];
  onOpenActivity: (itemId: string) => void;
  onOpenProfile: (username: string) => void;
  onQuickCollaborate: (cardId: string, cardTitle: string, ownerName: string) => void;
  onOpenDirect?: (peer: DirectPeerTarget) => void;
}

export const ExploreSynergyTab: React.FC<ExploreSynergyTabProps> = ({
  items,
  searchQuery,
  collaboratedCardIds,
  onOpenActivity,
  onOpenProfile,
  onQuickCollaborate,
  onOpenDirect,
}) => {
  const synergyItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const pTypes = item.card.participationTypes || [];
      const isCollaborative =
        pTypes.includes('group_member') ||
        pTypes.includes('group_leader') ||
        pTypes.includes('project_based') ||
        pTypes.includes('volunteer') ||
        item.synergyRequesters.length > 0 ||
        Boolean(item.card.detectedSkills?.length);
      if (!isCollaborative) return false;
      if (!q) return true;
      return [
        item.card.title,
        item.card.summary,
        item.ownerFullName,
        item.ownerUsername,
        item.ownerProvince,
        item.ownerGroup,
        ...(item.card.detectedRoles || []),
        ...(item.card.detectedSkills || []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, searchQuery]);

  return (
    <div className="space-y-3" data-eshragh-section="explore-synergy-tab">
      <div className="rounded-[14px] border border-brand-tertiary/30 bg-ui-primary-soft/60 p-3 text-xs leading-5 text-brand-primary flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-tertiary" />
        <span>
          در این بخش فعالیت‌ها و کنشگران آماده همکاری تیمی و پروژه‌های مشترک نمایش داده می‌شوند. با یک کلیک می‌توانید درخواست هم‌افزایی بفرستید یا مستقیم گفتگو کنید.
        </span>
      </div>

      <div className="text-xs font-medium text-status-gray tabular-nums">
        <strong className="font-bold text-brand-primary">{toPersianDigits(synergyItems.length)}</strong>{' '}
        فرصت هم‌افزایی و همکاری مشترک
      </div>

      {synergyItems.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
          <Handshake className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            فرصت هم‌افزایی با این جستجو پیدا نشد
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {synergyItems.map((item) => {
            const hasRequested = collaboratedCardIds.includes(item.card.id);
            return (
              <article
                key={item.id}
                className="rounded-[16px] border border-ui-border bg-brand-surface p-3.5 shadow-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(item.ownerUsername)}
                    className="flex min-w-0 items-center gap-2.5 text-start"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-bold text-brand-surface">
                      {item.ownerInitials}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-bold text-brand-primary">
                          {item.ownerFullName}
                        </span>
                        {item.ownerIdentityVerified && (
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-status-green" />
                        )}
                      </div>
                      <div className="text-[11px] text-status-gray truncate">
                        {item.ownerGroup} · {item.ownerProvince}
                      </div>
                    </div>
                  </button>

                  <span className="shrink-0 rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
                    {item.card.detectedRole || 'کنشگر'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenActivity(item.id)}
                  className="block w-full text-start space-y-1"
                >
                  <h3 className="text-sm font-bold text-brand-primary">{item.card.title}</h3>
                  {item.card.summary && (
                    <p className="line-clamp-2 text-xs leading-5 text-brand-text/90">
                      {item.card.summary}
                    </p>
                  )}
                </button>

                {(item.card.detectedSkills || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(item.card.detectedSkills || []).slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-ui-border bg-ui-subtle px-2.5 py-0.5 text-[11px] font-medium text-brand-primary"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={hasRequested || item.isOwnActivity}
                    onClick={() => onQuickCollaborate(item.card.id, item.card.title, item.ownerFullName)}
                    className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-bold transition-colors ${
                      hasRequested
                        ? 'border border-status-green/40 bg-emerald-50 text-status-green'
                        : item.isOwnActivity
                        ? 'bg-ui-subtle text-status-gray cursor-default'
                        : 'bg-brand-primary text-brand-surface'
                    }`}
                  >
                    {hasRequested ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>درخواست هم‌افزایی ثبت شد</span>
                      </>
                    ) : item.isOwnActivity ? (
                      <span>فعالیت شما</span>
                    ) : (
                      <>
                        <Handshake className="h-3.5 w-3.5" />
                        <span>اعلام آمادگی و هم‌افزایی</span>
                      </>
                    )}
                  </button>

                  {onOpenDirect && !item.isOwnActivity && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDirect({
                          username: item.ownerUsername,
                          fullName: item.ownerFullName,
                          initials: item.ownerInitials,
                          subtitle: `هم‌افزایی در: ${item.card.title}`,
                          groupName: item.ownerGroup,
                          isVerified: item.ownerIdentityVerified,
                        })
                      }
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>دایرکت</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
