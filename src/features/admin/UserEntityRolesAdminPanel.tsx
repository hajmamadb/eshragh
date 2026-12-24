import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import {
  deleteUserEntityRole,
  fetchUserEntityRoles,
  upsertUserEntityRole,
} from '../../services/evaluation-policy.service';
import type {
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
    desc: 'دسترسی کامل به کل سامانه، تنظیمات اساسی، ارزیابی، ارزیابیِ ارزیابی‌ها و وتو/رد کامل',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
  },
  general_manager: {
    label: 'مدیر کل',
    desc: 'مدیریت کامل سامانه، ارزیابی، ارزیابیِ ارزیابی‌ها و وتو/رد کامل هر ارزیابی',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
  official_expert: {
    label: 'کارشناس رسمی',
    desc: 'ارزیابی تخصصی همه کارت‌ها + ارزیابیِ ارزیابی‌های انجام‌شده + وتو (حذف از معدل) یا رد کامل ارزیابی',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  activist: {
    label: 'کنشگر',
    desc: 'سطح الف ← ارزیابی سطوح پایین‌تر و وتو عمومی · سطح ب ← ارزیابی سطوح پایین‌تر · سطح ج و د ← فقط ستاره (۱ تا ۵) و نظر عمومی',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
};

export const UserEntityRolesAdminPanel: React.FC<UserEntityRolesAdminPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [items, setItems] = useState<UserEntityAssignmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [entityRole, setEntityRole] = useState<UserEntityRole>('official_expert');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchUserEntityRoles();
      setItems(list);
    } catch (err) {
      onNotify(
        'error',
        'خطا در دریافت موجودیت‌های کاربری',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setSaving(true);
    try {
      await upsertUserEntityRole({
        phone: phone.trim(),
        fullName: fullName.trim(),
        entityRole,
        note: note.trim(),
        updatedBy: reviewerName || 'توسعه‌دهنده',
      });
      onNotify('success', 'موجودیت کاربری ثبت و به‌روزرسانی شد');
      setPhone('');
      setFullName('');
      setNote('');
      await load();
    } catch (err) {
      onNotify('error', 'خطا در ثبت موجودیت کاربری', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (targetPhone: string) => {
    try {
      await deleteUserEntityRole(targetPhone);
      onNotify('info', 'نقش به کنشگر عادی بازگردانده شد');
      await load();
    } catch (err) {
      onNotify('error', 'حذف مجاز نیست', err instanceof Error ? err.message : '');
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* Hierarchy Guide Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {(['developer', 'general_manager', 'official_expert', 'activist'] as UserEntityRole[]).map(
          (roleKey) => {
            const meta = ROLE_META[roleKey];
            return (
              <div
                key={roleKey}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1.5"
              >
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                <p className="text-[11px] leading-5 text-slate-600">{meta.desc}</p>
              </div>
            );
          }
        )}
      </div>

      {/* Assign Role Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
      >
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-indigo-600" />
          تخصیص یا تغییر موجودیت کاربری (توسعه‌دهنده · مدیر کل · کارشناس رسمی)
        </h3>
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
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {saving ? 'در حال ثبت...' : 'ذخیره نقش کاربری'}
          </button>
        </div>
      </form>

      {/* Active Assigned Roles List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Users className="h-4 w-4 text-indigo-600" />
          فهرست موجودیت‌های کاربری ثبت‌شده در دیتابیس
        </h3>
        {loading ? (
          <div className="text-xs text-slate-500 py-4 text-center">در حال بارگذاری...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-2.5">نام و نام خانوادگی</th>
                  <th className="p-2.5">شماره موبایل</th>
                  <th className="p-2.5">موجودیت کاربری</th>
                  <th className="p-2.5">توضیحات</th>
                  <th className="p-2.5">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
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
