import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Globe2,
  Package,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { ExploreActivityItem } from '../../data/explore-activities';
import { toPersianDigits } from '../../lib/normalization';
import { getAccountScopeKey } from '../../lib/storage';
import { getAuthSession } from '../../services/auth.service';
import {
  ExplorePeerEvaluationRecord,
  fetchPublicExploreSnapshotFromDb,
  PublicExploreSnapshot,
} from '../../services/state-sync.service';
import {
  extractEnvironmentsFromActivities,
  extractProductsFromActivities,
} from '../explore/ExploreDiscoveryTabs';
import {
  ExploreItemEvaluationAccordion,
  ExploreItemEvaluationTrigger,
} from '../explore/ExploreItemEvaluationAccordion';

interface UserPeerEvaluationsPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onEvaluatedCountChange?: (evaluatedCount: number, totalCount: number) => void;
}

type EntityTypeFilter = 'all' | 'user' | 'activity' | 'product' | 'environment';
type EvalStatusFilter = 'all' | 'evaluated' | 'pending';

interface UnifiedEvaluableEntity {
  key: string;
  targetType: 'user' | 'activity' | 'product' | 'environment';
  targetId: string;
  title: string;
  subtitle: string;
  ownerName: string;
  ownerUsername: string;
  activityItemId?: string;
  externalUrl?: string;
  metaBadges: string[];
  evaluations: ExplorePeerEvaluationRecord[];
  avgScore: number | null;
}

function getTierMeta(totalScore: number) {
  if (totalScore >= 80) {
    return { label: 'سطح الف (ممتاز)', badge: 'border-emerald-300 bg-emerald-50 text-emerald-800' };
  }
  if (totalScore >= 60) {
    return { label: 'سطح ب (خوب)', badge: 'border-sky-300 bg-sky-50 text-sky-800' };
  }
  if (totalScore >= 40) {
    return { label: 'سطح ج (مقدماتی)', badge: 'border-amber-300 bg-amber-50 text-amber-800' };
  }
  return { label: 'نیازمند ارتقا', badge: 'border-rose-200 bg-rose-50 text-rose-700' };
}

export const UserPeerEvaluationsPanel: React.FC<UserPeerEvaluationsPanelProps> = ({
  reviewerName,
  onNotify,
  onEvaluatedCountChange,
}) => {
  const [snapshot, setSnapshot] = useState<PublicExploreSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<EntityTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<EvalStatusFilter>('all');
  const [sortBy, setSortBy] = useState<
    'newest_eval' | 'oldest_eval' | 'score_desc' | 'score_asc' | 'evals_desc' | 'title_asc'
  >('newest_eval');
  const [searchQuery, setSearchQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);

  const loadSnapshot = async () => {
    setLoading(true);
    try {
      const snap = await fetchPublicExploreSnapshotFromDb();
      setSnapshot(snap);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSnapshot();
  }, []);

  const unifiedEntities = useMemo<UnifiedEvaluableEntity[]>(() => {
    if (!snapshot) return [];
    const peerMap = snapshot.peerEvaluations || {};
    const list: UnifiedEvaluableEntity[] = [];

    const makeAvg = (evals: ExplorePeerEvaluationRecord[]) =>
      evals.length > 0
        ? Math.round(evals.reduce((s, e) => s + e.totalScore, 0) / evals.length)
        : null;

    // 1. Users / Activists (افراد)
    for (const prof of snapshot.profiles || []) {
      const targetId = prof.userId;
      const key = `user:${targetId}`;
      const evals = peerMap[key] || [];
      list.push({
        key,
        targetType: 'user',
        targetId,
        title: prof.fullName,
        subtitle: prof.bio || `${prof.province} · @${prof.username}`,
        ownerName: prof.fullName,
        ownerUsername: prof.username,
        metaBadges: [
          prof.province,
          `${toPersianDigits(prof.activitiesCount)} فعالیت`,
          `${toPersianDigits(prof.verifiedEnvironmentsCount)} محیط احرازشده`,
        ].filter(Boolean),
        evaluations: evals,
        avgScore: makeAvg(evals),
      });
    }

    // Build ExploreActivityItem list to reuse exact product & environment extractors
    const activityItems: ExploreActivityItem[] = [];
    for (const entry of snapshot.entries || []) {
      for (const card of entry.profileCards || []) {
        if (!card?.id) continue;
        const itemId = `db-${entry.userId}-${card.id}`;
        activityItems.push({
          id: itemId,
          ownerFullName: entry.fullName,
          ownerIdentityVerified: entry.identityVerified,
          ownerUsername: entry.username,
          ownerInitials: entry.initials,
          ownerProvince: entry.province,
          ownerCity: entry.province,
          ownerGroup: entry.groups?.[0] || 'کنشگر مستقل',
          followersCount: entry.followersCount,
          filterGroups: [],
          synergyRequesters: [],
          initialComments: [],
          initialRating: 0,
          initialRatingsCount: 0,
          card,
        });

        // 2. Activities (فعالیت‌ها)
        const actKey = `activity:${card.id}`;
        const actEvals = peerMap[actKey] || [];
        list.push({
          key: actKey,
          targetType: 'activity',
          targetId: card.id,
          title: card.title,
          subtitle: card.summary || card.roleHint || '',
          ownerName: entry.fullName,
          ownerUsername: entry.username,
          activityItemId: card.id,
          metaBadges: [
            card.detectedRole || 'کنشگر',
            `${toPersianDigits((card.environments || []).length)} محیط`,
            `${toPersianDigits((card.detectedSkills || []).length)} مهارت`,
          ].filter(Boolean),
          evaluations: actEvals,
          avgScore: makeAvg(actEvals),
        });
      }
    }

    // 3. Products & Outputs (محصولات و تولیدات)
    const products = extractProductsFromActivities(activityItems);
    for (const prod of products) {
      const key = `product:${prod.id}`;
      const evals = peerMap[key] || [];
      list.push({
        key,
        targetType: 'product',
        targetId: prod.id,
        title: prod.title,
        subtitle: prod.description || prod.activityTitle,
        ownerName: prod.ownerFullName,
        ownerUsername: prod.ownerUsername,
        activityItemId: prod.activityItemId,
        externalUrl: prod.url,
        metaBadges: [prod.kindLabel, prod.sourceLabel].filter(Boolean),
        evaluations: evals,
        avgScore: makeAvg(evals),
      });
    }

    // 4. Environments (محیط‌ها)
    const environments = extractEnvironmentsFromActivities(
      activityItems,
      snapshot.reviewStatuses || {}
    );
    for (const env of environments) {
      const key = `environment:${env.id}`;
      const evals = peerMap[key] || [];
      list.push({
        key,
        targetType: 'environment',
        targetId: env.id,
        title: env.title,
        subtitle: `${env.platformLabel} · ${env.handleOrDomain || env.activityTitle}`,
        ownerName: env.ownerFullName,
        ownerUsername: env.ownerUsername,
        activityItemId: env.activityItemId,
        externalUrl: env.url,
        metaBadges: [
          env.platformLabel,
          env.verified ? 'احرازشده' : 'در نوبت احراز',
        ],
        evaluations: evals,
        avgScore: makeAvg(evals),
      });
    }

    // Sort: evaluated items first (newest/highest), then pending items
    return list.sort(
      (a, b) =>
        Number(b.evaluations.length > 0) - Number(a.evaluations.length > 0) ||
        b.evaluations.length - a.evaluations.length
    );
  }, [snapshot]);

  const counts = useMemo(() => {
    const byType = {
      all: unifiedEntities.length,
      user: 0,
      activity: 0,
      product: 0,
      environment: 0,
      evaluated: 0,
      pending: 0,
    };
    for (const item of unifiedEntities) {
      byType[item.targetType] += 1;
      if (item.evaluations.length > 0) byType.evaluated += 1;
      else byType.pending += 1;
    }
    return byType;
  }, [unifiedEntities]);

  useEffect(() => {
    onEvaluatedCountChange?.(counts.evaluated, counts.all);
  }, [counts.evaluated, counts.all, onEvaluatedCountChange]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedEntities.filter((item) => {
      if (typeFilter !== 'all' && item.targetType !== typeFilter) return false;
      if (statusFilter === 'evaluated' && item.evaluations.length === 0) return false;
      if (statusFilter === 'pending' && item.evaluations.length > 0) return false;
      if (!q) return true;
      return [
        item.title,
        item.subtitle,
        item.ownerName,
        item.ownerUsername,
        ...item.metaBadges,
        ...item.evaluations.map((e) => `${e.evaluatorName} ${e.note}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).slice().sort((a, b) => {
      const latestA = a.evaluations.reduce((mx, e) => Math.max(mx, Date.parse(e.createdAt || '') || 0), 0);
      const latestB = b.evaluations.reduce((mx, e) => Math.max(mx, Date.parse(e.createdAt || '') || 0), 0);
      switch (sortBy) {
        case 'oldest_eval':
          return (latestA || Number.MAX_SAFE_INTEGER) - (latestB || Number.MAX_SAFE_INTEGER);
        case 'score_desc':
          return (b.avgScore ?? -1) - (a.avgScore ?? -1);
        case 'score_asc':
          return (a.avgScore ?? 999) - (b.avgScore ?? 999);
        case 'evals_desc':
          return b.evaluations.length - a.evaluations.length;
        case 'title_asc':
          return (a.title || '').localeCompare(b.title || '', 'fa');
        case 'newest_eval':
        default:
          return latestB - latestA || b.evaluations.length - a.evaluations.length;
      }
    });
  }, [unifiedEntities, typeFilter, statusFilter, sortBy, searchQuery]);

  const handleEvaluationsUpdated = (
    targetKey: string,
    updatedList: ExplorePeerEvaluationRecord[]
  ) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            peerEvaluations: {
              ...(prev.peerEvaluations || {}),
              [targetKey]: updatedList,
            },
          }
        : prev
    );
  };

  const handleExportCsv = () => {
    const header = [
      'نوع مورد',
      'عنوان',
      'صاحب اثر / کنشگر',
      'نام کاربری',
      'تعداد ارزیابی',
      'میانگین امتیاز (از ۱۰۰)',
      'آخرین ارزیاب',
      'آخرین توضیحات',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const typeFa = (t: string) =>
      t === 'user'
        ? 'فرد / کنشگر'
        : t === 'activity'
        ? 'فعالیت'
        : t === 'product'
        ? 'محصول / اثر'
        : 'محیط فعالیت';
    const rows = filtered.map((item) => [
      typeFa(item.targetType),
      item.title,
      item.ownerName,
      item.ownerUsername,
      item.evaluations.length,
      item.avgScore ?? '',
      item.evaluations[0]?.evaluatorName ?? '',
      item.evaluations[0]?.note ?? '',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eshragh-all-evaluations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderTypeBadge = (t: UnifiedEvaluableEntity['targetType']) => {
    if (t === 'user') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-bold text-purple-700">
          <Users className="h-3 w-3" />
          فرد / کنشگر
        </span>
      );
    }
    if (t === 'activity') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
          <Activity className="h-3 w-3" />
          فعالیت
        </span>
      );
    }
    if (t === 'product') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
          <Package className="h-3 w-3" />
          محصول / اثر
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-700">
        <Globe2 className="h-3 w-3" />
        محیط فعالیت
      </span>
    );
  };

  const adminEvaluator = useMemo(() => {
    const authUser = getAuthSession()?.user;
    if (authUser) {
      const realFullName =
        `${authUser.firstName || ''} ${authUser.lastName || ''}`.trim() ||
        reviewerName ||
        'مدیر سامانه';
      return {
        scopeKey: getAccountScopeKey(authUser),
        userId: authUser.id,
        fullName: realFullName,
        username: (authUser as { username?: string }).username || authUser.phone || 'admin',
      };
    }
    return {
      scopeKey: `admin:${reviewerName || 'مدیر سامانه'}`,
      fullName: reviewerName || 'مدیر سامانه',
      username: 'admin',
    };
  }, [reviewerName]);

  return (
    <div className="space-y-4" data-eshragh-section="admin-all-entities-evaluation">
      {/* Summary & Filters Toolbar */}
      <section className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AssessmentIcon className="h-5 w-5 text-brand-primary" />
            <div>
              <h3 className="text-sm font-bold text-brand-primary">
                میز جامع ارزیابی همه موارد سامانه (افراد، فعالیت‌ها، محصولات و محیط‌ها)
              </h3>
              <p className="text-xs text-status-gray">
                مشاهده و ارزیابی ۴ مولفه‌ای همه موجودیت‌های سامانه به‌صورت یکجا؛ هر مورد هم ارزیابی‌های کاربران را نشان می‌دهد و هم از اینجا قابل ارزیابی است.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>بروزرسانی</span>
            </button>
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
              >
                <Download className="h-3.5 w-3.5" />
                <span>خروجی CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Type Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `همه موارد (${toPersianDigits(counts.all)})` },
              { id: 'user', label: `افراد (${toPersianDigits(counts.user)})` },
              { id: 'activity', label: `فعالیت‌ها (${toPersianDigits(counts.activity)})` },
              { id: 'product', label: `محصولات (${toPersianDigits(counts.product)})` },
              { id: 'environment', label: `محیط‌ها (${toPersianDigits(counts.environment)})` },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setTypeFilter(chip.id)}
              className={`min-h-[36px] rounded-[10px] border px-3 text-xs font-bold transition-colors ${
                typeFilter === chip.id
                  ? 'border-brand-primary bg-brand-primary text-brand-surface'
                  : 'border-ui-border bg-brand-surface text-brand-text hover:bg-ui-subtle'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Status Filter + Search */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'همه وضعیت‌ها' },
                { id: 'evaluated', label: `ارزیابی‌شده (${toPersianDigits(counts.evaluated)})` },
                { id: 'pending', label: `در انتظار ارزیابی (${toPersianDigits(counts.pending)})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`min-h-[34px] rounded-[9px] border px-2.5 text-[11px] font-bold transition-colors ${
                  statusFilter === chip.id
                    ? 'border-brand-tertiary bg-ui-primary-soft text-brand-primary'
                    : 'border-ui-border bg-brand-surface text-status-gray hover:bg-ui-subtle'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | 'newest_eval'
                    | 'oldest_eval'
                    | 'score_desc'
                    | 'score_asc'
                    | 'evals_desc'
                    | 'title_asc'
                )
              }
              aria-label="مرتب‌سازی موارد ارزیابی"
              className="h-10 rounded-[10px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs font-semibold text-brand-text"
            >
              <option value="newest_eval">مرتب‌سازی: جدیدترین ارزیابی</option>
              <option value="oldest_eval">قدیمی‌ترین</option>
              <option value="score_desc">بالاترین میانگین امتیاز</option>
              <option value="score_asc">کمترین میانگین امتیاز</option>
              <option value="evals_desc">بیشترین تعداد ارزیابی</option>
              <option value="title_asc">عنوان (الف تا ی)</option>
            </select>
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در عنوان، فرد، ارزیاب یا توضیحات..."
                className="h-10 w-full rounded-[10px] border border-ui-border-strong bg-brand-surface ps-9 pe-3 text-xs"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Cards Grid */}
      {loading && !snapshot ? (
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-8 text-center text-xs text-status-gray">
          در حال بارگذاری همه موارد قابل ارزیابی از دیتابیس…
        </div>
      ) : filtered.length === 0 ? (
        <section className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-8 text-center space-y-2">
          <AssessmentIcon className="mx-auto h-8 w-8 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            موردی با این فیلتر پیدا نشد
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((item) => {
            const tier = item.avgScore !== null ? getTierMeta(item.avgScore) : null;
            const isOpen = openKey === item.key;
            return (
              <article
                key={item.key}
                className="rounded-[14px] border border-ui-border bg-brand-surface p-4 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderTypeBadge(item.targetType)}
                      {item.evaluations.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          {toPersianDigits(item.evaluations.length)} ارزیابی ثبت‌شده
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] font-medium text-status-gray">
                          <Clock className="h-3 w-3" />
                          در انتظار ارزیابی
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-brand-primary">{item.title}</h4>
                    {item.subtitle && (
                      <p className="line-clamp-2 text-xs leading-5 text-status-gray">
                        {item.subtitle}
                      </p>
                    )}
                    <div className="text-[11px] text-brand-text">
                      مرتبط با: <strong>{item.ownerName}</strong>{' '}
                      <bdi dir="ltr" className="text-status-gray">
                        (@{item.ownerUsername})
                      </bdi>
                    </div>
                  </div>

                  {tier && item.avgScore !== null && (
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-base font-extrabold text-brand-primary tabular-nums">
                        {toPersianDigits(item.avgScore)} / ۱۰۰
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${tier.badge}`}
                      >
                        {tier.label}
                      </span>
                    </div>
                  )}
                </div>

                {item.metaBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.metaBadges.map((b, idx) => (
                      <span
                        key={`${item.key}-b-${idx}`}
                        className="rounded-md bg-ui-subtle px-2 py-0.5 text-[10px] font-medium text-brand-primary"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <ExploreItemEvaluationTrigger
                    evaluations={item.evaluations}
                    evaluatorScopeKey={adminEvaluator.scopeKey}
                    isOpen={isOpen}
                    onToggle={() => setOpenKey((prev) => (prev === item.key ? null : item.key))}
                  />
                  {item.externalUrl && (
                    <a
                      href={item.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>مشاهده لینک</span>
                    </a>
                  )}
                </div>

                <ExploreItemEvaluationAccordion
                  targetType={item.targetType}
                  targetId={item.targetId}
                  targetTitle={item.title}
                  activityItemId={item.activityItemId}
                  ownerUsername={item.ownerUsername}
                  evaluator={adminEvaluator}
                  evaluations={item.evaluations}
                  isOpen={isOpen}
                  onToggle={() => setOpenKey((prev) => (prev === item.key ? null : item.key))}
                  onEvaluationsUpdated={handleEvaluationsUpdated}
                  onNotify={onNotify}
                />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
