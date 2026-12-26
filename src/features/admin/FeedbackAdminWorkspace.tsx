import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileText,
  Lightbulb,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { AppPageDefinition } from '../../lib/routes';
import {
  deleteFeedbackReport,
  fetchDatabaseOverview,
  fetchFeedbackDetail,
  fetchFeedbackReports,
  updateFeedbackReport,
} from '../../services/feedback.service';
import {
  FeedbackReportDetail,
  FeedbackReportItem,
  FeedbackReportPriority,
  FeedbackReportStatus,
  FeedbackSummaryStats,
  UnifiedDatabaseOverview,
} from '../../types/feedback';

interface FeedbackAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onUnreadCountChange?: (newCount: number) => void;
}

const STATUS_META: Record<
  FeedbackReportStatus,
  { label: string; badgeClass: string }
> = {
  new: {
    label: 'جدید',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  in_review: {
    label: 'در حال بررسی',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  in_progress: {
    label: 'در دست اقدام',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  resolved: {
    label: 'حل‌شده',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  rejected: {
    label: 'ردشده / بایگانی',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
  },
};

const PRIORITY_META: Record<
  FeedbackReportPriority,
  { label: string; badgeClass: string }
> = {
  low: { label: 'کم', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  medium: { label: 'متوسط', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  high: { label: 'زیاد', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  critical: { label: 'بحرانی', badgeClass: 'bg-red-100 text-red-800 border-red-300' },
};

function formatDateTimeFa(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const FeedbackAdminWorkspace: React.FC<FeedbackAdminWorkspaceProps> = ({
  onNotify,
  onUnreadCountChange,
}) => {
  const [subTab, setSubTab] = useState<'reports' | 'database'>('reports');

  const [reports, setReports] = useState<FeedbackReportItem[]>([]);
  const [stats, setStats] = useState<FeedbackSummaryStats | null>(null);
  const [pagesRegistry, setPagesRegistry] = useState<AppPageDefinition[]>([]);
  const [dbOverview, setDbOverview] = useState<UnifiedDatabaseOverview | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);

  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [pageFilter, setPageFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'priority_desc' | 'status'>('newest');

  const displayedReports = useMemo(() => {
    const priorityRank: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
    const statusRank: Record<string, number> = { new: 1, in_review: 2, in_progress: 3, resolved: 4, rejected: 5 };
    return reports
      .filter((r) => priorityFilter === 'all' || r.priority === priorityFilter)
      .slice()
      .sort((a, b) => {
        const tA = Date.parse(a.createdAt || '') || 0;
        const tB = Date.parse(b.createdAt || '') || 0;
        if (sortBy === 'oldest') return tA - tB;
        if (sortBy === 'priority_desc') return (priorityRank[b.priority] || 0) - (priorityRank[a.priority] || 0) || tB - tA;
        if (sortBy === 'status') return (statusRank[a.status] || 9) - (statusRank[b.status] || 9) || tB - tA;
        return tB - tA;
      });
  }, [reports, priorityFilter, sortBy]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<FeedbackReportDetail | null>(null);

  const [editStatus, setEditStatus] = useState<FeedbackReportStatus>('new');
  const [editPriority, setEditPriority] = useState<FeedbackReportPriority>('medium');
  const [editAdminNote, setEditAdminNote] = useState<string>('');

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoadingList(true);
    setLoadError(null);
    try {
      const data = await fetchFeedbackReports({
        type: typeFilter,
        status: statusFilter,
        pageKey: pageFilter,
        q: searchQuery,
      });
      setReports(data.reports);
      setStats(data.stats);
      setPagesRegistry(data.pagesRegistry);
      onUnreadCountChange?.(data.stats.newCount);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خواندن لیست گزارش‌ها ناموفق بود.';
      setLoadError(msg);
      onNotify('error', 'خطا در دریافت گزارش‌ها', msg);
    } finally {
      setLoadingList(false);
    }
  }, [typeFilter, statusFilter, pageFilter, searchQuery, onNotify, onUnreadCountChange]);

  const loadDbOverview = useCallback(async () => {
    try {
      const data = await fetchDatabaseOverview();
      setDbOverview(data.overview);
      setPagesRegistry(data.pagesRegistry);
    } catch {
      // ignore non-critical overview error
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    const onCreated = () => {
      void loadReports();
    };
    window.addEventListener('eshragh:feedback-created', onCreated);
    return () => window.removeEventListener('eshragh:feedback-created', onCreated);
  }, [loadReports]);

  useEffect(() => {
    if (subTab === 'database') {
      void loadDbOverview();
    }
  }, [subTab, loadDbOverview]);

  const openReportDetail = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setLoadingDetail(true);
      try {
        const detail = await fetchFeedbackDetail(id);
        setSelectedDetail(detail);
        setEditStatus(detail.status);
        setEditPriority(detail.priority);
        setEditAdminNote(detail.adminNote || '');
      } catch (err) {
        onNotify(
          'error',
          'خطا در دریافت جزئیات گزارش',
          err instanceof Error ? err.message : 'مستندات کامل گزارش بارگذاری نشد.'
        );
      } finally {
        setLoadingDetail(false);
      }
    },
    [onNotify]
  );

  const handleSaveChanges = async () => {
    if (!selectedDetail) return;
    setSavingUpdate(true);
    try {
      const updated = await updateFeedbackReport(selectedDetail.id, {
        status: editStatus,
        priority: editPriority,
        adminNote: editAdminNote,
        changedBy: 'مدیر سامانه',
      });
      setSelectedDetail(updated);
      onNotify(
        'success',
        'وضعیت گزارش ذخیره شد',
        `گزارش ${updated.trackingCode} با موفقیت در دیتابیس بروزرسانی شد.`
      );
      void loadReports();
    } catch (err) {
      onNotify(
        'error',
        'خطا در ذخیره تغییرات',
        err instanceof Error ? err.message : 'بروزرسانی گزارش انجام نشد.'
      );
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteFeedbackReport(id);
      setDeleteConfirmId(null);
      if (selectedId === id) {
        setSelectedId(null);
        setSelectedDetail(null);
      }
      onNotify('info', 'گزارش حذف شد', 'گزارش و فایل اسکرین‌شات آن از دیتابیس پاک شدند.');
      void loadReports();
    } catch (err) {
      onNotify(
        'error',
        'خطا در حذف گزارش',
        err instanceof Error ? err.message : 'حذف گزارش انجام نشد.'
      );
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('info', 'کپی شد', `${label} در حافظه کپی شد.`);
    } catch {
      // ignore
    }
  };

  const handleCopyTechnicalSummary = (d: FeedbackReportDetail) => {
    const summary = [
      `کد پیگیری: ${d.trackingCode}`,
      `نوع گزارش: ${d.reportType === 'bug_fix' ? 'رفع اشکال' : 'پیشنهاد افزودن'}`,
      `کد اختصاصی بخش: ${d.targetCode}`,
      `صفحه: ${d.pageTitle} (${d.pageKey})`,
      `لینک صفحه: ${d.pageUrl}`,
      `ماژول/کامپوننت: ${d.moduleName} / ${d.componentName}`,
      `بخش: ${d.sectionName}`,
      `سلکتور: ${d.elementSelector}`,
      `گزارش‌دهنده: ${d.reporterName} ${d.reporterPhone ? `(${d.reporterPhone})` : ''}`,
      `متن گزارش:\n${d.description}`,
    ].join('\n');
    void handleCopyText(summary, 'مستندات کامل گزارش');
  };

  return (
    <div className="space-y-5" data-eshragh-module="FeedbackAdminWorkspace">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-[12px] border border-ui-border bg-brand-surface p-1">
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`inline-flex h-9 items-center gap-2 rounded-[9px] px-4 text-xs font-bold transition-colors ${
              subTab === 'reports'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-status-gray hover:text-brand-primary'
            }`}
          >
            <Bug className="h-4 w-4" />
            <span>گزارش‌های اشکال و پیشنهادها</span>
            {stats && stats.total > 0 && (
              <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] tabular-nums">
                {toPersianDigits(stats.total)}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('database')}
            className={`inline-flex h-9 items-center gap-2 rounded-[9px] px-4 text-xs font-bold transition-colors ${
              subTab === 'database'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-status-gray hover:text-brand-primary'
            }`}
          >
            <Database className="h-4 w-4" />
            <span>نظم‌دهی دیتابیس و لینک صفحات</span>
          </button>
        </div>

        <div className="text-[11px] text-status-gray">
          کاربران در هر صفحه با <strong>کلیک راست</strong> یا <strong>نگه‌داشتن لمس ۷ ثانیه‌ای</strong> می‌توانند گزارش ارسال کنند.
        </div>
      </div>

      {subTab === 'database' ? (
        <div className="space-y-5">
          {/* Unified Database Health Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4">
              <div className="text-xs text-status-gray">تعداد پایگاه‌داده‌های SQLite فعال</div>
              <div className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(dbOverview?.totalDatabases ?? 4)}
              </div>
            </div>
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4">
              <div className="text-xs text-status-gray">کل جدول‌های ساختاریافته</div>
              <div className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(dbOverview?.totalTables ?? 0)}
              </div>
            </div>
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-4">
              <div className="text-xs text-status-gray">مجموع رکوردهای ثبت‌شده</div>
              <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                {toPersianDigits(dbOverview?.totalRows ?? 0)}
              </div>
            </div>
          </section>

          {/* Authoritative Pages & Routes Table */}
          <section className="rounded-[14px] border border-ui-border bg-brand-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-ui-border px-4 py-3">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-brand-tertiary" />
                <h2 className="text-sm font-extrabold text-brand-primary">
                  دفتر ثبت رسمی لینک‌های دقیق تمام صفحات سامانه (app_pages_registry)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void loadDbOverview()}
                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>بروزرسانی</span>
              </button>
            </div>
            <div
              dir="rtl"
              role="region"
              tabIndex={0}
              aria-label="دفتر ثبت لینک‌های صفحات سامانه"
              className="overflow-x-auto admin-table-scroll"
            >
              <table className="w-full min-w-[640px] text-xs text-right">
                <thead className="bg-ui-subtle/70 text-status-gray border-b border-ui-border">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">کد صفحه</th>
                    <th className="px-4 py-2.5 font-bold">عنوان فارسی</th>
                    <th className="px-4 py-2.5 font-bold">گروه</th>
                    <th className="px-4 py-2.5 font-bold">مسیر دقیق (URL)</th>
                    <th className="px-4 py-2.5 font-bold">دسترسی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ui-border">
                  {pagesRegistry.map((pg) => (
                    <tr key={pg.pageKey} className="hover:bg-ui-subtle/40">
                      <td className="px-4 py-2.5 font-mono font-bold text-brand-primary" dir="ltr">
                        {pg.code}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-brand-text">{pg.titleFa}</td>
                      <td className="px-4 py-2.5 text-status-gray">{pg.moduleGroup}</td>
                      <td className="px-4 py-2.5 font-mono text-brand-tertiary" dir="ltr">
                        <a
                          href={pg.routePath}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <span>{pg.routePath}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-status-gray">
                        {pg.requiresAuth ? 'نیاز به ورود' : 'عمومی / مدیریت'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* All SQLite Tables Inventory */}
          <section className="rounded-[14px] border border-ui-border bg-brand-surface overflow-hidden">
            <div className="flex items-center gap-2 border-b border-ui-border px-4 py-3">
              <Database className="h-4 w-4 text-brand-tertiary" />
              <h2 className="text-sm font-extrabold text-brand-primary">
                فهرست یکپارچه تمام جداول دیتابیس سامانه
              </h2>
            </div>
            <div
              dir="rtl"
              role="region"
              tabIndex={0}
              aria-label="فهرست جداول دیتابیس سامانه"
              className="overflow-x-auto admin-table-scroll"
            >
              <table className="w-full min-w-[600px] text-xs text-right">
                <thead className="bg-ui-subtle/70 text-status-gray border-b border-ui-border">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">پایگاه‌داده</th>
                    <th className="px-4 py-2.5 font-bold">حوزه کاربرد</th>
                    <th className="px-4 py-2.5 font-bold">نام جدول</th>
                    <th className="px-4 py-2.5 font-bold">تعداد رکورد</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ui-border">
                  {(dbOverview?.tables || []).map((t) => (
                    <tr key={`${t.databaseFile}.${t.tableName}`} className="hover:bg-ui-subtle/40">
                      <td className="px-4 py-2 font-mono text-[11px] text-brand-primary" dir="ltr">
                        {t.databaseFile}
                      </td>
                      <td className="px-4 py-2 text-status-gray">{t.databaseLabel}</td>
                      <td className="px-4 py-2 font-mono font-semibold text-brand-text" dir="ltr">
                        {t.tableName}
                      </td>
                      <td className="px-4 py-2 font-bold tabular-nums text-brand-primary">
                        {toPersianDigits(t.rowCount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-3.5">
              <div className="text-[11px] text-status-gray">کل گزارش‌ها</div>
              <div className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
                {toPersianDigits(stats?.total ?? 0)}
              </div>
            </div>
            <div className="rounded-[12px] border border-red-200/80 bg-brand-surface p-3.5">
              <div className="text-[11px] text-red-700 font-semibold">رفع اشکال</div>
              <div className="mt-1 text-xl font-extrabold text-red-700 tabular-nums">
                {toPersianDigits(stats?.bugCount ?? 0)}
              </div>
            </div>
            <div className="rounded-[12px] border border-brand-tertiary/40 bg-brand-surface p-3.5">
              <div className="text-[11px] text-brand-primary font-semibold">پیشنهاد افزودن</div>
              <div className="mt-1 text-xl font-extrabold text-brand-tertiary tabular-nums">
                {toPersianDigits(stats?.featureCount ?? 0)}
              </div>
            </div>
            <div className="rounded-[12px] border border-amber-200 bg-brand-surface p-3.5">
              <div className="text-[11px] text-amber-800 font-semibold">جدید / در بررسی</div>
              <div className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
                {toPersianDigits((stats?.newCount ?? 0) + (stats?.inReviewCount ?? 0))}
              </div>
            </div>
            <div className="rounded-[12px] border border-emerald-200 bg-brand-surface p-3.5">
              <div className="text-[11px] text-emerald-700 font-semibold">حل‌شده</div>
              <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                {toPersianDigits(stats?.resolvedCount ?? 0)}
              </div>
            </div>
          </section>

          {/* Filters Toolbar */}
          <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="جستجو در گزارش‌ها و پیشنهادها"
                placeholder="جستجو بر اساس کد پیگیری، کد بخش، متن یا گزارش‌دهنده..."
                className="h-10 w-full rounded-[9px] border border-ui-border bg-brand-bg ps-9 pe-3 text-xs focus:border-brand-primary"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="فیلتر نوع گزارش"
              className="h-10 w-full sm:w-auto rounded-[9px] border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="all">همه نوع‌ها</option>
              <option value="bug_fix">رفع اشکال</option>
              <option value="feature_request">پیشنهاد افزودن</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="فیلتر وضعیت گزارش"
              className="h-10 w-full sm:w-auto rounded-[9px] border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="new">جدید</option>
              <option value="in_review">در حال بررسی</option>
              <option value="in_progress">در دست اقدام</option>
              <option value="resolved">حل‌شده</option>
              <option value="rejected">ردشده / بایگانی</option>
            </select>

            <select
              value={pageFilter}
              onChange={(e) => setPageFilter(e.target.value)}
              aria-label="فیلتر صفحه گزارش"
              className="h-10 w-full sm:w-auto sm:max-w-[190px] rounded-[9px] border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="all">همه صفحات</option>
              {pagesRegistry.map((p) => (
                <option key={p.pageKey} value={p.pageKey}>
                  {p.titleFa}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="فیلتر اولویت"
              className="h-10 w-full sm:w-auto rounded-[9px] border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="all">همه اولویت‌ها</option>
              <option value="critical">بحرانی</option>
              <option value="high">زیاد</option>
              <option value="medium">متوسط</option>
              <option value="low">کم</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'priority_desc' | 'status')}
              aria-label="مرتب‌سازی گزارش‌ها"
              className="h-10 w-full sm:w-auto rounded-[9px] border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="newest">مرتب‌سازی: جدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
              <option value="priority_desc">بالاترین اولویت</option>
              <option value="status">بر اساس وضعیت</option>
            </select>

            <button
              type="button"
              onClick={() => void loadReports()}
              disabled={loadingList}
              className="inline-flex h-10 items-center gap-1.5 rounded-[9px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              <span>بروزرسانی</span>
            </button>
          </section>

          {loadError && (
            <section
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
            >
              <span className="font-medium">{loadError}</span>
              <button
                type="button"
                onClick={() => void loadReports()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-rose-700 px-3 text-xs font-bold text-white hover:bg-rose-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>تلاش مجدد</span>
              </button>
            </section>
          )}

          {/* Master-Detail Layout */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Master List */}
            <div className="xl:col-span-5 space-y-2.5">
              {loadingList ? (
                <AdminTableSkeleton label="در حال بارگذاری لیست گزارش‌ها" rows={4} />
              ) : displayedReports.length === 0 ? (
                <div className="rounded-[12px] border border-ui-border bg-brand-surface p-8 text-center space-y-2">
                  <FileText className="mx-auto h-7 w-7 text-status-gray" />
                  <div className="text-sm font-bold text-brand-primary">
                    هیچ گزارشی ثبت نشده است
                  </div>
                  <p className="text-xs text-status-gray leading-5">
                    در هر بخش از سامانه کلیک راست کنید یا لمس را ۷ ثانیه نگه دارید تا اولین گزارش همراه با اسکرین‌شات و کد اختصاصی اینجا نمایش داده شود.
                  </p>
                </div>
              ) : (
                displayedReports.map((item) => {
                  const st = STATUS_META[item.status] || STATUS_META.new;
                  const pr = PRIORITY_META[item.priority] || PRIORITY_META.medium;
                  const isSelected = selectedId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void openReportDetail(item.id)}
                      className={`w-full text-right rounded-[12px] border p-3.5 transition-all space-y-2 ${
                        isSelected
                          ? 'border-brand-primary bg-ui-primary-soft/60 shadow-xs'
                          : 'border-ui-border bg-brand-surface hover:border-brand-tertiary/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          {item.reportType === 'bug_fix' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                              <Bug className="h-3 w-3" />
                              رفع اشکال
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-brand-tertiary/40 bg-brand-tertiary/10 px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                              <Lightbulb className="h-3 w-3 text-brand-tertiary" />
                              پیشنهاد افزودن
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${pr.badgeClass}`}
                          >
                            {pr.label}
                          </span>
                          {item.pageKey.startsWith('admin-') && (
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                              پنل مدیریت
                            </span>
                          )}
                        </div>

                        <code
                          dir="ltr"
                          className="font-mono text-[10px] font-bold text-status-gray"
                        >
                          {item.trackingCode}
                        </code>
                      </div>

                      <div className="text-xs font-extrabold text-brand-primary line-clamp-1">
                        {item.title}
                      </div>
                      <p className="text-[11px] text-status-gray line-clamp-2 leading-5">
                        {item.description}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-ui-border/60 text-[10px] text-status-gray">
                        <span className="truncate font-mono text-brand-primary" dir="ltr">
                          {item.targetCode}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.hasScreenshot && (
                            <span className="inline-flex items-center gap-0.5 text-brand-tertiary font-semibold">
                              <Camera className="h-3 w-3" />
                              تصویر
                            </span>
                          )}
                          <span>{formatDateTimeFa(item.createdAt)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Full Detail & Documentation Inspector */}
            <div className="xl:col-span-7">
              {loadingDetail ? (
                <div className="rounded-[14px] border border-ui-border bg-brand-surface p-12 flex flex-col items-center justify-center gap-2 text-xs text-status-gray">
                  <Loader2 className="h-6 w-6 animate-spin text-brand-primary" />
                  <span>در حال دریافت متن و مستندات کامل گزارش...</span>
                </div>
              ) : !selectedDetail ? (
                <div className="rounded-[14px] border border-dashed border-ui-border-strong bg-brand-surface p-12 text-center space-y-2">
                  <MapPin className="mx-auto h-8 w-8 text-status-gray" />
                  <div className="text-sm font-bold text-brand-primary">
                    یک گزارش را از فهرست انتخاب کنید
                  </div>
                  <p className="text-xs text-status-gray">
                    با کلیک روی هر ردیف، متن کامل، اسکرین‌شات علامت‌گذاری‌شده، کد اختصاصی صفحه+ماژول+بخش، لینک دقیق صفحه و تاریخچه بررسی نمایش داده می‌شود.
                  </p>
                </div>
              ) : (
                <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 sm:p-5 space-y-5">
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ui-border pb-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code
                          dir="ltr"
                          className="rounded-[7px] bg-brand-primary px-2.5 py-0.5 font-mono text-xs font-bold text-brand-surface"
                        >
                          {selectedDetail.trackingCode}
                        </code>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            selectedDetail.reportType === 'bug_fix'
                              ? 'border-red-200 bg-red-50 text-red-700'
                              : 'border-brand-tertiary/40 bg-brand-tertiary/10 text-brand-primary'
                          }`}
                        >
                          {selectedDetail.reportType === 'bug_fix'
                            ? '۱- رفع اشکال'
                            : '۲- پیشنهاد افزودن'}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            STATUS_META[selectedDetail.status].badgeClass
                          }`}
                        >
                          {STATUS_META[selectedDetail.status].label}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-brand-primary">
                        {selectedDetail.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-status-gray">
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3.5 w-3.5" />
                          {selectedDetail.reporterName}
                          {selectedDetail.reporterPhone ? ` (${selectedDetail.reporterPhone})` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {formatDateTimeFa(selectedDetail.createdAt)}
                        </span>
                        <span>
                          روش ثبت:{' '}
                          {selectedDetail.triggerMethod === 'touch_hold_7s'
                            ? 'نگه‌داشتن لمس ۷ ثانیه‌ای'
                            : 'کلیک راست'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyTechnicalSummary(selectedDetail)}
                        className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border-strong bg-ui-primary-soft px-2.5 text-[11px] font-bold text-brand-primary hover:opacity-90"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>کپی مستندات</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(selectedDetail.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  {/* Full Report Text */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-extrabold text-brand-primary">متن کامل گزارش کاربر</div>
                    <div className="whitespace-pre-wrap rounded-[12px] border border-ui-border bg-brand-bg p-3.5 text-xs text-brand-text leading-6">
                      {selectedDetail.description}
                    </div>
                  </div>

                  {/* Structured Target Code & Exact Technical Metadata */}
                  <div className="rounded-[12px] border border-ui-border bg-ui-subtle/50 p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-brand-primary">
                        کد اختصاصی بخش و مختصات فنی
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(selectedDetail.targetCode, 'کد اختصاصی بخش')}
                        dir="ltr"
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-brand-tertiary/40 bg-brand-surface px-2.5 py-1 font-mono text-xs font-bold text-brand-primary hover:bg-ui-primary-soft"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{selectedDetail.targetCode}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border">
                        <div className="text-status-gray">صفحه</div>
                        <div className="font-bold text-brand-primary mt-0.5">
                          {selectedDetail.pageTitle} ({selectedDetail.pageKey})
                        </div>
                      </div>
                      <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border">
                        <div className="text-status-gray">ماژول / کامپوننت</div>
                        <div dir="ltr" className="font-mono font-bold text-brand-text mt-0.5 truncate">
                          {selectedDetail.moduleName || '—'} / {selectedDetail.componentName || '—'}
                        </div>
                      </div>
                      <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border">
                        <div className="text-status-gray">بخش انتخابی</div>
                        <div className="font-bold text-brand-text mt-0.5">
                          {selectedDetail.sectionName || '—'}
                        </div>
                      </div>
                      <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border">
                        <div className="text-status-gray">ابعاد صفحه و المان</div>
                        <div dir="ltr" className="font-mono text-brand-text mt-0.5">
                          {selectedDetail.viewportWidth}×{selectedDetail.viewportHeight}
                          {selectedDetail.elementRect
                            ? ` | @(${selectedDetail.elementRect.clickX}, ${selectedDetail.elementRect.clickY})`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[8px] bg-brand-surface p-2 border border-ui-border text-[11px] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-status-gray font-semibold">لینک دقیق صفحه:</span>
                        <a
                          href={selectedDetail.pageUrl}
                          target="_blank"
                          rel="noreferrer"
                          dir="ltr"
                          className="inline-flex items-center gap-1 font-mono text-brand-tertiary hover:underline truncate max-w-[75%]"
                        >
                          <span className="truncate">{selectedDetail.pageUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-status-gray font-semibold">سلکتور DOM:</span>
                        <code dir="ltr" className="font-mono text-[10px] text-brand-text truncate max-w-[75%]">
                          {selectedDetail.elementSelector || '—'}
                        </code>
                      </div>
                      {selectedDetail.elementText && (
                        <div className="text-status-gray pt-1 border-t border-ui-border/60">
                          <strong>متن المان انتخابی:</strong> «{selectedDetail.elementText}»
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Screenshot Documentation */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-primary">
                        <Camera className="h-4 w-4 text-brand-tertiary" />
                        <span>اسکرین‌شات مستند پیوست‌شده</span>
                      </span>
                      {selectedDetail.screenshotUrl && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(selectedDetail.screenshotUrl)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-primary hover:underline"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span>بزرگ‌نمایی</span>
                          </button>
                          <a
                            href={selectedDetail.screenshotUrl}
                            download={`${selectedDetail.trackingCode}.jpg`}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-tertiary hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>دانلود تصویر</span>
                          </a>
                        </div>
                      )}
                    </div>

                    {selectedDetail.screenshotUrl ? (
                      <div
                        onClick={() => setLightboxUrl(selectedDetail.screenshotUrl)}
                        className="cursor-zoom-in overflow-hidden rounded-[12px] border border-ui-border bg-slate-100"
                      >
                        <img
                          src={selectedDetail.screenshotUrl}
                          alt={`اسکرین‌شات ${selectedDetail.trackingCode}`}
                          className="max-h-80 w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="rounded-[10px] border border-ui-border bg-ui-subtle p-4 text-xs text-status-gray">
                        تصویری برای این گزارش ثبت نشده است.
                      </div>
                    )}
                  </div>

                  {/* Admin Review & Status Update Box */}
                  <div className="rounded-[12px] border border-ui-border-strong bg-brand-bg p-4 space-y-3 text-xs">
                    <div className="font-extrabold text-brand-primary">بررسی و پیگیری مدیریت</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold text-status-gray">
                          وضعیت رسیدگی
                        </label>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as FeedbackReportStatus)}
                          className="h-9 w-full rounded-[9px] border border-ui-border bg-brand-surface px-2.5 text-xs font-bold"
                        >
                          <option value="new">جدید</option>
                          <option value="in_review">در حال بررسی</option>
                          <option value="in_progress">در دست اقدام</option>
                          <option value="resolved">حل‌شده</option>
                          <option value="rejected">ردشده / بایگانی</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold text-status-gray">
                          اولویت
                        </label>
                        <select
                          value={editPriority}
                          onChange={(e) =>
                            setEditPriority(e.target.value as FeedbackReportPriority)
                          }
                          className="h-9 w-full rounded-[9px] border border-ui-border bg-brand-surface px-2.5 text-xs font-bold"
                        >
                          <option value="low">کم</option>
                          <option value="medium">متوسط</option>
                          <option value="high">زیاد</option>
                          <option value="critical">بحرانی</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-status-gray">
                        یادداشت فنی / پاسخ مدیریت
                      </label>
                      <textarea
                        rows={2}
                        value={editAdminNote}
                        onChange={(e) => setEditAdminNote(e.target.value)}
                        placeholder="شرح اقدام انجام‌شده یا علت تغییر وضعیت..."
                        className="w-full rounded-[9px] border border-ui-border bg-brand-surface p-2.5 text-xs focus:border-brand-primary focus:outline-none"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingUpdate}
                        onClick={() => void handleSaveChanges()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface hover:opacity-95 disabled:opacity-50"
                      >
                        {savingUpdate ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        <span>ذخیره در دیتابیس</span>
                      </button>
                    </div>
                  </div>

                  {/* Status History Timeline */}
                  {selectedDetail.history.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold text-brand-primary">
                        تاریخچه ثبت و پیگیری (Audit Trail)
                      </div>
                      <div className="space-y-1.5">
                        {selectedDetail.history.map((h) => (
                          <div
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-ui-border bg-ui-subtle/40 px-3 py-2 text-[11px]"
                          >
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-brand-tertiary shrink-0" />
                              <span className="font-bold text-brand-primary">
                                {STATUS_META[h.toStatus]?.label || h.toStatus}
                              </span>
                              <span className="text-status-gray">— {h.note}</span>
                            </div>
                            <span className="text-[10px] text-status-gray">
                              {h.changedBy} · {formatDateTimeFa(h.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Full-Screen Screenshot Lightbox */}
      {lightboxUrl && (
        <div
          data-eshragh-section="feedback-lightbox"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="fixed top-4 end-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="بزرگ‌نمایی اسکرین‌شات گزارش"
            className="max-h-[92dvh] max-w-[95vw] rounded-[10px] object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div
          data-eshragh-section="feedback-delete-modal"
          className="fixed inset-0 z-[105] flex items-center justify-center bg-brand-primary/45 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-sm rounded-[14px] border border-ui-border bg-brand-surface p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-extrabold text-red-700">تأیید حذف گزارش</h3>
            <p className="text-xs text-brand-text leading-6">
              آیا از حذف دائمی این گزارش و اسکرین‌شات پیوست آن از دیتابیس مطمئن هستید؟
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="h-9 rounded-[9px] border border-ui-border px-4 text-xs font-bold"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(deleteConfirmId)}
                className="h-9 rounded-[9px] bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700"
              >
                بله، حذف شود
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
