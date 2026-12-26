import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { normalizePersianText, toPersianDigits } from '../../lib/normalization';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import {
  createRoleSkillEntry,
  deleteRoleSkillEntry,
  exportRoleSkillsToCsv,
  importRoleSkillsCsv,
  resetRoleSkillsCatalog,
  updateRoleSkillEntry,
  useRoleSkillsCatalog,
} from '../../services/role-skills.service';
import { RoleSkillEntry } from '../../types/role';

interface RoleSkillsAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onOpenEntry: (entryId: string) => void;
}

type ColumnEFilter = 'all' | 'empty' | 'filled';

export const RoleSkillsAdminWorkspace: React.FC<RoleSkillsAdminWorkspaceProps> = ({
  onNotify,
  onOpenEntry,
}) => {
  const { entries, stats, loading, error, refresh } = useRoleSkillsCatalog();

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [tendencyFilter, setTendencyFilter] = useState<string>('all');
  const [columnEFilter, setColumnEFilter] = useState<ColumnEFilter>('all');
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Inline Column E drafts + saving states
  const [colEDrafts, setColEDrafts] = useState<Record<string, string>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});

  // Full row edit modal state
  const [editingRow, setEditingRow] = useState<RoleSkillEntry | null>(null);
  const [editForm, setEditForm] = useState({
    role: '',
    domain: '',
    specialty: '',
    tendency: '',
    roleSkillTitle: '',
  });

  // Add new row modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({
    role: '',
    domain: '',
    specialty: '',
    tendency: '',
    roleSkillTitle: '',
  });
  const [isSubmittingModal, setIsSubmittingModal] = useState(false);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const distinctRoles = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => {
      if (e.role.trim()) set.add(e.role.trim());
    });
    return Array.from(set);
  }, [entries]);

  const distinctDomains = useMemo(
    () =>
      Array.from(
        new Set(
          entries
            .filter((entry) => roleFilter === 'all' || entry.role.trim() === roleFilter)
            .map((entry) => entry.domain.trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b, 'fa')),
    [entries, roleFilter]
  );

  const distinctSpecialties = useMemo(
    () =>
      Array.from(
        new Set(
          entries
            .filter(
              (entry) =>
                (roleFilter === 'all' || entry.role.trim() === roleFilter) &&
                (domainFilter === 'all' || entry.domain.trim() === domainFilter)
            )
            .map((entry) => entry.specialty.trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b, 'fa')),
    [entries, roleFilter, domainFilter]
  );

  const distinctTendencies = useMemo(
    () =>
      Array.from(
        new Set(
          entries
            .filter(
              (entry) =>
                (roleFilter === 'all' || entry.role.trim() === roleFilter) &&
                (domainFilter === 'all' || entry.domain.trim() === domainFilter) &&
                (specialtyFilter === 'all' || entry.specialty.trim() === specialtyFilter)
            )
            .map((entry) => entry.tendency.trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b, 'fa')),
    [entries, roleFilter, domainFilter, specialtyFilter]
  );

  const filteredEntries = useMemo(() => {
    const normQ = normalizePersianText(searchQuery);
    return entries.filter((row) => {
      if (roleFilter !== 'all' && row.role.trim() !== roleFilter) return false;
      if (domainFilter !== 'all' && row.domain.trim() !== domainFilter) return false;
      if (specialtyFilter !== 'all' && row.specialty.trim() !== specialtyFilter) return false;
      if (tendencyFilter !== 'all' && row.tendency.trim() !== tendencyFilter) return false;
      const hasColE = Boolean(row.roleSkillTitle.trim());
      if (columnEFilter === 'empty' && hasColE) return false;
      if (columnEFilter === 'filled' && !hasColE) return false;

      if (normQ) {
        const hay = normalizePersianText(
          `${row.role} ${row.domain} ${row.specialty} ${row.tendency} ${row.roleSkillTitle}`
        );
        if (!hay.includes(normQ)) return false;
      }
      return true;
    });
  }, [
    entries,
    searchQuery,
    roleFilter,
    domainFilter,
    specialtyFilter,
    tendencyFilter,
    columnEFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEntries = useMemo(() => {
    if (pageSize >= 1000) return filteredEntries;
    const start = (safePage - 1) * pageSize;
    return filteredEntries.slice(start, start + pageSize);
  }, [filteredEntries, safePage, pageSize]);

  const handleSaveColumnE = async (row: RoleSkillEntry, rawValue?: string) => {
    const nextVal = (rawValue !== undefined ? rawValue : colEDrafts[row.id] ?? row.roleSkillTitle).trim();
    if (nextVal === row.roleSkillTitle.trim()) {
      setColEDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      return;
    }

    setSavingIds((prev) => ({ ...prev, [row.id]: true }));
    const res = await updateRoleSkillEntry(row.id, { roleSkillTitle: nextVal });
    setSavingIds((prev) => ({ ...prev, [row.id]: false }));

    if (res.ok) {
      setColEDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      setSavedIds((prev) => ({ ...prev, [row.id]: true }));
      setTimeout(() => {
        setSavedIds((prev) => {
          const next = { ...prev };
          delete next[row.id];
          return next;
        });
      }, 1800);
    } else {
      onNotify('error', 'خطا در ذخیره ستون E', res.error);
    }
  };

  const openEditModal = (row: RoleSkillEntry) => {
    setEditingRow(row);
    setEditForm({
      role: row.role,
      domain: row.domain,
      specialty: row.specialty,
      tendency: row.tendency,
      roleSkillTitle: colEDrafts[row.id] ?? row.roleSkillTitle,
    });
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !editForm.role.trim()) return;
    setIsSubmittingModal(true);
    const res = await updateRoleSkillEntry(editingRow.id, editForm);
    setIsSubmittingModal(false);
    if (res.ok) {
      setEditingRow(null);
      onNotify('success', 'ردیف جدول نقش-مهارت در دیتابیس به‌روزرسانی شد');
    } else {
      onNotify('error', 'خطا در ویرایش ردیف', res.error);
    }
  };

  const handleAddRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.role.trim()) {
      onNotify('error', 'ستون «نقش» الزامی است');
      return;
    }
    setIsSubmittingModal(true);
    const res = await createRoleSkillEntry(addForm);
    setIsSubmittingModal(false);
    if (res.ok) {
      setShowAddModal(false);
      setAddForm({ role: '', domain: '', specialty: '', tendency: '', roleSkillTitle: '' });
      onNotify('success', 'ردیف جدید در پایگاه داده ثبت شد');
    } else {
      onNotify('error', 'خطا در افزودن ردیف', res.error);
    }
  };

  const handleDeleteRow = async (row: RoleSkillEntry) => {
    const label = row.roleSkillTitle || row.tendency || row.specialty || row.role;
    if (!window.confirm(`آیا از حذف ردیف «${label}» از پایگاه داده مطمئن هستید؟`)) {
      return;
    }
    const res = await deleteRoleSkillEntry(row.id);
    if (res.ok) {
      onNotify('info', 'ردیف از جدول نقش-مهارت حذف شد');
    } else {
      onNotify('error', 'خطا در حذف ردیف', res.error);
    }
  };

  const handleExportCsv = () => {
    const csv = exportRoleSkillsToCsv(entries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eshragh-role-skills-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'فایل CSV جدول نقش-مهارت دانلود شد');
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = await importRoleSkillsCsv(text, true);
    if (res.ok) {
      setCurrentPage(1);
      onNotify(
        'success',
        'جدول نقش-مهارت از فایل CSV در دیتابیس جایگزین شد',
        `${toPersianDigits(res.total)} ردیف ثبت گردید.`
      );
    } else {
      onNotify('error', 'خطا در ورود فایل CSV', res.error);
    }
  };

  const handleResetSeed = async () => {
    if (
      !window.confirm(
        'آیا می‌خواهید جدول دیتابیس به نسخه اولیه فایل اکسل بازنشانی شود؟ تغییرات دستی ستون E پاک خواهند شد.'
      )
    ) {
      return;
    }
    const res = await resetRoleSkillsCatalog();
    if (res.ok) {
      setColEDrafts({});
      onNotify('info', `جدول با ${toPersianDigits(res.total)} ردیف اولیه بازنشانی شد`);
    } else {
      onNotify('error', 'خطا در بازنشانی جدول', res.error);
    }
  };

  return (
    <div className="space-y-4" data-eshragh-module="RoleSkillsAdminWorkspace" data-eshragh-section="role-skills-table">
      {/* Header Banner */}
      <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-brand-tertiary" />
            <h2 className="text-base font-bold text-brand-primary">شناسنامه مهارت‌ها</h2>
          </div>
          <p className="text-xs text-status-gray">
            برای یافتن شناسنامه، در {toPersianDigits(entries.length)} نقش‌ـ‌مهارت جست‌وجو یا بر اساس نقش، حوزه، تخصص و گرایش فیلتر کنید؛ سپس روی ردیف موردنظر بزنید. اطلاعات این فهرست از پایگاه داده سامانه خوانده می‌شود.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleImportCsvFile}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-gradient px-3.5 text-xs font-bold text-brand-surface shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>ردیف جدید</span>
          </button>
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
          >
            <Upload className="h-4 w-4" />
            <span>ورود CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
          >
            <Download className="h-4 w-4" />
            <span>خروجی CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            aria-label="بازخوانی فهرست نقش و مهارت از دیتابیس"
            title="بازخوانی از دیتابیس"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span className="font-bold">{error}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-rose-700 px-3 text-xs font-bold text-white hover:bg-rose-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>تلاش مجدد</span>
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setColumnEFilter('all');
            setCurrentPage(1);
          }}
          className={`rounded-[14px] border p-3.5 text-right transition-colors ${
            columnEFilter === 'all'
              ? 'border-brand-primary bg-ui-primary-soft'
              : 'border-ui-border bg-brand-surface hover:bg-ui-subtle'
          }`}
        >
          <div className="text-[11px] font-medium text-status-gray">کل ردیف‌های دیتابیس</div>
          <div className="mt-1 text-xl font-bold text-brand-primary tabular-nums">
            {toPersianDigits(stats.total)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setColumnEFilter('filled');
            setCurrentPage(1);
          }}
          className={`rounded-[14px] border p-3.5 text-right transition-colors ${
            columnEFilter === 'filled'
              ? 'border-status-green bg-ui-green-soft'
              : 'border-ui-border bg-brand-surface hover:bg-ui-subtle'
          }`}
        >
          <div className="text-[11px] font-medium text-status-gray">ستون E تکمیل‌شده</div>
          <div className="mt-1 text-xl font-bold text-status-green tabular-nums">
            {toPersianDigits(stats.filledColumnE)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setColumnEFilter('empty');
            setCurrentPage(1);
          }}
          className={`rounded-[14px] border p-3.5 text-right transition-colors ${
            columnEFilter === 'empty'
              ? 'border-brand-gold bg-ui-yellow-soft'
              : 'border-ui-border bg-brand-surface hover:bg-ui-subtle'
          }`}
        >
          <div className="text-[11px] font-medium text-status-gray">ستون E خالی (نیازمند تکمیل)</div>
          <div className="mt-1 text-xl font-bold text-brand-gold tabular-nums">
            {toPersianDigits(stats.emptyColumnE)}
          </div>
        </button>

        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 text-right">
          <div className="text-[11px] font-medium text-status-gray">نقش‌های اصلی</div>
          <div className="mt-1 text-xl font-bold text-brand-primary tabular-nums">
            {toPersianDigits(stats.rolesCount)}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-2.5 rounded-[14px] border border-ui-border bg-brand-surface p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="جستجو در نقش، حوزه تخصصی، تخصص، گرایش یا ستون E"
              placeholder="جستجو در نقش، حوزه تخصصی، تخصص، گرایش یا ستون E..."
              className="h-10 w-full rounded-[10px] border border-ui-border bg-ui-subtle pe-3 ps-9 text-xs text-brand-text placeholder:text-status-gray focus:border-brand-primary"
            />
          </div>

          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="h-10 max-w-full rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs font-medium text-brand-primary focus:border-brand-primary"
            aria-label="تعداد موارد در هر صفحه"
          >
            <option value={50}>۵۰ ردیف در صفحه</option>
            <option value={100}>۱۰۰ ردیف در صفحه</option>
            <option value={1000}>نمایش همه ردیف‌ها</option>
          </select>
        </div>

        <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setDomainFilter('all');
              setSpecialtyFilter('all');
              setTendencyFilter('all');
              setCurrentPage(1);
            }}
            aria-label="فیلتر بر اساس نقش"
            className="h-10 w-full min-w-0 rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs font-medium text-brand-primary focus:border-brand-primary"
          >
            <option value="all">همه نقش‌ها ({toPersianDigits(distinctRoles.length)})</option>
            {distinctRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={domainFilter}
            onChange={(e) => {
              setDomainFilter(e.target.value);
              setSpecialtyFilter('all');
              setTendencyFilter('all');
              setCurrentPage(1);
            }}
            className="h-10 w-full min-w-0 rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs font-medium text-brand-primary focus:border-brand-primary"
            aria-label="فیلتر بر اساس حوزه تخصصی"
          >
            <option value="all">همه حوزه‌ها</option>
            {distinctDomains.map((domain) => (
              <option key={domain} value={domain}>
                {domain}
              </option>
            ))}
          </select>

          <select
            value={specialtyFilter}
            onChange={(e) => {
              setSpecialtyFilter(e.target.value);
              setTendencyFilter('all');
              setCurrentPage(1);
            }}
            className="h-10 w-full min-w-0 rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs font-medium text-brand-primary focus:border-brand-primary"
            aria-label="فیلتر بر اساس تخصص"
          >
            <option value="all">همه تخصص‌ها</option>
            {distinctSpecialties.map((specialty) => (
              <option key={specialty} value={specialty}>
                {specialty}
              </option>
            ))}
          </select>

          <select
            value={tendencyFilter}
            onChange={(e) => {
              setTendencyFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-10 w-full min-w-0 rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs font-medium text-brand-primary focus:border-brand-primary lg:col-span-2"
            aria-label="فیلتر بر اساس گرایش یا مهارت"
          >
            <option value="all">همه گرایش‌ها و مهارت‌ها</option>
            {distinctTendencies.map((tendency) => (
              <option key={tendency} value={tendency}>
                {tendency}
              </option>
            ))}
          </select>

          <span className="text-xs text-status-gray tabular-nums">
            نمایش {toPersianDigits(paginatedEntries.length)} از {toPersianDigits(filteredEntries.length)} ردیف
          </span>
          <button
            type="button"
            onClick={handleResetSeed}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors"
            title="بازنشانی جدول به فایل اکسل اولیه"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>بازنشانی اولیه</span>
          </button>
        </div>
      </div>

      {/* Main 5-Column Database Table / Mobile Card Stack */}
      {loading && entries.length === 0 ? (
        <AdminTableSkeleton label="در حال بارگذاری جدول نقش-مهارت از دیتابیس" rows={6} />
      ) : (
      <div className="min-w-0 max-w-full rounded-[16px] border border-ui-border bg-brand-surface overflow-hidden">
        {/* Mobile & Tablet Cards (< lg) */}
        <div className="divide-y divide-ui-border lg:hidden">
          {paginatedEntries.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-status-gray">
              ردیفی مطابق فیلترهای انتخاب‌شده یافت نشد.
            </div>
          ) : (
            paginatedEntries.map((row) => {
              const draftVal = colEDrafts[row.id] ?? row.roleSkillTitle;
              const isDirty = draftVal.trim() !== row.roleSkillTitle.trim();
              const isSaving = Boolean(savingIds[row.id]);
              const isSaved = Boolean(savedIds[row.id]);
              return (
                <article key={row.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenEntry(row.id)}
                      className="min-w-0 flex-1 text-start"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-status-gray tabular-nums">
                        <span>#{toPersianDigits(row.rowIndex)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-brand-primary">{row.role}</span>
                      </div>
                      <div className="mt-0.5 text-xs font-bold text-brand-text line-clamp-2">
                        {[row.domain, row.specialty, row.tendency].filter(Boolean).join(' / ') || '—'}
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draftVal}
                      aria-label={`عنوان نقش-مهارت ردیف ${toPersianDigits(row.rowIndex)}`}
                      onChange={(e) =>
                        setColEDrafts((prev) => ({
                          ...prev,
                          [row.id]: e.target.value,
                        }))
                      }
                      onBlur={() => {
                        if (isDirty) void handleSaveColumnE(row);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveColumnE(row, e.currentTarget.value);
                        }
                      }}
                      placeholder="نقش-مهارت (ستون E)"
                      className="h-10 flex-1 rounded-[9px] border border-ui-border bg-ui-subtle/60 px-3 text-xs text-brand-primary font-semibold"
                    />
                    {isSaving ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-primary" />
                    ) : isSaved ? (
                      <Check className="h-4 w-4 shrink-0 text-status-green" />
                    ) : isDirty ? (
                      <button
                        type="button"
                        onClick={() => void handleSaveColumnE(row)}
                        aria-label={`ذخیره ستون E برای ردیف ${toPersianDigits(row.rowIndex)}`}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[9px] bg-brand-primary text-brand-surface"
                      >
                        <Save className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenEntry(row.id)}
                      className="flex min-h-[44px] flex-1 items-center justify-center rounded-[9px] bg-brand-primary text-xs font-bold text-white"
                    >
                      مشاهده شناسنامه
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(row)}
                      aria-label={`ویرایش کامل ردیف ${toPersianDigits(row.rowIndex)}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[9px] border border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-primary-soft"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRow(row)}
                      aria-label={`حذف ردیف ${toPersianDigits(row.rowIndex)}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[9px] border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Controlled RTL Scroll Hint on Medium Desktop */}
        <div className="hidden lg:flex xl:hidden items-center justify-between border-b border-ui-border bg-ui-subtle/50 px-4 py-2 text-[11px] font-medium text-status-gray">
          <span>برای مشاهده همه ستون‌ها، جدول را به چپ پیمایش کنید.</span>
          <span aria-hidden="true">← پیمایش افقی</span>
        </div>

        <div
          dir="rtl"
          role="region"
          tabIndex={0}
          aria-label="جدول شناسنامه نقش‌ها و مهارت‌ها"
          className="hidden lg:block w-full max-w-full overflow-x-auto admin-table-scroll"
        >
          <table className="w-full min-w-[920px] border-collapse text-right text-xs">
            <thead>
              <tr className="border-b border-ui-border bg-ui-subtle text-[11px] font-bold text-brand-primary">
                <th className="w-12 px-3 py-3 text-center">#</th>
                <th className="sticky start-0 z-20 bg-ui-subtle px-3 py-3 whitespace-nowrap border-e border-ui-border/70">نقش (A)</th>
                <th className="px-3 py-3">حوزه تخصصی (B)</th>
                <th className="px-3 py-3">تخصص (C)</th>
                <th className="px-3 py-3">گرایش / مهارت (D)</th>
                <th className="w-[240px] px-3 py-3 bg-ui-primary-soft/60">
                  <span className="inline-flex items-center gap-1">
                    <Table2 className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>نقش-مهارت (ستون E)</span>
                  </span>
                </th>
                <th className="sticky end-0 z-20 bg-ui-subtle w-28 px-3 py-3 text-center border-s border-ui-border/70">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {paginatedEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-status-gray">
                    ردیفی مطابق فیلترهای انتخاب‌شده یافت نشد.
                  </td>
                </tr>
              ) : (
                paginatedEntries.map((row) => {
                  const draftVal = colEDrafts[row.id] ?? row.roleSkillTitle;
                  const isDirty = draftVal.trim() !== row.roleSkillTitle.trim();
                  const isSaving = Boolean(savingIds[row.id]);
                  const isSaved = Boolean(savedIds[row.id]);

                  return (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      aria-label={`باز کردن شناسنامه ${row.roleSkillTitle || row.role}`}
                      onClick={(event) => {
                        if (
                          event.target instanceof Element &&
                          event.target.closest('input, button, a, select, textarea')
                        ) {
                          return;
                        }
                        onOpenEntry(row.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onOpenEntry(row.id);
                        }
                      }}
                      className="cursor-pointer hover:bg-ui-subtle/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary transition-colors"
                    >
                      <td className="px-3 py-2 text-center text-[11px] text-status-gray tabular-nums">
                        {toPersianDigits(row.rowIndex)}
                      </td>
                      <td className="sticky start-0 z-10 bg-brand-surface px-3 py-2 font-bold text-brand-primary whitespace-nowrap border-e border-ui-border/60">
                        {row.role}
                      </td>
                      <td className="px-3 py-2 text-brand-text">{row.domain || '—'}</td>
                      <td className="px-3 py-2 text-brand-text">{row.specialty || '—'}</td>
                      <td className="px-3 py-2 text-status-gray">{row.tendency || '—'}</td>
                      <td className="px-2.5 py-1.5 bg-ui-primary-soft/20">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={draftVal}
                            aria-label={`عنوان نقش-مهارت ردیف ${toPersianDigits(row.rowIndex)}`}
                            onChange={(e) =>
                              setColEDrafts((prev) => ({
                                ...prev,
                                [row.id]: e.target.value,
                              }))
                            }
                            onBlur={() => {
                              if (isDirty) void handleSaveColumnE(row);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveColumnE(row, e.currentTarget.value);
                              }
                            }}
                            placeholder="مثلاً: فیلمنامه نویس"
                            className={`h-9 w-full rounded-[8px] border px-2 text-xs transition-colors ${
                              isDirty
                                ? 'border-brand-gold bg-brand-surface text-brand-primary'
                                : row.roleSkillTitle.trim()
                                ? 'border-status-green/35 bg-brand-surface font-bold text-brand-primary focus:border-brand-primary'
                                : 'border-ui-border bg-brand-surface/80 text-brand-text placeholder:text-status-gray/60 focus:border-brand-primary'
                            }`}
                          />
                          {isSaving ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-primary" />
                          ) : isSaved ? (
                            <Check className="h-4 w-4 shrink-0 text-status-green" />
                          ) : isDirty ? (
                            <button
                              type="button"
                              onClick={() => void handleSaveColumnE(row)}
                              aria-label={`ذخیره ستون E برای ردیف ${toPersianDigits(row.rowIndex)}`}
                              title="ذخیره ستون E"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[7px] bg-brand-primary text-brand-surface"
                            >
                              <Save className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td className="sticky end-0 z-10 bg-brand-surface px-2 py-2 border-s border-ui-border/60">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            aria-label={`ویرایش کامل ردیف ${toPersianDigits(row.rowIndex)}`}
                            title="ویرایش کامل ردیف"
                            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-primary-soft"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRow(row)}
                            aria-label={`حذف ردیف ${toPersianDigits(row.rowIndex)}`}
                            title="حذف ردیف"
                            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-ui-border bg-ui-subtle px-4 py-2.5 text-xs">
            <span className="text-status-gray tabular-nums">
              صفحه {toPersianDigits(safePage)} از {toPersianDigits(totalPages)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-h-[36px] rounded-[8px] border border-ui-border bg-brand-surface px-3 py-1.5 font-bold text-brand-primary disabled:opacity-40"
              >
                قبلی
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[36px] rounded-[8px] border border-ui-border bg-brand-surface px-3 py-1.5 font-bold text-brand-primary disabled:opacity-40"
              >
                بعدی
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Add / Edit Row Modal */}
      {(showAddModal || editingRow) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={editingRow ? handleSaveEditModal : handleAddRow}
            className="w-full max-w-lg rounded-[18px] border border-ui-border bg-brand-surface p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-ui-border pb-3">
              <h3 className="text-sm font-bold text-brand-primary">
                {editingRow ? `ویرایش ردیف #${toPersianDigits(editingRow.rowIndex)}` : 'افزودن ردیف جدید به جدول نقش-مهارت'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingRow(null);
                  setShowAddModal(false);
                }}
                aria-label="بستن پنجره"
                className="flex h-9 w-9 items-center justify-center rounded-full text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const form = editingRow ? editForm : addForm;
              const setForm = editingRow ? setEditForm : setAddForm;
              return (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-bold text-brand-primary">نقش (ستون A) *</span>
                    <input
                      required
                      type="text"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                      placeholder="مثلاً: آفرینشگر"
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs focus:border-brand-primary focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-bold text-brand-primary">حوزه تخصصی (ستون B)</span>
                    <input
                      type="text"
                      value={form.domain}
                      onChange={(e) => setForm({ ...form, domain: e.target.value })}
                      placeholder="مثلاً: متون ادبی"
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs focus:border-brand-primary focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-bold text-brand-primary">تخصص (ستون C)</span>
                    <input
                      type="text"
                      value={form.specialty}
                      onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                      placeholder="مثلاً: ادبیات نمایشی"
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs focus:border-brand-primary focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-bold text-brand-primary">گرایش / مهارت (ستون D)</span>
                    <input
                      type="text"
                      value={form.tendency}
                      onChange={(e) => setForm({ ...form, tendency: e.target.value })}
                      placeholder="مثلاً: فیلمنامه (داستانی / مستند)"
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs focus:border-brand-primary focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs sm:col-span-2">
                    <span className="font-bold text-brand-primary">نقش-مهارت ترکیبی (ستون E)</span>
                    <input
                      type="text"
                      value={form.roleSkillTitle}
                      onChange={(e) => setForm({ ...form, roleSkillTitle: e.target.value })}
                      placeholder="مثلاً: فیلمنامه نویس"
                      className="h-10 w-full rounded-[10px] border border-brand-primary/40 bg-ui-primary-soft/30 px-3 text-xs font-bold text-brand-primary focus:border-brand-primary focus:outline-none"
                    />
                  </label>
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingRow(null);
                  setShowAddModal(false);
                }}
                className="h-10 rounded-[10px] border border-ui-border px-4 text-xs font-bold text-status-gray hover:bg-ui-subtle"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={isSubmittingModal}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-gradient px-5 text-xs font-bold text-brand-surface disabled:opacity-60"
              >
                {isSubmittingModal ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>ذخیره در دیتابیس</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
