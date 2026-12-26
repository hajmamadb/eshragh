import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  ClipboardList,
  Coins,
  Info,
  Layers,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { toPersianDigits } from '../../lib/normalization';
import { getAccountScopeKey } from '../../lib/storage';
import {
  fetchHubServiceRequests,
  fetchHubServices,
  submitHubServiceRequest,
} from '../../services/hub-services.service';
import {
  getHubServiceCategoryLabel,
  HUB_SERVICE_CATEGORIES,
  HubServiceCategoryKey,
  HubServiceItem,
  HubServiceRequest,
} from '../../types/hub-services';
import type { UserProfile } from '../../types/user';

interface ServicesHubPageProps {
  user: UserProfile;
  onNotify?: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

type ServicesTab = 'catalog' | 'my-requests';
type CategoryFilter = 'all' | HubServiceCategoryKey;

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

function getRequestStatusMeta(status: HubServiceRequest['status']) {
  if (status === 'approved') {
    return {
      label: 'تأییدشده',
      cls: 'bg-ui-green-soft text-status-green border-status-green/30',
    };
  }
  if (status === 'rejected') {
    return {
      label: 'ردشده',
      cls: 'bg-ui-red-soft text-status-red border-status-red/30',
    };
  }
  return {
    label: 'در انتظار بررسی',
    cls: 'bg-ui-yellow-soft text-[#A16207] border-status-yellow/40',
  };
}

export const ServicesHubPage: React.FC<ServicesHubPageProps> = ({ user, onNotify }) => {
  const [activeTab, setActiveTab] = useState<ServicesTab>('catalog');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [services, setServices] = useState<HubServiceItem[]>([]);
  const [requests, setRequests] = useState<HubServiceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedService, setSelectedService] = useState<HubServiceItem | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'request'>('details');
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [preferredSchedule, setPreferredSchedule] = useState('');
  const [requestNotes, setRequestNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const userId = useMemo(() => user.id || `usr_${getAccountScopeKey(user)}`, [user]);

  const loadData = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [srvList, reqList] = await Promise.all([
          fetchHubServices(false),
          fetchHubServiceRequests(userId),
        ]);
        setServices(srvList);
        setRequests(reqList);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'دریافت فهرست خدمات اشراق با خطا مواجه شد.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        getHubServiceCategoryLabel(item.category).toLowerCase().includes(q)
      );
    });
  }, [services, categoryFilter, searchQuery]);

  const spaceItems = useMemo(
    () => filteredServices.filter((s) => s.kind === 'space'),
    [filteredServices]
  );
  const serviceItems = useMemo(
    () => filteredServices.filter((s) => s.kind === 'service'),
    [filteredServices]
  );

  const openModal = (item: HubServiceItem, mode: 'details' | 'request') => {
    setSelectedService(item);
    setModalMode(mode);
    setSelectedOptions([]);
    setPreferredSchedule('');
    setRequestNotes('');
  };

  const toggleOption = (opt: string) => {
    setSelectedOptions((prev) =>
      prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
    );
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    setSubmitting(true);
    try {
      const created = await submitHubServiceRequest({
        serviceId: selectedService.id,
        userId,
        userFullName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'کاربر اشراق',
        userPhone: user.phone || '',
        selectedOptions,
        preferredSchedule,
        notes: requestNotes,
      });
      setRequests((prev) => [created, ...prev]);
      setSelectedService(null);
      onNotify?.(
        'success',
        selectedService.kind === 'space' ? 'درخواست رزرو ثبت شد' : 'درخواست خدمت ثبت شد',
        `درخواست شما برای «${selectedService.title}» ثبت شد و در صف بررسی قرار گرفت.`
      );
    } catch (err) {
      onNotify?.(
        'error',
        'خطا در ثبت درخواست',
        err instanceof Error ? err.message : 'لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderServiceCard = (item: HubServiceItem) => {
    const isSpace = item.kind === 'space';
    const isFull = item.status === 'full';
    const costText = `${item.costPrefix || ''}${toPersianDigits(item.costPoints)} بها`;

    return (
      <article
        key={item.id}
        className="rounded-[18px] border border-ui-border bg-brand-surface p-4 shadow-sm flex flex-col justify-between gap-3"
      >
        <div className="space-y-2.5">
          {/* Top badges row */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary/8 px-2.5 py-0.5 text-[10px] font-bold text-brand-primary">
              {isSpace ? <Building2 className="h-3 w-3" /> : <Layers className="h-3 w-3" />}
              {getHubServiceCategoryLabel(item.category)}
            </span>
            <div className="flex items-center gap-1.5">
              {item.capacityLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-ui-bg px-2 py-0.5 text-[10px] font-bold text-ui-muted">
                  <Users className="h-3 w-3" />
                  ظرفیت: {item.capacityLabel}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-secondary/15 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-primary">
                <Coins className="h-3 w-3 text-brand-secondary" />
                {costText}
              </span>
            </div>
          </div>

          {/* Title & status */}
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold text-brand-primary">{item.title}</h3>
            {isFull && (
              <span className="inline-flex items-center rounded-full border border-status-yellow/40 bg-ui-yellow-soft px-2 py-0.5 text-[10px] font-bold text-[#A16207]">
                تکمیل ظرفیت
              </span>
            )}
          </div>

          {/* Description */}
          <p className="text-xs leading-6 text-ui-muted line-clamp-3">{item.description}</p>

          {/* Tags */}
          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {item.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-lg bg-ui-bg px-2 py-0.5 text-[10px] font-semibold text-brand-primary/80"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Equipment / delivery meta */}
          {item.equipmentOptions.length > 0 && (
            <div className="rounded-[10px] bg-ui-bg/60 px-2.5 py-2 space-y-1">
              <p className="text-[10px] font-bold text-ui-muted">
                {isSpace ? 'تجهیزات قابل انتخاب:' : 'گزینه‌های تکمیلی:'}
              </p>
              <div className="flex flex-wrap gap-1">
                {item.equipmentOptions.slice(0, 2).map((eq) => (
                  <span
                    key={eq}
                    className="rounded-md bg-brand-surface border border-ui-border px-2 py-0.5 text-[10px] text-brand-primary"
                  >
                    {eq}
                  </span>
                ))}
                {item.equipmentOptions.length > 2 && (
                  <span className="rounded-md bg-brand-surface border border-ui-border px-2 py-0.5 text-[10px] font-bold text-ui-muted">
                    +{toPersianDigits(item.equipmentOptions.length - 2)} مورد دیگر
                  </span>
                )}
              </div>
            </div>
          )}

          {(item.deliveryEstimate || item.addonNote) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ui-muted pt-0.5">
              {item.deliveryEstimate && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-brand-secondary" />
                  <span>مدت بررسی و تحویل: {item.deliveryEstimate}</span>
                </span>
              )}
              {item.addonNote && (
                <span className="text-[10px] font-bold text-brand-primary">{item.addonNote}</span>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-ui-border/70">
          <button
            type="button"
            onClick={() => openModal(item, 'details')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[11px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-bg transition-colors"
          >
            <Info className="h-3.5 w-3.5" />
            <span>مشاهده جزئیات</span>
          </button>
          <button
            type="button"
            disabled={isFull}
            onClick={() => openModal(item, 'request')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[11px] bg-brand-primary px-3 text-xs font-bold text-brand-surface hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
          >
            {isSpace ? <CalendarClock className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
            <span>{isFull ? 'تکمیل ظرفیت' : isSpace ? 'رزرو سانس' : 'درخواست خدمت'}</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <div
      className="space-y-4 pb-6"
      data-eshragh-module="ServicesHubPage"
      data-eshragh-section={activeTab}
    >
      {/* Hero Banner */}
      <section className="rounded-[20px] bg-brand-gradient p-4 text-brand-surface shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-surface/15 px-2.5 py-0.5 text-[10px] font-bold">
              <Sparkles className="h-3 w-3 text-brand-gold-light" />
              مرکز خدمات، فضاها و تسهیلات اشراق
            </span>
            <h2 className="text-base font-extrabold">خدمات و امکانات اشراق هاب</h2>
            <p className="text-[11px] leading-5 text-brand-surface/85">
              رزرو فضاهای کاری و استودیو، دریافت سرویس‌های فنی (هاست، اکانت هوش مصنوعی) و تسهیلات تخصصی برای کنشگران اشراق.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData(true)}
            disabled={refreshing}
            aria-label="به‌روزرسانی فهرست خدمات"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand-surface/15 hover:bg-brand-surface/25 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Tab switcher */}
        <div
          role="tablist"
          aria-label="بخش‌های صفحه خدمات"
          className="grid grid-cols-2 gap-2 rounded-[13px] bg-brand-surface/12 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'catalog'}
            onClick={() => setActiveTab('catalog')}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] text-xs font-bold transition-colors ${
              activeTab === 'catalog'
                ? 'bg-brand-surface text-brand-primary shadow-sm'
                : 'text-brand-surface/90 hover:bg-brand-surface/10'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>فهرست خدمات ({toPersianDigits(services.length)})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'my-requests'}
            onClick={() => setActiveTab('my-requests')}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] text-xs font-bold transition-colors ${
              activeTab === 'my-requests'
                ? 'bg-brand-surface text-brand-primary shadow-sm'
                : 'text-brand-surface/90 hover:bg-brand-surface/10'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>درخواست‌های من ({toPersianDigits(requests.length)})</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-[14px] border border-status-red/30 bg-ui-red-soft p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-status-red">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="rounded-[9px] bg-brand-surface px-3 py-1.5 text-[11px] font-bold text-status-red border border-status-red/30"
          >
            تلاش مجدد
          </button>
        </div>
      )}

      {loading ? (
        <AdminTableSkeleton rows={4} />
      ) : activeTab === 'catalog' ? (
        <div className="space-y-4">
          {/* Search + Category Pills */}
          <div className="rounded-[16px] border border-ui-border bg-brand-surface p-3 space-y-2.5 shadow-sm">
            <div className="relative">
              <Search className="h-4 w-4 text-ui-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی خدمت، فضا، هاست، استودیو، وام..."
                aria-label="جستجوی خدمت"
                className="w-full h-10 rounded-[11px] border border-ui-border bg-ui-bg/50 pr-9 pl-3 text-xs text-brand-primary focus:outline-none focus:border-brand-primary"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`shrink-0 h-8 rounded-full px-3 text-[11px] font-bold transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-brand-primary text-brand-surface'
                    : 'bg-ui-bg text-brand-primary hover:bg-ui-border/60'
                }`}
              >
                همه خدمات
              </button>
              {HUB_SERVICE_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setCategoryFilter(cat.key)}
                  className={`shrink-0 h-8 rounded-full px-3 text-[11px] font-bold transition-colors ${
                    categoryFilter === cat.key
                      ? 'bg-brand-primary text-brand-surface'
                      : 'bg-ui-bg text-brand-primary hover:bg-ui-border/60'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredServices.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border bg-brand-surface p-6 text-center space-y-2">
              <Layers className="h-8 w-8 text-ui-muted mx-auto" />
              <p className="text-xs font-bold text-brand-primary">خدمتی با این فیلتر یافت نشد</p>
              <p className="text-[11px] text-ui-muted">
                عبارت جستجو را تغییر دهید یا روی «همه خدمات» کلیک کنید.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {spaceItems.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <div>
                      <h3 className="text-sm font-extrabold text-brand-primary">
                        فضاهای کاری و سالن‌های همایش
                      </h3>
                      <p className="text-[11px] text-ui-muted">
                        مجهز به امکانات پیشرفته صوتی، تصویری و فضای کار گروهی
                      </p>
                    </div>
                    <span className="rounded-full bg-ui-bg px-2.5 py-0.5 text-[11px] font-bold text-brand-primary">
                      {toPersianDigits(spaceItems.length)} فضا
                    </span>
                  </div>
                  <div className="space-y-3">{spaceItems.map(renderServiceCard)}</div>
                </section>
              )}

              {serviceItems.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <div>
                      <h3 className="text-sm font-extrabold text-brand-primary">
                        خدمات تخصصی و تسهیلات اشراق
                      </h3>
                      <p className="text-[11px] text-ui-muted">
                        از سرویس‌های میزبانی و هوش مصنوعی تا تسهیلات و حمایت‌های رسانه‌ای
                      </p>
                    </div>
                    <span className="rounded-full bg-ui-bg px-2.5 py-0.5 text-[11px] font-bold text-brand-primary">
                      {toPersianDigits(serviceItems.length)} خدمت
                    </span>
                  </div>
                  <div className="space-y-3">{serviceItems.map(renderServiceCard)}</div>
                </section>
              )}
            </div>
          )}
        </div>
      ) : (
        /* My Requests Tab */
        <div className="space-y-3">
          {requests.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-ui-border bg-brand-surface p-6 text-center space-y-2">
              <ClipboardList className="h-8 w-8 text-ui-muted mx-auto" />
              <p className="text-xs font-bold text-brand-primary">هنوز درخواستی ثبت نکرده‌اید</p>
              <p className="text-[11px] text-ui-muted">
                از تب «فهرست خدمات» می‌توانید فضا رزرو کنید یا درخواست خدمات تخصصی ثبت نمایید.
              </p>
            </div>
          ) : (
            requests.map((req) => {
              const st = getRequestStatusMeta(req.status);
              return (
                <article
                  key={req.id}
                  className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-2 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold text-brand-primary">{req.serviceTitle}</h3>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${st.cls}`}
                    >
                      {st.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-ui-muted">
                    <span>تاریخ ثبت: {formatDateFa(req.createdAt)}</span>
                    {req.preferredSchedule && <span>زمان پیشنهادی: {req.preferredSchedule}</span>}
                  </div>
                  {req.selectedOptions.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {req.selectedOptions.map((opt) => (
                        <span
                          key={opt}
                          className="rounded-md bg-ui-bg px-2 py-0.5 text-[10px] font-semibold text-brand-primary"
                        >
                          {opt}
                        </span>
                      ))}
                    </div>
                  )}
                  {req.notes && (
                    <p className="text-[11px] text-ui-muted bg-ui-bg/50 rounded-[9px] p-2">
                      {req.notes}
                    </p>
                  )}
                  {req.adminNote && (
                    <div className="rounded-[9px] border border-brand-secondary/30 bg-brand-secondary/10 p-2 text-[11px] text-brand-primary">
                      <span className="font-bold">پاسخ مدیریت: </span>
                      {req.adminNote}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Detail / Request Modal */}
      {selectedService && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
          aria-label={selectedService.title}
        >
          <div className="w-full max-w-[440px] max-h-[88vh] overflow-y-auto rounded-[20px] bg-brand-surface p-4 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-ui-border pb-3">
              <div>
                <span className="text-[10px] font-bold text-brand-secondary">
                  {getHubServiceCategoryLabel(selectedService.category)}
                </span>
                <h3 className="text-sm font-extrabold text-brand-primary">
                  {selectedService.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                aria-label="بستن پنجره"
                className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ui-bg text-brand-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-6 text-ui-muted">{selectedService.description}</p>

            <div className="grid grid-cols-2 gap-2 rounded-[12px] bg-ui-bg/60 p-3 text-xs">
              <div>
                <span className="text-[10px] text-ui-muted block">بها (امتیاز مورد نیاز)</span>
                <span className="font-extrabold text-brand-primary">
                  {selectedService.costPrefix || ''}
                  {toPersianDigits(selectedService.costPoints)} بها
                </span>
              </div>
              <div>
                <span className="text-[10px] text-ui-muted block">
                  {selectedService.kind === 'space' ? 'ظرفیت فضا' : 'مدت بررسی و تحویل'}
                </span>
                <span className="font-bold text-brand-primary">
                  {selectedService.kind === 'space'
                    ? selectedService.capacityLabel || '—'
                    : selectedService.deliveryEstimate || '—'}
                </span>
              </div>
            </div>

            {modalMode === 'details' ? (
              <div className="space-y-3">
                {selectedService.equipmentOptions.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-brand-primary">
                      {selectedService.kind === 'space'
                        ? 'تجهیزات قابل انتخاب'
                        : 'گزینه‌ها و افزونه‌های تکمیلی'}
                    </p>
                    <ul className="space-y-1">
                      {selectedService.equipmentOptions.map((eq) => (
                        <li
                          key={eq}
                          className="flex items-center gap-1.5 text-xs text-ui-muted"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-status-green shrink-0" />
                          <span>{eq}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedService(null)}
                    className="flex-1 h-10 rounded-[11px] border border-ui-border text-xs font-bold text-brand-primary"
                  >
                    بستن
                  </button>
                  <button
                    type="button"
                    disabled={selectedService.status === 'full'}
                    onClick={() => setModalMode('request')}
                    className="flex-1 h-10 rounded-[11px] bg-brand-primary text-xs font-bold text-brand-surface disabled:opacity-45"
                  >
                    {selectedService.status === 'full'
                      ? 'تکمیل ظرفیت'
                      : selectedService.kind === 'space'
                      ? 'ادامه برای رزرو سانس'
                      : 'ثبت درخواست خدمت'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="space-y-3">
                {selectedService.equipmentOptions.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-brand-primary">
                      انتخاب تجهیزات / گزینه‌های تکمیلی (اختیاری)
                    </p>
                    <div className="space-y-1.5">
                      {selectedService.equipmentOptions.map((opt) => (
                        <label
                          key={opt}
                          className="flex items-center gap-2 rounded-[10px] border border-ui-border px-3 py-2 text-xs text-brand-primary cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedOptions.includes(opt)}
                            onChange={() => toggleOption(opt)}
                            className="h-4 w-4 accent-brand-primary"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {selectedService.kind === 'space' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-brand-primary">
                      تاریخ و بازه زمانی پیشنهادی
                    </span>
                    <input
                      type="text"
                      required
                      value={preferredSchedule}
                      onChange={(e) => setPreferredSchedule(e.target.value)}
                      placeholder="مثلاً سه‌شنبه ۱۰ تا ۱۲ صبح"
                      className="w-full h-10 rounded-[10px] border border-ui-border px-3 text-xs text-brand-primary"
                    />
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-brand-primary">
                    توضیحات درخواست (اختیاری)
                  </span>
                  <textarea
                    rows={3}
                    value={requestNotes}
                    onChange={(e) => setRequestNotes(e.target.value)}
                    placeholder="توضیحات تکمیلی، هدف استفاده یا نام پروژه..."
                    className="w-full rounded-[10px] border border-ui-border p-2.5 text-xs text-brand-primary"
                  />
                </label>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalMode('details')}
                    className="flex-1 h-10 rounded-[11px] border border-ui-border text-xs font-bold text-brand-primary"
                  >
                    بازگشت
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 h-10 rounded-[11px] bg-brand-primary text-xs font-bold text-brand-surface disabled:opacity-60"
                  >
                    {submitting ? 'در حال ثبت...' : 'تأیید و ارسال درخواست'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
