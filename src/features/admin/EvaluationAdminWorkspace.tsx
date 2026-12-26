import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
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
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { formatPhoneDisplay, toPersianDigits } from '../../lib/normalization';
import {
  calculateSkillValidityFormula,
  computeEvaluationLifecycle,
  computeTotalCriteriaScore,
  CURRENT_SKILL_EVALUATION_RUBRIC_VERSION,
  DEFAULT_SKILL_CRITERIA,
  GRADE_DEFAULT_CRITERIA,
  normalizeSkillCriteria,
  SKILL_CRITERIA_DEFINITIONS,
  suggestGradeFromScore,
} from '../../lib/skill-evaluation';
import { getReferenceCatalogValue } from '../../services/catalog.service';
import {
  fetchExplorePeerEvaluationsFromDb,
  fetchRenewalNotificationsFromDb,
  saveSkillEvaluationToDb,
  sendSkillRenewalReminderFromAdmin,
} from '../../services/state-sync.service';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { UserPeerEvaluationsPanel } from './UserPeerEvaluationsPanel';
import { DistributorEvaluationDesk } from './DistributorEvaluationDesk';
import { Amin1405ReportDesk } from './Amin1405ReportDesk';
import { SmartDossierExpertQueuePanel } from './SmartDossierExpertQueuePanel';
import {
  ActivityRenewalNotification,
  AdminVerificationItem,
  SkillEvaluationCriteriaScores,
  SkillEvaluationGrade,
  SkillEvaluationRecord,
  SkillEvaluationStore,
} from '../../types/admin';
import { renderPlatformIcon } from '../activity-registration/LinkActivityIntroSection';

interface EvaluationAdminWorkspaceProps {
  allSkillItems: AdminVerificationItem[];
  evaluations: SkillEvaluationStore;
  reviewerName: string;
  onEvaluationUpdated: (itemId: string, record: SkillEvaluationRecord) => void;
  onJumpToVerification: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

type GradeFilter = 'all' | SkillEvaluationGrade;

export interface SkillGradeMeta {
  grade: SkillEvaluationGrade;
  shortLabel: string;
  fullLabel: string;
  subtitle: string;
  scoreRangeLabel: string;
  badgeClass: string;
  activeButtonClass: string;
  cardBorderClass: string;
  accentTextClass: string;
}

export const SKILL_GRADE_META: Record<SkillEvaluationGrade, SkillGradeMeta> = {
  A: {
    grade: 'A',
    shortLabel: 'الف',
    fullLabel: 'سطح الف (ممتاز)',
    subtitle: 'حرفه‌ای، خلاقانه و دارای اثرگذاری مستند',
    scoreRangeLabel: '۸۵ تا ۱۰۰ امتیاز',
    badgeClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
    activeButtonClass: 'border-emerald-600 bg-emerald-600 text-white shadow-xs',
    cardBorderClass: 'border-emerald-200 hover:border-emerald-400',
    accentTextClass: 'text-emerald-700',
  },
  B: {
    grade: 'B',
    shortLabel: 'ب',
    fullLabel: 'سطح ب (پیشرفته)',
    subtitle: 'توانمند، منظم و دارای نمونه‌کارهای قابل اتکا',
    scoreRangeLabel: '۷۰ تا ۸۴ امتیاز',
    badgeClass: 'border-sky-300 bg-sky-50 text-sky-800',
    activeButtonClass: 'border-sky-600 bg-sky-600 text-white shadow-xs',
    cardBorderClass: 'border-sky-200 hover:border-sky-400',
    accentTextClass: 'text-sky-700',
  },
  C: {
    grade: 'C',
    shortLabel: 'ج',
    fullLabel: 'سطح ج (پایه)',
    subtitle: 'قابل قبول در سطح مقدماتی و نیازمند رشد بیشتر',
    scoreRangeLabel: '۵۰ تا ۶۹ امتیاز',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-900',
    activeButtonClass: 'border-amber-500 bg-amber-500 text-white shadow-xs',
    cardBorderClass: 'border-amber-200 hover:border-amber-400',
    accentTextClass: 'text-amber-700',
  },
  D: {
    grade: 'D',
    shortLabel: 'د',
    fullLabel: 'سطح د (رد شده)',
    subtitle: 'مستندات یا کیفیت کار کفایت احراز سطح را ندارد',
    scoreRangeLabel: 'زیر ۵۰ امتیاز (مردود)',
    badgeClass: 'border-rose-300 bg-rose-50 text-rose-800',
    activeButtonClass: 'border-rose-600 bg-rose-600 text-white shadow-xs',
    cardBorderClass: 'border-rose-200 hover:border-rose-400',
    accentTextClass: 'text-rose-700',
  },
  pending: {
    grade: 'pending',
    shortLabel: '؟',
    fullLabel: 'در انتظار سطح‌بندی',
    subtitle: 'مهارت احراز شده و آماده ارزیابی سطح است',
    scoreRangeLabel: 'ارزیابی نشده',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
    activeButtonClass: 'border-slate-600 bg-slate-600 text-white shadow-xs',
    cardBorderClass: 'border-slate-200 hover:border-slate-400',
    accentTextClass: 'text-slate-600',
  },
};

const SELECTABLE_GRADES: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

const FALLBACK_GRADE_NOTE_TEMPLATES: Record<'A' | 'B' | 'C' | 'D', string[]> = {
  A: [
    'بر اساس ۴ مؤلفه کمیت، کیفیت، محتوای دینی-فرهنگی و اقتضائات محیط و مخاطب، مهارت کاربر در سطح الف (ممتاز) ارزیابی و ثبت شد.',
    'تولیدات منظم، کیفیت فنی بالا، عمق محتوای تبلیغی و تناسب دقیق با جامعه هدف، سطح الف را تأیید می‌کند.',
  ],
  B: [
    'کیفیت مهارتی، حجم تولیدات و ارتباط محتوا با تبلیغ دینی در حد مطلوب و توانمند است؛ سطح ب ثبت گردید.',
    'عملکرد کاربر در ۴ مؤلفه ارزیابی قابل اتکا است و با تقویت استمرار کمی امکان ارتقا به سطح الف وجود دارد (سطح ب).',
  ],
  C: [
    'حداقل‌های کمی و کیفی و تناسب محتوایی بر اساس مستندات فعلی قابل قبول است؛ سطح ج (پایه) ثبت شد.',
    'مهارت در سطح پایه ارزیابی شد؛ برای ارتقای سطح، تقویت تکنیک‌های مهارتی و رعایت بیشتر اقتضائات مخاطب توصیه می‌شود (سطح ج).',
  ],
  D: [
    'مستندات، کیفیت مهارتی یا ارتباط محتوایی ارائه‌شده کفایت لازم برای کسب سطح را ندارد؛ در ارزیابی رد شد (سطح د).',
    'بر اساس بررسی ۴ مؤلفه کمیت، کیفیت، محتوا و محیط، شرایط لازم احراز نشد و سطح د (رد شده) ثبت گردید.',
  ],
};

function formatPersianDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const time = d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    const date = d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
    return `${date} · ${time}`;
  } catch {
    return '—';
  }
}

function formatPersianDateOnly(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('fa-IR', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return '—';
  }
}

function formatFileSizeKbFa(sizeKb?: number): string {
  if (!sizeKb || !Number.isFinite(sizeKb)) return '';
  if (sizeKb < 1024) return `${toPersianDigits(Math.round(sizeKb))} کیلوبایت`;
  return `${toPersianDigits((sizeKb / 1024).toFixed(1))} مگابایت`;
}

export const EvaluationAdminWorkspace: React.FC<EvaluationAdminWorkspaceProps> = ({
  allSkillItems,
  evaluations,
  reviewerName,
  onEvaluationUpdated,
  onJumpToVerification,
  onNotify,
}) => {
  const [workspaceTab, setWorkspaceTab] = useState<
    'all_entities' | 'smart_dossier' | 'skills' | 'distributor' | 'amin_report'
  >('all_entities');
  const [peerSummary, setPeerSummary] = useState({ evaluated: 0, total: 0 });

  useEffect(() => {
    void fetchExplorePeerEvaluationsFromDb().then((list) => {
      setPeerSummary((prev) => ({
        evaluated: prev.evaluated || new Set(list.map((e) => `${e.targetType}:${e.targetId}`)).size,
        total: prev.total,
      }));
    });
  }, []);
  const GRADE_NOTE_TEMPLATES = getReferenceCatalogValue<Record<'A' | 'B' | 'C' | 'D', string[]>>(
    'skill_grade_note_templates',
    FALLBACK_GRADE_NOTE_TEMPLATES
  );
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('all');
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<
    'newest' | 'oldest' | 'score_desc' | 'score_asc' | 'remaining_asc' | 'name_asc'
  >('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen]);

  // Draft form state for active inspector item
  const [draftGrade, setDraftGrade] = useState<'A' | 'B' | 'C' | 'D'>('B');
  const [draftCriteria, setDraftCriteria] = useState<SkillEvaluationCriteriaScores>(
    DEFAULT_SKILL_CRITERIA
  );
  const [draftNote, setDraftNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSendingReminder, setIsSendingReminder] = useState(false);
  const [quickSavingId, setQuickSavingId] = useState<string | null>(null);
  const [itemNotifications, setItemNotifications] = useState<ActivityRenewalNotification[]>([]);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  // Stage 2 queue ONLY contains Stage 1 verified skills!
  const verifiedSkillItems = useMemo(
    () => allSkillItems.filter((item) => item.stage === 'skills' && item.status === 'verified'),
    [allSkillItems]
  );

  const stage1PendingSkillsCount = useMemo(
    () => allSkillItems.filter((item) => item.stage === 'skills' && item.status !== 'verified').length,
    [allSkillItems]
  );

  const provinces = useMemo(() => {
    const set = new Set<string>();
    verifiedSkillItems.forEach((item) => {
      if (item.userProvince && item.userProvince !== 'ثبت نشده') {
        set.add(item.userProvince);
      }
    });
    return Array.from(set);
  }, [verifiedSkillItems]);

  const getItemGrade = (itemId: string): SkillEvaluationGrade => {
    const rec = evaluations[itemId];
    return rec?.grade || 'pending';
  };

  const gradeCounts = useMemo(() => {
    const counts: Record<SkillEvaluationGrade | 'total', number> = {
      total: verifiedSkillItems.length,
      pending: 0,
      A: 0,
      B: 0,
      C: 0,
      D: 0,
    };
    for (const item of verifiedSkillItems) {
      const g = getItemGrade(item.id);
      counts[g] += 1;
    }
    return counts;
  }, [verifiedSkillItems, evaluations]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return verifiedSkillItems.filter((item) => {
      const g = getItemGrade(item.id);
      if (gradeFilter !== 'all' && g !== gradeFilter) return false;
      if (provinceFilter !== 'all' && item.userProvince !== provinceFilter) return false;
      if (q) {
        const rec = evaluations[item.id];
        const haystack = [
          item.userFullName,
          item.userPhone,
          item.userProvince,
          item.title,
          item.activityTitle,
          item.subtitle,
          item.latestNote,
          rec?.evaluatorNote || '',
          SKILL_GRADE_META[g].fullLabel,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    }).slice().sort((a, b) => {
      const recA = evaluations[a.id];
      const recB = evaluations[b.id];
      const timeA = Date.parse(recA?.updatedAt || a.submittedAt || '') || 0;
      const timeB = Date.parse(recB?.updatedAt || b.submittedAt || '') || 0;
      switch (sortBy) {
        case 'oldest':
          return timeA - timeB;
        case 'score_desc':
          return (recB?.scorePercent ?? -1) - (recA?.scorePercent ?? -1);
        case 'score_asc':
          return (recA?.scorePercent ?? 999) - (recB?.scorePercent ?? 999);
        case 'remaining_asc': {
          const remA = recA ? computeEvaluationLifecycle(recA).remainingDays ?? 9999 : 9999;
          const remB = recB ? computeEvaluationLifecycle(recB).remainingDays ?? 9999 : 9999;
          return remA - remB;
        }
        case 'name_asc':
          return (a.userFullName || '').localeCompare(b.userFullName || '', 'fa');
        case 'newest':
        default:
          return timeB - timeA;
      }
    });
  }, [verifiedSkillItems, evaluations, gradeFilter, provinceFilter, sortBy, searchQuery]);

  const activeItem = useMemo(() => {
    if (selectedItemId) {
      const found = verifiedSkillItems.find((i) => i.id === selectedItemId);
      if (found) return found;
    }
    return filteredItems[0] || null;
  }, [verifiedSkillItems, filteredItems, selectedItemId]);

  const activeIndex = useMemo(() => {
    if (!activeItem) return -1;
    return filteredItems.findIndex((i) => i.id === activeItem.id);
  }, [activeItem, filteredItems]);

  const activeEvaluation = activeItem ? evaluations[activeItem.id] || null : null;

  // Hydrate form when active item or its saved record changes
  useEffect(() => {
    if (!activeItem) return;
    const saved = evaluations[activeItem.id];
    if (saved && saved.grade !== 'pending') {
      setDraftGrade(saved.grade);
      if ((saved.rubricVersion ?? 1) === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION) {
        const norm = normalizeSkillCriteria(
          saved.criteriaScores as unknown as Record<string, unknown>,
          CURRENT_SKILL_EVALUATION_RUBRIC_VERSION
        );
        const hasNonZero =
          norm.quantity + norm.quality + norm.content + norm.environment > 0;
        setDraftCriteria(hasNonZero ? norm : GRADE_DEFAULT_CRITERIA[saved.grade]);
      } else {
        setDraftCriteria(GRADE_DEFAULT_CRITERIA[saved.grade]);
      }
      setDraftNote(saved.evaluatorNote || '');
    } else {
      setDraftGrade('B');
      setDraftCriteria(DEFAULT_SKILL_CRITERIA);
      setDraftNote('');
    }
  }, [activeItem?.id, activeEvaluation?.updatedAt]);

  // Fetch notification log for selected skill item
  useEffect(() => {
    if (!activeItem) {
      setItemNotifications([]);
      return;
    }
    let cancelled = false;
    void fetchRenewalNotificationsFromDb({ itemId: activeItem.id, limit: 15 }).then((list) => {
      if (!cancelled) setItemNotifications(list);
    });
    return () => {
      cancelled = true;
    };
  }, [activeItem?.id, activeEvaluation?.updatedAt]);

  const totalScore = computeTotalCriteriaScore(draftCriteria);
  const suggestedGrade = suggestGradeFromScore(totalScore);
  const draftValidityFormula = calculateSkillValidityFormula(draftGrade, totalScore);

  const handleCriteriaChange = (key: keyof SkillEvaluationCriteriaScores, value: number) => {
    const maxPoints =
      SKILL_CRITERIA_DEFINITIONS.find((criterion) => criterion.key === key)?.maxPoints || 0;
    const clamped = Math.max(0, Math.min(maxPoints, Math.round(value)));
    const nextCriteria: SkillEvaluationCriteriaScores = {
      ...draftCriteria,
      [key]: clamped,
    };
    setDraftCriteria(nextCriteria);
    setDraftGrade(suggestGradeFromScore(computeTotalCriteriaScore(nextCriteria)));
  };

  const handleSelectGradeButton = (grade: 'A' | 'B' | 'C' | 'D') => {
    setDraftGrade(grade);
    const currentSuggested = suggestGradeFromScore(computeTotalCriteriaScore(draftCriteria));
    if (currentSuggested !== grade) {
      setDraftCriteria(GRADE_DEFAULT_CRITERIA[grade]);
    }
  };

  const handleSubmitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem || isSaving) return;

    setIsSaving(true);
    try {
      const saved = await saveSkillEvaluationToDb(activeItem.id, {
        cardId: activeItem.evidence.relatedCard?.id || '',
        userId: activeItem.userId,
        userPhone: activeItem.userPhone,
        skillName: activeItem.title,
        activityTitle: activeItem.activityTitle,
        grade: draftGrade,
        scorePercent: totalScore,
        rubricVersion: CURRENT_SKILL_EVALUATION_RUBRIC_VERSION,
        criteriaScores: draftCriteria,
        evaluatorNote: draftNote.trim(),
        evaluatedBy: reviewerName,
      });

      if (!saved) {
        onNotify('error', 'خطا در ثبت سطح ارزیابی', 'ارتباط با دیتابیس برقرار نشد.');
        return;
      }

      onEvaluationUpdated(activeItem.id, saved);
      const refreshedNotifs = await fetchRenewalNotificationsFromDb({
        itemId: activeItem.id,
        limit: 15,
      });
      setItemNotifications(refreshedNotifs);

      const validityMsg =
        saved.validityDays > 0
          ? ` · اعتبار فعال: ${toPersianDigits(saved.validityDays)} روز (اعلان در ۳ کانال ارسال شد)`
          : '';
      onNotify(
        draftGrade === 'D' ? 'info' : 'success',
        `${SKILL_GRADE_META[draftGrade].fullLabel} ثبت شد`,
        `مهارت «${activeItem.title}» برای ${activeItem.userFullName} با امتیاز ${toPersianDigits(
          totalScore
        )} از ۱۰۰ ذخیره شد${validityMsg}`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickGrade = async (item: AdminVerificationItem, grade: 'A' | 'B' | 'C' | 'D') => {
    if (quickSavingId) return;
    setQuickSavingId(item.id);
    try {
      const existing = evaluations[item.id];
      const existingNorm = existing?.criteriaScores
        ? normalizeSkillCriteria(
            existing.criteriaScores as unknown as Record<string, unknown>,
            existing.rubricVersion ?? 1
          )
        : null;
      const criteria =
        existing?.grade === grade &&
        (existing.rubricVersion ?? 1) === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION &&
        existingNorm &&
        computeTotalCriteriaScore(existingNorm, CURRENT_SKILL_EVALUATION_RUBRIC_VERSION) > 0
          ? existingNorm
          : GRADE_DEFAULT_CRITERIA[grade];
      const score = computeTotalCriteriaScore(criteria);
      const saved = await saveSkillEvaluationToDb(item.id, {
        cardId: item.evidence.relatedCard?.id || '',
        userId: item.userId,
        userPhone: item.userPhone,
        skillName: item.title,
        activityTitle: item.activityTitle,
        grade,
        scorePercent: score,
        rubricVersion: CURRENT_SKILL_EVALUATION_RUBRIC_VERSION,
        criteriaScores: criteria,
        evaluatorNote: existing?.evaluatorNote || GRADE_NOTE_TEMPLATES[grade][0],
        evaluatedBy: reviewerName,
      });
      if (!saved) {
        onNotify('error', 'خطا در ذخیره سریع سطح', 'لطفاً دوباره تلاش کنید.');
        return;
      }
      onEvaluationUpdated(item.id, saved);
      onNotify(
        grade === 'D' ? 'info' : 'success',
        `${SKILL_GRADE_META[grade].fullLabel} ثبت شد`,
        saved.validityDays > 0
          ? `مهارت «${item.title}» (${item.userFullName}) · اعتبار ${toPersianDigits(
              saved.validityDays
            )} روز`
          : `مهارت «${item.title}» (${item.userFullName})`
      );
    } finally {
      setQuickSavingId(null);
    }
  };

  const handleSendPreExpiryReminder = async () => {
    if (!activeItem || !activeEvaluation || isSendingReminder) return;
    setIsSendingReminder(true);
    try {
      const res = await sendSkillRenewalReminderFromAdmin(activeItem.id, reviewerName);
      if (!res) {
        onNotify('error', 'خطا در ارسال یادآوری استمرار', 'لطفاً ابتدا سطح الف، ب یا ج را ثبت کنید.');
        return;
      }
      onEvaluationUpdated(activeItem.id, res.evaluation);
      const refreshed = await fetchRenewalNotificationsFromDb({
        itemId: activeItem.id,
        limit: 15,
      });
      setItemNotifications(refreshed);
      onNotify(
        'success',
        'یادآوری استمرار فعالیت (بله / خیر) ارسال شد',
        'اعلان درون‌برنامه‌ای، پیامک و پیام ربات شبکه اجتماعی برای کاربر ثبت گردید و در پروفایل او قابل پاسخ‌گویی است.'
      );
    } finally {
      setIsSendingReminder(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'شناسه مهارت',
      'نام کاربر',
      'استان',
      'تلفن همراه',
      'عنوان مهارت',
      'فعالیت مرتبط',
      'نسخه معیار',
      'سطح ارزیابی',
      'امتیاز کل (از ۱۰۰)',
      '۱- کمیت (از ۲۵)',
      '۲- کیفیت (از ۱۵)',
      '۳- محتوا (از ۳۰)',
      '۴- محیط (از ۳۰)',
      'مدت اعتبار (روز)',
      'روز باقی‌مانده',
      'وضعیت چرخه فعالیت',
      'توضیحات ارزیاب',
      'ارزیاب',
      'آخرین بروزرسانی',
    ];
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredItems.map((item) => {
      const rec = evaluations[item.id];
      const grade = rec?.grade || 'pending';
      const rubricVersion = rec?.rubricVersion ?? 1;
      const norm = rec
        ? normalizeSkillCriteria(
            rec.criteriaScores as unknown as Record<string, unknown>,
            rubricVersion
          )
        : null;
      const lifecycle = rec ? computeEvaluationLifecycle(rec) : null;
      const statusFa = !lifecycle
        ? 'ارزیابی نشده'
        : lifecycle.isStagnantClosed
        ? 'راکد و بسته‌شده'
        : lifecycle.effectiveStatus === 'expiring_soon'
        ? 'نزدیک به پایان مهلت'
        : lifecycle.effectiveStatus === 'expired'
        ? 'منقضی‌شده'
        : lifecycle.effectiveStatus === 'rejected'
        ? 'رد شده'
        : 'فعال';

      return [
        item.id,
        item.userFullName,
        item.userProvince,
        item.userPhone,
        item.title,
        item.activityTitle,
        rubricVersion === CURRENT_SKILL_EVALUATION_RUBRIC_VERSION ? '۲ (جدید)' : '۱ (قدیمی)',
        SKILL_GRADE_META[grade].fullLabel,
        rec?.scorePercent ?? '',
        norm?.quantity ?? '',
        norm?.quality ?? '',
        norm?.content ?? '',
        norm?.environment ?? '',
        lifecycle?.validityDays ?? '',
        lifecycle?.remainingDays ?? '',
        statusFa,
        rec?.evaluatorNote ?? '',
        rec?.evaluatedBy ?? '',
        rec?.updatedAt ?? '',
      ]
        .map(escapeCell)
        .join(',');
    });
    const csv = '\uFEFF' + [header.map(escapeCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eshragh-skill-evaluations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(
      'success',
      'خروجی CSV میز ارزیابی دانلود شد',
      `${toPersianDigits(filteredItems.length)} ردیف مهارتی`
    );
  };

  const handleNavigate = (dir: 'prev' | 'next') => {
    if (filteredItems.length === 0 || activeIndex < 0) return;
    const nextIdx =
      dir === 'prev'
        ? (activeIndex - 1 + filteredItems.length) % filteredItems.length
        : (activeIndex + 1) % filteredItems.length;
    setSelectedItemId(filteredItems[nextIdx].id);
  };

  const renderInspectorContent = (isDrawer = false) => {
    if (!activeItem) {
      return (
        <div className="flex h-full min-h-[380px] flex-col items-center justify-center p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-ui-primary-soft text-brand-primary">
            <Award className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-brand-primary">
            مهارتی برای ارزیابی انتخاب نشده است
          </h3>
          <p className="mt-1 max-w-[290px] text-xs text-status-gray leading-6">
            روی هر مهارت احرازشده کلیک کنید تا محصولات تولیدی، لینک‌ها، پیوست‌ها و ابزار سطح‌بندی
            بر اساس ۴ مؤلفه (کمیت، کیفیت، محتوا و محیط) اینجا نمایش داده شود.
          </p>
        </div>
      );
    }

    const currentSavedGrade = getItemGrade(activeItem.id);
    const currentGradeMeta = SKILL_GRADE_META[currentSavedGrade];
    const activeLifecycle = activeEvaluation
      ? computeEvaluationLifecycle(activeEvaluation)
      : null;
    const relatedCard = activeItem.evidence.relatedCard;
    const relatedEnvs = activeItem.evidence.relatedEnvironments || [];
    const relatedAttachments = activeItem.evidence.relatedAttachments || [];
    const relatedSamples = activeItem.evidence.relatedSamples || [];
    const hasSupportingMaterial =
      Boolean(relatedCard) ||
      relatedEnvs.length > 0 ||
      relatedAttachments.length > 0 ||
      relatedSamples.length > 0 ||
      Boolean(activeItem.evidence.url) ||
      Boolean(activeItem.evidence.documentName);

    return (
      <div className="flex h-full flex-col bg-brand-surface">
        {/* Top Inspector Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-ui-border px-4 py-3 bg-brand-surface">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
              <Award className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-status-gray">
                مرحله ۲ · پرونده سطح‌بندی و اعتبار مهارت
              </div>
              <div className="text-xs font-bold text-brand-primary truncate">
                {activeItem.title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('prev')}
              disabled={filteredItems.length <= 1}
              aria-label="مهارت قبلی"
              className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-ui-border text-brand-text hover:bg-ui-subtle disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="px-1.5 text-[11px] font-bold text-status-gray tabular-nums">
              {toPersianDigits(activeIndex + 1)} / {toPersianDigits(filteredItems.length)}
            </span>
            <button
              type="button"
              onClick={() => handleNavigate('next')}
              disabled={filteredItems.length <= 1}
              aria-label="مهارت بعدی"
              className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-ui-border text-brand-text hover:bg-ui-subtle disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {isDrawer && (
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="بستن پنل ارزیابی"
                className="ms-1 flex h-8 w-8 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* User + Current Grade + Active Validity Summary */}
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-brand-primary text-xs font-extrabold text-brand-surface">
                  {activeItem.userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-brand-primary truncate">
                    {activeItem.userFullName}
                  </div>
                  <div className="text-[11px] text-status-gray truncate">
                    {activeItem.userProvince} ·{' '}
                    <span dir="ltr">{formatPhoneDisplay(activeItem.userPhone)}</span>
                  </div>
                </div>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-[8px] border px-2.5 py-1 text-[11px] font-extrabold ${currentGradeMeta.badgeClass}`}
              >
                {currentSavedGrade === 'D' ? (
                  <XCircle className="h-3.5 w-3.5" />
                ) : currentSavedGrade === 'pending' ? (
                  <Clock className="h-3.5 w-3.5" />
                ) : (
                  <Award className="h-3.5 w-3.5" />
                )}
                <span>{currentGradeMeta.fullLabel}</span>
              </span>
            </div>

            {/* Live Validity & Active Days Monitor for Admin */}
            {activeEvaluation && activeLifecycle && ['A', 'B', 'C'].includes(activeEvaluation.grade) && (
              <div
                className={`rounded-[10px] border p-2.5 text-[11px] space-y-2 ${
                  activeLifecycle.isStagnantClosed
                    ? 'border-rose-200 bg-rose-50 text-rose-900'
                    : activeLifecycle.needsRenewalAction
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-sky-200 bg-sky-50/80 text-sky-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-extrabold">
                    <CalendarClock className="h-4 w-4 shrink-0" />
                    {activeLifecycle.isStagnantClosed ? (
                      <span>کارت فعالیت راکد و بسته‌شده (پاسخ «خیر» کاربر)</span>
                    ) : activeLifecycle.remainingDays > 0 ? (
                      <span>
                        این نقش-مهارت در این فعالیت تا{' '}
                        {toPersianDigits(activeLifecycle.remainingDays)} روز دیگر فعال است
                      </span>
                    ) : (
                      <span>مهلت اعتبار به پایان رسیده (در انتظار تعیین وضعیت)</span>
                    )}
                  </span>
                  <span className="text-[10px] font-bold tabular-nums opacity-85">
                    کل دوره: {toPersianDigits(activeLifecycle.validityDays)} روز
                  </span>
                </div>

                {!activeLifecycle.isStagnantClosed && (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/80">
                      <div
                        className={`h-full rounded-full transition-all ${
                          activeLifecycle.needsRenewalAction ? 'bg-amber-500' : 'bg-sky-600'
                        }`}
                        style={{ width: `${activeLifecycle.progressPercent}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-90">
                      <span>
                        پایان اعتبار: {formatPersianDateOnly(activeLifecycle.validUntilIso)}
                      </span>
                      <span>
                        یادآوری خودکار: {toPersianDigits(activeLifecycle.reminderDaysBefore)} روز مانده به پایان
                      </span>
                      {activeEvaluation.renewalCount > 0 && (
                        <span className="font-bold text-emerald-700">
                          تمدید استمرار: {toPersianDigits(activeEvaluation.renewalCount)} نوبت
                        </span>
                      )}
                    </div>
                  </>
                )}

                {activeEvaluation.continuationNote && (
                  <div className="rounded-[7px] bg-white/80 px-2 py-1.5 text-[10px] text-brand-text">
                    <span className="font-bold text-brand-primary">آخرین گزارش ادامه فعالیت کاربر: </span>
                    {activeEvaluation.continuationNote}
                  </div>
                )}

                {/* Admin Trigger Reminder Button */}
                {!activeLifecycle.isStagnantClosed && (
                  <div className="pt-1 flex items-center justify-between gap-2 border-t border-black/10">
                    <span className="text-[10px] opacity-85">
                      ارسال پیام استعلام استمرار (بله / خیر) در ۳ کانال:
                    </span>
                    <button
                      type="button"
                      disabled={isSendingReminder}
                      onClick={() => void handleSendPreExpiryReminder()}
                      className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-brand-primary px-2.5 text-[10px] font-bold text-white hover:opacity-95 disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      <span>
                        {isSendingReminder ? 'در حال ارسال...' : 'ارسال یادآوری استمرار'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Stage 1 verification badge */}
            <div className="flex items-start gap-2 rounded-[8px] border border-emerald-200 bg-emerald-50/75 px-2.5 py-2 text-[11px] text-emerald-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-bold">احرازشده در مرحله ۱ (میز احراز)</div>
                <div className="text-emerald-800 leading-5">
                  {activeItem.latestNote || 'این مهارت در مرحله اول توسط کارشناس احراز شده است.'}
                </div>
              </div>
            </div>
          </div>

          {/* Section 1: Linked Evidence & Supporting Products */}
          <div className="rounded-[12px] border border-brand-primary/20 bg-brand-surface p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <Layers className="h-4 w-4 text-brand-tertiary" />
                <span>مستندات، محصولات و فعالیت‌های مرتبط جهت سطح‌بندی</span>
              </span>
              <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary tabular-nums">
                {toPersianDigits(
                  relatedEnvs.length + relatedAttachments.length + relatedSamples.length
                )}{' '}
                سند
              </span>
            </div>

            {!hasSupportingMaterial && (
              <div className="flex items-start gap-2 rounded-[9px] border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 leading-5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  برای این مهارت هیچ لینک رسانه، نمونه‌کار یا فایل پیوستی در پرونده ثبت نشده است.
                  در صورت نبود شواهد کافی، می‌توانید سطح «ج» یا «د (رد شده)» را ثبت کنید.
                </div>
              </div>
            )}

            {/* Linked Activity Card */}
            {relatedCard && (
              <div className="rounded-[10px] border border-ui-border bg-ui-subtle/50 p-3 space-y-2">
                <div className="flex items-start gap-2.5">
                  {relatedCard.coverImageDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          src: relatedCard.coverImageDataUrl!,
                          title: relatedCard.title,
                          subtitle: `کارت فعالیت ${activeItem.userFullName}`,
                        })
                      }
                      className="h-14 w-16 shrink-0 overflow-hidden rounded-[8px] border border-ui-border bg-brand-surface hover:opacity-90"
                      title="بزرگ‌نمایی تصویر فعالیت"
                    >
                      <img
                        src={relatedCard.coverImageDataUrl}
                        alt={relatedCard.title}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[10px] font-bold text-brand-tertiary">کارت فعالیت مرتبط</div>
                    <div className="text-xs font-bold text-brand-primary leading-5">
                      {relatedCard.title}
                    </div>
                    {relatedCard.summary && (
                      <p className="text-[11px] text-brand-text leading-5">{relatedCard.summary}</p>
                    )}
                  </div>
                </div>

                {activeItem.evidence.userActivityDescription && (
                  <div className="rounded-[8px] border border-ui-border bg-brand-surface p-2 text-[11px] leading-5 text-brand-text">
                    <span className="font-bold text-brand-primary">شرح کاربر: </span>
                    {activeItem.evidence.userActivityDescription}
                  </div>
                )}

                {relatedCard.detectedRoles && relatedCard.detectedRoles.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {relatedCard.detectedRoles.map((role) => (
                      <span
                        key={role}
                        className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary"
                      >
                        نقش: {role}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Linked Media Environments / Real Channels */}
            {relatedEnvs.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-primary">
                  <Link2 className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>محیط‌ها و کانال‌های واقعی ارائه‌شده ({toPersianDigits(relatedEnvs.length)})</span>
                </div>
                <div className="space-y-1.5">
                  {relatedEnvs.map((env) => (
                    <div
                      key={env.id}
                      className="rounded-[9px] border border-ui-border bg-ui-subtle/40 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="shrink-0 text-brand-primary">
                            {renderPlatformIcon(env.platform)}
                          </span>
                          <span className="font-bold text-brand-primary truncate">
                            {env.title || env.handleOrDomain || env.platformLabel}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            env.verificationStatus === 'verified'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {env.verificationStatus === 'verified' ? 'مالکیت احرازشده' : 'در بررسی مالکیت'}
                        </span>
                      </div>

                      {env.url && (
                        <a
                          href={env.url.startsWith('http') ? env.url : `https://${env.url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-tertiary hover:underline break-all"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span>{env.url}</span>
                        </a>
                      )}

                      {(env.metrics?.membersCount ||
                        env.metrics?.avgViewsLast30Posts ||
                        env.metrics?.avgPostsLastWeek) && (
                        <div className="flex flex-wrap gap-2 pt-1 text-[10px] text-status-gray">
                          {env.metrics?.membersCount && (
                            <span>مخاطب: {toPersianDigits(env.metrics.membersCount)}</span>
                          )}
                          {env.metrics?.avgViewsLast30Posts && (
                            <span>
                              بازدید میانگین: {toPersianDigits(env.metrics.avgViewsLast30Posts)}
                            </span>
                          )}
                          {env.metrics?.avgPostsLastWeek && (
                            <span>
                              انتشار هفتگی: {toPersianDigits(env.metrics.avgPostsLastWeek)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Linked Uploaded Attachments */}
            {relatedAttachments.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-primary">
                  <Paperclip className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>فایل‌ها و پیوست‌های مهارتی ({toPersianDigits(relatedAttachments.length)})</span>
                </div>
                <div className="space-y-1.5">
                  {relatedAttachments.map((att) => {
                    const Icon =
                      att.category === 'image'
                        ? ImageIcon
                        : att.category === 'video'
                        ? FileVideo
                        : att.category === 'audio'
                        ? FileAudio
                        : FileText;
                    return (
                      <div
                        key={att.id}
                        className="rounded-[9px] border border-ui-border bg-ui-subtle/40 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary min-w-0">
                            <Icon className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                            <span className="truncate">{att.name}</span>
                          </span>
                          <span className="shrink-0 text-[10px] text-status-gray">
                            {[
                              formatFileSizeKbFa(att.sizeKb),
                              att.dimensionsLabel,
                              att.durationLabel,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </div>
                        {att.textExcerpt && (
                          <p className="text-[11px] text-status-gray leading-5 line-clamp-3">
                            {att.textExcerpt}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Portfolio Samples */}
            {relatedSamples.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-primary">
                  <Sparkles className="h-3.5 w-3.5 text-brand-gold" />
                  <span>نمونه‌کارها و محصولات تولیدی ({toPersianDigits(relatedSamples.length)})</span>
                </div>
                <div className="space-y-1.5">
                  {relatedSamples.map((sample) => {
                    const looksLikeUrl =
                      sample.urlOrFileName.startsWith('http://') ||
                      sample.urlOrFileName.startsWith('https://');
                    return (
                      <div
                        key={sample.id}
                        className="flex items-center justify-between gap-2 rounded-[9px] border border-ui-border bg-ui-subtle/40 px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-brand-primary truncate">{sample.title}</div>
                          <div className="text-[10px] text-status-gray truncate">
                            {sample.type === 'link' ? 'لینک محصول' : 'فایل نمونه‌کار'} ·{' '}
                            {sample.urlOrFileName}
                          </div>
                        </div>
                        {looksLikeUrl && (
                          <a
                            href={sample.urlOrFileName}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[7px] border border-brand-primary/25 bg-brand-surface px-2 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>مشاهده</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Section 2: 4-Component Evaluation Form (کمیت · کیفیت · محتوا · محیط) */}
          <form
            onSubmit={handleSubmitEvaluation}
            className="rounded-[12px] border border-ui-border bg-brand-surface p-3.5 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <Award className="h-4 w-4 text-brand-gold" />
                <span>فرم ارزیابی ۴ مؤلفه‌ای و تعیین سطح مهارت</span>
              </span>
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                <span className="text-status-gray">امتیاز کل:</span>
                <span className="rounded-[6px] bg-ui-primary-soft px-2 py-0.5 text-brand-primary tabular-nums">
                  {toPersianDigits(totalScore)} / ۱۰۰
                </span>
              </div>
            </div>

            {activeEvaluation &&
              (activeEvaluation.rubricVersion ?? 1) !==
                CURRENT_SKILL_EVALUATION_RUBRIC_VERSION && (
                <div
                  role="status"
                  className="rounded-[9px] border border-amber-300 bg-amber-50 p-2.5 text-[11px] leading-5 text-amber-900"
                >
                  ارزیابی ثبت‌شده با معیارهای نسخهٔ قدیمی نگه‌داری شده است. این فرم از معیارهای
                  جدید استفاده می‌کند؛ با ثبت ارزیابی جدید، جزئیات ارزیابی قبلی نیز در تاریخچه
                  حفظ می‌شود.
                </div>
              )}

            {/* Exact 4 Criteria Sliders: 1-کمیت, 2-کیفیت, 3-محتوا, 4-محیط */}
            <div className="space-y-3">
              {SKILL_CRITERIA_DEFINITIONS.map((criterion) => {
                const value = draftCriteria[criterion.key];
                return (
                  <div
                    key={criterion.key}
                    className="rounded-[9px] border border-ui-border/80 bg-ui-subtle/35 p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label
                        htmlFor={`eval-${criterion.key}`}
                        className="font-extrabold text-brand-primary"
                      >
                        {criterion.label}
                      </label>
                      <span className="font-extrabold text-brand-primary tabular-nums text-[11px] rounded-[6px] bg-brand-surface border border-ui-border px-2 py-0.5">
                        {toPersianDigits(value)} / {toPersianDigits(criterion.maxPoints)}
                      </span>
                    </div>
                    <input
                      id={`eval-${criterion.key}`}
                      type="range"
                      min={0}
                      max={criterion.maxPoints}
                      step={1}
                      value={value}
                      onChange={(e) => handleCriteriaChange(criterion.key, Number(e.target.value))}
                      className="w-full accent-brand-primary cursor-pointer h-1.5 rounded-lg"
                    />
                    <div className="text-[10px] text-status-gray leading-4">{criterion.hint}</div>
                  </div>
                );
              })}

              {/* Suggested Grade + Live Validity Formula Preview */}
              <div className="rounded-[10px] border border-brand-primary/20 bg-ui-primary-soft/50 p-2.5 text-[11px] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-brand-text font-medium">
                    سطح پیشنهادی ({toPersianDigits(totalScore)} از ۱۰۰):
                  </span>
                  <span
                    className={`inline-flex items-center rounded-[6px] border px-2 py-0.5 font-extrabold ${SKILL_GRADE_META[suggestedGrade].badgeClass}`}
                  >
                    {SKILL_GRADE_META[suggestedGrade].fullLabel}
                  </span>
                </div>
                <div className="flex items-start gap-1.5 text-[10px] text-brand-primary leading-5 border-t border-brand-primary/15 pt-1.5">
                  <CalendarClock className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>
                    {draftValidityFormula.validityDays > 0 ? (
                      <>
                        <strong>فرمول اعتبار فعال:</strong> این فعالیت تا{' '}
                        <strong>{toPersianDigits(draftValidityFormula.validityDays)} روز</strong>{' '}
                        فعال خواهد بود و{' '}
                        <strong>
                          {toPersianDigits(draftValidityFormula.reminderDaysBefore)} روز
                        </strong>{' '}
                        مانده به اتمام، پیام استعلام استمرار (بله/خیر) از طریق اعلان نرم‌افزاری،
                        پیامک و ربات شبکه‌های اجتماعی ارسال می‌شود.
                      </>
                    ) : (
                      draftValidityFormula.formulaDescriptionFa
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Direct 4-Grade Picker: الف / ب / ج / د */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-brand-primary">
                تعیین نهایی سطح مهارت (الف · ب · ج · د رد شده)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SELECTABLE_GRADES.map((g) => {
                  const meta = SKILL_GRADE_META[g];
                  const isSelected = draftGrade === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleSelectGradeButton(g)}
                      className={`flex flex-col items-start rounded-[10px] border p-2.5 text-right transition-all ${
                        isSelected
                          ? meta.activeButtonClass
                          : `bg-brand-surface text-brand-text ${meta.cardBorderClass}`
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-extrabold">{meta.fullLabel}</span>
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${
                            isSelected ? 'bg-white/20 text-white' : meta.badgeClass
                          }`}
                        >
                          {meta.shortLabel}
                        </span>
                      </div>
                      <span
                        className={`mt-1 text-[10px] leading-4 ${
                          isSelected ? 'text-white/90' : 'text-status-gray'
                        }`}
                      >
                        {meta.scoreRangeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Evaluator Note + Quick Templates */}
            <div className="space-y-2">
              <label
                htmlFor="evaluator-note-input"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>جمع‌بندی و دلیل تعیین سطح</span>
              </label>

              <div className="flex flex-wrap gap-1.5">
                {GRADE_NOTE_TEMPLATES[draftGrade].map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setDraftNote(tpl)}
                    className="rounded-[8px] border border-ui-border bg-ui-subtle px-2 py-1 text-[10px] font-medium text-brand-text hover:border-brand-primary/40 hover:bg-ui-primary-soft/50 transition-colors text-right"
                  >
                    + الگوی آماده {toPersianDigits(idx + 1)} ({SKILL_GRADE_META[draftGrade].shortLabel})
                  </button>
                ))}
              </div>

              <textarea
                id="evaluator-note-input"
                rows={3}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="دلیل اعطای سطح (الف، ب، ج) یا علت رد در ارزیابی (سطح د) بر اساس ۴ مؤلفه را بنویسید..."
                className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-2.5 text-xs leading-6 text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface hover:opacity-95 disabled:opacity-50 transition-opacity"
            >
              <Save className="h-4 w-4" />
              <span>
                {isSaving
                  ? 'در حال ثبت در دیتابیس...'
                  : `ثبت ${SKILL_GRADE_META[draftGrade].fullLabel} و صدور اعلان اعتبار`}
              </span>
            </button>
          </form>

          {/* Section 3: Multi-Channel Notifications Log (In-App · SMS · Social Bot) */}
          {itemNotifications.length > 0 && (
            <div className="rounded-[12px] border border-ui-border bg-ui-subtle/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Bell className="h-4 w-4 text-brand-tertiary" />
                  <span>گزارش اعلان‌های چندکاناله (درون‌برنامه‌ای · پیامک · ربات)</span>
                </span>
                <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(itemNotifications.length)}
                </span>
              </div>

              <div className="space-y-2">
                {itemNotifications.slice(0, 6).map((notif) => (
                  <div
                    key={notif.id}
                    className="rounded-[9px] border border-ui-border bg-brand-surface p-2.5 text-[11px] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[10px] font-bold ${
                          notif.notificationType === 'pre_expiry_reminder'
                            ? 'bg-amber-50 text-amber-900 border border-amber-200'
                            : notif.notificationType === 'activity_closed'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : notif.notificationType === 'renewal_confirmed'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-sky-50 text-sky-800 border border-sky-200'
                        }`}
                      >
                        {notif.notificationType === 'pre_expiry_reminder'
                          ? 'یادآوری استمرار (بله/خیر)'
                          : notif.notificationType === 'activity_closed'
                          ? 'بسته‌شدن فعالیت'
                          : notif.notificationType === 'renewal_confirmed'
                          ? 'تأیید استمرار و تمدید'
                          : 'اعلام اولیه مدت اعتبار'}
                      </span>
                      <span className="text-[10px] text-status-gray">
                        {formatPersianDateTime(notif.createdAt)}
                      </span>
                    </div>
                    <p className="text-brand-text leading-5">{notif.messageFa}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {notif.channels.map((ch) => (
                        <span
                          key={ch.channel}
                          className="inline-flex items-center gap-1 rounded-full bg-ui-subtle border border-ui-border px-2 py-0.5 text-[9.5px] font-medium text-status-gray"
                        >
                          <Smartphone className="h-2.5 w-2.5 text-brand-tertiary" />
                          <span>
                            {ch.channel === 'in_app'
                              ? 'اعلان نرم‌افزاری'
                              : ch.channel === 'sms'
                              ? 'پیامک'
                              : 'ربات شبکه اجتماعی'}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 4: Evaluation Audit History */}
          {activeEvaluation && activeEvaluation.history && activeEvaluation.history.length > 0 && (
            <div className="rounded-[12px] border border-ui-border bg-ui-subtle/50 p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <History className="h-4 w-4 text-brand-tertiary" />
                <span>تاریخچه سطح‌بندی و تمدید این مهارت</span>
              </div>
              <div className="space-y-2">
                {activeEvaluation.history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-[9px] border border-ui-border bg-brand-surface p-2.5 text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-[6px] border px-2 py-0.5 font-bold ${
                          SKILL_GRADE_META[entry.toGrade].badgeClass
                        }`}
                      >
                        {SKILL_GRADE_META[entry.toGrade].fullLabel}
                        {entry.scorePercent !== null && entry.scorePercent !== undefined
                          ? ` (${toPersianDigits(entry.scorePercent)}٪)`
                          : ''}
                      </span>
                      <span className="text-[10px] text-status-gray">
                        {formatPersianDateTime(entry.createdAt)}
                      </span>
                    </div>
                    {entry.note && <p className="text-brand-text leading-5">{entry.note}</p>}
                    <div className="inline-flex items-center gap-1 text-[10px] text-status-gray">
                      <User className="h-3 w-3" />
                      <span>{entry.evaluatedBy}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div data-eshragh-module="EvaluationAdminWorkspace" className="space-y-5">
      {/* Sub-tabs: Unified All-Entities Evaluation Desk vs Official Stage-2 Skill Grading */}
      <div
        role="tablist"
        aria-label="بخش‌های میز ارزیابی"
        className="flex flex-wrap items-center gap-2 rounded-[14px] border border-ui-border bg-brand-surface p-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'all_entities'}
          onClick={() => setWorkspaceTab('all_entities')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-xs font-bold transition-colors ${
            workspaceTab === 'all_entities'
              ? 'bg-brand-primary text-brand-surface shadow-xs'
              : 'text-brand-text hover:bg-ui-subtle'
          }`}
        >
          <AssessmentIcon className="h-4 w-4 shrink-0" />
          <span>همه موارد قابل ارزیابی (افراد، فعالیت‌ها، محصولات، محیط‌ها)</span>
          {peerSummary.total > 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums ${
                workspaceTab === 'all_entities'
                  ? 'bg-white/20 text-white'
                  : 'bg-ui-primary-soft text-brand-primary'
              }`}
            >
              {toPersianDigits(peerSummary.total)}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'smart_dossier'}
          onClick={() => setWorkspaceTab('smart_dossier')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-xs font-bold transition-colors ${
            workspaceTab === 'smart_dossier'
              ? 'bg-brand-primary text-brand-surface shadow-xs'
              : 'text-brand-text hover:bg-ui-subtle'
          }`}
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>پرونده هوشمند (احراز اولیه + ارزیابی وزن‌دار)</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'skills'}
          onClick={() => setWorkspaceTab('skills')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-xs font-bold transition-colors ${
            workspaceTab === 'skills'
              ? 'bg-brand-primary text-brand-surface shadow-xs'
              : 'text-brand-text hover:bg-ui-subtle'
          }`}
        >
          <Award className="h-4 w-4 shrink-0" />
          <span>سطح‌بندی رسمی نقش‌ـ‌مهارت‌ها (الف · ب · ج · د)</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'distributor'}
          onClick={() => setWorkspaceTab('distributor')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-xs font-bold transition-colors ${
            workspaceTab === 'distributor'
              ? 'bg-brand-primary text-brand-surface shadow-xs'
              : 'text-brand-text hover:bg-ui-subtle'
          }`}
        >
          <Layers className="h-4 w-4 shrink-0" />
          <span>ارزیابی محیط توزیع‌گری و بانک محیط‌ها</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'amin_report'}
          onClick={() => setWorkspaceTab('amin_report')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-xs font-bold transition-colors ${
            workspaceTab === 'amin_report'
              ? 'bg-brand-primary text-brand-surface shadow-xs'
              : 'text-brand-text hover:bg-ui-subtle'
          }`}
        >
          <CalendarClock className="h-4 w-4 shrink-0" />
          <span>گزارش ساعت استاندارد و سامانه امین ۱۴۰۵</span>
        </button>
      </div>

      {workspaceTab === 'all_entities' ? (
        <UserPeerEvaluationsPanel
          reviewerName={reviewerName}
          onNotify={onNotify}
          onEvaluatedCountChange={(evaluated, total) =>
            setPeerSummary({ evaluated, total })
          }
        />
      ) : workspaceTab === 'smart_dossier' ? (
        <SmartDossierExpertQueuePanel
          reviewerName={reviewerName}
          onNotify={onNotify}
        />
      ) : workspaceTab === 'distributor' ? (
        <DistributorEvaluationDesk
          allItems={allSkillItems}
          reviewerName={reviewerName}
          onNotify={onNotify}
        />
      ) : workspaceTab === 'amin_report' ? (
        <Amin1405ReportDesk onNotify={onNotify} />
      ) : (
        <>
      {/* 2-Stage Pipeline Banner */}
      <section className="rounded-[14px] border border-brand-primary/20 bg-gradient-to-l from-ui-primary-soft/80 via-brand-surface to-brand-surface p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-brand-primary">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              مرحله ۱: احراز مهارت‌ها
            </span>
            <span className="text-status-gray">←</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary px-2.5 py-0.5 text-[11px] text-white">
              <Award className="h-3.5 w-3.5" />
              مرحله ۲: میز ارزیابی ۴ مؤلفه‌ای (کمیت · کیفیت · محتوا · محیط)
            </span>
          </div>
          <p className="text-xs text-brand-text leading-6">
            مهارت‌های احرازشده بر اساس <strong>کمیت</strong>، <strong>کیفیت</strong>،{' '}
            <strong>محتوای دینی-فرهنگی</strong> و <strong>محیط و مخاطب</strong> در سطوح{' '}
            <strong>الف</strong>، <strong>ب</strong>، <strong>ج</strong> یا{' '}
            <strong>د (رد شده)</strong> سطح‌بندی می‌شوند و مدت اعتبار فعال آن‌ها با فرمول سطح به‌طور
            خودکار محاسبه و اطلاع‌رسانی می‌گردد.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {stage1PendingSkillsCount > 0 && (
            <button
              type="button"
              onClick={onJumpToVerification}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4 text-amber-700" />
              <span>
                {toPersianDigits(stage1PendingSkillsCount)} مهارت در مرحله ۱ (احراز نشده)
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-brand-tertiary" />
            <span>خروجی CSV ارزیابی‌ها</span>
          </button>
        </div>
      </section>

      {/* 5 Grade KPI Cards (Clickable Filters) */}
      <section
        aria-label="آمار سطح‌بندی مهارت‌ها"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
      >
        <button
          type="button"
          onClick={() => setGradeFilter('all')}
          className={`rounded-[12px] border p-3 text-right transition-all ${
            gradeFilter === 'all'
              ? 'border-brand-primary bg-ui-primary-soft ring-2 ring-brand-primary/15'
              : 'border-ui-border bg-brand-surface hover:border-brand-primary/40'
          }`}
        >
          <div className="text-[11px] font-bold text-status-gray">کل مهارت‌های احرازشده</div>
          <div className="mt-1 text-xl font-black text-brand-primary tabular-nums">
            {toPersianDigits(gradeCounts.total)}
          </div>
          <div className="text-[10px] text-status-gray mt-0.5">آماده یا ارزیابی‌شده</div>
        </button>

        {(['pending', 'A', 'B', 'C', 'D'] as SkillEvaluationGrade[]).map((g) => {
          const meta = SKILL_GRADE_META[g];
          const isActive = gradeFilter === g;
          return (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(isActive ? 'all' : g)}
              className={`rounded-[12px] border p-3 text-right transition-all ${
                isActive
                  ? `${meta.badgeClass} ring-2 ring-brand-primary/15`
                  : `bg-brand-surface ${meta.cardBorderClass}`
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold truncate">{meta.fullLabel}</span>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black border ${meta.badgeClass}`}
                >
                  {meta.shortLabel}
                </span>
              </div>
              <div className={`mt-1 text-xl font-black tabular-nums ${meta.accentTextClass}`}>
                {toPersianDigits(gradeCounts[g])}
              </div>
              <div className="text-[10px] text-status-gray mt-0.5 truncate">
                {meta.scoreRangeLabel}
              </div>
            </button>
          );
        })}
      </section>

      {/* Filter & Search Toolbar */}
      <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="جستجو در مهارت‌های احرازشده"
            placeholder="جستجو بر اساس نام کاربر، مهارت، فعالیت، موبایل یا یادداشت..."
            className="h-10 w-full rounded-[10px] border border-ui-border bg-ui-subtle/50 pe-3 ps-9 text-xs text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:bg-brand-surface"
          />
        </div>

        {provinces.length > 0 && (
          <select
            value={provinceFilter}
            onChange={(e) => setProvinceFilter(e.target.value)}
            aria-label="فیلتر استان"
            className="h-10 w-full sm:w-auto rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-medium text-brand-text focus:border-brand-primary"
          >
            <option value="all">همه استان‌ها</option>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}

        <select
          value={sortBy}
          onChange={(e) =>
            setSortBy(
              e.target.value as
                | 'newest'
                | 'oldest'
                | 'score_desc'
                | 'score_asc'
                | 'remaining_asc'
                | 'name_asc'
            )
          }
          aria-label="مرتب‌سازی مهارت‌ها"
          className="h-10 w-full sm:w-auto rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-medium text-brand-text focus:border-brand-primary"
        >
          <option value="newest">مرتب‌سازی: جدیدترین</option>
          <option value="oldest">قدیمی‌ترین</option>
          <option value="score_desc">بالاترین امتیاز</option>
          <option value="score_asc">کمترین امتیاز</option>
          <option value="remaining_asc">نزدیک‌ترین زمان انقضا</option>
          <option value="name_asc">نام کاربر (الف تا ی)</option>
        </select>

        {(gradeFilter !== 'all' || provinceFilter !== 'all' || searchQuery.trim()) && (
          <button
            type="button"
            onClick={() => {
              setGradeFilter('all');
              setProvinceFilter('all');
              setSearchQuery('');
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-ui-border px-3 text-xs font-bold text-status-gray hover:bg-ui-subtle hover:text-brand-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>حذف فیلترها</span>
          </button>
        )}
      </section>

      {/* Empty State when no verified skills yet */}
      {verifiedSkillItems.length === 0 ? (
        <section className="rounded-[14px] border border-dashed border-ui-border-strong bg-brand-surface p-8 text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[14px] bg-ui-primary-soft text-brand-primary">
            <Award className="h-7 w-7" />
          </div>
          <h2 className="text-sm font-bold text-brand-primary">
            هنوز هیچ مهارتی در مرحله ۱ احراز نشده است
          </h2>
          <p className="mx-auto max-w-[440px] text-xs text-status-gray leading-6">
            برای شروع سطح‌بندی (الف، ب، ج و د)، ابتدا در <strong>میز احراز (مرحله ۱)</strong>{' '}
            مهارت‌های پیشنهادی کاربران را بررسی و «احراز شده» کنید تا به‌طور خودکار به این میز
            منتقل شوند.
            {stage1PendingSkillsCount > 0
              ? ` هم‌اکنون ${toPersianDigits(
                  stage1PendingSkillsCount
                )} مهارت در مرحله ۱ منتظر احراز شماست.`
              : ''}
          </p>
          <div>
            <button
              type="button"
              onClick={onJumpToVerification}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-white hover:opacity-95 transition-opacity"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>رفتن به صف احراز مهارت‌ها (مرحله ۱)</span>
            </button>
          </div>
        </section>
      ) : (
        /* Main Split Layout: Verified Skills Table + Right Sticky Evaluation Panel */
        <div className="flex flex-col xl:flex-row gap-4 items-start">
          {/* Left / Main Table */}
          <section
            aria-label="جدول مهارت‌های احرازشده برای سطح‌بندی"
            className="w-full min-w-0 flex-1 rounded-[14px] border border-ui-border bg-brand-surface overflow-hidden"
          >
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-status-gray">
                موردی با فیلترهای انتخاب‌شده یافت نشد.
              </div>
            ) : (
              <>
              {/* Mobile & Tablet Cards (< lg) */}
              <div className="divide-y divide-ui-border lg:hidden">
                {filteredItems.map((item) => {
                  const rec = evaluations[item.id];
                  const currentGrade = rec?.grade || 'pending';
                  const gradeMeta = SKILL_GRADE_META[currentGrade];
                  const lifecycle = rec ? computeEvaluationLifecycle(rec) : null;
                  const isSelected = activeItem?.id === item.id;
                  return (
                    <article
                      key={item.id}
                      className={`p-3.5 space-y-2.5 ${isSelected ? 'bg-ui-primary-soft/45' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-brand-primary truncate">
                            {item.userFullName}
                          </div>
                          <div className="text-[11px] text-status-gray truncate">
                            {item.title} · {item.activityTitle}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-[8px] border px-2 py-0.5 text-[10px] font-extrabold ${gradeMeta.badgeClass}`}
                        >
                          {gradeMeta.fullLabel}
                        </span>
                      </div>

                      {lifecycle && ['A', 'B', 'C'].includes(currentGrade) && (
                        <div className="text-[11px] text-status-gray">
                          {lifecycle.isStagnantClosed
                            ? 'راکد و بسته‌شده'
                            : `فعال تا ${toPersianDigits(lifecycle.remainingDays)} روز`}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div
                          role="group"
                          aria-label={`سطح‌بندی سریع ${item.title}`}
                          className="inline-flex items-center gap-1 rounded-[9px] border border-ui-border bg-ui-subtle/60 p-1"
                        >
                          {SELECTABLE_GRADES.map((g) => {
                            const m = SKILL_GRADE_META[g];
                            const active = currentGrade === g;
                            return (
                              <button
                                key={g}
                                type="button"
                                disabled={quickSavingId === item.id}
                                onClick={() => void handleQuickGrade(item, g)}
                                aria-label={`ثبت ${m.fullLabel} برای ${item.title}`}
                                aria-pressed={active}
                                title={m.fullLabel}
                                className={`flex h-9 w-9 items-center justify-center rounded-[7px] border text-xs font-black transition-all ${
                                  active
                                    ? m.activeButtonClass
                                    : 'border-transparent bg-brand-surface text-brand-text hover:border-brand-primary/30'
                                }`}
                              >
                                {m.shortLabel}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedItemId(item.id);
                            setMobileDrawerOpen(true);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-[9px] bg-brand-primary px-3.5 text-xs font-bold text-white"
                        >
                          <span>ارزیابی کامل</span>
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop Table (lg+) with controlled RTL scroll + sticky User/Action columns */}
              <div
                dir="rtl"
                role="region"
                tabIndex={0}
                aria-label="جدول مهارت‌های احرازشده برای سطح‌بندی"
                className="hidden lg:block w-full max-w-full overflow-x-auto admin-table-scroll"
              >
                <table className="w-full min-w-[780px] text-right text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-ui-border bg-ui-subtle/70 text-[11px] font-bold text-status-gray">
                      <th className="sticky start-0 z-20 bg-ui-subtle py-3 px-3.5 border-e border-ui-border/70">کاربر</th>
                      <th className="py-3 px-3.5">مهارت احرازشده و مستندات</th>
                      <th className="py-3 px-3.5">سطح و اعتبار فعال</th>
                      <th className="py-3 px-3.5">سطح‌بندی سریع</th>
                      <th className="sticky end-0 z-20 bg-ui-subtle py-3 px-3.5 text-center border-s border-ui-border/70">بررسی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ui-border">
                    {filteredItems.map((item) => {
                      const rec = evaluations[item.id];
                      const currentGrade = rec?.grade || 'pending';
                      const gradeMeta = SKILL_GRADE_META[currentGrade];
                      const lifecycle = rec ? computeEvaluationLifecycle(rec) : null;
                      const isSelected = activeItem?.id === item.id;
                      const envsCount = item.evidence.relatedEnvironments?.length || 0;
                      const attsCount = item.evidence.relatedAttachments?.length || 0;
                      const samplesCount = item.evidence.relatedSamples?.length || 0;

                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            setSelectedItemId(item.id);
                            setMobileDrawerOpen(true);
                          }}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-ui-primary-soft/65' : 'hover:bg-ui-subtle/50'
                          }`}
                        >
                          {/* User */}
                          <td
                            className={`sticky start-0 z-10 py-3 px-3.5 align-top whitespace-nowrap border-e border-ui-border/60 ${
                              isSelected ? 'bg-ui-primary-soft' : 'bg-brand-surface'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-[11px] font-extrabold text-brand-primary">
                                {item.userInitials}
                              </div>
                              <div>
                                <div className="font-bold text-brand-primary">
                                  {item.userFullName}
                                </div>
                                <div className="text-[10px] text-status-gray">
                                  {item.userProvince} ·{' '}
                                  <span dir="ltr">{formatPhoneDisplay(item.userPhone)}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Skill + Activity + Evidence chips */}
                          <td className="py-3 px-3.5 align-top min-w-[230px]">
                            <div className="font-bold text-brand-primary">{item.title}</div>
                            <div className="mt-0.5 text-[11px] text-status-gray line-clamp-1">
                              فعالیت: {item.activityTitle}
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <ShieldCheck className="h-3 w-3" />
                                احرازشده
                              </span>
                              {envsCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                                  <Link2 className="h-3 w-3" />
                                  {toPersianDigits(envsCount)} محیط
                                </span>
                              )}
                              {attsCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                                  <Paperclip className="h-3 w-3" />
                                  {toPersianDigits(attsCount)} پیوست
                                </span>
                              )}
                              {samplesCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  <Sparkles className="h-3 w-3" />
                                  {toPersianDigits(samplesCount)} نمونه‌کار
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Current Grade + Active Days */}
                          <td className="py-3 px-3.5 align-top whitespace-nowrap space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded-[8px] border px-2 py-1 text-[11px] font-extrabold ${gradeMeta.badgeClass}`}
                            >
                              <span>{gradeMeta.fullLabel}</span>
                            </span>
                            {rec && rec.scorePercent !== null && rec.scorePercent !== undefined && (
                              <div className="text-[10px] font-bold text-status-gray tabular-nums">
                                امتیاز: {toPersianDigits(rec.scorePercent)} از ۱۰۰
                              </div>
                            )}
                            {lifecycle && ['A', 'B', 'C'].includes(currentGrade) && (
                              <div
                                className={`inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold ${
                                  lifecycle.isStagnantClosed
                                    ? 'bg-rose-50 text-rose-700'
                                    : lifecycle.needsRenewalAction
                                    ? 'bg-amber-50 text-amber-900'
                                    : 'bg-sky-50 text-sky-800'
                                }`}
                              >
                                <CalendarClock className="h-3 w-3" />
                                {lifecycle.isStagnantClosed ? (
                                  <span>راکد و بسته‌شده</span>
                                ) : (
                                  <span>فعال تا {toPersianDigits(lifecycle.remainingDays)} روز</span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Quick Grade Buttons (الف / ب / ج / د) */}
                          <td
                            className="py-3 px-3.5 align-top whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div
                              role="group"
                              aria-label={`سطح‌بندی سریع ${item.title}`}
                              className="inline-flex items-center gap-1 rounded-[9px] border border-ui-border bg-ui-subtle/60 p-1"
                            >
                              {SELECTABLE_GRADES.map((g) => {
                                const m = SKILL_GRADE_META[g];
                                const active = currentGrade === g;
                                return (
                                  <button
                                    key={g}
                                    type="button"
                                    disabled={quickSavingId === item.id}
                                    onClick={() => void handleQuickGrade(item, g)}
                                    aria-label={`ثبت ${m.fullLabel} برای ${item.title}`}
                                    aria-pressed={active}
                                    title={m.fullLabel}
                                    className={`flex h-9 w-9 items-center justify-center rounded-[7px] border text-xs font-black transition-all ${
                                      active
                                        ? m.activeButtonClass
                                        : 'border-transparent bg-brand-surface text-brand-text hover:border-brand-primary/30'
                                    }`}
                                  >
                                    {m.shortLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </td>

                          {/* Inspect button */}
                          <td
                            className={`sticky end-0 z-10 py-3 px-3.5 align-top text-center whitespace-nowrap border-s border-ui-border/60 ${
                              isSelected ? 'bg-ui-primary-soft' : 'bg-brand-surface'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedItemId(item.id);
                                setMobileDrawerOpen(true);
                              }}
                              className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-brand-primary/25 bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
                            >
                              <span>ارزیابی</span>
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>

          {/* Desktop Right Sticky Evaluation & Evidence Panel */}
          <aside className="hidden xl:block xl:w-[500px] 2xl:w-[540px] shrink-0 sticky top-[76px] max-h-[calc(100dvh-96px)] overflow-hidden rounded-[14px] border border-ui-border shadow-xs">
            <div className="h-[calc(100dvh-96px)]">{renderInspectorContent(false)}</div>
          </aside>
        </div>
      )}

      {/* Mobile & Tablet Slide-Over Drawer (< xl) */}
      {mobileDrawerOpen && activeItem && (
        <div
          className="fixed inset-0 z-50 flex justify-end xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="پنل ارزیابی و سطح‌بندی مهارت"
        >
          <div
            className="fixed inset-0 bg-brand-primary/45 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 w-full max-w-[500px] h-full border-s border-ui-border bg-brand-surface shadow-2xl">
            {renderInspectorContent(true)}
          </aside>
        </div>
      )}

      {/* Lightbox for Activity Cover / Images */}
      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage?.src || null}
        title={lightboxImage?.title || ''}
        subtitle={lightboxImage?.subtitle}
        onClose={() => setLightboxImage(null)}
      />
        </>
      )}
    </div>
  );
};
