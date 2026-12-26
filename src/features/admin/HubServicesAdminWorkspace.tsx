import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Coins,
  Edit3,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { toPersianDigits } from '../../lib/normalization';
import {
  deleteHubService,
  fetchHubServiceRequests,
  fetchHubServices,
  saveHubService,
  updateHubServiceRequestStatus,
} from '../../services/hub-services.service';
import {
  getHubServiceCategoryLabel,
  HUB_SERVICE_CATEGORIES,
  HubServiceCategoryKey,
  HubServiceItem,
  HubServiceKind,
  HubServiceRequest,
  HubServiceRequestStatus,
  HubServiceStatus,
} from '../../types/hub-services';

interface HubServicesAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface ServiceFormState {
  id?: string;
  title: string;
  kind: HubServiceKind;
  category: HubServiceCategoryKey;
  description: string;
  costPoints: number;
  costPrefix: string;
  capacityLabel: string;
  tagsText: string;
  equipmentText: string;
  deliveryEstimate: string;
  addonNote: string;
  status: HubServiceStatus;
  sortOrder: number;
}

function createEmptyForm(): ServiceFormState {
  return {
    title: '',
    kind: 'service',
    category: 'other',
    description: '',
    costPoints: 10,
    costPrefix: 'از ',
    capacityLabel: '',
    tagsText: '',
    equipmentText: '',
    deliveryEstimate: 'حدود ۱ روز کاری',
    addonNote: '',
    status: 'active',
    sortOrder: 100,
  };
}

function toFormState(item: HubServiceItem): ServiceFormState {
  return {
    id: item.id,
    title: item.title,
    kind: item.kind,
    category: item.category,
    description: item.description,
    costPoints: item.costPoints,
    costPrefix: item.costPrefix || '',
    capacityLabel: item.capacityLabel || '',
    tagsText: item.tags.join('، '),
    equipmentText: item.equipmentOptions.join('، '),
    deliveryEstimate: item.deliveryEstimate || '',
    addonNote: item.addonNote || '',
    status: item.status,
    sortOrder: item.sortOrder,
  };
}

function splitListText(raw: string): string[] {
  return raw
    .split(/[،,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function getStatusPill(status: HubServiceStatus) {
  if (status === 'active') {
    return { label: 'فعال', cls: 'bg-ui-green-soft text-status-green border-status-green/30' };
  }
  if (status === 'full') {
    return {
      label: 'تکمیل ظرفیت',
      cls: 'bg-ui-yellow-soft text-[#A16207] border-status-yellow/40',
    };
  }
  return { label: 'غیرفعال', cls: 'bg-ui-gray-soft text-status-gray border-ui-border' };
}

function formatDateFa(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export const HubServicesAdminWorkspace: React.FC<HubServicesAdminWorkspaceProps> = ({
  onNotify,
}) => {
  const [innerTab, setInnerTab] = useState<'services' | 'requests'>('services');
  const [services, setServices] = useState<HubServiceItem[]>([]);
  const [requests, setRequests] = useState<HubServiceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | HubServiceCategoryKey>('all');

  const [editingForm, setEditingForm] = useState<ServiceFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [srvList, reqList] = await Promise.all([
        fetchHubServices(true),
        fetchHubServiceRequests(),
      ]);
      setServices(srvList);
      setRequests(reqList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات خدمات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        getHubServiceCategoryLabel(s.category).toLowerCase().includes(q)
      );
    });
  }, [services, categoryFilter, searchQuery]);

  const pendingReqCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests]
  );

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingForm) return;
    if (!editingForm.title.trim() || !editingForm.description.trim()) {
      onNotify('error', 'عنوان و توضیحات خدمت الزامی است');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveHubService({
        id: editingForm.id,
        title: editingForm.title.trim(),
        kind: editingForm.kind,
        category: editingForm.category,
        description: editingForm.description.trim(),
        costPoints: Math.max(0, Math.round(Number(editingForm.costPoints) || 0)),
        costPrefix: editingForm.costPrefix.trim(),
        capacityLabel: editingForm.capacityLabel.trim(),
        tags: splitListText(editingForm.tagsText),
        equipmentOptions: splitListText(editingForm.equipmentText),
        deliveryEstimate: editingForm.deliveryEstimate.trim(),
        addonNote: editingForm.addonNote.trim(),
        status: editingForm.status,
        sortOrder: Number.isFinite(Number(editingForm.sortOrder))
          ? Math.round(Number(editingForm.sortOrder))
          : 100,
      });
      setServices((prev) => {
        const exists = prev.some((x) => x.id === saved.id);
        const next = exists ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev];
        return next.sort((a, b) => a.sortOrder - b.sortOrder);
      });
      setEditingForm(null);
      onNotify(
        'success',
        editingForm.id ? 'خدمت با موفقیت ویرایش شد' : 'خدمت جدید ایجاد شد',
        `«${saved.title}» در فهرست خدمات کاربران به‌روزرسانی شد.`
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در ذخیره خدمت',
        err instanceof Error ? err.message : 'لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteService = async (item: HubServiceItem) => {
    if (!window.confirm(`آیا از حذف خدمت «${item.title}» اطمینان دارید؟`)) return;
    try {
      await deleteHubService(item.id);
      setServices((prev) => prev.filter((x) => x.id !== item.id));
      onNotify('info', `خدمت «${item.title}» حذف شد`);
    } catch (err) {
      onNotify(
        'error',
        'خطا در حذف خدمت',
        err instanceof Error ? err.message : 'لطفاً دوباره تلاش کنید.'
      );
    }
  };

  const handleRequestAction = async (
    req: HubServiceRequest,
    status: HubServiceRequestStatus
  ) => {
    try {
      const updated = await updateHubServiceRequestStatus(
        req.id,
        status,
        adminNotes[req.id] ?? req.adminNote ?? ''
      );
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      onNotify(
        'success',
        status === 'approved' ? 'درخواست تأیید شد' : 'درخواست رد شد',
        `وضعیت درخواست «${req.serviceTitle}» برای ${req.userFullName} ثبت شد.`
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در به‌روزرسانی درخواست',
        err instanceof Error ? err.message : 'لطفاً دوباره تلاش کنید.'
      );
    }
  };

  return (
    <div className="space-y-5" data-eshragh-module="HubServicesAdminWorkspace">
      {/* Header & Actions */}
      <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInnerTab('services')}
            className={`inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3.5 text-xs font-bold transition-colors ${
              innerTab === 'services'
                ? 'bg-brand-primary text-brand-surface'
                : 'bg-ui-bg text-brand-primary hover:bg-ui-border/60'
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>خدمات و فضاها ({toPersianDigits(services.length)})</span>
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('requests')}
            className={`inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3.5 text-xs font-bold transition-colors ${
              innerTab === 'requests'
                ? 'bg-brand-primary text-brand-surface'
                : 'bg-ui-bg text-brand-primary hover:bg-ui-border/60'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            <span>
              درخواست‌های کاربران ({toPersianDigits(requests.length)})
              {pendingReqCount > 0 && ` • ${toPersianDigits(pendingReqCount)} جدید`}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            aria-label="به‌روزرسانی لیست خدمات"
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-bg"
          >
            <RefreshCw className="h-4 w-4" />
            <span>بروزرسانی</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setInnerTab('services');
              setEditingForm(createEmptyForm());
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>ایجاد خدمت جدید</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-[14px] border border-status-red/30 bg-ui-red-soft p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-status-red">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-[9px] bg-brand-surface px-3 py-1.5 text-xs font-bold text-status-red border border-status-red/30"
          >
            تلاش مجدد
          </button>
        </div>
      )}

      {/* Create / Edit Form */}
      {editingForm && (
        <form
          onSubmit={handleSaveService}
          className="rounded-[16px] border-2 border-brand-primary/30 bg-brand-surface p-4 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-ui-border pb-2.5">
            <h3 className="text-sm font-extrabold text-brand-primary">
              {editingForm.id ? 'ویرایش خدمت / فضا' : 'ایجاد خدمت یا فضای جدید'}
            </h3>
            <button
              type="button"
              onClick={() => setEditingForm(null)}
              aria-label="بستن فرم"
              className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-ui-bg text-brand-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">عنوان خدمت *</span>
              <input
                type="text"
                required
                value={editingForm.title}
                onChange={(e) => setEditingForm({ ...editingForm, title: e.target.value })}
                placeholder="مثلاً استودیو اشراق یا هاست دایرکت ادمین"
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">نوع خدمت</span>
              <select
                value={editingForm.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as HubServiceKind;
                  setEditingForm({
                    ...editingForm,
                    kind: nextKind,
                    category: nextKind === 'space' ? 'spaces' : editingForm.category,
                    costPrefix: nextKind === 'space' ? '' : editingForm.costPrefix || 'از ',
                  });
                }}
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs bg-brand-surface"
              >
                <option value="service">خدمت تخصصی و تسهیلات</option>
                <option value="space">فضای کاری و سالن (رزرو سانس)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">دسته‌بندی</span>
              <select
                value={editingForm.category}
                onChange={(e) =>
                  setEditingForm({
                    ...editingForm,
                    category: e.target.value as HubServiceCategoryKey,
                  })
                }
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs bg-brand-surface"
              >
                {HUB_SERVICE_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">بها (امتیاز)</span>
              <input
                type="number"
                min={0}
                value={editingForm.costPoints}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, costPoints: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">پیشوند بها (اختیاری)</span>
              <input
                type="text"
                value={editingForm.costPrefix}
                onChange={(e) => setEditingForm({ ...editingForm, costPrefix: e.target.value })}
                placeholder="مثلاً «از » برای «از ۱۰ بها»"
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">وضعیت</span>
              <select
                value={editingForm.status}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, status: e.target.value as HubServiceStatus })
                }
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs bg-brand-surface"
              >
                <option value="active">فعال (قابل درخواست)</option>
                <option value="full">تکمیل ظرفیت</option>
                <option value="inactive">غیرفعال (مخفی برای کاربر)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">ظرفیت (برای فضاها)</span>
              <input
                type="text"
                value={editingForm.capacityLabel}
                onChange={(e) => setEditingForm({ ...editingForm, capacityLabel: e.target.value })}
                placeholder="مثلاً ۱۳ نفر"
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">مدت بررسی و تحویل</span>
              <input
                type="text"
                value={editingForm.deliveryEstimate}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, deliveryEstimate: e.target.value })
                }
                placeholder="مثلاً حدود ۱ روز کاری"
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">ترتیب نمایش</span>
              <input
                type="number"
                value={editingForm.sortOrder}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, sortOrder: Number(e.target.value) || 0 })
                }
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-brand-primary">توضیحات کامل *</span>
            <textarea
              rows={3}
              required
              value={editingForm.description}
              onChange={(e) => setEditingForm({ ...editingForm, description: e.target.value })}
              placeholder="شرح کامل خدمت، شرایط استفاده و امکانات..."
              className="w-full rounded-[10px] border border-ui-border p-2.5 text-xs"
            />
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">
                برچسب‌ها (با ویرگول جدا کنید)
              </span>
              <input
                type="text"
                value={editingForm.tagsText}
                onChange={(e) => setEditingForm({ ...editingForm, tagsText: e.target.value })}
                placeholder="مثلاً ضبط تصویری، ضبط صوتی"
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-primary">
                تجهیزات / گزینه‌های تکمیلی (با ویرگول جدا کنید)
              </span>
              <input
                type="text"
                value={editingForm.equipmentText}
                onChange={(e) => setEditingForm({ ...editingForm, equipmentText: e.target.value })}
                placeholder="مثلاً پذیرایی (چای)، میکروفون"
                className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-ui-border">
            <button
              type="button"
              onClick={() => setEditingForm(null)}
              className="h-10 rounded-[10px] border border-ui-border px-4 text-xs font-bold text-brand-primary"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{saving ? 'در حال ذخیره...' : 'ذخیره خدمت'}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <AdminTableSkeleton rows={5} />
      ) : innerTab === 'services' ? (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-ui-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در خدمات و فضاها..."
                className="w-full h-10 rounded-[10px] border border-ui-border bg-brand-surface pr-9 pl-3 text-xs"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | HubServiceCategoryKey)}
              className="h-10 rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary"
            >
              <option value="all">همه دسته‌بندی‌ها</option>
              {HUB_SERVICE_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {filteredServices.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border bg-brand-surface p-8 text-center text-xs text-ui-muted">
              خدمتی برای نمایش وجود ندارد.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filteredServices.map((item) => {
                const st = getStatusPill(item.status);
                return (
                  <article
                    key={item.id}
                    className="rounded-[16px] border border-ui-border bg-brand-surface p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-ui-bg px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
                            {item.kind === 'space' ? (
                              <Building2 className="h-3 w-3" />
                            ) : (
                              <Layers className="h-3 w-3" />
                            )}
                            {getHubServiceCategoryLabel(item.category)}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}
                          >
                            {st.label}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-secondary/15 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-primary">
                          <Coins className="h-3 w-3 text-brand-secondary" />
                          {item.costPrefix || ''}
                          {toPersianDigits(item.costPoints)} بها
                        </span>
                      </div>

                      <h4 className="text-sm font-extrabold text-brand-primary">{item.title}</h4>
                      <p className="text-xs text-ui-muted line-clamp-2 leading-6">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-ui-border/70">
                      <span className="text-[10px] text-ui-muted">
                        ترتیب: {toPersianDigits(item.sortOrder)}
                        {item.capacityLabel ? ` • ظرفیت: ${item.capacityLabel}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingForm(toFormState(item))}
                          className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-ui-border px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-bg"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteService(item)}
                          className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-status-red/30 bg-ui-red-soft px-2.5 text-xs font-bold text-status-red hover:opacity-90"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* User Requests Tab */
        <div className="space-y-3">
          {requests.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border bg-brand-surface p-8 text-center text-xs text-ui-muted">
              هنوز هیچ درخواست خدمتی از سمت کاربران ثبت نشده است.
            </div>
          ) : (
            requests.map((req) => (
              <article
                key={req.id}
                className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-brand-primary">
                      {req.serviceTitle}
                    </h4>
                    <p className="text-xs text-ui-muted">
                      متقاضی: <strong className="text-brand-primary">{req.userFullName}</strong>
                      {req.userPhone ? ` (${toPersianDigits(req.userPhone)})` : ''} • تاریخ ثبت:{' '}
                      {formatDateFa(req.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      req.status === 'approved'
                        ? 'bg-ui-green-soft text-status-green border-status-green/30'
                        : req.status === 'rejected'
                        ? 'bg-ui-red-soft text-status-red border-status-red/30'
                        : 'bg-ui-yellow-soft text-[#A16207] border-status-yellow/40'
                    }`}
                  >
                    {req.status === 'approved'
                      ? 'تأییدشده'
                      : req.status === 'rejected'
                      ? 'ردشده'
                      : 'در انتظار بررسی'}
                  </span>
                </div>

                {(req.preferredSchedule || req.selectedOptions.length > 0 || req.notes) && (
                  <div className="rounded-[10px] bg-ui-bg/60 p-3 space-y-1.5 text-xs">
                    {req.preferredSchedule && (
                      <p>
                        <span className="font-bold text-brand-primary">زمان پیشنهادی: </span>
                        {req.preferredSchedule}
                      </p>
                    )}
                    {req.selectedOptions.length > 0 && (
                      <p>
                        <span className="font-bold text-brand-primary">گزینه‌های انتخاب‌شده: </span>
                        {req.selectedOptions.join('، ')}
                      </p>
                    )}
                    {req.notes && (
                      <p>
                        <span className="font-bold text-brand-primary">توضیحات کاربر: </span>
                        {req.notes}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={adminNotes[req.id] ?? req.adminNote ?? ''}
                    onChange={(e) =>
                      setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    placeholder="یادداشت یا پاسخ مدیریت برای کاربر (اختیاری)..."
                    className="flex-1 min-w-[200px] h-9 rounded-[9px] border border-ui-border px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRequestAction(req, 'approved')}
                    className="inline-flex h-9 items-center gap-1 rounded-[9px] bg-status-green px-3 text-xs font-bold text-white hover:opacity-95"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>تأیید</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRequestAction(req, 'rejected')}
                    className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-status-red/30 bg-ui-red-soft px-3 text-xs font-bold text-status-red hover:opacity-95"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>رد</span>
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
};
