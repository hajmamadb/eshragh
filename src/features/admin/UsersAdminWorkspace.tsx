import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  Link2,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatPhoneDisplay, toPersianDigits } from '../../lib/normalization';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import {
  AdminUserDirectoryEntry,
  AdminUsersDirectoryResponse,
  deleteAdminUserFromDb,
  fetchAdminUsersFromDb,
} from '../../services/state-sync.service';

interface UsersAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onUsersMutated?: () => void;
  onJumpToVerification?: (query: string) => void;
}

type UserQuickFilter = 'all' | 'with_activity' | 'without_activity' | 'shahkar_verified';
type UserSortKey = 'newest' | 'oldest' | 'activities_desc' | 'envs_desc' | 'name_asc' | 'province_asc';

function formatDateTimeFa(iso?: string): string {
  if (!iso) return '—';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '—';
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return '—';
  }
}

export const UsersAdminWorkspace: React.FC<UsersAdminWorkspaceProps> = ({
  onNotify,
  onUsersMutated,
  onJumpToVerification,
}) => {
  const [data, setData] = useState<AdminUsersDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [quickFilter, setQuickFilter] = useState<UserQuickFilter>('all');
  const [sortBy, setSortBy] = useState<UserSortKey>('newest');
  const [selectedUser, setSelectedUser] = useState<AdminUserDirectoryEntry | null>(null);
  const [deletingScope, setDeletingScope] = useState<string | null>(null);

  const loadUsers = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchAdminUsersFromDb();
      if (res) {
        setData(res);
      } else {
        setLoadError('دریافت فهرست کاربران از سرور ناموفق بود. لطفاً دسترسی مدیر یا اتصال سرور را بررسی و دوباره تلاش کنید.');
      }
    } catch {
      setLoadError('ارتباط با سرور برای دریافت فهرست کاربران برقرار نشد.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers(false);
  }, [loadUsers]);

  const users = data?.users || [];

  const provinces = useMemo(() => {
    const set = new Set<string>();
    for (const u of users) {
      if (u.province && u.province !== 'ثبت نشده') set.add(u.province);
    }
    return Array.from(set);
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (provinceFilter !== 'all' && u.province !== provinceFilter) return false;
      if (quickFilter === 'with_activity' && u.activitiesCount === 0) return false;
      if (quickFilter === 'without_activity' && u.activitiesCount > 0) return false;
      if (quickFilter === 'shahkar_verified' && !u.identityVerified) return false;
      if (q) {
        const hay = [
          u.fullName,
          u.phone,
          u.identifierValue,
          u.username,
          u.province,
          u.educationSummary,
          ...u.roles,
          ...u.skills,
          ...u.groups,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      switch (sortBy) {
        case 'oldest':
          return timeA - timeB;
        case 'activities_desc':
          return (b.activitiesCount || 0) - (a.activitiesCount || 0);
        case 'envs_desc':
          return (b.environmentsCount || 0) - (a.environmentsCount || 0);
        case 'name_asc':
          return (a.fullName || '').localeCompare(b.fullName || '', 'fa');
        case 'province_asc':
          return (a.province || '').localeCompare(b.province || '', 'fa');
        case 'newest':
        default:
          return timeB - timeA;
      }
    });
  }, [users, searchQuery, provinceFilter, quickFilter, sortBy]);

  const handleDeleteUser = async (entry: AdminUserDirectoryEntry) => {
    const confirmed = window.confirm(
      `آیا از حذف کامل حساب کاربری «${entry.fullName}» (${entry.phone || entry.scopeKey}) از دیتابیس اطمینان دارید؟`
    );
    if (!confirmed) return;

    setDeletingScope(entry.scopeKey);
    const ok = await deleteAdminUserFromDb(entry.scopeKey);
    setDeletingScope(null);

    if (ok) {
      if (selectedUser?.scopeKey === entry.scopeKey) {
        setSelectedUser(null);
      }
      onNotify(
        'success',
        `کاربر «${entry.fullName}» از دیتابیس حذف شد`,
        'رکوردهای حساب و فعالیت کاربر از SQLite پاکسازی شدند.'
      );
      await loadUsers(true);
      onUsersMutated?.();
    } else {
      onNotify('error', 'خطا در حذف کاربر از دیتابیس');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'شناسه کاربر',
      'نام و نام خانوادگی',
      'نام کاربری',
      'شماره تماس',
      'کد ملی / شناسه',
      'استان',
      'تحصیلات',
      'احراز هویت',
      'تعداد فعالیت',
      'تعداد محیط',
      'نقش‌ها',
      'گروه‌ها',
      'آخرین به‌روزرسانی',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
    const rows = filteredUsers.map((u) =>
      [
        u.userId,
        u.fullName,
        `@${u.username}`,
        u.phone,
        u.identifierValue || 'ثبت نشده',
        u.province,
        u.educationSummary,
        u.identityVerified ? 'تأییدشده' : 'تأییدنشده',
        u.activitiesCount,
        u.environmentsCount,
        u.roles.join(' | '),
        u.groups.join(' | '),
        u.updatedAt,
      ]
        .map(esc)
        .join(',')
    );
    const csv = `\uFEFF${[headers.map(esc).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eshragh-db-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('info', 'فایل خروجی کاربران آماده شد', `${toPersianDigits(filteredUsers.length)} کاربر`);
  };

  const stats = data?.stats || {
    totalUsers: users.length,
    identityVerifiedCount: 0,
    activeWithCardsCount: 0,
    totalCardsCount: 0,
    totalEnvironmentsCount: 0,
  };

  return (
    <div
      data-eshragh-module="UsersAdminWorkspace"
      data-eshragh-section="db-users-directory"
      className="space-y-5"
    >
      {/* Top KPI Summary Cards */}
      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کل کاربران دیتابیس</span>
            <Database className="h-4 w-4 text-brand-primary" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-brand-primary tabular-nums">
            {toPersianDigits(stats.totalUsers)}
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>هویت تأییدشده</span>
            <ShieldCheck className="h-4 w-4 text-status-green" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-status-green tabular-nums">
            {toPersianDigits(stats.identityVerifiedCount)}
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>دارای کارت فعالیت</span>
            <Sparkles className="h-4 w-4 text-brand-tertiary" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-brand-primary tabular-nums">
            {toPersianDigits(stats.activeWithCardsCount)}
          </div>
        </div>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کل کارت‌های فعالیت</span>
            <Award className="h-4 w-4 text-brand-gold" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-brand-primary tabular-nums">
            {toPersianDigits(stats.totalCardsCount)}
          </div>
        </div>

        <div className="col-span-2 md:col-span-1 rounded-[14px] border border-ui-border bg-brand-surface p-3.5">
          <div className="flex items-center justify-between text-xs text-status-gray">
            <span>کل محیط‌های رسانه‌ای</span>
            <Link2 className="h-4 w-4 text-brand-tertiary" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-brand-primary tabular-nums">
            {toPersianDigits(stats.totalEnvironmentsCount)}
          </div>
        </div>
      </section>

      {/* Search, Filters & Live Refresh Toolbar */}
      <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در نام، شماره همراه، کد ملی، یوزرنیم، استان یا نقش..."
              className="h-10 w-full rounded-[10px] border border-ui-border-strong bg-brand-surface ps-9 pe-3 text-xs text-brand-text"
            />
          </div>

          <select
            value={provinceFilter}
            onChange={(e) => setProvinceFilter(e.target.value)}
            aria-label="فیلتر استان کاربران"
            className="h-10 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-medium text-brand-text"
          >
            <option value="all">همه استان‌ها</option>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as UserSortKey)}
            aria-label="مرتب‌سازی کاربران"
            className="h-10 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-medium text-brand-text"
          >
            <option value="newest">مرتب‌سازی: جدیدترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="activities_desc">بیشترین کارت فعالیت</option>
            <option value="envs_desc">بیشترین محیط رسانه‌ای</option>
            <option value="name_asc">نام کاربر (الف تا ی)</option>
            <option value="province_asc">استان (الف تا ی)</option>
          </select>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadUsers(true)}
              disabled={refreshing}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-ui-primary-soft px-3 text-xs font-bold text-brand-primary hover:opacity-90 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>بروزرسانی</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredUsers.length === 0}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>خروجی CSV</span>
            </button>
          </div>
        </div>

        {/* Quick Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'همه کاربران' },
                { id: 'with_activity', label: 'دارای کارت فعالیت' },
                { id: 'without_activity', label: 'بدون فعالیت ثبت‌شده' },
                { id: 'shahkar_verified', label: 'هویت تأییدشده' },
              ] as Array<{ id: UserQuickFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQuickFilter(f.id)}
                className={`rounded-[8px] px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  quickFilter === f.id
                    ? 'bg-brand-primary text-brand-surface'
                    : 'bg-ui-subtle text-status-gray hover:text-brand-primary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="text-[11px] text-status-gray tabular-nums">
            نمایش <strong className="text-brand-primary">{toPersianDigits(filteredUsers.length)}</strong>{' '}
            از {toPersianDigits(users.length)} کاربر ثبت‌شده
          </div>
        </div>
      </section>

      {loadError && (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span className="font-medium leading-6">{loadError}</span>
          <button
            type="button"
            onClick={() => void loadUsers(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-rose-700 px-3.5 text-xs font-bold text-white hover:bg-rose-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>تلاش مجدد</span>
          </button>
        </section>
      )}

      {/* Users List Content */}
      {loading ? (
        <AdminTableSkeleton label="در حال بارگذاری لیست کاربران" rows={6} />
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-10 text-center space-y-2">
          <Users className="mx-auto h-8 w-8 text-status-gray" />
          <div className="text-sm font-bold text-brand-primary">
            کاربری با این مشخصات در دیتابیس یافت نشد
          </div>
          <p className="text-xs text-status-gray">
            تمامی کاربرانی که در سامانه وارد یا ثبت‌نام شوند، به‌صورت زنده در این جدول نمایش داده
            می‌شوند.
          </p>
        </div>
      ) : (
        <section className="min-w-0 max-w-full overflow-hidden rounded-[16px] border border-ui-border bg-brand-surface">
          {/* Controlled RTL Scroll Hint on Medium Desktop */}
          <div className="hidden lg:flex xl:hidden items-center justify-between border-b border-ui-border bg-ui-subtle/50 px-4 py-2 text-[11px] font-medium text-status-gray">
            <span>برای مشاهده همه ستون‌ها و عملیات، جدول را به چپ پیمایش کنید.</span>
            <span aria-hidden="true">← پیمایش افقی</span>
          </div>

          {/* Desktop Table (lg+) with controlled RTL scroll wrapper */}
          <div
            dir="rtl"
            role="region"
            tabIndex={0}
            aria-label="جدول لیست کاربران"
            className="hidden lg:block w-full max-w-full overflow-x-auto admin-table-scroll"
          >
            <table className="w-full min-w-[900px] border-collapse text-start text-[13px] leading-6">
              <thead className="border-b border-ui-border bg-ui-subtle/80 text-xs font-bold text-status-gray">
                <tr>
                  <th className="sticky start-0 z-20 bg-ui-subtle px-3.5 py-3.5 text-start whitespace-nowrap border-e border-ui-border/70">کاربر و شناسه</th>
                  <th className="px-3.5 py-3.5 text-start whitespace-nowrap">تماس و کد ملی</th>
                  <th className="px-3.5 py-3.5 text-start whitespace-nowrap">استان و تحصیلات</th>
                  <th className="px-3.5 py-3.5 text-start whitespace-nowrap">فعالیت‌ها و نقش‌ها</th>
                  <th className="px-3.5 py-3.5 text-start whitespace-nowrap">احراز هویت</th>
                  <th className="px-3.5 py-3.5 text-start whitespace-nowrap">آخرین فعالیت</th>
                  <th className="sticky end-0 z-20 bg-ui-subtle px-3.5 py-3.5 text-end whitespace-nowrap border-s border-ui-border/70">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ui-border">
                {filteredUsers.map((u) => (
                  <tr
                    key={u.scopeKey}
                    className="hover:bg-ui-subtle/50 transition-colors"
                  >
                    <td className="sticky start-0 z-10 bg-brand-surface px-3.5 py-3.5 align-middle border-e border-ui-border/60">
                      <div className="flex items-center gap-2.5">
                        {u.avatarDataUrl ? (
                          <img
                            src={u.avatarDataUrl}
                            alt={u.fullName}
                            className="h-9 w-9 shrink-0 rounded-full object-cover border border-ui-border"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white">
                            {u.initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-brand-primary truncate max-w-[165px]">
                            {u.fullName}
                          </div>
                          <div className="text-xs text-status-gray">
                            <bdi dir="ltr">@{u.username}</bdi>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-middle tabular-nums whitespace-nowrap">
                      <div className="font-bold text-brand-text">
                        <bdi dir="ltr">{u.phone ? formatPhoneDisplay(u.phone) : '—'}</bdi>
                      </div>
                      <div className="text-xs text-status-gray">
                        شناسه: {u.identifierValue ? toPersianDigits(u.identifierValue) : 'ثبت نشده'}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-middle">
                      <div className="font-medium text-brand-text whitespace-nowrap">{u.province}</div>
                      <div className="text-xs text-status-gray truncate max-w-[175px]">
                        {u.educationSummary}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-middle">
                      <div className="flex items-center gap-2 font-bold text-brand-primary tabular-nums whitespace-nowrap">
                        <span>{toPersianDigits(u.activitiesCount)} فعالیت</span>
                        <span className="text-status-gray font-normal">·</span>
                        <span>{toPersianDigits(u.environmentsCount)} محیط</span>
                      </div>
                      {u.roles.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {u.roles.slice(0, 2).map((r) => (
                            <span
                              key={r}
                              className="rounded-[6px] bg-ui-primary-soft px-2 py-0.5 text-[11px] font-bold text-brand-primary"
                            >
                              {r}
                            </span>
                          ))}
                          {u.roles.length > 2 && (
                            <span className="text-[11px] text-status-gray">
                              +{toPersianDigits(u.roles.length - 2)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-status-gray">بدون نقش ثبت‌شده</div>
                      )}
                    </td>

                    <td className="px-3.5 py-3.5 align-middle whitespace-nowrap">
                      {u.identityVerified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-ui-green-soft px-2.5 py-1 text-xs font-bold text-status-green">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>تأییدشده</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-ui-subtle px-2.5 py-1 text-xs font-medium text-status-gray">
                          <span>در انتظار</span>
                        </span>
                      )}
                    </td>

                    <td className="px-3.5 py-3.5 align-middle text-xs text-status-gray tabular-nums whitespace-nowrap">
                      {formatDateTimeFa(u.updatedAt)}
                    </td>

                    <td className="sticky end-0 z-10 bg-brand-surface px-3.5 py-3.5 align-middle whitespace-nowrap border-s border-ui-border/60">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedUser(u)}
                          aria-label={`مشاهده جزئیات ${u.fullName}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>جزئیات</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteUser(u)}
                          disabled={deletingScope === u.scopeKey}
                          aria-label={`حذف ${u.fullName}`}
                          title="حذف حساب از دیتابیس"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                        >
                          {deletingScope === u.scopeKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Cards (< lg) */}
          <div className="divide-y divide-ui-border lg:hidden">
            {filteredUsers.map((u) => (
              <div key={u.scopeKey} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {u.avatarDataUrl ? (
                      <img
                        src={u.avatarDataUrl}
                        alt={u.fullName}
                        className="h-10 w-10 shrink-0 rounded-full object-cover border border-ui-border"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white">
                        {u.initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-brand-primary truncate">
                        {u.fullName}
                      </div>
                      <div className="text-[11px] text-status-gray">
                        <bdi dir="ltr">{u.phone ? formatPhoneDisplay(u.phone) : '—'}</bdi> ·{' '}
                        <bdi dir="ltr">@{u.username}</bdi>
                      </div>
                    </div>
                  </div>
                  {u.identityVerified && (
                    <span className="shrink-0 rounded-full bg-ui-green-soft px-2 py-0.5 text-[10px] font-bold text-status-green">
                      هویت تأییدشده ✓
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {u.province}
                  </span>
                  <span>·</span>
                  <span className="font-bold text-brand-primary">
                    {toPersianDigits(u.activitiesCount)} فعالیت
                  </span>
                  <span>·</span>
                  <span>{toPersianDigits(u.environmentsCount)} محیط</span>
                  <span>·</span>
                  <span>{formatDateTimeFa(u.updatedAt)}</span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedUser(u)}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[9px] bg-brand-primary text-xs font-bold text-white"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>مشاهده جزئیات کامل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteUser(u)}
                    disabled={deletingScope === u.scopeKey}
                    aria-label={`حذف ${u.fullName}`}
                    title="حذف حساب از دیتابیس"
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[9px] border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* User Full Detail Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedUser(null);
          }}
        >
          <div className="motion-modal max-h-[88dvh] w-full max-w-[680px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-ui-border bg-brand-surface px-5 py-3.5">
              <div className="flex items-center gap-3 min-w-0">
                {selectedUser.avatarDataUrl ? (
                  <img
                    src={selectedUser.avatarDataUrl}
                    alt={selectedUser.fullName}
                    className="h-11 w-11 shrink-0 rounded-full object-cover border border-ui-border"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-sm font-bold text-white">
                    {selectedUser.initials}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-brand-primary truncate">
                    {selectedUser.fullName}
                  </h3>
                  <div className="text-xs text-status-gray">
                    <bdi dir="ltr">@{selectedUser.username}</bdi> · شناسه دیتابیس:{' '}
                    <code className="text-[11px]">{selectedUser.scopeKey}</code>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Identity & Contact Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-[14px] bg-ui-subtle/80 p-3.5">
                <div>
                  <div className="text-[11px] text-status-gray">شماره همراه</div>
                  <div className="mt-0.5 font-bold text-brand-primary inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" />
                    <bdi dir="ltr">
                      {selectedUser.phone ? formatPhoneDisplay(selectedUser.phone) : '—'}
                    </bdi>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-status-gray">کد ملی / شناسه هویتی</div>
                  <div className="mt-0.5 font-bold text-brand-text tabular-nums">
                    {selectedUser.identifierValue
                      ? toPersianDigits(selectedUser.identifierValue)
                      : 'ثبت نشده'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-status-gray">استان</div>
                  <div className="mt-0.5 font-bold text-brand-text">{selectedUser.province}</div>
                </div>
                <div>
                  <div className="text-[11px] text-status-gray">تحصیلات</div>
                  <div className="mt-0.5 font-bold text-brand-text">
                    {selectedUser.educationSummary}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-status-gray">وضعیت احراز هویت</div>
                  <div className="mt-0.5 font-bold text-brand-text">
                    {selectedUser.identityVerified
                      ? `تأییدشده (${selectedUser.shahkarTrackingId || 'خودکار'})`
                      : 'در انتظار احراز'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-status-gray">آخرین بروزرسانی</div>
                  <div className="mt-0.5 font-bold text-brand-text tabular-nums">
                    {formatDateTimeFa(selectedUser.updatedAt)}
                  </div>
                </div>
              </div>

              {/* Operational Stats */}
              <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                <div className="rounded-[10px] border border-ui-border p-2.5">
                  <div className="text-lg font-extrabold text-brand-primary">
                    {toPersianDigits(selectedUser.activitiesCount)}
                  </div>
                  <div className="text-[10px] text-status-gray">کارت فعالیت</div>
                </div>
                <div className="rounded-[10px] border border-ui-border p-2.5">
                  <div className="text-lg font-extrabold text-brand-primary">
                    {toPersianDigits(selectedUser.environmentsCount)}
                  </div>
                  <div className="text-[10px] text-status-gray">محیط رسانه‌ای</div>
                </div>
                <div className="rounded-[10px] border border-ui-border p-2.5">
                  <div className="text-lg font-extrabold text-brand-primary">
                    {toPersianDigits(selectedUser.directThreadsCount)}
                  </div>
                  <div className="text-[10px] text-status-gray">گفتگوی دایرکت</div>
                </div>
                <div className="rounded-[10px] border border-ui-border p-2.5">
                  <div className="text-lg font-extrabold text-brand-primary">
                    {toPersianDigits(selectedUser.feedbackReportsCount)}
                  </div>
                  <div className="text-[10px] text-status-gray">گزارش ثبت‌شده</div>
                </div>
              </div>

              {/* Groups */}
              {selectedUser.groups.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-bold text-brand-primary inline-flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 text-brand-tertiary" />
                    <span>عضویت در گروه‌ها و تشکل‌ها</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedUser.groups.map((g) => (
                      <span
                        key={g}
                        className="rounded-[8px] bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Published Activity Cards */}
              <div className="space-y-2">
                <div className="font-bold text-brand-primary inline-flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-brand-gold" />
                  <span>
                    کارت‌های فعالیت ثبت‌شده در دیتابیس ({toPersianDigits(selectedUser.activitiesCount)})
                  </span>
                </div>

                {!selectedUser.activity || selectedUser.activity.profileCards.length === 0 ? (
                  <p className="rounded-[10px] bg-ui-subtle p-3 text-status-gray">
                    این کاربر هنوز کارت فعالیتی ثبت نکرده است.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedUser.activity.profileCards.map((card) => (
                      <div
                        key={card.id}
                        className="rounded-[12px] border border-ui-border p-3 space-y-2"
                      >
                        <div className="font-bold text-brand-primary">{card.title}</div>
                        <p className="text-[11px] text-brand-text leading-5">{card.summary}</p>
                        {card.detectedRoles && card.detectedRoles.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {card.detectedRoles.map((r) => (
                              <span
                                key={r}
                                className="rounded-[6px] bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                        {card.environments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {card.environments.map((env) => (
                              <a
                                key={env.id}
                                href={env.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-[7px] bg-ui-subtle px-2 py-1 text-[10px] font-bold text-brand-primary hover:underline"
                              >
                                <span>{env.platformLabel}:</span>
                                <bdi dir="ltr">{env.handleOrDomain}</bdi>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-border pt-3">
                {onJumpToVerification && (
                  <button
                    type="button"
                    onClick={() => {
                      const q = selectedUser.phone || selectedUser.fullName;
                      setSelectedUser(null);
                      onJumpToVerification(q);
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-white"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>بررسی در میز احراز و ارزیابی</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleDeleteUser(selectedUser)}
                  disabled={deletingScope === selectedUser.scopeKey}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>حذف کاربر از دیتابیس</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
