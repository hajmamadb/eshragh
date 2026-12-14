import React, { useMemo, useState } from 'react';
import { ArrowRight, Loader2, Search, Table2 } from 'lucide-react';
import { normalizePersianText, toPersianDigits } from '../../lib/normalization';
import { useRoleSkillsCatalog } from '../../services/role-skills.service';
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
}

export const RoleSkillIdentityPage: React.FC<RoleSkillIdentityPageProps> = ({
  entryId,
  onBack,
}) => {
  const { entries, loading, error } = useRoleSkillsCatalog();
  const entry = entries.find((item) => item.id === entryId);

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
            <div className="rounded-[12px] border border-dashed border-ui-border-strong bg-ui-subtle/50 px-4 py-8 text-center">
              <p className="text-sm font-bold text-brand-text">فضای شناسنامه آماده است</p>
              <p className="mt-2 text-xs leading-6 text-status-gray">
                اجزای اختصاصی این صفحه پس از تعیین نیازمندی‌ها اضافه می‌شوند.
              </p>
            </div>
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
