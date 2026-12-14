import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpenText, Loader2, Save, Search, Table2 } from 'lucide-react';
import { normalizePersianText, toPersianDigits } from '../../lib/normalization';
import { getRoleDescription } from '../../data/role-descriptions';
import { getRoleSkillLevelData } from '../../data/role-skill-levels';
import { getRoleSkillCategoryDescriptions } from '../../data/role-skill-category-descriptions';
import {
  updateRoleSkillEntry,
  useRoleSkillsCatalog,
} from '../../services/role-skills.service';
import { RoleSkillEntry } from '../../types/role';

interface RoleSkillsIdentitySubmenuProps {
  selectedEntryId: string | null;
  onSelect: (entryId: string) => void;
}

function getEntryLabel(entry: RoleSkillEntry): string {
  return (
    entry.roleSkillTitle.trim() ||
    [entry.role, entry.specialty].filter(Boolean).join(' · ') ||
    `ردیف ${toPersianDigits(entry.rowIndex)}`
  );
}

export const RoleSkillsIdentitySubmenu: React.FC<RoleSkillsIdentitySubmenuProps> = ({
  selectedEntryId,
  onSelect,
}) => {
  const { entries, loading, error } = useRoleSkillsCatalog();
  const [searchQuery, setSearchQuery] = useState('');
  const filteredEntries = useMemo(() => {
    const query = normalizePersianText(searchQuery);
    if (!query) return entries;
    return entries.filter((entry) =>
      normalizePersianText(
        `${getEntryLabel(entry)} ${entry.role} ${entry.domain} ${entry.specialty} ${entry.tendency}`
      ).includes(query)
    );
  }, [entries, searchQuery]);

  return (
    <div className="ms-5 mt-1 border-s border-ui-border-strong ps-2">
      <div className="relative mb-1.5">
        <Search className="pointer-events-none absolute start-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-status-gray" />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="جست‌وجوی شناسنامه‌ها"
          aria-label="جست‌وجوی شناسنامه‌های نقش‌ـ‌مهارت"
          className="h-8 w-full rounded-[8px] border border-ui-border bg-brand-surface ps-7 pe-2 text-[11px] text-brand-text outline-none focus:border-brand-primary"
        />
      </div>
      <div className="max-h-56 space-y-0.5 overflow-y-auto pe-1">
        {loading && entries.length === 0 ? (
          <div className="flex items-center gap-2 px-2 py-3 text-[11px] text-status-gray">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            در حال بارگذاری...
          </div>
        ) : error && entries.length === 0 ? (
          <p role="alert" className="px-2 py-2 text-[11px] leading-5 text-status-red">
            {error}
          </p>
        ) : filteredEntries.length === 0 ? (
          <p className="px-2 py-2 text-[11px] text-status-gray">
            شناسنامه‌ای با این جست‌وجو پیدا نشد.
          </p>
        ) : (
          filteredEntries.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onSelect(entry.id)}
              aria-current={selectedEntryId === entry.id ? 'page' : undefined}
              className={`flex min-h-8 w-full items-center gap-2 rounded-[7px] px-2 text-start text-[11px] transition-colors ${
                selectedEntryId === entry.id
                  ? 'bg-ui-primary-soft font-bold text-brand-primary'
                  : 'text-brand-text hover:bg-ui-subtle'
              }`}
            >
              <span className="shrink-0 text-[10px] tabular-nums text-status-gray">
                {toPersianDigits(entry.rowIndex)}
              </span>
              <span className="truncate">{getEntryLabel(entry)}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};

interface RoleSkillIdentityPageProps {
  entryId: string;
  onBack: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const RoleSkillIdentityPage: React.FC<RoleSkillIdentityPageProps> = ({
  entryId,
  onBack,
  onNotify,
}) => {
  const { entries, loading, error } = useRoleSkillsCatalog();
  const entry = entries.find((item) => item.id === entryId);
  const roleDescription = entry ? getRoleDescription(entry.role) : undefined;
  const levelData = entry ? getRoleSkillLevelData(entry) : null;
  const categoryDescriptions = entry ? getRoleSkillCategoryDescriptions(entry) : [];
  const [form, setForm] = useState({
    rowIndex: '',
    role: '',
    domain: '',
    specialty: '',
    tendency: '',
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!entry) return;
    setForm({
      rowIndex: String(entry.rowIndex),
      role: entry.role,
      domain: entry.domain,
      specialty: entry.specialty,
      tendency: entry.tendency,
    });
  }, [entry?.id, entry?.updatedAt]);

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!entry) return;

    const rowIndex = Number(form.rowIndex);
    if (!Number.isSafeInteger(rowIndex) || rowIndex < 1) {
      onNotify('error', 'شماره ردیف معتبر نیست', 'شماره ردیف باید یک عدد صحیح مثبت باشد.');
      return;
    }
    if (!form.role.trim()) {
      onNotify('error', 'عنوان نقش الزامی است');
      return;
    }

    setIsSaving(true);
    const result = await updateRoleSkillEntry(entry.id, {
      rowIndex,
      role: form.role,
      domain: form.domain,
      specialty: form.specialty,
      tendency: form.tendency,
    });
    setIsSaving(false);

    if (result.ok) {
      onNotify('success', 'شناسنامه نقش‌ـ‌مهارت ذخیره شد');
    } else {
      onNotify('error', 'ذخیره شناسنامه ناموفق بود', result.error);
    }
  };

  return (
    <section className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-9 items-center gap-2 rounded-[9px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary transition-colors hover:bg-ui-primary-soft"
      >
        <ArrowRight className="h-4 w-4" />
        بازگشت به جدول نقش‌ـ‌مهارت
      </button>

      {entry ? (
        <div className="overflow-hidden rounded-[16px] border border-ui-border bg-brand-surface">
          <header className="border-b border-ui-border bg-ui-primary-soft/50 p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-brand-tertiary">
              <Table2 className="h-4 w-4" />
              شناسنامه نقش‌ـ‌مهارت
              <span className="rounded-full bg-brand-surface px-2 py-1 text-[10px] text-status-gray">
                ردیف {toPersianDigits(entry.rowIndex)}
              </span>
            </div>
            <h2 className="text-xl font-extrabold text-brand-primary">
              {getEntryLabel(entry)}
            </h2>
          </header>
          <div className="p-5 sm:p-6">
            <form onSubmit={handleSave} className="space-y-5">
              <p className="text-xs leading-6 text-status-gray">
                اطلاعات پایهٔ این ردیف را می‌توانید از همین شناسنامه ویرایش کنید.
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-1.5 text-xs font-bold text-brand-text">
                  <span>شماره ردیف</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={form.rowIndex}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, rowIndex: event.target.value }))
                    }
                    className="h-10 w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 text-sm font-normal outline-none transition-colors focus:border-brand-primary"
                  />
                </label>
                <label className="space-y-1.5 text-xs font-bold text-brand-text">
                  <span>نقش</span>
                  <input
                    type="text"
                    required
                    value={form.role}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, role: event.target.value }))
                    }
                    className="h-10 w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 text-sm font-normal outline-none transition-colors focus:border-brand-primary"
                  />
                </label>
                <label className="space-y-1.5 text-xs font-bold text-brand-text">
                  <span>حوزه تخصصی</span>
                  <input
                    type="text"
                    value={form.domain}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, domain: event.target.value }))
                    }
                    className="h-10 w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 text-sm font-normal outline-none transition-colors focus:border-brand-primary"
                  />
                </label>
                <label className="space-y-1.5 text-xs font-bold text-brand-text">
                  <span>تخصص</span>
                  <input
                    type="text"
                    value={form.specialty}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, specialty: event.target.value }))
                    }
                    className="h-10 w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 text-sm font-normal outline-none transition-colors focus:border-brand-primary"
                  />
                </label>
                <label className="space-y-1.5 text-xs font-bold text-brand-text sm:col-span-2">
                  <span>گرایش / مهارت</span>
                  <input
                    type="text"
                    value={form.tendency}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, tendency: event.target.value }))
                    }
                    className="h-10 w-full rounded-[9px] border border-ui-border bg-brand-surface px-3 text-sm font-normal outline-none transition-colors focus:border-brand-primary"
                  />
                </label>
              </div>
              <div className="flex justify-end border-t border-ui-border pt-4">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[9px] bg-brand-primary px-4 text-xs font-bold text-brand-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  {isSaving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
                </button>
              </div>
            </form>
            <section className="mt-6 rounded-[12px] border border-ui-border bg-ui-subtle/50 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-brand-primary">
                <BookOpenText className="h-4 w-4 text-brand-tertiary" />
                رده‌بندی و ساعات برآوردی هر سطح
              </h3>
              {levelData ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="rounded-[9px] border border-ui-border bg-brand-surface p-3 text-xs">
                      <span className="text-status-gray">ردهٔ زمانی مبنای ساعت‌ها</span>
                      <strong className="mt-1 block text-base text-brand-primary">
                        {levelData.timeRank === null
                          ? 'ثبت نشده'
                          : `${toPersianDigits(levelData.timeRank)} از ۱۰`}
                      </strong>
                    </div>
                    <div className="rounded-[9px] border border-ui-border bg-brand-surface p-3 text-xs">
                      <span className="text-status-gray">رده در بازبینی جدید</span>
                      <strong className="mt-1 block text-base text-brand-primary">
                        {levelData.reviewRank === null
                          ? 'ثبت نشده'
                          : toPersianDigits(levelData.reviewRank)}
                      </strong>
                    </div>
                    <div className="rounded-[9px] border border-ui-border bg-brand-surface p-3 text-xs">
                      <span className="text-status-gray">ردهٔ پیشین</span>
                      <strong className="mt-1 block text-base text-brand-primary">
                        {levelData.previousRank === null
                          ? 'ثبت نشده'
                          : toPersianDigits(levelData.previousRank)}
                      </strong>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      { title: 'الف', hours: levelData.hoursAlpha },
                      { title: 'ب', hours: levelData.hoursBeta },
                      { title: 'ج', hours: levelData.hoursGamma },
                    ].map((level) => (
                      <div
                        key={level.title}
                        className="rounded-[9px] border border-ui-border bg-brand-surface p-3 text-center"
                      >
                        <span className="text-xs font-bold text-status-gray">
                          سطح {level.title}
                        </span>
                        <strong className="mt-1 block text-lg text-brand-primary">
                          {level.hours === null
                            ? 'ثبت نشده'
                            : toPersianDigits(level.hours)}
                        </strong>
                        <span className="text-[11px] text-status-gray">ساعت</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs leading-6 text-status-gray">
                    طبق ماتریس شیت «تعریف رده‌های زمانی»، رده‌های زمانی از ۱ تا ۱۰ هستند و زمان هر رده
                    تقریباً ۱٫۹۹ برابر ردهٔ پیش از آن برآورد می‌شود. در هر رده، سطح ب دو برابر ج و
                    سطح الف سه برابر ج زمان دارد.
                  </p>
                  <p className="mt-1 text-[11px] text-status-gray">
                    منبع:{' '}
                    <a
                      href="https://docs.google.com/spreadsheets/d/14n5lmCtOGlQigeDfwwlwbMY5_nesM0LrYXT-jdgyb0M/edit?gid=1118606609#gid=1118606609"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-brand-tertiary hover:underline"
                    >
                      بازبینی جدید مرداد ۱۴۰۵
                    </a>
                    {' · '}
                    <a
                      href="https://docs.google.com/spreadsheets/d/14n5lmCtOGlQigeDfwwlwbMY5_nesM0LrYXT-jdgyb0M/edit?gid=863083739#gid=863083739"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-brand-tertiary hover:underline"
                    >
                      تعریف رده‌های زمانی
                    </a>
                  </p>
                </>
              ) : (
                <p className="text-sm leading-7 text-status-gray">
                  برای این نقش‌ـ‌مهارت، رده‌بندی یا ساعت متناظر در شیت بازبینی مرداد ۱۴۰۵ پیدا نشد.
                </p>
              )}
            </section>
            <section className="mt-6 rounded-[12px] border border-ui-border bg-ui-subtle/50 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-brand-primary">
                <BookOpenText className="h-4 w-4 text-brand-tertiary" />
                تعریف نقش «{entry.role}»
              </h3>
              {roleDescription ? (
                <p className="whitespace-pre-line text-sm leading-8 text-brand-text">
                  {roleDescription}
                </p>
              ) : (
                <p className="text-sm leading-7 text-status-gray">
                  برای این عنوان نقش، تعریفی در فایل مرجع ثبت نشده است.
                </p>
              )}
            </section>
            <section className="mt-6 rounded-[12px] border border-ui-border bg-ui-subtle/50 p-4 sm:p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-brand-primary">
                <BookOpenText className="h-4 w-4 text-brand-tertiary" />
                تعریف حوزه و تخصص مرتبط
              </h3>
              <p className="mb-3 text-xs text-status-gray">
                حوزهٔ تخصصی: <strong className="text-brand-text">{entry.domain || 'ثبت نشده'}</strong>
                {entry.specialty && (
                  <>
                    {' · '}تخصص: <strong className="text-brand-text">{entry.specialty}</strong>
                  </>
                )}
              </p>
              {categoryDescriptions.length > 0 ? (
                <div className="space-y-3">
                  {categoryDescriptions.map((item) => (
                    <article
                      key={`${item.sourceRole}-${item.category}`}
                      className="rounded-[9px] border border-ui-border bg-brand-surface p-3"
                    >
                      <h4 className="mb-1 text-xs font-bold text-brand-primary">
                        {item.category}
                      </h4>
                      <p className="whitespace-pre-line text-sm leading-7 text-brand-text">
                        {item.description}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="text-sm leading-7 text-status-gray">
                  برای این حوزه یا تخصص، تعریف مستقیمی در شیت تعاریف نقش‌ها ثبت نشده است.
                </p>
              )}
            </section>
          </div>
        </div>
      ) : loading ? (
        <div className="flex min-h-48 items-center justify-center gap-2 rounded-[16px] border border-ui-border bg-brand-surface text-sm text-status-gray">
          <Loader2 className="h-5 w-5 animate-spin text-brand-primary" />
          در حال بارگذاری شناسنامه...
        </div>
      ) : error ? (
        <div role="alert" className="rounded-[16px] border border-status-red/30 bg-brand-surface p-5 text-sm text-status-red">
          بارگذاری شناسنامه ناموفق بود: {error}
        </div>
      ) : (
        <div className="rounded-[16px] border border-ui-border bg-brand-surface p-5">
          <h2 className="font-bold text-brand-primary">شناسنامه پیدا نشد</h2>
          <p className="mt-2 text-sm leading-6 text-status-gray">
            این ردیف ممکن است حذف شده باشد یا نشانی آن معتبر نباشد.
          </p>
        </div>
      )}
    </section>
  );
};
