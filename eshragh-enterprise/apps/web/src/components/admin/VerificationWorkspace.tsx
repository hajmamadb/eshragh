'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  CheckCircle2,
  Clock3,
  Download,
  FileWarning,
  FolderKanban,
  KeyRound,
  LayoutList,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { FieldVerificationStatus } from '@/lib/types';

export type VerificationStageFilter = 'all' | 'identity' | 'ownership' | 'roles' | 'skills';
type StatusBucket = 'all' | 'verified' | 'pending' | 'needs_doc' | 'rejected';
type ViewMode = 'rows' | 'dossiers';

function classifyStage(fieldKey: string): Exclude<VerificationStageFilter, 'all'> {
  const k = fieldKey.toLowerCase();
  if (k.includes('identity') || k.includes('shahkar') || k.includes('national')) return 'identity';
  if (k.includes('environment') || k.includes('ownership') || k.includes('platform')) return 'ownership';
  if (k.includes('role') || k === 'title' || k === 'summary') return 'roles';
  return 'skills';
}

function toBucket(status: FieldVerificationStatus): Exclude<StatusBucket, 'all'> {
  if (status === 'verified_by_human') return 'verified';
  if (status === 'rejected_by_human' || status === 'closed_by_user') return 'rejected';
  if (status === 'needs_document' || status === 'needs_revision') return 'needs_doc';
  return 'pending';
}

export function VerificationWorkspace({
  initialStage = 'all',
  initialViewMode = 'rows',
}: {
  initialStage?: VerificationStageFilter;
  initialViewMode?: ViewMode;
}) {
  const { cards, users, reviewField, notify } = useEshragh();
  const [stage, setStage] = useState<VerificationStageFilter>(initialStage);
  const [statusBucket, setStatusBucket] = useState<StatusBucket>('all');
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);
  const [q, setQ] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});

  const allRows = useMemo(() => {
    return cards.flatMap((card) =>
      card.fields.map((field) => ({
        card,
        field,
        stageKey: classifyStage(field.fieldKey),
        bucket: toBucket(field.status),
      }))
    );
  }, [cards]);

  const counts = useMemo(() => {
    const base = stage === 'all' ? allRows : allRows.filter((r) => r.stageKey === stage);
    return {
      total: base.length,
      verified: base.filter((r) => r.bucket === 'verified').length,
      pending: base.filter((r) => r.bucket === 'pending').length,
      needs_doc: base.filter((r) => r.bucket === 'needs_doc').length,
      rejected: base.filter((r) => r.bucket === 'rejected').length,
    };
  }, [allRows, stage]);

  const filteredRows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return allRows.filter((r) => {
      if (stage !== 'all' && r.stageKey !== stage) return false;
      if (statusBucket !== 'all' && r.bucket !== statusBucket) return false;
      if (query) {
        const hay = `${r.card.title} ${r.card.ownerFullName} ${r.card.dossierCaseId} ${r.field.label} ${r.field.value}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [allRows, q, stage, statusBucket]);

  const dossiers = useMemo(() => {
    const query = q.trim().toLowerCase();
    return cards
      .map((card) => {
        const byStage = {
          identity: card.fields.filter((f) => classifyStage(f.fieldKey) === 'identity'),
          ownership: card.fields.filter((f) => classifyStage(f.fieldKey) === 'ownership'),
          roles: card.fields.filter((f) => classifyStage(f.fieldKey) === 'roles'),
          skills: card.fields.filter((f) => classifyStage(f.fieldKey) === 'skills'),
        };
        const matchedUser = users.find((u) => u.id === card.ownerId || u.fullName === card.ownerFullName);
        return { card, byStage, matchedUser };
      })
      .filter(({ card }) => {
        if (!query) return true;
        return `${card.title} ${card.ownerFullName} ${card.dossierCaseId} ${card.roleHint}`
          .toLowerCase()
          .includes(query);
      });
  }, [cards, q, users]);

  const handleExportCsv = () => {
    const header = ['caseId', 'cardTitle', 'owner', 'stage', 'fieldKey', 'value', 'status', 'reviewerNote'];
    const lines = [
      header.join(','),
      ...filteredRows.map((r) =>
        [
          r.card.dossierCaseId,
          r.card.title,
          r.card.ownerFullName,
          r.stageKey,
          r.field.fieldKey,
          r.field.value,
          r.field.status,
          r.field.reviewerNote || '',
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eshragh-verification-${stage}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'خروجی CSV با موفقیت تولید شد');
  };

  const renderStageSummaryBadge = (items: Array<{ status: FieldVerificationStatus }>, fallbackIdentityVerified?: boolean) => {
    if (items.length === 0) {
      if (typeof fallbackIdentityVerified === 'boolean') {
        return fallbackIdentityVerified ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
            <CheckCircle2 className="h-3 w-3" /> تأییدشده
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            <Clock3 className="h-3 w-3" /> در انتظار
          </span>
        );
      }
      return <span className="text-[10px] text-status-gray">—</span>;
    }
    const verified = items.filter((i) => i.status === 'verified_by_human').length;
    const allOk = verified === items.length;
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
          allOk ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
        }`}
      >
        {allOk ? <CheckCircle2 className="h-3 w-3" /> : <Clock3 className="h-3 w-3" />}
        {toPersianDigits(verified)}/{toPersianDigits(items.length)}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* 4-Status Summary Strip (Exact Legacy Style) */}
      <section aria-label="آمار وضعیت‌های احراز" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(
          [
            { k: 'verified' as const, label: 'احرازشده', icon: CheckCircle2, iconCls: 'text-emerald-600', barCls: 'bg-emerald-500', activeCls: 'border-emerald-400 bg-emerald-50/70' },
            { k: 'pending' as const, label: 'در انتظار بررسی', icon: Clock3, iconCls: 'text-amber-600', barCls: 'bg-amber-500', activeCls: 'border-amber-400 bg-amber-50/70' },
            { k: 'needs_doc' as const, label: 'نیازمند مدرک / اصلاح', icon: FileWarning, iconCls: 'text-orange-600', barCls: 'bg-orange-500', activeCls: 'border-orange-400 bg-orange-50/70' },
            { k: 'rejected' as const, label: 'ردشده / مختومه', icon: XCircle, iconCls: 'text-rose-600', barCls: 'bg-rose-500', activeCls: 'border-rose-400 bg-rose-50/70' },
          ] as const
        ).map((s) => {
          const Icon = s.icon;
          const count = counts[s.k];
          const pct = counts.total > 0 ? Math.round((count / counts.total) * 100) : 0;
          const active = statusBucket === s.k;
          return (
            <button
              key={s.k}
              type="button"
              aria-pressed={active}
              onClick={() => setStatusBucket(active ? 'all' : s.k)}
              className={`rounded-[12px] border p-3.5 text-start transition-all ${
                active ? s.activeCls : 'border-ui-border bg-brand-surface hover:border-ui-border-strong'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-brand-primary">{s.label}</span>
                <Icon className={`h-5 w-5 shrink-0 ${s.iconCls}`} />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-brand-primary tabular-nums">{toPersianDigits(count)}</span>
                <span className="text-[11px] text-status-gray tabular-nums">
                  {toPersianDigits(pct)}٪ از {toPersianDigits(counts.total)}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ui-subtle">
                <div
                  className={`h-full rounded-full ${s.barCls}`}
                  style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                />
              </div>
            </button>
          );
        })}
      </section>

      {/* Toolbar: Search, Stage Tabs, View Toggle & CSV Export */}
      <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3.5 space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="جستجوی نام کاربر، عنوان فعالیت، پرونده یا فیلد..."
              className="h-10 w-full rounded-[10px] border border-ui-border-strong bg-ui-subtle/40 ps-9 pe-3 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex rounded-[10px] border border-ui-border bg-ui-subtle/60 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('rows')}
                className={`inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[11px] font-bold ${
                  viewMode === 'rows' ? 'bg-brand-primary text-white' : 'text-status-gray'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>ردیفی</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('dossiers')}
                className={`inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[11px] font-bold ${
                  viewMode === 'dossiers' ? 'bg-brand-primary text-white' : 'text-status-gray'
                }`}
              >
                <FolderKanban className="h-3.5 w-3.5" />
                <span>پرونده‌ای</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-white px-3 text-[11px] font-bold text-brand-primary hover:bg-ui-subtle"
            >
              <Download className="h-3.5 w-3.5" />
              <span>خروجی CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { k: 'all' as const, l: 'همه مراحل', icon: ShieldCheck },
              { k: 'identity' as const, l: 'صف هویت', icon: KeyRound },
              { k: 'ownership' as const, l: 'صف مالکیت', icon: Activity },
              { k: 'roles' as const, l: 'صف نقش‌ها', icon: Award },
              { k: 'skills' as const, l: 'صف مهارت‌ها', icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.k}
                type="button"
                onClick={() => setStage(item.k)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition-colors ${
                  stage === item.k
                    ? 'border-brand-primary bg-brand-primary text-white'
                    : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.l}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Content: Dossiers Matrix View OR Row-Level Field Review */}
      {viewMode === 'dossiers' ? (
        <div className="overflow-x-auto rounded-2xl border border-ui-border bg-white">
          <table className="w-full text-xs">
            <thead className="bg-ui-subtle/70 text-brand-primary">
              <tr>
                <th className="p-3 text-start font-bold">کاربر / فعالیت</th>
                <th className="p-3 text-center font-bold">هویت</th>
                <th className="p-3 text-center font-bold">مالکیت</th>
                <th className="p-3 text-center font-bold">نقش‌ها</th>
                <th className="p-3 text-center font-bold">مهارت‌ها</th>
                <th className="p-3 text-center font-bold">اقدام</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {dossiers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-status-gray">
                    پرونده‌ای مطابق جستجو یافت نشد.
                  </td>
                </tr>
              ) : (
                dossiers.map(({ card, byStage, matchedUser }) => (
                  <tr key={card.id} className="hover:bg-ui-subtle/30">
                    <td className="p-3">
                      <div className="font-bold text-brand-primary">{card.title}</div>
                      <div className="text-[11px] text-status-gray">
                        {card.ownerFullName} · پرونده {card.dossierCaseId}
                      </div>
                    </td>
                    <td className="p-3 text-center">
                      {renderStageSummaryBadge(byStage.identity, matchedUser?.identityVerified)}
                    </td>
                    <td className="p-3 text-center">{renderStageSummaryBadge(byStage.ownership)}</td>
                    <td className="p-3 text-center">{renderStageSummaryBadge(byStage.roles)}</td>
                    <td className="p-3 text-center">{renderStageSummaryBadge(byStage.skills)}</td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setQ(card.title);
                          setViewMode('rows');
                        }}
                        className="rounded-lg border border-ui-border-strong bg-ui-subtle px-2.5 py-1 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                      >
                        بررسی فیلدها
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-ui-border bg-white p-8 text-center text-xs text-status-gray">
          هیچ فیلد یا پرونده‌ای مطابق فیلترهای انتخاب‌شده یافت نشد.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRows.map(({ card, field, stageKey }) => {
            const noteKey = `${card.id}:${field.fieldKey}`;
            return (
              <article
                key={noteKey}
                className="rounded-2xl border border-ui-border bg-white p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-brand-primary">
                      {field.label}: <span className="font-normal text-brand-text">{field.value}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-status-gray">
                      کارت: {card.title} · مالک: {card.ownerFullName} · مرحله: {stageKey} · اطمینان AI:{' '}
                      {toPersianDigits(field.confidencePercent)}٪
                    </div>
                  </div>
                  <span className="rounded-full bg-ui-subtle px-2.5 py-0.5 text-[10.5px] font-bold text-brand-primary">
                    {field.status === 'verified_by_human'
                      ? 'احرازشده توسط کارشناس'
                      : field.status === 'rejected_by_human'
                        ? 'ردشده'
                        : field.status === 'closed_by_user'
                          ? 'مختومه به درخواست کاربر'
                          : field.status === 'needs_document'
                            ? 'نیازمند مدرک'
                            : 'در انتظار بررسی انسانی'}
                  </span>
                </div>

                {field.requiredDocuments && (
                  <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                    مدرک مورد نیاز: {field.requiredDocuments}
                  </p>
                )}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={notes[noteKey] ?? field.reviewerNote ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [noteKey]: e.target.value }))}
                    placeholder="یادداشت کارشناس..."
                    className="h-9 flex-1 rounded-lg border border-ui-border-strong px-3 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        reviewField(card.id, field.fieldKey, 'verified_by_human', notes[noteKey] || 'تأیید کارشناس انسانی')
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>تأیید</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewField(card.id, field.fieldKey, 'needs_document', notes[noteKey] || 'نیازمند بارگذاری مدرک')
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-white hover:bg-amber-600"
                    >
                      <FileWarning className="h-3.5 w-3.5" />
                      <span>نقص مدرک</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewField(card.id, field.fieldKey, 'rejected_by_human', notes[noteKey] || 'رد شده توسط کارشناس')
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-rose-600 px-3 text-[11px] font-bold text-white hover:bg-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>رد</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
