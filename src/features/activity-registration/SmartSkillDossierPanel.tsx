import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  ShieldAlert,
  Sparkles,
  Send,
  RefreshCw,
} from 'lucide-react';
import { smartDossierService } from '../../services/smart-dossier.service';
import type {
  AiSmartSkillAlternative,
  AiSmartSkillOutput,
  RoleReportTemplate,
  SmartSkillDossierCase,
} from '../../types/smart-dossier';

interface SmartSkillDossierPanelProps {
  userPhone?: string;
  userFullName?: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const INITIAL_STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  pending: { label: 'در انتظار احراز اولیه', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  approved: { label: 'احراز اولیه تأیید شد', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  rejected: { label: 'رد شد', className: 'bg-rose-50 text-rose-800 border-rose-200' },
  referred: { label: 'ارجاع برای بررسی بیشتر', className: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  needs_revision: { label: 'نیاز به اصلاح و تکمیل مدارک', className: 'bg-orange-50 text-orange-800 border-orange-200' },
};

export const SmartSkillDossierPanel: React.FC<SmartSkillDossierPanelProps> = ({
  userPhone,
  userFullName,
  onNotify,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [description, setDescription] = useState('');
  const [isClassifying, setIsClassifying] = useState(false);
  const [classification, setClassification] = useState<AiSmartSkillOutput | null>(null);
  const [roleTemplate, setRoleTemplate] = useState<RoleReportTemplate | null>(null);
  const [privacyNotice, setPrivacyNotice] = useState('');
  const [engineUsed, setEngineUsed] = useState<string>('');
  const [contributionNote, setContributionNote] = useState('');
  const [isPeriodicRenewal, setIsPeriodicRenewal] = useState(false);
  const [userConfirmed, setUserConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [myCases, setMyCases] = useState<SmartSkillDossierCase[]>([]);

  const loadMyCases = async () => {
    try {
      const items = await smartDossierService.listCases(
        userPhone ? { userPhone } : undefined
      );
      setMyCases(items.slice(0, 10));
    } catch {
      // ignore initial load failure
    }
  };

  useEffect(() => {
    if (expanded) {
      void loadMyCases();
    }
  }, [expanded, userPhone]);

  const handleClassify = async () => {
    if (!description.trim()) {
      onNotify('error', 'شرح فعالیت خالی است', 'لطفاً فعالیت واقعی، خروجی و ابزار کار خود را بنویسید.');
      return;
    }
    setIsClassifying(true);
    setUserConfirmed(false);
    try {
      const res = await smartDossierService.classifyActivity(description.trim(), true);
      if (!res.result) {
        onNotify(
          'info',
          'مهارت منطبقی پیدا نشد',
          'لطفاً توضیح بیشتری درباره نوع خروجی، ابزار یا محیط فعالیت خود اضافه کنید.'
        );
        setClassification(null);
      } else {
        setClassification(res.result);
        setRoleTemplate(res.roleTemplate);
        setPrivacyNotice(res.privacyNoticeText);
        setEngineUsed(res.engineUsed);
      }
    } catch (err) {
      onNotify(
        'error',
        'خطا در تشخیص هوشمند مهارت',
        err instanceof Error ? err.message : 'دوباره تلاش کنید.'
      );
    } finally {
      setIsClassifying(false);
    }
  };

  const handleSelectAlternative = (alt: AiSmartSkillAlternative) => {
    if (!classification) return;
    setClassification({
      ...classification,
      skillId: alt.skillId,
      role: alt.role,
      domain: alt.domain,
      specialty: alt.specialty,
      tendency: alt.tendency,
      label: alt.label,
      confidence: alt.confidence,
    });
    setUserConfirmed(false);
  };

  const handleSubmitDossier = async () => {
    if (!classification) return;
    if (!userConfirmed) {
      onNotify('error', 'تأیید کاربر الزامی است', 'ابتدا مسیر مهارت پیشنهادی را تأیید کنید.');
      return;
    }
    setIsSubmitting(true);
    try {
      const created = await smartDossierService.createCase({
        userPhone: userPhone || '',
        userFullName: userFullName || '',
        skillId: classification.skillId,
        role: classification.role,
        domain: classification.domain,
        specialty: classification.specialty,
        tendency: classification.tendency,
        userLabel: classification.label,
        aiConfidence: classification.confidence,
        aiEvidence: classification.evidence,
        userConfirmed: true,
        userConfirmationNote: `${description.trim()}${contributionNote.trim() ? `\nمشارکت و مدارک: ${contributionNote.trim()}` : ''}`,
        isPeriodicRenewal,
      });
      onNotify(
        'success',
        `پرونده هوشمند ${created.id} ثبت شد`,
        created.skippedInitialVerification
          ? 'چون این مهارت قبلاً احراز شده، مستقیم به مرحله ارزیابی دوره‌ای ارسال شد.'
          : 'پرونده شما برای احراز اولیه به صف کارشناس ارسال شد.'
      );
      setDescription('');
      setContributionNote('');
      setClassification(null);
      setUserConfirmed(false);
      await loadMyCases();
    } catch (err) {
      onNotify(
        'error',
        'خطا در ارسال پرونده هوشمند',
        err instanceof Error ? err.message : 'خطای نامشخص'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-label="پرونده هوشمند احراز نقش و مهارت"
      className="rounded-2xl border border-[#dce4ef] bg-white shadow-sm overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 bg-gradient-to-l from-[#f4f8fc] to-white hover:bg-[#eef4fb] transition-colors text-right"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#000b58] text-white shrink-0">
            <FileCheck2 className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-[#000b58]">
              پرونده هوشمند تشخیص و احراز نقش‌ـ‌مهارت (کاتالوگ ۳۰۱ مهارت)
            </h3>
            <p className="text-xs text-[#51607a]">
              فعالیت خود را با زبان ساده بنویسید تا مسیر ۵ بخشی مهارت، چک‌لیست مدارک نقش و پرونده احراز شما آماده شود.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-5 w-5 text-[#51607a] shrink-0" />
        ) : (
          <ChevronDown className="h-5 w-5 text-[#51607a] shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="p-4 space-y-4 border-t border-[#e5ebf4]">
          {/* Step 1: Activity description */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#1e293b]">
              مرحله ۱: شرح فعالیت واقعی، خروجی، ابزار و مخاطب خود را بنویسید
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="مثال: غزل و قصیده مذهبی می‌نویسم و در قالب‌های سنتی شعر فعالیت دارم... یا مدیریت یک کانال ایتا با ۵۰۰۰ عضو در حوزه معارف را بر عهده دارم..."
              className="w-full rounded-xl border border-[#cfd9e8] px-3 py-2.5 text-sm text-[#0f172a] focus:border-[#000b58] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPeriodicRenewal}
                  onChange={(e) => setIsPeriodicRenewal(e.target.checked)}
                  className="rounded border-slate-300"
                />
                این گزارش جهت تمدید / گزارش دوره‌ای مهارت قبلاً احرازشده است
              </label>
              <button
                type="button"
                onClick={handleClassify}
                disabled={isClassifying}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#000b58] px-4 py-2 text-xs font-bold text-white hover:bg-[#0b1b7a] disabled:opacity-60 transition-colors"
              >
                {isClassifying ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {isClassifying ? 'در حال تشخیص از کاتالوگ...' : 'تشخیص هوشمند مسیر مهارت و مدارک'}
              </button>
            </div>
          </div>

          {/* Step 2-8: Classification result + checklist + user confirmation */}
          {classification && (
            <div className="rounded-xl border border-[#cde0f5] bg-[#f8fbff] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-[#000b58] px-2.5 py-1 text-[11px] font-bold text-white">
                    {classification.skillId}
                  </span>
                  <span className="text-sm font-extrabold text-[#000b58]">
                    {classification.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-bold">
                    اطمینان تشخیص: {Math.round(classification.confidence * 100)}٪
                  </span>
                  <span className="text-[11px] text-[#64748b]">
                    {engineUsed === 'ai_constrained' ? 'هوش مصنوعی مقید به کاتالوگ' : 'موتور وزن‌دار کاتالوگ'}
                  </span>
                </div>
              </div>

              {/* 5-part path */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-white border border-[#e2e8f0] p-2">
                  <div className="text-[10px] text-[#64748b]">۱. نقش</div>
                  <div className="font-bold text-[#0f172a]">{classification.role}</div>
                </div>
                <div className="rounded-lg bg-white border border-[#e2e8f0] p-2">
                  <div className="text-[10px] text-[#64748b]">۲. حوزه تخصصی</div>
                  <div className="font-bold text-[#0f172a]">{classification.domain || '—'}</div>
                </div>
                <div className="rounded-lg bg-white border border-[#e2e8f0] p-2">
                  <div className="text-[10px] text-[#64748b]">۳. تخصص</div>
                  <div className="font-bold text-[#0f172a]">{classification.specialty || '—'}</div>
                </div>
                <div className="rounded-lg bg-white border border-[#e2e8f0] p-2">
                  <div className="text-[10px] text-[#64748b]">۴. گرایش / مهارت</div>
                  <div className="font-bold text-[#0f172a]">{classification.tendency || '—'}</div>
                </div>
              </div>

              {/* Extracted evidence */}
              {classification.evidence.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[#475569] font-semibold">شواهد استخراج‌شده:</span>
                  {classification.evidence.map((ev, idx) => (
                    <span
                      key={idx}
                      className="rounded-full bg-white border border-[#cbd5e1] px-2.5 py-0.5 text-[11px] text-[#1e293b]"
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              )}

              {/* Follow-up question if ambiguous */}
              {classification.follow_up_question && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold mb-0.5">سؤال تکمیلی برای رفع ابهام:</div>
                    <p>{classification.follow_up_question}</p>
                  </div>
                </div>
              )}

              {/* Close alternatives */}
              {classification.alternatives && classification.alternatives.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#475569]">
                    گزینه‌های نزدیک (در صورت نیاز می‌توانید مسیر را تغییر دهید):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {classification.alternatives.map((alt) => (
                      <button
                        key={alt.skillId}
                        type="button"
                        onClick={() => handleSelectAlternative(alt)}
                        className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1 text-[11px] text-[#1e293b] hover:border-[#000b58] hover:text-[#000b58] transition-colors"
                      >
                        {alt.label} ({alt.role}) · {Math.round(alt.confidence * 100)}٪
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Role-specific required report checklist */}
              <div className="rounded-xl border border-[#d8e3f0] bg-white p-3 space-y-2">
                <div className="text-xs font-extrabold text-[#000b58]">
                  گزارش و مدارک موردنیاز نقش «{classification.role}»
                  {roleTemplate ? ` — ${roleTemplate.mainReportTitle}` : ''}
                </div>
                <ul className="list-disc pr-5 space-y-1 text-xs text-[#334155]">
                  {classification.required_report.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
                {roleTemplate?.verificationNote && (
                  <p className="text-[11px] text-[#64748b] pt-1 border-t border-slate-100">
                    معیار بررسی کارشناس: {roleTemplate.verificationNote}
                  </p>
                )}
              </div>

              {/* Privacy notice */}
              {privacyNotice && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 text-[11px] text-rose-900">
                  <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{privacyNotice}</span>
                </div>
              )}

              {/* Contribution & links note */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1e293b]">
                  توضیح نقش و میزان مشارکت شما + لینک مدارک یا پیوست‌ها
                </label>
                <textarea
                  value={contributionNote}
                  onChange={(e) => setContributionNote(e.target.value)}
                  rows={2}
                  placeholder="لینک آثار/کانال/پروژه و شرح دقیق نقش خود را بنویسید (در صورت ارائه گزارش مشترک چند مهارت، پیوست هر مهارت را مشخص کنید)..."
                  className="w-full rounded-xl border border-[#cfd9e8] bg-white px-3 py-2 text-xs text-[#0f172a] focus:border-[#000b58] focus:outline-none"
                />
              </div>

              {/* Step 8: User confirmation */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#dbe6f3]">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0f172a] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userConfirmed}
                    onChange={(e) => setUserConfirmed(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  مسیر مهارت پیشنهادی و شرح مدارک را بررسی و تأیید می‌کنم (ارسال به کارشناس)
                </label>
                <button
                  type="button"
                  onClick={handleSubmitDossier}
                  disabled={!userConfirmed || isSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                  {isSubmitting ? 'در حال ثبت...' : 'تأیید و ارسال پرونده برای کارشناس'}
                </button>
              </div>
            </div>
          )}

          {/* User's submitted smart dossier cases */}
          {myCases.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-xs font-extrabold text-[#334155]">
                پرونده‌های هوشمند ارسال‌شده شما ({myCases.length})
              </div>
              <div className="space-y-2">
                {myCases.map((c) => {
                  const badge = INITIAL_STATUS_META[c.initialVerificationStatus] || INITIAL_STATUS_META.pending;
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[#e2e8f0] bg-slate-50/70 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-[#000b58]">
                          {c.id} · {c.userLabel} ({c.role})
                        </div>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748b]">
                        مسیر: {c.role} ← {c.domain} ← {c.specialty} ← {c.tendency}
                      </div>
                      {c.missingDocumentsNote && (
                        <div className="rounded-lg bg-orange-50 border border-orange-200 px-2.5 py-1.5 text-[11px] text-orange-900">
                          <strong>مدرک ناقص / مورد اصلاح:</strong> {c.missingDocumentsNote}
                        </div>
                      )}
                      {c.finalScore !== null && (
                        <div className="flex items-center gap-2 text-[11px] text-emerald-800 font-bold">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          امتیاز عملکرد وزن‌دار: {c.finalScore} / ۱۰۰ — سطح: {c.levelLabel} (سطح {c.grade === 'A' ? 'الف' : c.grade === 'B' ? 'ب' : c.grade === 'C' ? 'ج' : 'د'})
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
