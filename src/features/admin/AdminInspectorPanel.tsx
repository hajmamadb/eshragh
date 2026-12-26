import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  FileVideo,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  MessageSquarePlus,
  Paperclip,
  Save,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { formatPhoneDisplay, toPersianDigits } from '../../lib/normalization';
import {
  getAdminStageLabel,
  getQuickNoteTemplates,
} from '../../services/admin.service';
import { downloadRoleDocument } from '../../services/role-documents.service';
import {
  AdminVerificationItem,
  AdminVerificationStatus,
} from '../../types/admin';
import { renderPlatformIcon } from '../activity-registration/LinkActivityIntroSection';
import {
  ADMIN_STAGE_CONFIG,
  ADMIN_STATUS_CONFIG,
  AdminQuickStatusButtons,
  AdminStatusDisplay,
} from './AdminStatusConfig';

interface AdminInspectorPanelProps {
  item: AdminVerificationItem | null;
  currentIndex: number;
  totalFiltered: number;
  onNavigateItem: (direction: 'prev' | 'next') => void;
  onSaveDecision: (
    itemId: string,
    nextStatus: AdminVerificationStatus,
    noteText: string
  ) => void;
  onCloseMobile?: () => void;
  isDrawerMode?: boolean;
}

function formatPersianDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const time = d.toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const date = d.toLocaleDateString('fa-IR', {
      month: 'short',
      day: 'numeric',
    });
    return `${date} · ${time}`;
  } catch {
    return '—';
  }
}

function formatFileSizeKbFa(sizeKb?: number): string {
  if (!sizeKb || !Number.isFinite(sizeKb)) return '';
  if (sizeKb < 1024) return `${toPersianDigits(Math.round(sizeKb))} کیلوبایت`;
  return `${toPersianDigits((sizeKb / 1024).toFixed(1))} مگابایت`;
}

export const AdminInspectorPanel: React.FC<AdminInspectorPanelProps> = ({
  item,
  currentIndex,
  totalFiltered,
  onNavigateItem,
  onSaveDecision,
  onCloseMobile,
  isDrawerMode = false,
}) => {
  const [draftStatus, setDraftStatus] = useState<AdminVerificationStatus>('pending');
  const [noteInput, setNoteInput] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isDownloadingDocument, setIsDownloadingDocument] = useState(false);
  const [documentDownloadError, setDocumentDownloadError] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  useEffect(() => {
    if (!item) return;
    setDraftStatus(item.status);
    setNoteInput(item.latestNote || '');
    setCopiedCode(null);
    setDocumentDownloadError('');
  }, [item?.id, item?.status, item?.latestNote]);

  if (!item) {
    return (
      <div className="flex h-full min-h-[360px] flex-col items-center justify-center p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-ui-primary-soft text-brand-primary">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-sm font-bold text-brand-primary">
          ردیفی برای بررسی انتخاب نشده است
        </h3>
        <p className="mt-1 max-w-[280px] text-xs text-status-gray leading-6">
          روی هر ردیف از جدول احراز هویت، مالکیت، نقش‌ها یا مهارت‌ها کلیک کنید تا فعالیت مرتبط،
          مستندات، لینک‌های رسانه و ابزار انطباق و تعیین وضعیت اینجا باز شود.
        </p>
      </div>
    );
  }

  const stageMeta = ADMIN_STAGE_CONFIG[item.stage];
  const StageIcon = stageMeta.icon;
  const templates = getQuickNoteTemplates(item.stage, draftStatus);
  const hasUnsavedChanges =
    draftStatus !== item.status || noteInput.trim() !== (item.latestNote || '').trim();

  const relatedCard = item.evidence.relatedCard;
  const relatedEnvs = item.evidence.relatedEnvironments || [];
  const relatedAttachments = item.evidence.relatedAttachments || [];
  const relatedSamples = item.evidence.relatedSamples || [];
  const hasAnySupportingMaterial =
    Boolean(relatedCard) ||
    relatedEnvs.length > 0 ||
    relatedAttachments.length > 0 ||
    relatedSamples.length > 0 ||
    Boolean(item.evidence.documentName) ||
    Boolean(item.evidence.documentId) ||
    Boolean(item.evidence.url);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveDecision(item.id, draftStatus, noteInput.trim());
  };

  const handleDownloadDocument = async () => {
    if (!item.evidence.documentId || isDownloadingDocument) return;
    setIsDownloadingDocument(true);
    setDocumentDownloadError('');
    try {
      await downloadRoleDocument(
        item.evidence.documentId,
        item.evidence.documentName || 'role-document'
      );
    } catch (error) {
      setDocumentDownloadError(
        error instanceof Error ? error.message : 'دریافت مستند امن انجام نشد.'
      );
    } finally {
      setIsDownloadingDocument(false);
    }
  };

  const verdictBadge =
    item.evidence.verdictStatus === 'confirmed_ai'
      ? {
          label: 'تأیید اولیه از روی شواهد',
          cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        }
      : item.evidence.verdictStatus === 'user_claimed_needs_docs'
      ? {
          label: 'ادعای کاربر — نیازمند بررسی مدرک',
          cls: 'bg-amber-50 text-amber-800 border-amber-200',
        }
      : item.evidence.verdictStatus === 'rejected_ai'
      ? {
          label: 'عدم انطباق اولیه در تحلیل',
          cls: 'bg-rose-50 text-rose-700 border-rose-200',
        }
      : null;

  return (
    <div
      data-eshragh-module="AdminInspectorPanel"
      data-eshragh-section={`inspector-${item.stage}`}
      className="flex h-full flex-col bg-brand-surface"
    >
      {/* Inspector Sticky Header */}
      <div className="flex items-center justify-between gap-2 border-b border-ui-border px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
            <StageIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-status-gray truncate">
              {getAdminStageLabel(item.stage)}
              {totalFiltered > 0 && currentIndex >= 0
                ? ` · ردیف ${toPersianDigits(currentIndex + 1)} از ${toPersianDigits(totalFiltered)}`
                : ''}
            </div>
            <h2 className="text-sm font-bold text-brand-primary truncate">
              بررسی مستندات، فعالیت مرتبط و احراز
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateItem('prev')}
            disabled={currentIndex <= 0}
            aria-label="ردیف قبلی"
            title="ردیف قبلی"
            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle disabled:opacity-40 transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateItem('next')}
            disabled={currentIndex < 0 || currentIndex >= totalFiltered - 1}
            aria-label="ردیف بعدی"
            title="ردیف بعدی"
            className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {isDrawerMode && onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="بستن پنل بررسی"
              className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-status-gray hover:text-brand-primary transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* User Identity Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ui-border pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-primary text-xs font-bold text-brand-surface">
              {item.userInitials}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-brand-primary truncate">
                {item.userFullName}
              </div>
              <div className="text-xs text-status-gray truncate">
                {item.userProvince} ·{' '}
                <bdi dir="ltr" className="tabular-nums">
                  {formatPhoneDisplay(item.userPhone)}
                </bdi>
              </div>
            </div>
          </div>
          <AdminStatusDisplay status={item.status} compact />
        </div>

        {/* Item Under Review + AI Confidence / Verdict */}
        <div className="rounded-[12px] border border-brand-primary/20 bg-ui-primary-soft/35 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-bold text-brand-tertiary">
              مورد پیشنهادی برای احراز ({getAdminStageLabel(item.stage)})
            </span>
            {typeof item.evidence.aiConfidencePercent === 'number' && (
              <span className="rounded-full bg-brand-surface px-2 py-0.5 text-[10px] font-extrabold text-brand-primary border border-ui-border tabular-nums">
                اطمینان تحلیل: {toPersianDigits(item.evidence.aiConfidencePercent)}٪
              </span>
            )}
          </div>
          <div className="text-sm font-extrabold text-brand-primary leading-snug">
            {item.title}
          </div>
          <p className="text-xs text-status-gray leading-5">{item.subtitle}</p>

          {verdictBadge && (
            <div
              className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-1 text-[11px] font-bold ${verdictBadge.cls}`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{verdictBadge.label}</span>
            </div>
          )}

          {item.evidence.aiReasoning && (
            <div className="rounded-[8px] bg-brand-surface/90 p-2.5 text-[11px] leading-6 text-brand-text border border-ui-border/70">
              <span className="font-bold text-brand-primary">مبنای تشخیص/پیشنهاد: </span>
              {item.evidence.aiReasoning}
            </div>
          )}

          {item.evidence.requiredDocumentHint && (
            <div className="flex items-start gap-1.5 rounded-[8px] border border-amber-200 bg-amber-50/90 p-2.5 text-[11px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                <strong>مدرک مورد نیاز برای احراز: </strong>
                {item.evidence.requiredDocumentHint}
              </span>
            </div>
          )}
        </div>

        {/* ===================================================================
            LINKED ACTIVITY CARD (فعالیت مرتبط برای انطباق توسط کارشناس)
           =================================================================== */}
        {relatedCard && (
          <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                <Layers className="h-4 w-4 text-brand-tertiary" />
                <span>فعالیت مرتبط ثبت‌شده توسط کاربر</span>
              </div>
              <span className="rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] font-bold text-status-gray">
                {relatedCard.source === 'ai_approved'
                  ? 'تاییدشده هوشمند'
                  : 'تکمیل‌شده توسط کاربر'}
              </span>
            </div>

            {relatedCard.coverImageDataUrl && (
              <button
                type="button"
                onClick={() =>
                  setLightboxImage({
                    src: relatedCard.coverImageDataUrl!,
                    title: relatedCard.title,
                    subtitle: `تصویر کاور فعالیت · ${item.userFullName}`,
                  })
                }
                className="group relative block w-full overflow-hidden rounded-[10px] border border-ui-border"
              >
                <img
                  src={relatedCard.coverImageDataUrl}
                  alt={relatedCard.title}
                  className="h-32 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
                <span className="absolute bottom-2 start-2 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                  بزرگ‌نمایی تصویر فعالیت
                </span>
              </button>
            )}

            <div className="space-y-1">
              <div className="text-[13px] font-extrabold text-brand-primary leading-6">
                {relatedCard.title}
              </div>
              {relatedCard.summary && (
                <p className="text-[11.5px] leading-6 text-brand-text bg-ui-subtle/60 rounded-[8px] p-2.5">
                  {relatedCard.summary}
                </p>
              )}
              {item.evidence.userActivityDescription &&
                item.evidence.userActivityDescription.trim() !==
                  (relatedCard.summary || '').trim() && (
                  <div className="rounded-[8px] border border-dashed border-ui-border-strong p-2.5 text-[11px] leading-6 text-status-gray">
                    <span className="font-bold text-brand-primary">شرح خام واردشده کاربر: </span>
                    {item.evidence.userActivityDescription}
                  </div>
                )}

              {relatedCard.roleSkillVerdicts && relatedCard.roleSkillVerdicts.length > 0 && (
                <div className="mt-2 rounded-[10px] border border-indigo-200/80 bg-indigo-50/40 p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-950">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    <span>دلایل و شواهد تشخیص هوش مصنوعی (تفکیک نقش و مهارت)</span>
                  </div>
                  <div className="space-y-1.5">
                    {relatedCard.roleSkillVerdicts.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-[8px] border border-indigo-100 bg-white p-2 space-y-1 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-brand-primary">
                            {v.itemType === 'skill' ? 'مهارت' : 'نقش'}: {v.name}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              v.status === 'confirmed_ai'
                                ? 'bg-emerald-50 text-emerald-700'
                                : v.status === 'rejected_ai'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {v.status === 'confirmed_ai'
                              ? 'تأیید اولیه AI'
                              : v.status === 'rejected_ai'
                              ? 'ردشده'
                              : 'نیازمند مدرک احراز'}{' '}
                            · {toPersianDigits(v.confidencePercent)}٪
                          </span>
                        </div>
                        {v.reasoning && (
                          <p className="text-slate-700 leading-5">
                            <strong className="text-slate-900">دلیل تشخیص: </strong>
                            {v.reasoning}
                          </p>
                        )}
                        {v.requiredDocumentHint && (
                          <p className="text-amber-900 bg-amber-50/80 rounded px-2 py-1 leading-5">
                            <strong>مدرک لازم: </strong>
                            {v.requiredDocumentHint}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Roles, Specialty & Skills of the Linked Activity */}
            {(relatedCard.detectedRoles?.length || relatedCard.detectedRole) && (
              <div className="space-y-1 pt-1">
                <div className="text-[10.5px] font-bold text-status-gray">نقش‌ها و تخصص فعالیت:</div>
                <div className="flex flex-wrap gap-1">
                  {(relatedCard.detectedRoles?.length
                    ? relatedCard.detectedRoles
                    : [relatedCard.detectedRole]
                  )
                    .filter(Boolean)
                    .map((role) => (
                      <span
                        key={role}
                        className={`rounded-[6px] px-2 py-0.5 text-[10.5px] font-bold ${
                          item.stage === 'roles' && role === item.title
                            ? 'bg-brand-primary text-white'
                            : 'bg-ui-primary-soft text-brand-primary'
                        }`}
                      >
                        {role}
                      </span>
                    ))}
                  {relatedCard.detectedSpecialty && (
                    <span className="rounded-[6px] bg-ui-subtle px-2 py-0.5 text-[10.5px] font-medium text-brand-text">
                      تخصص: {relatedCard.detectedSpecialty}
                    </span>
                  )}
                </div>
              </div>
            )}

            {relatedCard.detectedSkills && relatedCard.detectedSkills.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10.5px] font-bold text-status-gray">
                  مهارت‌های استخراج‌شده از این فعالیت:
                </div>
                <div className="flex flex-wrap gap-1">
                  {relatedCard.detectedSkills.map((sk) => (
                    <span
                      key={sk}
                      className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[10.5px] font-bold ${
                        item.stage === 'skills' && sk === item.title
                          ? 'bg-brand-primary text-white'
                          : 'bg-ui-subtle text-brand-text'
                      }`}
                    >
                      <Award className="h-3 w-3 text-brand-gold" />
                      <span>{sk}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ===================================================================
            LINKED REAL ENVIRONMENTS & CHANNELS (لینک‌ها و محیط‌های مرتبط)
           =================================================================== */}
        {relatedEnvs.length > 0 && (
          <section className="rounded-[12px] border border-ui-border bg-ui-subtle/55 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                <Link2 className="h-4 w-4 text-brand-tertiary" />
                <span>لینک‌ها و محیط‌های رسانه‌ای مرتبط</span>
              </span>
              <span className="text-[10.5px] font-bold text-status-gray tabular-nums">
                {toPersianDigits(relatedEnvs.length)} محیط
              </span>
            </div>

            <div className="space-y-2">
              {relatedEnvs.map((env) => {
                const isEnvVerified = env.verificationStatus === 'verified';
                const envMetrics = env.metrics || relatedCard?.channelMetrics;
                return (
                  <div
                    key={env.id}
                    className="rounded-[10px] border border-ui-border bg-brand-surface p-2.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <a
                        href={env.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 flex-1 items-center gap-2 group"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
                          {renderPlatformIcon(env.platform, 'h-4 w-4')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-brand-primary group-hover:underline truncate">
                            {env.title || env.platformLabel}
                          </div>
                          <div className="text-[10.5px] text-status-gray truncate">
                            {env.platformLabel} · <bdi dir="ltr">{env.handleOrDomain || env.url}</bdi>
                          </div>
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                      </a>

                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isEnvVerified
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {isEnvVerified && <CheckCircle2 className="h-3 w-3" />}
                        <span>{isEnvVerified ? 'مالکیت احرازشده' : 'در انتظار احراز'}</span>
                      </span>
                    </div>

                    {env.verificationCode && (
                      <div className="flex items-center justify-between gap-2 rounded-[7px] bg-ui-subtle/80 px-2.5 py-1.5 text-[11px]">
                        <span className="text-status-gray">کد احراز:</span>
                        <div className="flex items-center gap-1.5">
                          <bdi dir="ltr" className="font-bold text-brand-primary tabular-nums">
                            {env.verificationCode}
                          </bdi>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(env.verificationCode!)}
                            className="inline-flex h-6 items-center gap-1 rounded-[5px] border border-ui-border bg-brand-surface px-1.5 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                          >
                            {copiedCode === env.verificationCode ? (
                              <>
                                <Check className="h-3 w-3 text-[#16A34A]" />
                                <span>کپی شد</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>کپی</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {(envMetrics?.membersCount ||
                      envMetrics?.avgViewsLast30Posts ||
                      envMetrics?.avgPostsLastWeek) && (
                      <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                        <div className="rounded-[7px] bg-ui-subtle/60 px-1.5 py-1">
                          <div className="text-[9.5px] text-status-gray">مخاطب</div>
                          <div className="text-[11px] font-bold text-brand-primary">
                            {envMetrics.membersCount ? toPersianDigits(envMetrics.membersCount) : '—'}
                          </div>
                        </div>
                        <div className="rounded-[7px] bg-ui-subtle/60 px-1.5 py-1">
                          <div className="text-[9.5px] text-status-gray">بازدید میانگین</div>
                          <div className="text-[11px] font-bold text-brand-primary">
                            {envMetrics.avgViewsLast30Posts
                              ? toPersianDigits(envMetrics.avgViewsLast30Posts)
                              : '—'}
                          </div>
                        </div>
                        <div className="rounded-[7px] bg-ui-subtle/60 px-1.5 py-1">
                          <div className="text-[9.5px] text-status-gray">پست هفتگی</div>
                          <div className="text-[11px] font-bold text-brand-primary">
                            {envMetrics.avgPostsLastWeek
                              ? toPersianDigits(envMetrics.avgPostsLastWeek)
                              : '—'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ===================================================================
            ATTACHED DOCUMENTS, PORTFOLIO & FILES (مستندات و پیوست‌ها)
           =================================================================== */}
        <section className="rounded-[12px] border border-ui-border bg-ui-subtle/55 p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
              <Paperclip className="h-4 w-4 text-brand-tertiary" />
              <span>مستندات، نمونه‌کارها و فایل‌های پیوست</span>
            </span>
            <span className="text-[10.5px] font-bold text-status-gray tabular-nums">
              {toPersianDigits(
                relatedAttachments.length +
                  relatedSamples.length +
                  (item.evidence.documentName &&
                  !relatedAttachments.some((a) => a.name === item.evidence.documentName)
                    ? 1
                    : 0)
              )}{' '}
              مورد
            </span>
          </div>

          {relatedAttachments.length > 0 ||
          relatedSamples.length > 0 ||
          item.evidence.documentName ? (
            <div className="space-y-2">
              {relatedAttachments.map((att) => {
                const isImage =
                  att.category === 'image' || att.mimeType?.startsWith('image/');
                const Icon = isImage
                  ? ImageIcon
                  : att.category === 'video'
                  ? FileVideo
                  : att.category === 'audio'
                  ? FileAudio
                  : FileText;

                return (
                  <div
                    key={att.id}
                    className="rounded-[10px] border border-ui-border bg-brand-surface p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-brand-primary truncate">{att.name}</div>
                          <div className="text-[10px] text-status-gray">
                            {att.mimeType || att.category}
                            {att.sizeKb ? ` · ${formatFileSizeKbFa(att.sizeKb)}` : ''}
                            {att.dimensionsLabel ? ` · ${att.dimensionsLabel}` : ''}
                            {att.durationLabel ? ` · ${att.durationLabel}` : ''}
                          </div>
                        </div>
                      </div>
                    </div>

                    {att.textExcerpt && (
                      <p className="rounded-[7px] bg-ui-subtle/70 p-2 text-[10.5px] leading-5 text-brand-text line-clamp-4">
                        {att.textExcerpt}
                      </p>
                    )}
                  </div>
                );
              })}

              {relatedSamples.map((sample) => {
                const isUrl = /^https?:\/\//i.test(sample.urlOrFileName || '');
                return (
                  <div
                    key={sample.id}
                    className="flex items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-brand-surface p-2.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-brand-primary truncate">{sample.title}</div>
                        <div className="text-[10px] text-status-gray truncate">
                          {sample.urlOrFileName}
                          {sample.fileSizeLabel ? ` · ${sample.fileSizeLabel}` : ''}
                          {sample.timeframe ? ` · ${sample.timeframe}` : ''}
                        </div>
                      </div>
                    </div>
                    {isUrl && (
                      <a
                        href={sample.urlOrFileName}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[7px] border border-ui-border bg-ui-subtle px-2 text-[10.5px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>مشاهده</span>
                      </a>
                    )}
                  </div>
                );
              })}

              {(item.evidence.documentId ||
                (item.evidence.documentName &&
                  !relatedAttachments.some((a) => a.name === item.evidence.documentName))) && (
                  <div className="flex items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-brand-surface p-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-brand-tertiary" />
                      <span className="font-bold text-brand-primary truncate">
                        {item.evidence.documentName || 'مستند خصوصی'}
                      </span>
                    </div>
                    {item.evidence.documentId && (
                      <button
                        type="button"
                        disabled={isDownloadingDocument}
                        onClick={() => void handleDownloadDocument()}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-brand-primary hover:underline disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{isDownloadingDocument ? 'در حال دریافت…' : 'دریافت امن'}</span>
                      </button>
                    )}
                    {!item.evidence.documentId && item.evidence.documentUrl && (
                      <a
                        href={item.evidence.documentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-brand-primary hover:underline"
                      >
                        <span>مشاهده</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                )}
              {documentDownloadError && (
                <p role="alert" className="text-[11px] leading-5 text-status-red">
                  {documentDownloadError}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-[9px] border border-dashed border-amber-300 bg-amber-50/70 p-2.5 text-[11px] leading-5 text-amber-900">
              {hasAnySupportingMaterial
                ? 'فایل پیوست مستقلی بارگذاری نشده است؛ می‌توانید انطباق این مورد را با فعالیت مرتبط و لینک‌های رسانه‌ای بالا بررسی کنید یا وضعیت را روی «عدم احراز» بگذارید تا مدرک ارسال شود.'
                : 'هیچ فایل پیوست یا لینک مستقیمی برای این مورد ثبت نشده است؛ برای احراز قطعی، درخواست مستندات تکمیلی پیشنهاد می‌شود.'}
            </div>
          )}
        </section>

        {/* Contextual Identity / Technical Metadata */}
        {(item.evidence.nationalCode ||
          item.evidence.education ||
          typeof item.evidence.shahkarMatched === 'boolean' ||
          item.evidence.roleHierarchy ||
          (item.evidence.metricsHistory && item.evidence.metricsHistory.length > 0)) && (
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle/60 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-brand-primary">
              <User className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>مشخصات تکمیلی پرونده</span>
            </div>

            <dl className="divide-y divide-ui-border/80">
              {item.evidence.nationalCode && (
                <div className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <dt className="text-status-gray">کد ملی / شناسه</dt>
                  <dd className="font-bold text-brand-text tabular-nums">
                    <bdi dir="ltr">{toPersianDigits(item.evidence.nationalCode)}</bdi>
                  </dd>
                </div>
              )}

              {item.evidence.education && (
                <div className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <dt className="text-status-gray">وضعیت تحصیلی</dt>
                  <dd className="font-medium text-brand-text text-end">
                    {item.evidence.education}
                  </dd>
                </div>
              )}

              {typeof item.evidence.shahkarMatched === 'boolean' && (
                <div className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <dt className="text-status-gray">استعلام شاهکار</dt>
                  <dd
                    className={`font-bold ${
                      item.evidence.shahkarMatched ? 'text-[#15803D]' : 'text-[#C2410C]'
                    }`}
                  >
                    {item.evidence.shahkarMatched ? 'منطبق و تأییدشده' : 'عدم تطابق / نیاز به بررسی'}
                  </dd>
                </div>
              )}

              {item.evidence.shahkarTrackingId && (
                <div className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <dt className="text-status-gray">کد رهگیری شاهکار</dt>
                  <dd className="font-medium text-brand-primary tabular-nums">
                    <bdi dir="ltr">{item.evidence.shahkarTrackingId}</bdi>
                  </dd>
                </div>
              )}

              {item.evidence.roleHierarchy && (
                <div className="py-1.5 first:pt-0 last:pb-0 space-y-0.5">
                  <dt className="text-status-gray">مسیر در بانک رسمی نقش‌ها</dt>
                  <dd className="font-medium text-brand-primary">
                    {item.evidence.roleHierarchy}
                  </dd>
                </div>
              )}

              {item.evidence.metricsHistory && item.evidence.metricsHistory.length > 0 && (
                <div className="pt-2">
                  <MetricsGrowthChart
                    history={item.evidence.metricsHistory}
                    title="تاریخچه نسخه‌های آمار و روند رشد"
                    compact
                  />
                </div>
              )}
            </dl>
          </div>
        )}

        {/* Decision & Note Form */}
        <form onSubmit={handleSubmit} className="space-y-4 border-t border-ui-border pt-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-brand-primary">
              تعیین وضعیت احراز این ردیف
            </div>
            <AdminQuickStatusButtons
              currentStatus={draftStatus}
              onSelect={setDraftStatus}
              showLabels
              ariaGroupLabel="انتخاب وضعیت جدید ردیف"
            />
            <p className="text-[11px] text-status-gray">
              {ADMIN_STATUS_CONFIG[draftStatus].description}
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="admin-inspector-note"
              className="flex items-center gap-1.5 text-xs font-bold text-brand-primary"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>یادداشت کارشناس ارزیابی</span>
            </label>
            <textarea
              id="admin-inspector-note"
              rows={3}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="دلیل تأیید، نواقص مدارک، نتیجه تطبیق با فعالیت یا علت رد را برای ثبت در پرونده بنویسید..."
              className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/65"
            />

            {/* Quick Note Templates */}
            {templates.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-status-gray">
                  الگوهای آماده یادداشت برای «{ADMIN_STATUS_CONFIG[draftStatus].label}»:
                </div>
                <div className="flex flex-col gap-1.5">
                  {templates.map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setNoteInput(tpl)}
                      className="rounded-[8px] border border-ui-border bg-ui-subtle/70 px-2.5 py-2 text-start text-[11px] font-medium text-brand-text hover:border-brand-primary/35 hover:bg-ui-primary-soft/50 transition-colors"
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface hover:opacity-95 active:scale-[0.99] transition-all duration-150"
          >
            <Save className="h-4 w-4" />
            <span>
              {hasUnsavedChanges ? 'ثبت وضعیت و ذخیره یادداشت' : 'به‌روزرسانی یادداشت ردیف'}
            </span>
          </button>
        </form>

        {/* Audit & Note History */}
        <div className="space-y-2.5 border-t border-ui-border pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-bold text-brand-primary">
              <History className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>سابقه تغییرات و یادداشت‌ها</span>
            </span>
            <span className="text-[11px] text-status-gray tabular-nums">
              {toPersianDigits(item.notesHistory.length)} مورد
            </span>
          </div>

          {item.notesHistory.length === 0 ? (
            <p className="text-xs text-status-gray">هنوز یادداشتی برای این ردیف ثبت نشده است.</p>
          ) : (
            <ol className="space-y-2.5">
              {item.notesHistory.map((entry) => {
                const toCfg = ADMIN_STATUS_CONFIG[entry.toStatus];
                const ToIcon = toCfg.icon;
                return (
                  <li
                    key={entry.id}
                    className="rounded-[10px] border border-ui-border bg-ui-subtle/50 p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${toCfg.textColorClass}`}
                      >
                        <ToIcon className={`h-3.5 w-3.5 shrink-0 ${toCfg.iconColorClass}`} />
                        <span>{toCfg.label}</span>
                      </span>
                      <span className="text-[10px] text-status-gray tabular-nums">
                        {formatPersianDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] leading-6 text-brand-text">{entry.note}</p>
                    <div className="text-[10px] text-status-gray">ثبت توسط: {entry.author}</div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage?.src || null}
        title={lightboxImage?.title || ''}
        subtitle={lightboxImage?.subtitle}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};
