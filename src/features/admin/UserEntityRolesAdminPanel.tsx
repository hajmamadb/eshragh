import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import {
  deleteUserEntityRole,
  fetchAmin1405Summary,
  fetchRoleManagementMatrix,
  fetchUserEntityRoles,
  saveRoleManagementMatrix,
  upsertUserEntityRole,
} from '../../services/evaluation-policy.service';
import type {
  RoleManagementMatrixConfig,
  RoleMatrixKey,
  RolePermissionSet,
  UserEntityAssignmentRecord,
  UserEntityRole,
} from '../../types/evaluation-policy';

interface UserEntityRolesAdminPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const ROLE_META: Record<
  UserEntityRole,
  { label: string; desc: string; badgeClass: string }
> = {
  developer: {
    label: 'توسعه‌دهنده',
    desc: 'دسترسی کامل به کل سامانه، تنظیمات اساسی + تمام اختیارات کارشناس رسمی و ارزیاب',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
  },
  general_manager: {
    label: 'مدیر کل',
    desc: 'مدیریت کامل سامانه + تمام اختیارات کارشناس رسمی و ارزیاب (وتو، رد کامل و ارزیابیِ ارزیابی)',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
  official_expert: {
    label: 'کارشناس رسمی',
    desc: 'ارزیابی تخصصی همه کارت‌ها + ارزیابیِ ارزیابی‌های انجام‌شده + وتو از معدل یا رد کامل ارزیابی',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  activist: {
    label: 'کنشگر',
    desc: 'سطح الف ← ارزیابی سطوح پایین‌تر و وتو عمومی · سطح ب ← ارزیابی سطوح پایین‌تر · سطح ج و د ← فقط ستاره و نظر عمومی',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
};

const MATRIX_ROLE_COLUMNS: Array<{ key: RoleMatrixKey; label: string }> = [
  { key: 'developer', label: 'توسعه‌دهنده' },
  { key: 'general_manager', label: 'مدیر کل' },
  { key: 'official_expert', label: 'کارشناس رسمی' },
  { key: 'activist_A', label: 'کنشگر سطح الف' },
  { key: 'activist_B', label: 'کنشگر سطح ب' },
  { key: 'activist_CD', label: 'کنشگر سطح ج/د' },
];

const PERMISSION_ROWS: Array<{ key: keyof RolePermissionSet; label: string }> = [
  { key: 'canAccessAdminPanel', label: 'ورود به داشبورد مدیریت' },
  { key: 'canEditCoreSettings', label: 'ویرایش تنظیمات اساسی، متون و فرمول‌ها' },
  { key: 'canManageRoles', label: 'مدیریت نقش‌ها و دسترسی‌ها (Role Management)' },
  { key: 'canVerifyStage1', label: 'احراز هویت، مالکیت و مهارت‌ها (مرحله ۱)' },
  { key: 'canEvaluateOfficial', label: 'ارزیابی رسمی و سطح‌بندی الف/ب/ج/د' },
  { key: 'canEvaluateCards', label: 'ثبت نقد و ارزیابی تخصصی روی کارت‌ها' },
  { key: 'canAuditEvaluations', label: 'ارزیابیِ ارزیابی‌های انجام‌شده' },
  { key: 'canVetoOrRejectAnyEvaluation', label: 'وتو (حذف از معدل) یا رد کامل هر ارزیابی' },
  { key: 'canVetoPublicComments', label: 'وتوی نظرات و امتیازات عمومی کاربران' },
  { key: 'canTagSpecialistRoles', label: 'تگ کردن نشان نقش تخصصی روی کارت‌ها' },
  { key: 'canPublishAnnouncements', label: 'انتشار پیام‌های عمومی سامانه' },
  { key: 'canManageUsers', label: 'مدیریت فهرست کاربران' },
];

export const UserEntityRolesAdminPanel: React.FC<UserEntityRolesAdminPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [items, setItems] = useState<UserEntityAssignmentRecord[]>([]);
  const [matrix, setMatrix] = useState<RoleManagementMatrixConfig | null>(null);
  const [registeredUsers, setRegisteredUsers] = useState<
    Array<{ phone: string; fullName: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [savingMatrix, setSavingMatrix] = useState(false);

  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [entityRole, setEntityRole] = useState<UserEntityRole>('official_expert');
  const [note, setNote] = useState('');
  const [savingRole, setSavingRole] = useState(false);
  const [roleSearch, setRoleSearch] = useState('');
  const [roleTypeFilter, setRoleTypeFilter] = useState<string>('all');
  const [roleSortBy, setRoleSortBy] = useState<'newest' | 'oldest' | 'name_asc' | 'role'>('newest');

  const displayedItems = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    return items
      .filter((it) => {
        if (roleTypeFilter !== 'all' && it.entityRole !== roleTypeFilter) return false;
        if (q && !`${it.fullName} ${it.phone} ${it.note}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        const tA = Date.parse(a.updatedAt || '') || 0;
        const tB = Date.parse(b.updatedAt || '') || 0;
        if (roleSortBy === 'oldest') return tA - tB;
        if (roleSortBy === 'name_asc') return (a.fullName || '').localeCompare(b.fullName || '', 'fa');
        if (roleSortBy === 'role') return (a.entityRole || '').localeCompare(b.entityRole || '');
        return tB - tA;
      });
  }, [items, roleSearch, roleTypeFilter, roleSortBy]);

  const load = async () => {
    setLoading(true);
    try {
      const [list, mat, amin] = await Promise.all([
        fetchUserEntityRoles(),
        fetchRoleManagementMatrix(),
        fetchAmin1405Summary().catch(() => ({ users: [] })),
      ]);
      setItems(list);
      setMatrix(mat);
      setRegisteredUsers(
        (amin.users || [])
          .filter((u) => Boolean(u.phone))
          .map((u) => ({ phone: u.phone, fullName: u.fullName }))
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در دریافت اطلاعات مدیریت نقش‌ها',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleTogglePermission = (roleKey: RoleMatrixKey, permKey: keyof RolePermissionSet) => {
    if (!matrix) return;
    setMatrix({
      ...matrix,
      roles: {
        ...matrix.roles,
        [roleKey]: {
          ...matrix.roles[roleKey],
          [permKey]: !matrix.roles[roleKey][permKey],
        },
      },
    });
  };

  const handleSaveMatrix = async () => {
    if (!matrix) return;
    setSavingMatrix(true);
    try {
      const saved = await saveRoleManagementMatrix(matrix, reviewerName || 'توسعه‌دهنده');
      setMatrix(saved);
      onNotify('success', 'ماتریس مجوزهای نقش‌ها (Role Management) در دیتابیس ذخیره شد');
    } catch (err) {
      onNotify('error', 'خطا در ذخیره ماتریس مجوزها', err instanceof Error ? err.message : '');
    } finally {
      setSavingMatrix(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setSavingRole(true);
    try {
      await upsertUserEntityRole({
        phone: phone.trim(),
        fullName: fullName.trim(),
        entityRole,
        note: note.trim(),
        updatedBy: reviewerName || 'توسعه‌دهنده',
      });
      onNotify('success', 'نقش کاربری با موفقیت ثبت و به‌روزرسانی شد');
      setPhone('');
      setFullName('');
      setNote('');
      await load();
    } catch (err) {
      onNotify('error', 'خطا در ثبت نقش کاربری', err instanceof Error ? err.message : '');
    } finally {
      setSavingRole(false);
    }
  };

  const handleDelete = async (targetPhone: string) => {
    try {
      await deleteUserEntityRole(targetPhone);
      onNotify('info', 'نقش کاربر به کنشگر عادی بازگردانده شد');
      await load();
    } catch (err) {
      onNotify('error', 'حذف مجاز نیست', err instanceof Error ? err.message : '');
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Section 1: Role Permission Matrix (Role Management) */}
      {matrix && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                ماتریس مدیریت نقش‌ها و مجوزها (Role Management)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                توسعه‌دهنده و مدیر کل به‌صورت پیش‌فرض تمام دسترسی‌های کارشناس رسمی و ارزیاب را دارند؛ تمامی مجوزها از اینجا قابل تنظیم هستند.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveMatrix}
              disabled={savingMatrix}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingMatrix ? 'در حال ذخیره...' : 'ذخیره ماتریس دسترسی‌ها'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="p-2.5">مجوز / دسترسی سیستم</th>
                  {MATRIX_ROLE_COLUMNS.map((col) => (
                    <th key={col.key} className="p-2.5 text-center whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_ROWS.map((perm) => (
                  <tr
                    key={perm.key}
                    className="border-b border-slate-100 hover:bg-slate-50/70"
                  >
                    <td className="p-2.5 font-semibold text-slate-800">{perm.label}</td>
                    {MATRIX_ROLE_COLUMNS.map((col) => {
                      const lockedDev =
                        col.key === 'developer' &&
                        (perm.key === 'canManageRoles' ||
                          perm.key === 'canEditCoreSettings' ||
                          perm.key === 'canAccessAdminPanel');
                      return (
                        <td key={col.key} className="p-2.5 text-center">
                          <input
                            type="checkbox"
                            disabled={lockedDev}
                            checked={Boolean(matrix.roles[col.key]?.[perm.key])}
                            onChange={() => handleTogglePermission(col.key, perm.key)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer disabled:opacity-60"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Section 2: Assign Role to Any User */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
      >
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-indigo-600" />
          تخصیص نقش به کاربران (توسعه‌دهنده · مدیر کل · کارشناس رسمی · کنشگر)
        </h3>

        {registeredUsers.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const u = registeredUsers.find((x) => x.phone === e.target.value);
              if (u) {
                setPhone(u.phone);
                setFullName(u.fullName);
              }
            }}
            className="w-full rounded-xl border border-indigo-200 bg-indigo-50/40 px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="">— انتخاب سریع از کاربران ثبت‌شده در دیتابیس —</option>
            {registeredUsers.map((u) => (
              <option key={u.phone} value={u.phone}>
                {u.fullName} ({u.phone})
              </option>
            ))}
          </select>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <input
            type="tel"
            dir="ltr"
            required
            placeholder="شماره موبایل (09XXXXXXXXX)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-end"
          />
          <input
            type="text"
            placeholder="نام و نام خانوادگی"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2"
          />
          <select
            value={entityRole}
            onChange={(e) => setEntityRole(e.target.value as UserEntityRole)}
            className="rounded-xl border border-slate-300 px-3 py-2 font-bold"
          >
            <option value="official_expert">کارشناس رسمی ارزیابی</option>
            <option value="general_manager">مدیر کل</option>
            <option value="developer">توسعه‌دهنده</option>
            <option value="activist">کنشگر (عادی)</option>
          </select>
          <input
            type="text"
            placeholder="توضیح / حوزه تخصص (اختیاری)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingRole}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {savingRole ? 'در حال ثبت...' : 'ذخیره نقش کاربر'}
          </button>
        </div>
      </form>

      {/* Section 3: Active Assigned Users Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-indigo-600" />
            کاربران دارای نقش مدیریتی و کارشناسی ثبت‌شده ({displayedItems.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              value={roleSearch}
              onChange={(e) => setRoleSearch(e.target.value)}
              placeholder="جستجو نام یا موبایل..."
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <select
              value={roleTypeFilter}
              onChange={(e) => setRoleTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="all">همه نقش‌ها</option>
              <option value="developer">توسعه‌دهنده</option>
              <option value="general_manager">مدیر کل</option>
              <option value="official_expert">کارشناس رسمی</option>
              <option value="activist">کنشگر</option>
            </select>
            <select
              value={roleSortBy}
              onChange={(e) => setRoleSortBy(e.target.value as 'newest' | 'oldest' | 'name_asc' | 'role')}
              className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="newest">مرتب‌سازی: جدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
              <option value="name_asc">نام (الف تا ی)</option>
              <option value="role">نوع نقش</option>
            </select>
          </div>
        </div>
        {loading ? (
          <div className="text-xs text-slate-500 py-4 text-center">در حال بارگذاری...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-2.5">نام و نام خانوادگی</th>
                  <th className="p-2.5">شماره موبایل</th>
                  <th className="p-2.5">نقش کاربری</th>
                  <th className="p-2.5">توضیحات</th>
                  <th className="p-2.5">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {displayedItems.map((it) => {
                  const meta = ROLE_META[it.entityRole] || ROLE_META.activist;
                  return (
                    <tr key={it.phone} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="p-2.5 font-bold text-slate-900">{it.fullName || '—'}</td>
                      <td className="p-2.5 font-mono text-slate-700" dir="ltr">
                        {it.phone}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="p-2.5 text-slate-600">{it.note || '—'}</td>
                      <td className="p-2.5">
                        {it.phone !== '09112713098' && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(it.phone)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3 w-3" />
                            حذف نقش
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
