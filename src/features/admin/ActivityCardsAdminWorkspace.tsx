import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  CalendarDays,
  ChevronDown,
  RefreshCw,
  Search,
  UserRound,
} from 'lucide-react';
import { ACTIVITY_CATEGORIES } from '../../data/activity-catalog';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { normalizePersianText, toPersianDigits } from '../../lib/normalization';
import { fetchAdminUsersFromDb, AdminUserDirectoryEntry } from '../../services/state-sync.service';
import {
  ActivityMediaAttachment,
  ProfileActivityCard,
} from '../../types/activity';
import { ActivityDetailPage } from '../my-page/ActivityDetailPage';

type ActivityCardFilter = 'all' | 'active' | 'archived';
type ActivityCardSortKey =
  | 'newest'
  | 'oldest'
  | 'title_asc'
  | 'owner_asc'
  | 'envs_desc'
  | 'skills_desc';

interface ActivityCardListItem {
  key: string;
  owner: AdminUserDirectoryEntry;
  card: ProfileActivityCard;
}

interface ActivityTeamMember {
  id: string;
  fullName: string;
  nationalCodeSuffix: string;
  responsibilities: string[];
}

interface ActivityTeamWorkItem {
  id: string;
  title: string;
  assigneeId: string;
}

const MONJI_TWELFTH_ACTIVITY_TEAM = {
  members: [
    {
      id: 'mohammad-bakhtiari',
      fullName: 'محمد بختیاری',
      nationalCodeSuffix: '7801',
      responsibilities: ['ایده‌پرداز', 'سناریونویس'],
    },
    {
      id: 'morteza-hajiani',
      fullName: 'مرتضی حاجیانی',
      nationalCodeSuffix: '0011',
      responsibilities: ['گرافیست'],
    },
  ] satisfies ActivityTeamMember[],
  workItems: [
    { id: 'ideation', title: 'ایده‌پردازی محتوا', assigneeId: 'mohammad-bakhtiari' },
    { id: 'screenwriting', title: 'نگارش سناریو', assigneeId: 'mohammad-bakhtiari' },
    { id: 'graphic-design', title: 'طراحی گرافیک و پوستر', assigneeId: 'morteza-hajiani' },
  ] satisfies ActivityTeamWorkItem[],
};

function getActivityTeam(
  card: ProfileActivityCard,
  ownerUsername: string
): typeof MONJI_TWELFTH_ACTIVITY_TEAM | null {
  const username = ownerUsername.trim().replace(/^@/, '').toLowerCase();
  const title = normalizePersianText(card.title);
  return username === 'eshragh_8063' &&
    title === normalizePersianText('ایتا - منجی دوازدهم')
    ? MONJI_TWELFTH_ACTIVITY_TEAM
    : null;
}

function findTeamMemberUser(
  member: ActivityTeamMember,
  users: AdminUserDirectoryEntry[]
): AdminUserDirectoryEntry | null {
  const expectedName = normalizePersianText(member.fullName);
  const expectedSuffix = toPersianDigits(member.nationalCodeSuffix);
  const matches = users.filter((user) => {
    if (
      user.identifierType !== 'national_code' ||
      normalizePersianText(user.fullName) !== expectedName
    ) {
      return false;
    }
    const nationalCode = toPersianDigits(user.identifierValue).replace(/[^۰-۹]/g, '');
    return nationalCode.endsWith(expectedSuffix);
  });
  return matches.length === 1 ? matches[0] : null;
}

function formatDateTimeFa(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getActivityStateLabel(card: ProfileActivityCard): string {
  if (card.archivedAt) return 'بایگانی‌شده';
  switch (card.lifecycleStatus) {
    case 'expiring_soon':
      return 'نزدیک به پایان اعتبار';
    case 'expired':
      return 'اعتبار پایان‌یافته';
    case 'stagnant_closed':
      return 'راکد و بسته';
    default:
      return 'فعال';
  }
}

function isActiveActivityCard(card: ProfileActivityCard): boolean {
  return (
    !card.archivedAt &&
    card.lifecycleStatus !== 'expired' &&
    card.lifecycleStatus !== 'stagnant_closed'
  );
}

function DetailSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details
      open={defaultOpen || undefined}
      className="group space-y-3 rounded-[14px] border border-ui-border bg-brand-surface p-4"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 border-b border-ui-border pb-2 text-sm font-bold text-brand-primary [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 text-xs leading-6 text-brand-text">{children}</div>
    </details>
  );
}

function ActivityCardSupplementalDetails({
  card,
  ownerFullName,
  ownerUsername,
}: {
  card: ProfileActivityCard;
  ownerFullName: string;
  ownerUsername: string;
}) {
  const sourceLabel =
    card.source === 'ai_approved' ? 'تأیید پیش‌نمایش هوشمند' : 'اصلاح و انتشار توسط کاربر';
  const activityTeam = getActivityTeam(card, ownerUsername);
  const lifecycleDetails = [
    card.lifecycleStatus ? `وضعیت: ${getActivityStateLabel(card)}` : '',
    card.closedAt ? `زمان بسته‌شدن: ${formatDateTimeFa(card.closedAt)}` : '',
    card.lastRenewedAt ? `آخرین تمدید: ${formatDateTimeFa(card.lastRenewedAt)}` : '',
    typeof card.renewalCount === 'number'
      ? `تعداد تمدید: ${toPersianDigits(card.renewalCount)}`
      : '',
    card.archivedAt ? `زمان بایگانی: ${formatDateTimeFa(card.archivedAt)}` : '',
  ].filter(Boolean);

  return (
    <>
      <DetailSection title="سوابق و اطلاعات ثبت کارت">
        <div className="grid gap-3 sm:grid-cols-2">
          <p><strong>روش ثبت: </strong>{sourceLabel}</p>
          <p>
            <strong>اطمینان هوش مصنوعی: </strong>
            {card.aiConfidencePercent !== undefined
              ? `${toPersianDigits(card.aiConfidencePercent)}٪`
              : card.aiConfidence || 'ثبت نشده'}
          </p>
          <p><strong>زمان ایجاد: </strong>{formatDateTimeFa(card.createdAt)}</p>
          <p><strong>آخرین ویرایش: </strong>{formatDateTimeFa(card.updatedAt)}</p>
        </div>
        {lifecycleDetails.length > 0 && (
          <ul className="list-inside list-disc space-y-1">
            {lifecycleDetails.map((detail) => <li key={detail}>{detail}</li>)}
          </ul>
        )}
        {card.sourceNote && (
          <p className="rounded-[10px] bg-ui-subtle p-3">
            <strong>یادداشت منبع: </strong>{card.sourceNote}
          </p>
        )}
      </DetailSection>

      {card.initialRequirements && card.initialRequirements.length > 0 && (
        <DetailSection title="الزامات اولیه و شواهد">
          {card.initialRequirements.map((requirement) => (
            <article key={requirement.id} className="rounded-[10px] bg-ui-subtle p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-brand-primary">{requirement.title}</strong>
                <span>{requirement.status === 'met' ? 'تکمیل‌شده' : requirement.status === 'needs_action' ? 'نیازمند اقدام' : 'در انتظار'}</span>
              </div>
              <p className="mt-1">{requirement.description}</p>
              <p className="mt-1 text-status-gray"><strong>مبنای ارزیابی: </strong>{requirement.basis}</p>
              {requirement.aiDecision && (
                <p className="mt-1 text-status-gray">
                  تصمیم هوش مصنوعی: {requirement.aiDecision}
                  {requirement.confidencePercent !== undefined
                    ? ` · اطمینان ${toPersianDigits(requirement.confidencePercent)}٪`
                    : ''}
                </p>
              )}
            </article>
          ))}
        </DetailSection>
      )}

      {card.roleSkillVerdicts && card.roleSkillVerdicts.length > 0 && (
        <DetailSection title="دلایل تشخیص هوش مصنوعی (تفکیک نقش و مهارت)" defaultOpen>
          {card.roleSkillVerdicts.map((verdict) => (
            <article key={verdict.id} className="rounded-[10px] bg-ui-subtle p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-brand-primary">{verdict.name}</strong>
                <span>
                  {verdict.status === 'confirmed_ai'
                    ? 'تأیید هوش مصنوعی'
                    : verdict.status === 'rejected_ai'
                    ? 'رد هوش مصنوعی'
                    : 'نیازمند مدرک'}
                  {' · '}{toPersianDigits(verdict.confidencePercent)}٪
                </span>
              </div>
              <p className="mt-1">{verdict.definition}</p>
              <p className="mt-1 text-status-gray">{verdict.reasoning}</p>
              {verdict.requiredDocumentHint && (
                <p className="mt-1"><strong>مدرک موردنیاز: </strong>{verdict.requiredDocumentHint}</p>
              )}
              {verdict.submittedDocumentName && (
                <p className="mt-1"><strong>مدرک ارسال‌شده: </strong>{verdict.submittedDocumentName}</p>
              )}
              {verdict.submittedDocumentNote && (
                <p className="mt-1"><strong>توضیح مدرک: </strong>{verdict.submittedDocumentNote}</p>
              )}
            </article>
          ))}
        </DetailSection>
      )}

      {card.demographicInsights && (
        <DetailSection title="شناخت مخاطب و گستره فعالیت">
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <div><dt className="font-bold text-status-gray">مخاطب اصلی</dt><dd>{card.demographicInsights.primaryAudience || '—'}</dd></div>
            <div><dt className="font-bold text-status-gray">گروه سنی</dt><dd>{card.demographicInsights.ageRange || '—'}</dd></div>
            <div><dt className="font-bold text-status-gray">گستره جغرافیایی</dt><dd>{card.demographicInsights.geographyScope || '—'}</dd></div>
            <div><dt className="font-bold text-status-gray">توازن جنسیتی</dt><dd>{card.demographicInsights.genderBalance || '—'}</dd></div>
            <div><dt className="font-bold text-status-gray">منبع تحلیل</dt><dd>{card.demographicInsights.extractionSource}</dd></div>
            <div><dt className="font-bold text-status-gray">وضعیت پویایی</dt><dd>{card.demographicInsights.activityPulseLabel || '—'}</dd></div>
          </dl>
          {card.demographicInsights.summaryNote && <p>{card.demographicInsights.summaryNote}</p>}
        </DetailSection>
      )}

      {card.mediaAttachments && card.mediaAttachments.length > 0 && (
        <DetailSection title="جزئیات پیوست‌ها">
          {card.mediaAttachments.map((attachment: ActivityMediaAttachment) => (
            <article key={attachment.id} className="rounded-[10px] bg-ui-subtle p-3">
              <strong className="text-brand-primary">{attachment.name}</strong>
              <p>
                {attachment.mimeType || 'نوع نامشخص'}
                {' · '}{toPersianDigits(attachment.sizeKb)} کیلوبایت
                {attachment.durationLabel ? ` · ${attachment.durationLabel}` : ''}
                {attachment.dimensionsLabel ? ` · ${attachment.dimensionsLabel}` : ''}
              </p>
              {attachment.textExcerpt && <p className="mt-1">{attachment.textExcerpt}</p>}
            </article>
          ))}
        </DetailSection>
      )}

      {card.continuationLogs && card.continuationLogs.length > 0 && (
        <DetailSection title="همه سوابق استمرار فعالیت">
          {card.continuationLogs.map((log) => (
            <article key={log.id} className="rounded-[10px] bg-ui-subtle p-3">
              <p>{log.note}</p>
              <p className="mt-1 text-status-gray">
                {log.skillName ? `${log.skillName} · ` : ''}{formatDateTimeFa(log.createdAt)}
              </p>
              {log.link && (
                <a
                  href={log.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block break-all text-brand-tertiary hover:underline"
                >
                  {log.link}
                </a>
              )}
            </article>
          ))}
        </DetailSection>
      )}

      {activityTeam && (
        <DetailSection title="اعضای تیم و تقسیم فعالیت‌های خرد">
          <div className="rounded-[10px] bg-ui-subtle p-3">
            <strong className="text-brand-primary">صاحب کارت: </strong>
            <span>{ownerFullName}</span>
          </div>
          <div className="space-y-2">
            {activityTeam.members.map((member) => (
              <article
                key={member.id}
                className="rounded-[10px] border border-ui-border bg-brand-surface p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-brand-primary">{member.fullName}</strong>
                  <span className="text-[11px] text-status-gray">
                    کد ملی: <bdi dir="ltr">******{member.nationalCodeSuffix}</bdi>
                  </span>
                </div>
                <p className="mt-1 text-status-gray">
                  مسئولیت‌ها: {member.responsibilities.join(' · ')}
                </p>
              </article>
            ))}
          </div>
          <div>
            <h4 className="mb-2 font-bold text-brand-primary">فعالیت‌های خرد در حال انجام</h4>
            <ul className="space-y-2">
              {activityTeam.workItems.map((workItem) => {
                const assignee = activityTeam.members.find(
                  (member) => member.id === workItem.assigneeId
                );
                return (
                  <li
                    key={workItem.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-ui-subtle p-3"
                  >
                    <span>{workItem.title}</span>
                    <span className="font-bold text-brand-primary">
                      {assignee?.fullName || 'مسئول تعیین نشده'}
                      {' · '}در حال انجام
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="text-[11px] text-status-gray">
            برای حفظ محرمانگی، کد ملی اعضا به‌صورت پوشیده نمایش داده می‌شود.
          </p>
        </DetailSection>
      )}
    </>
  );
}

export const ActivityCardsAdminWorkspace: React.FC = () => {
  const [users, setUsers] = useState<AdminUserDirectoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ActivityCardFilter>('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [sortBy, setSortBy] = useState<ActivityCardSortKey>('newest');
  const [selectedCardKey, setSelectedCardKey] = useState<string | null>(null);

  const loadCards = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    setLoadError(null);
    const result = await fetchAdminUsersFromDb();
    if (result) {
      setUsers(result.users);
    } else {
      setLoadError('دریافت کارت‌های فعالیت از پایگاه داده ناموفق بود. دوباره تلاش کنید.');
    }
    setIsLoading(false);
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const allCards = useMemo<ActivityCardListItem[]>(
    () =>
      users.flatMap((owner) =>
        (Array.isArray(owner.activity?.profileCards) ? owner.activity.profileCards : []).map(
          (card) => ({
            key: `${owner.scopeKey}::${card.id}`,
            owner,
            card,
          })
        )
      ).sort((left, right) => {
        const leftTime = Date.parse(left.card.updatedAt || left.card.createdAt || '');
        const rightTime = Date.parse(right.card.updatedAt || right.card.createdAt || '');
        return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
      }),
    [users]
  );

  const roleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const { card } of allCards) {
      if (card.detectedRole) set.add(card.detectedRole);
      for (const r of card.detectedRoles || []) {
        if (r) set.add(r);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [allCards]);

  const ownerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const { owner } of allCards) {
      if (!map.has(owner.scopeKey)) {
        map.set(owner.scopeKey, owner.fullName || owner.username || owner.phone);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'fa'));
  }, [allCards]);

  const filteredCards = useMemo(() => {
    const query = normalizePersianText(searchQuery);
    const list = allCards.filter(({ owner, card }) => {
      if (filter === 'active' && !isActiveActivityCard(card)) return false;
      if (filter === 'archived' && !card.archivedAt) return false;
      if (ownerFilter !== 'all' && owner.scopeKey !== ownerFilter) return false;
      if (roleFilter !== 'all') {
        const cardRoles = [card.detectedRole, ...(card.detectedRoles || [])].filter(Boolean);
        if (!cardRoles.includes(roleFilter)) return false;
      }
      if (!query) return true;
      const searchable = normalizePersianText(
        [
          owner.fullName,
          owner.username,
          owner.phone,
          card.title,
          card.summary,
          card.roleHint,
          card.detectedRole,
          ...(card.detectedRoles || []),
          ...(card.detectedSkills || []),
          ...(card.environments || []).map((environment) => `${environment.title} ${environment.handleOrDomain}`),
        ].join(' ')
      );
      return searchable.includes(query);
    });

    return list.slice().sort((left, right) => {
      const leftTime = Date.parse(left.card.updatedAt || left.card.createdAt || '') || 0;
      const rightTime = Date.parse(right.card.updatedAt || right.card.createdAt || '') || 0;
      switch (sortBy) {
        case 'oldest':
          return leftTime - rightTime;
        case 'title_asc':
          return (left.card.title || '').localeCompare(right.card.title || '', 'fa');
        case 'owner_asc':
          return (left.owner.fullName || '').localeCompare(right.owner.fullName || '', 'fa');
        case 'envs_desc':
          return (right.card.environments?.length || 0) - (left.card.environments?.length || 0);
        case 'skills_desc':
          return (right.card.detectedSkills?.length || 0) - (left.card.detectedSkills?.length || 0);
        case 'newest':
        default:
          return rightTime - leftTime;
      }
    });
  }, [allCards, filter, roleFilter, ownerFilter, sortBy, searchQuery]);

  const selectedCard = allCards.find((item) => item.key === selectedCardKey) || null;
  const archivedCount = allCards.filter(({ card }) => Boolean(card.archivedAt)).length;
  const activeCount = allCards.filter(({ card }) => isActiveActivityCard(card)).length;
  const selectedActivityTeam = selectedCard
    ? getActivityTeam(selectedCard.card, selectedCard.owner.username)
    : null;
  const activityTeamMembers = selectedActivityTeam?.members.map((member) => {
    const directoryUser = findTeamMemberUser(member, users);
    return {
      id: member.id,
      fullName: directoryUser?.fullName || member.fullName,
      userId: directoryUser?.userId || null,
      roleSkills: Array.from(
        new Set(
          [
            ...(directoryUser?.roles || []),
            ...(directoryUser?.skills || []),
            ...member.responsibilities,
          ]
            .map((item) => item.trim())
            .filter(Boolean)
        )
      ),
    };
  }) || [];

  if (selectedCard) {
    return (
      <div className="space-y-4">
        <ActivityDetailPage
          card={selectedCard.card}
          ownerFullName={selectedCard.owner.fullName}
          ownerUsername={selectedCard.owner.username}
          ownerUserId={selectedCard.owner.userId}
          activityTeamMembers={activityTeamMembers}
          hasSentCollaboration={false}
          isOwner
          readOnly
          backLabel="بازگشت به فهرست کارت‌ها"
          onBack={() => setSelectedCardKey(null)}
          onSubmitCollaboration={() => undefined}
        />
        <ActivityCardSupplementalDetails
          card={selectedCard.card}
          ownerFullName={selectedCard.owner.fullName}
          ownerUsername={selectedCard.owner.username}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کل کارت‌های فعالیت</span>
            <Activity className="h-4 w-4 text-brand-primary" />
          </div>
          <div className="mt-2 text-xl font-extrabold text-brand-primary">{toPersianDigits(allCards.length)}</div>
        </div>
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کارت‌های فعال</span>
            <UserRound className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-xl font-extrabold text-emerald-700">{toPersianDigits(activeCount)}</div>
        </div>
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کارت‌های بایگانی‌شده</span>
            <Archive className="h-4 w-4 text-status-gray" />
          </div>
          <div className="mt-2 text-xl font-extrabold text-status-gray">{toPersianDigits(archivedCount)}</div>
        </div>
      </section>

      <section className="space-y-4 rounded-[16px] border border-ui-border bg-brand-surface p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-brand-primary">کارت‌های فعالیت کاربران</h2>
            <p className="mt-1 text-xs text-status-gray">
              کارت را انتخاب کنید تا شناسنامه و جزئیات کامل فعالیت را ببینید.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadCards(true)}
            disabled={isLoading || isRefreshing}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-[9px] border border-ui-border px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            به‌روزرسانی
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="جست‌وجو در عنوان، نام کاربر، نقش یا مهارت..."
              aria-label="جست‌وجوی کارت‌های فعالیت"
              className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-surface ps-9 pe-3 text-xs focus:border-brand-primary"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            aria-label="فیلتر نقش"
            className="h-10 w-full sm:w-auto rounded-[10px] border border-ui-border bg-brand-surface px-2.5 text-xs font-semibold text-brand-text"
          >
            <option value="all">همه نقش‌ها</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            value={ownerFilter}
            onChange={(event) => setOwnerFilter(event.target.value)}
            aria-label="فیلتر کاربر"
            className="h-10 w-full sm:w-auto sm:max-w-[190px] rounded-[10px] border border-ui-border bg-brand-surface px-2.5 text-xs font-semibold text-brand-text"
          >
            <option value="all">همه کاربران</option>
            {ownerOptions.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as ActivityCardSortKey)}
            aria-label="مرتب‌سازی کارت‌های فعالیت"
            className="h-10 w-full sm:w-auto rounded-[10px] border border-ui-border bg-brand-surface px-2.5 text-xs font-semibold text-brand-text"
          >
            <option value="newest">مرتب‌سازی: جدیدترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="title_asc">عنوان (الف تا ی)</option>
            <option value="owner_asc">نام کاربر (الف تا ی)</option>
            <option value="envs_desc">بیشترین محیط رسانه‌ای</option>
            <option value="skills_desc">بیشترین مهارت</option>
          </select>
          <div className="flex w-full sm:w-auto gap-1 rounded-[10px] bg-ui-subtle p-1">
            {([
              ['all', 'همه'],
              ['active', 'فعال'],
              ['archived', 'بایگانی'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`min-h-[36px] flex-1 sm:flex-initial rounded-[7px] px-3 text-[11px] font-bold transition-colors ${
                  filter === value
                    ? 'bg-brand-primary text-white'
                    : 'text-status-gray hover:bg-brand-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loadError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            <span className="font-medium">{loadError}</span>
            <button
              type="button"
              onClick={() => void loadCards()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-rose-700 px-3 text-xs font-bold text-white hover:bg-rose-800"
            >
              تلاش مجدد
            </button>
          </div>
        )}

        {isLoading ? (
          <AdminTableSkeleton label="در حال بارگذاری کارت‌های فعالیت" rows={5} />
        ) : filteredCards.length === 0 ? (
          <div className="rounded-[12px] bg-ui-subtle px-4 py-10 text-center text-sm text-status-gray">
            {allCards.length === 0 ? 'هنوز کارتی در دیتابیس ثبت نشده است.' : 'کارتی با این جست‌وجو یا فیلتر پیدا نشد.'}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredCards.map(({ key, owner, card }) => {
              const categories = card.categories
                .map((category) => ACTIVITY_CATEGORIES.find((item) => item.id === category)?.title || category)
                .slice(0, 2);
              const roleNames = card.detectedRoles?.length
                ? card.detectedRoles
                : [card.detectedRole || card.roleHint].filter(Boolean);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedCardKey(key)}
                  className="group flex h-full flex-col overflow-hidden rounded-[14px] border border-ui-border bg-brand-surface text-start transition hover:border-brand-primary/40 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
                >
                  {card.coverImageDataUrl ? (
                    <img
                      src={card.coverImageDataUrl}
                      alt=""
                      className="h-36 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-24 items-center justify-center bg-ui-primary-soft text-brand-primary">
                      <Activity className="h-8 w-8" />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-3 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 text-sm font-bold text-brand-primary group-hover:text-brand-tertiary">
                        {card.title || 'فعالیت بدون عنوان'}
                      </h3>
                      <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${
                        card.archivedAt
                          ? 'bg-ui-subtle text-status-gray'
                          : card.lifecycleStatus === 'stagnant_closed'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}>
                        {getActivityStateLabel(card)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-status-gray">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ui-primary-soft font-bold text-brand-primary">
                        {owner.initials}
                      </span>
                      <span className="min-w-0 truncate font-bold text-brand-text">{owner.fullName}</span>
                      {owner.username && <bdi dir="ltr" className="truncate">@{owner.username}</bdi>}
                    </div>
                    <p className="line-clamp-3 flex-1 text-xs leading-6 text-status-gray">
                      {card.summary || 'توضیحی برای این فعالیت ثبت نشده است.'}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {roleNames.slice(0, 3).map((role) => (
                        <span key={role} className="rounded-[6px] bg-ui-primary-soft px-2 py-1 text-[10px] font-bold text-brand-primary">
                          {role}
                        </span>
                      ))}
                      {categories.map((category) => (
                        <span key={category} className="rounded-[6px] bg-ui-subtle px-2 py-1 text-[10px] text-status-gray">
                          {category}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center justify-between border-t border-ui-border pt-2 text-[10px] text-status-gray">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {formatDateTimeFa(card.updatedAt || card.createdAt)}
                      </span>
                      <span>{toPersianDigits(card.environments?.length || 0)} محیط</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
