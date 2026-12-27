import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  Briefcase,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Handshake,
  History,
  MessageSquareText,
  Paperclip,
  Percent,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  ACTIVITY_CATEGORIES,
  AUDIENCE_OPTIONS,
  EXPERIENCE_OPTIONS,
  PARTICIPATION_OPTIONS,
} from '../../data/activity-catalog';
import { normalizePersianText, toPersianDigits } from '../../lib/normalization';
import { fetchExpiryNotificationSettings } from '../../services/evaluation-policy.service';
import type {
  ExpiryNotificationSettings,
  RenewalStatusChoice,
} from '../../types/evaluation-policy';
import {
  computeEvaluationLifecycle,
  findEvaluationsForCard,
  getGradeShortFa,
} from '../../lib/skill-evaluation';
import { getReferenceCatalogList } from '../../services/catalog.service';
import {
  ExplorePeerEvaluationRecord,
  fetchPublicExploreSnapshotFromDb,
  fetchSkillEvaluationsFromDb,
  getCachedExploreSnapshot,
  getCachedSkillEvaluations,
  respondToSkillRenewalInDb,
} from '../../services/state-sync.service';
import { getAuthSession } from '../../services/auth.service';
import { getAccountScopeKey, readScopedStorage, STORAGE_KEYS } from '../../lib/storage';
import {
  EvaluatorIdentity,
  ExploreItemEvaluationAccordion,
  ExploreItemEvaluationTrigger,
} from '../explore/ExploreItemEvaluationAccordion';
import { SkillEvaluationRecord, SkillEvaluationStore } from '../../types/admin';
import { detectPlatformFromUrl, normalizeSafeHttpUrl } from '../../lib/validation';
import {
  ActivityCategoryId,
  ActivityEnvironmentItem,
  ExperienceDuration,
  InteractiveQaTurnMessage,
  ParticipationType,
  ProfileActivityCard,
  RoleSkillVerdict,
  TargetAudience,
} from '../../types/activity';
import {
  ACTIVITY_PULSE_LABELS,
  isSocialOrMessengerPlatform,
} from '../activity-registration/ChannelMetricsDetectorModal';
import { ActivityCoverPreview } from '../../components/activity/ActivityCoverPreview';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { getNormalizedMetricsHistory } from '../../lib/metrics-history';
import {
  formatPersianMetric,
  getMediaCategoryLabel,
  renderMediaCategoryIcon,
  renderPlatformIcon,
} from '../activity-registration/LinkActivityIntroSection';

interface ActivityDetailPageProps {
  card: ProfileActivityCard;
  ownerFullName: string;
  ownerUsername: string;
  hasSentCollaboration: boolean;
  isOwner?: boolean;
  readOnly?: boolean;
  backLabel?: string;
  canVerify?: boolean;
  openRenewalFormInitially?: boolean;
  initialRenewalItemId?: string | null;
  ownerUserId?: string;
  evaluator?: EvaluatorIdentity;
  activityTeamMembers?: Array<{
    id: string;
    fullName: string;
    roleSkills: string[];
    userId: string | null;
  }>;
  onBack: () => void;
  onRequestVerifyEnvironment?: (cardId: string, environmentId?: string) => void;
  onUpdateCard?: (updatedCard: ProfileActivityCard) => void;
  onToggleArchiveCard?: (card: ProfileActivityCard) => void;
  onRequestDeleteCard?: (card: ProfileActivityCard) => void;
  onRenewalCompleted?: () => void;
  onNotify?: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onSubmitCollaboration: (payload: {
    cardId: string;
    cardTitle: string;
    types: string[];
    note: string;
  }) => void;
}

interface ActivityRoleSkillValidityRow {
  id: string;
  fullName: string;
  roleSkill: string;
  evaluation: SkillEvaluationRecord | null;
  verdict: RoleSkillVerdict | null;
}

const FALLBACK_COLLABORATION_TYPES = [
  'تولید محتوای مشترک',
  'توزیع و بازنشر متقابل',
  'اجرای پویش و رویداد مشترک',
  'مشاوره و آموزش تخصصی',
  'حمایت فنی و رسانه‌ای',
];

const FALLBACK_ESHRAGH_ROLES = [
  'آفرینشگر',
  'توزیعگر',
  'متفکر رسانه',
  'پیشران',
  'تعاملگر',
  'سفیر',
  'مرجع پاسخ',
  'فناور',
];

function splitCommaTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[،,\n]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function formatDateTimeFa(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function RoleSkillValidityDetailModal({
  row,
  card,
  onClose,
}: {
  row: ActivityRoleSkillValidityRow;
  card: ProfileActivityCard;
  onClose: () => void;
}) {
  const evaluation = row.evaluation;
  const lifecycle = evaluation ? computeEvaluationLifecycle(evaluation) : null;
  const verificationHistory: InteractiveQaTurnMessage[] =
    row.verdict?.verificationHistory || [];
  const requirements = card.initialRequirements || [];
  const requirementStatusLabel = (status: string) =>
    status === 'met' ? 'تکمیل‌شده' : status === 'needs_action' ? 'نیازمند اقدام' : 'در انتظار';
  const verdictStatusLabel = row.verdict
    ? row.verdict.status === 'confirmed_ai'
      ? 'تأیید هوش مصنوعی'
      : row.verdict.status === 'rejected_ai'
      ? 'رد هوش مصنوعی'
      : 'نیازمند مدرک'
    : 'حکم مستقل برای این نقش‌مهارت ثبت نشده';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-brand-primary/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-skill-validity-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="motion-modal max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-t-[20px] border border-ui-border bg-brand-surface p-4 shadow-xl sm:rounded-[20px] sm:p-5">
        <div className="flex items-start justify-between gap-3 border-b border-ui-border pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-status-gray">
              <Award className="h-4 w-4 text-brand-gold" />
              <span>جزئیات احراز و اعتبار فعالیت</span>
            </div>
            <h2 id="role-skill-validity-modal-title" className="mt-1 text-base font-extrabold text-brand-primary">
              {row.fullName}
            </h2>
            <p className="mt-0.5 text-sm font-bold text-brand-text">{row.roleSkill}</p>
            <p className="mt-1 text-xs text-status-gray">{card.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن جزئیات"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-status-gray hover:bg-ui-subtle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs leading-6">
          <section className="rounded-[12px] border border-ui-border bg-ui-subtle p-3">
            <h3 className="mb-2 flex items-center gap-1.5 font-bold text-brand-primary">
              <CalendarClock className="h-4 w-4 text-brand-tertiary" />
              ارزیابی و اعتبار
            </h3>
            {evaluation && lifecycle ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <p><strong>سطح: </strong>{getGradeShortFa(evaluation.grade)}</p>
                  <p><strong>وضعیت: </strong>{lifecycle.effectiveStatus}</p>
                  <p><strong>امتیاز: </strong>{evaluation.scorePercent === null ? 'ثبت نشده' : `${toPersianDigits(evaluation.scorePercent)}٪`}</p>
                  <p><strong>مدت کل اعتبار: </strong>{toPersianDigits(lifecycle.validityDays)} روز</p>
                  <p><strong>اعتبار باقی‌مانده: </strong>{toPersianDigits(lifecycle.remainingDays)} روز</p>
                  <p><strong>مهلت یادآوری: </strong>{toPersianDigits(lifecycle.reminderDaysBefore)} روز پیش از پایان</p>
                  <p><strong>زمان یادآوری: </strong>{evaluation.reminderAt ? formatDateTimeFa(evaluation.reminderAt) : 'ثبت نشده'}</p>
                  <p><strong>اعتبار تا: </strong>{lifecycle.validUntilIso ? formatDateTimeFa(lifecycle.validUntilIso) : 'ندارد'}</p>
                  <p><strong>زمان ارزیابی: </strong>{evaluation.evaluatedAt ? formatDateTimeFa(evaluation.evaluatedAt) : 'ثبت نشده'}</p>
                  <p><strong>ارزیاب: </strong>{evaluation.evaluatedBy || 'ثبت نشده'}</p>
                </div>
                {evaluation.evaluatorNote && (
                  <p className="mt-2 rounded-[9px] bg-brand-surface p-2">
                    <strong>یادداشت ارزیاب: </strong>{evaluation.evaluatorNote}
                  </p>
                )}
                <div className="mt-3 grid gap-2 border-t border-ui-border pt-3 sm:grid-cols-4">
                  <p><strong>کمیت: </strong>{toPersianDigits(evaluation.criteriaScores.quantity)}</p>
                  <p><strong>کیفیت: </strong>{toPersianDigits(evaluation.criteriaScores.quality)}</p>
                  <p><strong>محتوا: </strong>{toPersianDigits(evaluation.criteriaScores.content)}</p>
                  <p><strong>محیط: </strong>{toPersianDigits(evaluation.criteriaScores.environment)}</p>
                </div>
              </>
            ) : (
              <p className="text-status-gray">
                برای این فرد و این نقش‌مهارت در همین فعالیت، ارزیابی رسمی و اعتبار ثبت نشده است.
              </p>
            )}
          </section>

          <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3">
            <h3 className="mb-2 flex items-center gap-1.5 font-bold text-brand-primary">
              <ShieldCheck className="h-4 w-4 text-brand-tertiary" />
              نحوهٔ کشف و احراز
            </h3>
            <p><strong>نتیجه: </strong>{verdictStatusLabel}</p>
            {row.verdict ? (
              <>
                <p><strong>نوع مورد: </strong>{row.verdict.itemType === 'role' ? 'نقش' : 'مهارت'}</p>
                <p><strong>اطمینان: </strong>{toPersianDigits(row.verdict.confidencePercent)}٪</p>
                {row.verdict.definition && <p><strong>تعریف: </strong>{row.verdict.definition}</p>}
                {row.verdict.reasoning && <p><strong>مبنای تشخیص: </strong>{row.verdict.reasoning}</p>}
                {row.verdict.requiredDocumentHint && (
                  <p><strong>مدرک موردنیاز: </strong>{row.verdict.requiredDocumentHint}</p>
                )}
                {row.verdict.submittedDocumentName && (
                  <p><strong>مدرک ثبت‌شده: </strong>{row.verdict.submittedDocumentName}</p>
                )}
                {row.verdict.submittedDocumentNote && (
                  <p><strong>توضیح مدرک: </strong>{row.verdict.submittedDocumentNote}</p>
                )}
                {row.verdict.submittedAt && (
                  <p><strong>زمان ارسال مدرک: </strong>{formatDateTimeFa(row.verdict.submittedAt)}</p>
                )}
              </>
            ) : (
              <p className="text-status-gray">
                برای این نقش‌مهارت حکم مستقل کشف/احراز در اطلاعات کارت ثبت نشده است؛ نتیجهٔ ارزیابی رسمی در بخش بالا نمایش داده می‌شود.
              </p>
            )}
            {card.aiReasoning && <p className="mt-2"><strong>جمع‌بندی هوش مصنوعی: </strong>{card.aiReasoning}</p>}
            {card.sourceNote && <p className="mt-1"><strong>یادداشت منبع: </strong>{card.sourceNote}</p>}
          </section>

          <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3">
            <h3 className="mb-2 flex items-center gap-1.5 font-bold text-brand-primary">
              <FileText className="h-4 w-4 text-brand-tertiary" />
              شواهد و الزامات ثبت‌شده
            </h3>
            {requirements.length > 0 ? (
              <div className="space-y-2">
                {requirements.map((requirement) => (
                  <article key={requirement.id} className="rounded-[9px] bg-ui-subtle p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-brand-primary">{requirement.title}</strong>
                      <span>{requirementStatusLabel(requirement.status)}</span>
                    </div>
                    <p>{requirement.description}</p>
                    {requirement.basis && <p className="text-status-gray"><strong>مبنا: </strong>{requirement.basis}</p>}
                    {requirement.aiDecision && (
                      <p className="text-status-gray">
                        تصمیم سامانه: {requirement.aiDecision}
                        {requirement.confidencePercent !== undefined
                          ? ` · ${toPersianDigits(requirement.confidencePercent)}٪`
                          : ''}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-status-gray">الزام یا شاهد تفصیلی جداگانه‌ای در این کارت ثبت نشده است.</p>
            )}
            {card.summary && <p className="mt-2"><strong>شرح فعالیت: </strong>{card.summary}</p>}
            {card.environments.length > 0 && (
              <div className="mt-2">
                <strong>پیوندهای بررسی‌شده:</strong>
                <ul className="mt-1 list-inside list-disc space-y-1">
                  {card.environments.map((environment) => {
                    const safeUrl = normalizeSafeHttpUrl(environment.url);
                    return (
                      <li key={environment.id}>
                        {safeUrl ? (
                          <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="break-all text-brand-tertiary hover:underline">
                            {environment.title || environment.handleOrDomain}
                          </a>
                        ) : (
                          <span>{environment.title || environment.handleOrDomain}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {card.mediaAttachments && card.mediaAttachments.length > 0 && (
              <div className="mt-2">
                <strong>پیوست‌های بررسی‌شده:</strong>
                <ul className="mt-1 list-inside list-disc space-y-1">
                  {card.mediaAttachments.map((attachment) => (
                    <li key={attachment.id}>
                      {attachment.name}
                      {attachment.textExcerpt ? ` — ${attachment.textExcerpt}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-[12px] border border-ui-border bg-ui-subtle p-3">
            <h3 className="mb-2 flex items-center gap-1.5 font-bold text-brand-primary">
              <MessageSquareText className="h-4 w-4 text-brand-tertiary" />
              رفت‌وبرگشت‌های منجر به احراز
            </h3>
            {verificationHistory.length > 0 ? (
              <ol className="space-y-2">
                {verificationHistory.map((message) => (
                  <li key={message.id} className="rounded-[9px] border border-ui-border bg-brand-surface p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-brand-primary">
                        {message.sender === 'ai' ? 'سامانهٔ هوشمند' : 'پاسخ کاربر'}
                      </strong>
                      <span className="text-[10px] text-status-gray">
                        {message.createdAt ? formatDateTimeFa(message.createdAt) : 'زمان ثبت نشده'}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap">{message.text}</p>
                    {message.selectedOptionLabel && (
                      <p className="mt-1"><strong>گزینهٔ انتخاب‌شده: </strong>{message.selectedOptionLabel}</p>
                    )}
                    {message.extraNote && <p className="mt-1"><strong>توضیح کاربر: </strong>{message.extraNote}</p>}
                    {message.targetItemName && (
                      <p className="mt-1 text-status-gray">
                        مورد بررسی: {message.targetItemName}
                        {message.confidencePercent !== undefined
                          ? ` · اطمینان ${toPersianDigits(message.confidencePercent)}٪`
                          : ''}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-status-gray">
                متن گفت‌وگوی مرحله‌ای برای این احراز در دادهٔ فعلی ذخیره نشده است. در احرازهای تعاملی جدید، رفت‌وبرگشت‌ها در این بخش ثبت می‌شوند.
              </p>
            )}
          </section>

          {evaluation && Array.isArray(evaluation.history) && evaluation.history.length > 0 && (
            <section className="rounded-[12px] border border-ui-border bg-brand-surface p-3">
              <h3 className="mb-2 flex items-center gap-1.5 font-bold text-brand-primary">
                <History className="h-4 w-4 text-brand-tertiary" />
                تاریخچهٔ تغییرات ارزیابی
              </h3>
              <ol className="space-y-2">
                {evaluation.history.map((entry) => (
                  <li key={entry.id} className="rounded-[9px] bg-ui-subtle p-2.5">
                    <strong>
                      {entry.fromGrade ? `${getGradeShortFa(entry.fromGrade)} ← ` : ''}
                      {getGradeShortFa(entry.toGrade)}
                    </strong>
                    <span className="ms-2 text-status-gray">
                      {entry.createdAt ? formatDateTimeFa(entry.createdAt) : 'زمان ثبت نشده'}
                    </span>
                    {entry.note && <p className="mt-1">{entry.note}</p>}
                    {entry.evaluatedBy && <p className="text-status-gray">ثبت‌کننده: {entry.evaluatedBy}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export const ActivityDetailPage: React.FC<ActivityDetailPageProps> = ({
  card,
  ownerFullName,
  ownerUsername,
  hasSentCollaboration,
  isOwner = false,
  readOnly = false,
  backLabel = 'بازگشت به صفحه من',
  openRenewalFormInitially = false,
  initialRenewalItemId = null,
  ownerUserId,
  evaluator: evaluatorProp,
  activityTeamMembers = [],
  onBack,
  onUpdateCard,
  onToggleArchiveCard,
  onRequestDeleteCard,
  onRenewalCompleted,
  onNotify,
  onSubmitCollaboration,
}) => {
  const COLLABORATION_TYPES = getReferenceCatalogList<string>(
    'collaboration_types',
    FALLBACK_COLLABORATION_TYPES
  );
  const ESHRAGH_ROLES_QUICK = useMemo(() => {
    const rows = getReferenceCatalogList<{ name: string }>('eshragh_core_roles', []);
    return rows.length > 0 ? rows.map((r) => r.name) : FALLBACK_ESHRAGH_ROLES;
  }, []);

  const [evaluations, setEvaluations] = useState<SkillEvaluationStore>(() =>
    getCachedSkillEvaluations()
  );
  const [selectedRoleSkillDetailId, setSelectedRoleSkillDetailId] = useState<string | null>(null);
  const [showContinuationForm, setShowContinuationForm] = useState(openRenewalFormInitially);
  const [selectedRenewalItemId, setSelectedRenewalItemId] = useState<string>(
    initialRenewalItemId || ''
  );
  const [continuationNote, setContinuationNote] = useState('');
  const [continuationLink, setContinuationLink] = useState('');
  const [isSubmittingRenewal, setIsSubmittingRenewal] = useState(false);
  const renewalSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchSkillEvaluationsFromDb().then((store) => {
      if (active) setEvaluations(store);
    });
    const onUpdated = () => setEvaluations(getCachedSkillEvaluations());
    window.addEventListener('eshragh:evaluations-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('eshragh:evaluations-updated', onUpdated);
    };
  }, []);

  const cardEvaluations = useMemo(
    () => findEvaluationsForCard(card, evaluations),
    [card, evaluations]
  );

  const passingCardEvaluations = useMemo(
    () => cardEvaluations.filter((e) => ['A', 'B', 'C'].includes(e.grade)),
    [cardEvaluations]
  );

  const roleSkillValidityRows = useMemo<ActivityRoleSkillValidityRow[]>(() => {
    const normalize = (value: string) => normalizePersianText(value);
    const activityTitle = normalize(card.title);
    const activityRecords = Object.values(evaluations).filter(
      (record) =>
        record.cardId === card.id ||
        (Boolean(record.activityTitle) && normalize(record.activityTitle) === activityTitle)
    );
    const ownerRecords = ownerUserId
      ? activityRecords.filter((record) => record.userId === ownerUserId)
      : cardEvaluations;
    const ownerRoleSkills = Array.from(
      new Set(
        [
          ...(card.detectedRoles?.length ? card.detectedRoles : [card.detectedRole]),
          ...card.detectedSkills,
        ]
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
    const findMatchingEvaluation = (
      records: typeof activityRecords,
      roleSkill: string
    ) => records.find((record) => normalize(record.skillName) === normalize(roleSkill)) || null;
    const findMatchingVerdict = (roleSkill: string) =>
      card.roleSkillVerdicts?.find(
        (verdict) => normalize(verdict.name) === normalize(roleSkill)
      ) || null;

    return [
      ...ownerRoleSkills.map((roleSkill) => ({
        id: `owner-${normalize(roleSkill)}`,
        fullName: ownerFullName,
        roleSkill,
        evaluation: findMatchingEvaluation(ownerRecords, roleSkill),
        verdict: findMatchingVerdict(roleSkill),
      })),
      ...activityTeamMembers.flatMap((member) =>
        member.roleSkills.map((roleSkill) => ({
          id: `${member.id}-${normalize(roleSkill)}`,
          fullName: member.fullName,
          roleSkill,
          evaluation: member.userId
            ? findMatchingEvaluation(
                activityRecords.filter((record) => record.userId === member.userId),
                roleSkill
              )
            : null,
          verdict: null,
        }))
      ),
    ];
  }, [activityTeamMembers, card, cardEvaluations, evaluations, ownerFullName, ownerUserId]);

  const selectedRoleSkillDetail = roleSkillValidityRows.find(
    (row) => row.id === selectedRoleSkillDetailId
  ) || null;

  useEffect(() => {
    if (!selectedRoleSkillDetail) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedRoleSkillDetailId(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedRoleSkillDetail]);

  useEffect(() => {
    if (openRenewalFormInitially) {
      setShowContinuationForm(true);
      setTimeout(() => {
        renewalSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }, [openRenewalFormInitially]);

  useEffect(() => {
    if (initialRenewalItemId) {
      setSelectedRenewalItemId(initialRenewalItemId);
    } else if (!selectedRenewalItemId && passingCardEvaluations.length > 0) {
      const needing = passingCardEvaluations.find(
        (ev) => computeEvaluationLifecycle(ev).needsRenewalAction
      );
      setSelectedRenewalItemId((needing || passingCardEvaluations[0]).itemId);
    }
  }, [initialRenewalItemId, passingCardEvaluations, selectedRenewalItemId]);

  const activeRenewalTarget = useMemo(() => {
    return (
      passingCardEvaluations.find((e) => e.itemId === selectedRenewalItemId) ||
      passingCardEvaluations[0] ||
      null
    );
  }, [passingCardEvaluations, selectedRenewalItemId]);

  const isCardStagnantClosed = useMemo(() => {
    if (card.lifecycleStatus === 'stagnant_closed') return true;
    if (
      passingCardEvaluations.length > 0 &&
      passingCardEvaluations.every((e) => computeEvaluationLifecycle(e).isStagnantClosed)
    ) {
      return true;
    }
    return false;
  }, [card.lifecycleStatus, passingCardEvaluations]);

  const [renewalStatusChoice, setRenewalStatusChoice] = useState<RenewalStatusChoice>('renew');
  const [expirySettings, setExpirySettings] = useState<ExpiryNotificationSettings | null>(null);

  useEffect(() => {
    void fetchExpiryNotificationSettings()
      .then((s) => setExpirySettings(s))
      .catch(() => {});
  }, []);

  const handleSubmitStatusChoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRenewalTarget || isSubmittingRenewal) return;
    const cleanNote = continuationNote.trim();
    if (renewalStatusChoice === 'renew' && !cleanNote) {
      onNotify?.(
        'error',
        'لطفاً توضیحات و مستندات تمدید فعالیت را وارد کنید',
        'برای احراز مجدد و تمدید نقش‌ـ‌مهارت، شرح کوتاهی از استمرار فعالیت یا آثار جدید بنویسید.'
      );
      return;
    }

    const extraLinks = continuationLink
      .split(/[\n،,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setIsSubmittingRenewal(true);
    try {
      const res = await respondToSkillRenewalInDb(activeRenewalTarget.itemId, {
        response: renewalStatusChoice,
        continuationNote: cleanNote || undefined,
        continuationLink: extraLinks[0] || undefined,
        evidenceLinks: extraLinks,
        actorName: ownerFullName,
      });
      if (!res) {
        onNotify?.('error', 'خطا در ثبت وضعیت فعالیت', 'لطفاً دوباره تلاش کنید.');
        return;
      }
      const now = new Date().toISOString();
      if (renewalStatusChoice === 'completed') {
        const updatedCard: ProfileActivityCard = {
          ...card,
          lifecycleStatus: 'stagnant_closed',
          closedAt: now,
          continuationLogs: cleanNote
            ? [
                {
                  id: `cont-${Date.now()}`,
                  note: `گزارش پایان کار: ${cleanNote}`,
                  link: extraLinks[0] || undefined,
                  skillName: activeRenewalTarget.skillName,
                  createdAt: now,
                },
                ...(card.continuationLogs || []),
              ].slice(0, 20)
            : card.continuationLogs,
          updatedAt: now,
        };
        onUpdateCard?.(updatedCard);
        onNotify?.(
          'info',
          'اتمام فعالیت و گزارش پایان کار ثبت شد',
          `فعالیت «${card.title}» با موفقیت بسته شد.`
        );
      } else if (renewalStatusChoice === 'unsure') {
        onNotify?.(
          'info',
          'وضعیت «مطمئن نیستم» ثبت شد',
          'کارت فعالیت شما فعلاً بسته نمی‌شود و کارشناس سامانه برای راهنمایی پیگیری خواهد کرد.'
        );
      } else {
        const updatedCard: ProfileActivityCard = {
          ...card,
          continuationLogs: [
            {
              id: `cont-${Date.now()}`,
              note: `درخواست تمدید و احراز مجدد: ${cleanNote}`,
              link: extraLinks[0] || undefined,
              skillName: activeRenewalTarget.skillName,
              createdAt: now,
            },
            ...(card.continuationLogs || []),
          ].slice(0, 20),
          updatedAt: now,
        };
        onUpdateCard?.(updatedCard);
        onNotify?.(
          'success',
          'درخواست تمدید و مستندات جدید ثبت شد',
          'مستندات شما وارد فرآیند احراز و ارزیابی شد؛ پس از تأیید، مدت اعتبار جدید اعمال می‌گردد.'
        );
      }

      setEvaluations(getCachedSkillEvaluations());
      setContinuationNote('');
      setContinuationLink('');
      setShowContinuationForm(false);
      onRenewalCompleted?.();
    } finally {
      setIsSubmittingRenewal(false);
    }
  };

  const handleConfirmStillActive = handleSubmitStatusChoice;
  const handleDeclineAndCloseCard = async () => {
    setRenewalStatusChoice('completed');
    setShowContinuationForm(true);
  };
  const [showCollabModal, setShowCollabModal] = useState(false);
  const [selectedCollabTypes, setSelectedCollabTypes] = useState<string[]>([
    COLLABORATION_TYPES[0],
  ]);
  const [collabNote, setCollabNote] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState(card.title);
  const [editSummary, setEditSummary] = useState(card.summary);
  const [editRoles, setEditRoles] = useState<string[]>(
    card.detectedRoles && card.detectedRoles.length > 0
      ? card.detectedRoles
      : card.detectedRole
        ? [card.detectedRole]
        : ['آفرینشگر']
  );
  const [editSpecialty, setEditSpecialty] = useState(card.detectedSpecialty || '');
  const [editTendency, setEditTendency] = useState(card.detectedTendency || '');
  const [editSkillsText, setEditSkillsText] = useState(card.detectedSkills.join('، '));
  const [editTopicsText, setEditTopicsText] = useState(card.contentTopics.join('، '));
  const [editOutputsText, setEditOutputsText] = useState(card.outputs.join('، '));
  const [editExperience, setEditExperience] = useState<ExperienceDuration | ''>(card.experience);
  const [editParticipations, setEditParticipations] = useState<ParticipationType[]>(
    card.participationTypes
  );
  const [editCategories, setEditCategories] = useState<ActivityCategoryId[]>(card.categories);
  const [editAudiences, setEditAudiences] = useState<TargetAudience[]>(card.audiences);
  const [editStartDate, setEditStartDate] = useState(card.startDate || '');
  const [editEndDate, setEditEndDate] = useState(card.endDate || '');
  const [editEnvironments, setEditEnvironments] = useState<ActivityEnvironmentItem[]>(
    card.environments
  );
  const [newEnvUrl, setNewEnvUrl] = useState('');
  const [newEnvTitle, setNewEnvTitle] = useState('');

  const expLabel =
    EXPERIENCE_OPTIONS.find((e) => e.id === card.experience)?.label || 'ثبت نشده';

  const participationLabels = card.participationTypes
    .map((p) => PARTICIPATION_OPTIONS.find((o) => o.id === p)?.label || p)
    .join(' · ');

  const audienceLabels = card.audiences
    .map((a) => AUDIENCE_OPTIONS.find((o) => o.id === a)?.label || a)
    .join(' · ');

  const categoryLabels = card.categories
    .map((c) => ACTIVITY_CATEGORIES.find((o) => o.id === c)?.title || c)
    .join(' · ');

  const firstSocialEnvId = card.environments.find((e) =>
    isSocialOrMessengerPlatform(e.platform)
  )?.id;

  const toggleCollabType = (type: string) => {
    setSelectedCollabTypes((prev) =>
      prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type]
    );
  };

  const handleSendCollab = (e: React.FormEvent) => {
    e.preventDefault();
    const typesToSend =
      selectedCollabTypes.length > 0 ? selectedCollabTypes : [COLLABORATION_TYPES[0]];
    onSubmitCollaboration({
      cardId: card.id,
      cardTitle: card.title,
      types: typesToSend,
      note: collabNote.trim(),
    });
    setCollabNote('');
    setShowCollabModal(false);
  };

  const handleOpenEditModal = () => {
    setEditTitle(card.title);
    setEditSummary(card.summary);
    setEditRoles(
      card.detectedRoles && card.detectedRoles.length > 0
        ? card.detectedRoles
        : card.detectedRole
          ? [card.detectedRole]
          : ['آفرینشگر']
    );
    setEditSpecialty(card.detectedSpecialty || '');
    setEditTendency(card.detectedTendency || '');
    setEditSkillsText(card.detectedSkills.join('، '));
    setEditTopicsText(card.contentTopics.join('، '));
    setEditOutputsText(card.outputs.join('، '));
    setEditExperience(card.experience);
    setEditParticipations(card.participationTypes);
    setEditCategories(card.categories);
    setEditAudiences(card.audiences);
    setEditStartDate(card.startDate || '');
    setEditEndDate(card.endDate || '');
    setEditEnvironments(card.environments.map((env) => ({ ...env })));
    setNewEnvUrl('');
    setNewEnvTitle('');
    setEditError(null);
    setShowEditModal(true);
  };

  const toggleEditRole = (role: string) => {
    setEditRoles((prev) => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter((r) => r !== role) : prev;
      }
      return [...prev, role];
    });
  };

  const toggleEditParticipation = (id: ParticipationType) => {
    setEditParticipations((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleEditCategory = (id: ActivityCategoryId) => {
    setEditCategories((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleEditAudience = (id: TargetAudience) => {
    setEditAudiences((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAddEnvironment = () => {
    const normalizedUrl = normalizeSafeHttpUrl(newEnvUrl);
    if (!normalizedUrl) {
      setEditError('نشانی لینک واردشده معتبر نیست؛ لطفاً آدرس کامل صفحه یا وب‌سایت را وارد کنید.');
      return;
    }
    const detected = detectPlatformFromUrl(normalizedUrl);
    const nextEnv: ActivityEnvironmentItem = {
      id: `env-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      platform: detected.platform,
      platformLabel: detected.platformLabel,
      title: newEnvTitle.trim() || `${detected.platformLabel} (${detected.handleOrDomain})`,
      url: normalizedUrl,
      handleOrDomain: detected.handleOrDomain,
      verificationStatus: 'unverified',
      verificationCode: `ESH-${Math.floor(100000 + Math.random() * 900000)}`,
    };
    setEditEnvironments((prev) => [...prev, nextEnv]);
    setNewEnvUrl('');
    setNewEnvTitle('');
    setEditError(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = editTitle.trim();
    const cleanSummary = editSummary.trim();
    if (!cleanTitle) {
      setEditError('عنوان فعالیت نمی‌تواند خالی باشد.');
      return;
    }
    if (cleanSummary.length < 10) {
      setEditError('خلاصه فعالیت باید حداقل ۱۰ کاراکتر باشد.');
      return;
    }

    const sanitizedEnvs: ActivityEnvironmentItem[] = [];
    for (const env of editEnvironments) {
      const normalized = normalizeSafeHttpUrl(env.url);
      if (!normalized) {
        setEditError(`نشانی محیط «${env.title || env.handleOrDomain}» معتبر نیست.`);
        return;
      }
      const detected = detectPlatformFromUrl(normalized);
      sanitizedEnvs.push({
        ...env,
        platform: detected.platform,
        platformLabel: detected.platformLabel,
        handleOrDomain: detected.handleOrDomain,
        title: env.title.trim() || `${detected.platformLabel} (${detected.handleOrDomain})`,
        url: normalized,
      });
    }

    const nextRoles = editRoles.length > 0 ? editRoles : [card.detectedRole || 'آفرینشگر'];
    const updatedCard: ProfileActivityCard = {
      ...card,
      title: cleanTitle,
      summary: cleanSummary,
      detectedRole: nextRoles[0],
      detectedRoles: nextRoles,
      detectedSpecialty: editSpecialty.trim() || undefined,
      detectedTendency: editTendency.trim() || undefined,
      detectedSkills: splitCommaTags(editSkillsText),
      contentTopics: splitCommaTags(editTopicsText),
      outputs: splitCommaTags(editOutputsText),
      experience: editExperience,
      participationTypes:
        editParticipations.length > 0 ? editParticipations : card.participationTypes,
      categories: editCategories,
      audiences: editAudiences,
      startDate: editStartDate.trim() || undefined,
      endDate: editEndDate.trim() || undefined,
      environments: sanitizedEnvs,
      source: 'ai_edited',
      updatedAt: new Date().toISOString(),
    };

    onUpdateCard?.(updatedCard);
    setEditError(null);
    setShowEditModal(false);
  };

  const [peerEvalOpen, setPeerEvalOpen] = useState(false);
  const [activityPeerEvaluations, setActivityPeerEvaluations] = useState<
    ExplorePeerEvaluationRecord[]
  >(() => getCachedExploreSnapshot().peerEvaluations[`activity:${card.id}`] || []);

  const resolvedEvaluator = useMemo<EvaluatorIdentity>(() => {
    if (evaluatorProp) return evaluatorProp;
    const session = getAuthSession();
    const u = session.user;
    const scopeKey = getAccountScopeKey(u);
    const fullName = u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'کاربر اشراق' : 'کاربر اشراق';
    const socialMeta = readScopedStorage<{ username?: string }>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      {},
      scopeKey
    );
    return {
      scopeKey,
      userId: u?.id,
      fullName,
      username: socialMeta.username || undefined,
    };
  }, [evaluatorProp]);

  useEffect(() => {
    let active = true;
    void fetchPublicExploreSnapshotFromDb().then((snap) => {
      if (active) {
        setActivityPeerEvaluations(snap.peerEvaluations[`activity:${card.id}`] || []);
      }
    });
    return () => {
      active = false;
    };
  }, [card.id]);

  return (
    <div className="motion-enter space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
        >
          <ArrowRight className="h-4 w-4" />
          <span>{backLabel}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <ExploreItemEvaluationTrigger
            evaluations={activityPeerEvaluations}
            evaluatorScopeKey={resolvedEvaluator.scopeKey}
            isOpen={peerEvalOpen}
            onToggle={() => setPeerEvalOpen((prev) => !prev)}
          />

          {!readOnly &&
            (isOwner ? (
              <>
                <button
                  type="button"
                  onClick={handleOpenEditModal}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] bg-brand-gradient px-3.5 text-xs font-bold text-brand-surface shadow-sm"
                >
                  <Edit3 className="h-4 w-4" />
                  <span>ویرایش و اصلاح</span>
                </button>
                {onToggleArchiveCard && (
                  <button
                    type="button"
                    onClick={() => onToggleArchiveCard(card)}
                    className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] border px-3 text-xs font-bold transition-colors ${
                      card.archivedAt
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-primary-soft'
                    }`}
                  >
                    {card.archivedAt ? (
                      <>
                        <ArchiveRestore className="h-4 w-4" />
                        <span>خروج از آرشیو</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-4 w-4" />
                        <span>آرشیو کارت</span>
                      </>
                    )}
                  </button>
                )}
                {onRequestDeleteCard && (
                  <button
                    type="button"
                    onClick={() => onRequestDeleteCard(card)}
                    className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>حذف کارت</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowCollabModal(true)}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] bg-brand-gradient px-3.5 text-xs font-bold text-brand-surface shadow-sm"
              >
                <Handshake className="h-4 w-4" />
                <span>{hasSentCollaboration ? 'پیشنهاد مجدد همکاری' : 'پیشنهاد همکاری'}</span>
              </button>
            ))}
        </div>
      </div>

      {card.archivedAt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <div className="font-extrabold">این کارت فعالیت آرشیو شده است</div>
              <p className="mt-0.5 text-[11px] leading-5 text-amber-900">
                کارت‌های آرشیوشده از دید سایر کاربران پنهان و غیرفعال هستند و فقط برای خود شما نمایش
                داده می‌شوند.
              </p>
            </div>
          </div>
          {isOwner && !readOnly && onToggleArchiveCard && (
            <button
              type="button"
              onClick={() => onToggleArchiveCard(card)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-amber-400 bg-white px-3 text-[11px] font-bold text-amber-900 hover:bg-amber-100/70 transition-colors"
            >
              <ArchiveRestore className="h-3.5 w-3.5" />
              <span>خروج از آرشیو و فعال‌سازی</span>
            </button>
          )}
        </div>
      )}

      <ExploreItemEvaluationAccordion
        targetType="activity"
        targetId={card.id}
        targetTitle={card.title}
        activityItemId={card.id}
        ownerUsername={ownerUsername}
        evaluator={resolvedEvaluator}
        evaluations={activityPeerEvaluations}
        isOpen={peerEvalOpen}
        onToggle={() => setPeerEvalOpen((prev) => !prev)}
        onEvaluationsUpdated={(_key, updatedList) => setActivityPeerEvaluations(updatedList)}
        onNotify={(type, title, desc) => onNotify?.(type, title, desc)}
      />

      {/* Main Hero Card */}
      <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-status-gray">
              <span>{ownerFullName}</span>
              <span aria-hidden="true">·</span>
              <bdi dir="ltr">@{ownerUsername}</bdi>
            </div>
            <h2 className="mt-1 text-base font-bold text-brand-primary">{card.title}</h2>
            {card.roleHint && (
              <p className="mt-0.5 text-xs font-medium text-status-gray">{card.roleHint}</p>
            )}
          </div>
        </div>

        {card.coverImageDataUrl && (
          <ActivityCoverPreview
            src={card.coverImageDataUrl}
            title={card.title}
            heightClassName="h-52"
            onZoom={(src, title) => setLightboxImage({ src, title })}
          />
        )}

        <p className="text-xs font-normal text-brand-text leading-7">{card.summary}</p>

        {card.aiReasoning && (
          <div className="rounded-[12px] bg-ui-subtle p-3 text-[11px] font-normal text-status-gray">
            <span className="inline-flex items-center gap-1 font-bold text-brand-primary me-1">
              <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>توضیح تکمیلی:</span>
            </span>
            {card.aiReasoning}
          </div>
        )}
      </section>

      {/* Skill Validity Countdown, Multi-Channel Status & Continuation Form (Owner-only; hidden from other users) */}
      {isOwner &&
        !readOnly &&
        (passingCardEvaluations.length > 0 ||
          isCardStagnantClosed ||
          (activityTeamMembers.length > 0 && roleSkillValidityRows.length > 0)) && (
        <section
          ref={renewalSectionRef}
          aria-label="وضعیت اعتبار مهارتی و استمرار فعالیت"
          className={`rounded-[16px] border p-4 space-y-3 ${
            isCardStagnantClosed
              ? 'border-rose-200 bg-rose-50/75'
              : passingCardEvaluations.some((e) => computeEvaluationLifecycle(e).needsRenewalAction)
              ? 'border-amber-300 bg-amber-50/80'
              : 'border-sky-200 bg-sky-50/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-brand-primary">
              <CalendarClock className="h-4 w-4 text-brand-tertiary" />
              <span>
                {isCardStagnantClosed
                  ? 'وضعیت کارت فعالیت: راکد و بسته‌شده'
                  : 'وضعیت اعتبار مهارتی و فعال‌بودن کارت'}
              </span>
            </div>
            {isCardStagnantClosed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                <XCircle className="h-3 w-3" />
                راکد و بسته
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                <CheckCircle2 className="h-3 w-3" />
                فعال
              </span>
            )}
          </div>

          {/* Evaluated Skills Validity List */}
          <div className="space-y-2">
            {roleSkillValidityRows.map((row) => {
              const ev = row.evaluation;
              if (!ev) {
                return (
                  <button
                    type="button"
                    key={row.id}
                    onClick={() => setSelectedRoleSkillDetailId(row.id)}
                    aria-haspopup="dialog"
                    aria-label={`جزئیات احراز ${row.fullName}، ${row.roleSkill}`}
                    className="w-full rounded-[12px] border border-white/80 bg-white/90 p-3 text-start text-xs shadow-2xs transition hover:border-brand-primary/30 hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
                  >
                    <strong className="block text-sm text-brand-primary">{row.fullName}</strong>
                    <span className="mt-1 flex flex-wrap items-center gap-2 font-bold text-brand-text">
                      <span>{row.roleSkill}</span>
                      <span className="rounded-[6px] border border-ui-border bg-ui-subtle px-1.5 py-0.5 text-[10px] text-status-gray">
                        ارزیابی نشده
                      </span>
                    </span>
                    <span className="mt-2 block text-[11px] text-status-gray">
                      برای همین فعالیت اعتباری ثبت نشده · برای مشاهدهٔ جزئیات احراز کلیک کنید
                    </span>
                  </button>
                );
              }

              const lc = computeEvaluationLifecycle(ev);
              const gradeStyle =
                ev.grade === 'A'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : ev.grade === 'B'
                  ? 'bg-sky-100 text-sky-800 border-sky-200'
                  : ev.grade === 'C'
                  ? 'bg-amber-100 text-amber-900 border-amber-200'
                  : ev.grade === 'D'
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : 'bg-ui-subtle text-status-gray border-ui-border';
              const statusLabel =
                ev.grade === 'D'
                  ? 'رد شده؛ اعتبار فعال ندارد'
                  : ev.grade === 'pending'
                  ? 'در انتظار سطح‌بندی'
                  : lc.isStagnantClosed
                  ? 'راکد و بسته‌شده'
                  : lc.effectiveStatus === 'expired'
                  ? 'اعتبار پایان‌یافته'
                  : lc.effectiveStatus === 'expiring_soon'
                  ? `نیازمند تمدید · ${toPersianDigits(lc.remainingDays)} روز باقی`
                  : `تا ${toPersianDigits(lc.remainingDays)} روز دیگر فعال است`;
              return (
                <button
                  type="button"
                  key={row.id}
                  onClick={() => setSelectedRoleSkillDetailId(row.id)}
                  aria-haspopup="dialog"
                  aria-label={`جزئیات اعتبار ${row.fullName}، ${row.roleSkill}`}
                  className="w-full rounded-[12px] border border-white/80 bg-white/90 p-3 text-start text-xs shadow-2xs transition hover:border-brand-primary/30 hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-sm text-brand-primary">{row.fullName}</strong>
                      <span className="mt-0.5 flex items-center gap-1.5 font-bold text-brand-text">
                        <Award className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                        {row.roleSkill}
                      </span>
                    </div>
                    <span className="text-[11px] font-extrabold text-brand-primary tabular-nums">
                      {statusLabel}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-[6px] border px-1.5 py-0.5 text-[10px] font-extrabold ${gradeStyle}`}
                    >
                      {getGradeShortFa(ev.grade)}
                    </span>
                    <span className="text-[10.5px] text-status-gray">
                      مدت کل اعتبار: <strong className="text-brand-text">{toPersianDigits(lc.validityDays)} روز</strong>
                    </span>
                    <span className="text-[10.5px] text-status-gray">
                      یادآوری: <strong className="text-brand-text">{ev.reminderAt ? formatDateTimeFa(ev.reminderAt) : 'ثبت نشده'}</strong>
                    </span>
                    <span className="text-[10.5px] text-status-gray">
                      باقی‌مانده: <strong className="text-brand-text">{toPersianDigits(lc.remainingDays)} روز</strong>
                    </span>
                  </div>

                  {['A', 'B', 'C'].includes(ev.grade) && !lc.isStagnantClosed && (
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-ui-subtle">
                      <div
                        className={`h-full rounded-full transition-all ${
                          lc.needsRenewalAction ? 'bg-amber-500' : 'bg-brand-primary'
                        }`}
                        style={{ width: `${lc.progressPercent}%` }}
                      />
                    </div>
                  )}

                  <span className="mt-2 block text-[10px] font-bold text-brand-tertiary">
                    برای مشاهدهٔ شواهد احراز و تاریخچه کلیک کنید
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-1.5 text-[10.5px] text-status-gray leading-5">
            <Bell className="h-3.5 w-3.5 shrink-0 text-brand-tertiary mt-0.5" />
            <span>
              زمان‌بندی یادآوری پایان اعتبار:{' '}
              <strong className="text-brand-text">
                {(expirySettings?.milestoneDays || [10, 7, 3, 1, 0])
                  .map((d) => (d === 0 ? 'روز انقضا' : `${toPersianDigits(d)} روز قبل`))
                  .join('، ')}
              </strong>{' '}
              از طریق:{' '}
              <strong className="text-brand-text">
                {[
                  (expirySettings?.channels.inApp ?? true) && 'اعلان درون‌برنامه‌ای',
                  (expirySettings?.channels.bale ?? true) && 'ربات بله',
                  (expirySettings?.channels.internalTicket ?? true) && 'تیکت داخلی سامانه',
                  expirySettings?.channels.sms && 'پیامک',
                ]
                  .filter(Boolean)
                  .join('، ') || 'اعلان درون‌برنامه‌ای'}
              </strong>
            </span>
          </div>

          {/* Owner Interactive 3-Option Status Declaration (Renew / Completed / Unsure) */}
          {isOwner && !readOnly && activeRenewalTarget && (
            <div className="rounded-[12px] border border-brand-primary/20 bg-white p-3 space-y-3">
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-brand-primary">
                  اعلام وضعیت ادامه یا پایان این فعالیت و نقش‌ـ‌مهارت:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isSubmittingRenewal}
                    onClick={() => {
                      setRenewalStatusChoice('renew');
                      setShowContinuationForm(true);
                    }}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[9px] px-3 text-xs font-bold transition-colors ${
                      showContinuationForm && renewalStatusChoice === 'renew'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>تمدید فعالیت</span>
                  </button>

                  {!isCardStagnantClosed && (
                    <button
                      type="button"
                      disabled={isSubmittingRenewal}
                      onClick={() => {
                        setRenewalStatusChoice('completed');
                        setShowContinuationForm(true);
                      }}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[9px] px-3 text-xs font-bold transition-colors ${
                        showContinuationForm && renewalStatusChoice === 'completed'
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>اتمام این فعالیت</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSubmittingRenewal}
                    onClick={() => {
                      setRenewalStatusChoice('unsure');
                      setShowContinuationForm(true);
                    }}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[9px] px-3 text-xs font-bold transition-colors ${
                      showContinuationForm && renewalStatusChoice === 'unsure'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    }`}
                  >
                    <AlertCircle className="h-3.5 w-3.5" />
                    <span>مطمئن نیستم</span>
                  </button>
                </div>
              </div>

              {showContinuationForm && (
                <form
                  onSubmit={handleSubmitStatusChoice}
                  className="space-y-2.5 border-t border-ui-border pt-3"
                >
                  <div className="text-xs font-bold text-brand-primary">
                    {renewalStatusChoice === 'renew'
                      ? 'فرم تمدید فعالیت و ارسال مستندات جدید برای احراز و ارزیابی'
                      : renewalStatusChoice === 'completed'
                      ? 'فرم اتمام فعالیت و ثبت گزارش پایان کار (اختیاری)'
                      : 'اعلام وضعیت «مطمئن نیستم» و ارسال یادداشت برای پیگیری کارشناس'}
                  </div>

                  {passingCardEvaluations.length > 1 && (
                    <select
                      value={activeRenewalTarget.itemId}
                      onChange={(e) => setSelectedRenewalItemId(e.target.value)}
                      className="h-10 w-full rounded-[9px] border border-ui-border bg-ui-subtle/50 px-3 text-xs font-bold text-brand-primary"
                    >
                      {passingCardEvaluations.map((ev) => (
                        <option key={ev.itemId} value={ev.itemId}>
                          {ev.skillName} ({getGradeShortFa(ev.grade)})
                        </option>
                      ))}
                    </select>
                  )}

                  <textarea
                    rows={3}
                    value={continuationNote}
                    onChange={(e) => setContinuationNote(e.target.value)}
                    placeholder={
                      renewalStatusChoice === 'renew'
                        ? 'توضیحات و مستندات جدید استمرار فعالیت (آثار جدید، گزارش پیشرفت، آمار یا خروجی‌های تازه) را برای احراز بنویسید...'
                        : renewalStatusChoice === 'completed'
                        ? 'گزارش کوتاه پایان کار (دستاوردهای نهایی یا دلیل اتمام فعالیت — اختیاری)...'
                        : 'اگر سوال یا ابهامی درباره ادامه این فعالیت دارید بنویسید (اختیاری)...'
                    }
                    className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-2.5 text-xs leading-6 text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:outline-none"
                  />

                  {renewalStatusChoice !== 'unsure' && (
                    <input
                      type="text"
                      dir="ltr"
                      value={continuationLink}
                      onChange={(e) => setContinuationLink(e.target.value)}
                      placeholder={
                        renewalStatusChoice === 'renew'
                          ? 'https://... (لینک مستندات یا نمونه‌کار جدید برای احراز — می‌توانید چند لینک را با ویرگول جدا کنید)'
                          : 'https://... (لینک خروجی یا گزارش نهایی — اختیاری)'
                      }
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:outline-none"
                    />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSubmittingRenewal}
                      className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] px-4 text-xs font-extrabold text-white disabled:opacity-50 transition-colors ${
                        renewalStatusChoice === 'renew'
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : renewalStatusChoice === 'completed'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {isSubmittingRenewal
                          ? 'در حال ثبت...'
                          : renewalStatusChoice === 'renew'
                          ? 'ثبت درخواست تمدید و ارسال برای احراز'
                          : renewalStatusChoice === 'completed'
                          ? 'ثبت اتمام فعالیت و گزارش پایان کار'
                          : 'ثبت وضعیت مطمئن نیستم'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowContinuationForm(false)}
                      className="h-[42px] rounded-[10px] border border-ui-border px-3 text-xs font-bold text-status-gray hover:bg-ui-subtle"
                    >
                      انصراف
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Previous Continuation Logs */}
          {card.continuationLogs && card.continuationLogs.length > 0 && (
            <div className="space-y-1.5 border-t border-black/10 pt-2.5">
              <div className="text-[11px] font-bold text-brand-primary">
                سوابق ثبت‌شده استمرار این فعالیت ({toPersianDigits(card.continuationLogs.length)})
              </div>
              {card.continuationLogs.slice(0, 3).map((log) => (
                <div
                  key={log.id}
                  className="rounded-[9px] bg-white/85 px-2.5 py-2 text-[11px] text-brand-text space-y-0.5"
                >
                  <div className="leading-5">{log.note}</div>
                  {log.link && (
                    <a
                      href={log.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-[10px] text-brand-tertiary hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>{log.link}</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Role, Specialty, Tendency, Skills & Content Topics + Experience & Execution Details (Owner-only) */}
      {isOwner && !readOnly && (
        <>
      <details className="group space-y-3 rounded-[16px] border border-ui-border bg-brand-surface p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 border-b border-ui-border pb-2.5 [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-1.5 text-sm font-bold text-brand-primary">
            <Award className="h-4 w-4 text-brand-gold" />
            <span>نقش، تخصص، گرایش و مهارت‌ها</span>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-brand-primary transition-transform group-open:rotate-180" />
        </summary>

        <dl className="divide-y divide-ui-border text-xs">
          <div className="flex items-start justify-between gap-2 py-2">
            <dt className="text-status-gray shrink-0">نقش‌ها</dt>
            <dd className="font-bold text-brand-primary text-end">
              {(card.detectedRoles && card.detectedRoles.length > 0
                ? card.detectedRoles
                : [card.detectedRole]
              ).join(' · ')}
            </dd>
          </div>
          {card.detectedSpecialty && (
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-status-gray">تخصص</dt>
              <dd className="font-bold text-brand-primary text-end">{card.detectedSpecialty}</dd>
            </div>
          )}
          {card.detectedTendency && (
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="inline-flex items-center gap-1 text-status-gray">
                <Compass className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>گرایش</span>
              </dt>
              <dd className="font-bold text-brand-text text-end">{card.detectedTendency}</dd>
            </div>
          )}
        </dl>

        {card.detectedSkills.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-brand-primary">مهارت‌ها</div>
            <div className="flex flex-wrap gap-1.5">
              {card.detectedSkills.map((skill) => {
                const matchedEval = cardEvaluations.find(
                  (e) =>
                    e.skillName.trim().toLowerCase() === skill.trim().toLowerCase() &&
                    e.grade !== 'pending'
                );
                const badgeCls =
                  matchedEval?.grade === 'A'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : matchedEval?.grade === 'B'
                    ? 'bg-sky-100 text-sky-800 border-sky-200'
                    : matchedEval?.grade === 'C'
                    ? 'bg-amber-100 text-amber-900 border-amber-200'
                    : matchedEval?.grade === 'D'
                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                    : '';
                return (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-ui-border bg-ui-subtle px-2.5 py-1 text-xs font-medium text-brand-primary"
                  >
                    <span>{skill}</span>
                    {matchedEval && (
                      <span
                        className={`rounded-[5px] border px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${badgeCls}`}
                      >
                        {matchedEval.grade === 'D' ? 'رد شده' : getGradeShortFa(matchedEval.grade)}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {card.contentTopics.length > 0 && (
          <div className="rounded-[12px] bg-ui-subtle p-3 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Tag className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>موضوع محتوایی فعالیت</span>
            </div>
            <p className="text-xs font-medium text-brand-text">
              {card.contentTopics.join(' · ')}
            </p>
          </div>
        )}
      </details>

      {/* Experience, Participation, Categories, Audiences & Outputs */}
      <details className="group space-y-3 rounded-[16px] border border-ui-border bg-brand-surface p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 border-b border-ui-border pb-2.5 text-sm font-bold text-brand-primary [&::-webkit-details-marker]:hidden">
          <span>سابقه، نوع مشارکت و ویژگی‌های اجرایی</span>
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>

        <div className="space-y-3">
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                <Clock className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>سابقه فعالیت</span>
              </span>
              <span className="font-bold text-brand-primary">{expLabel}</span>
            </div>
            {card.experienceBasis && (
              <p className="text-[11px] font-normal text-status-gray">
                <strong className="font-bold text-brand-text">مبنای تشخیص: </strong>
                {card.experienceBasis}
              </p>
            )}
          </div>

          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                <Briefcase className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>نوع مشارکت</span>
              </span>
              <span className="font-bold text-brand-primary text-end">
                {participationLabels || 'مستقل'}
              </span>
            </div>
            {card.participationBasis && (
              <p className="text-[11px] font-normal text-status-gray">
                <strong className="font-bold text-brand-text">مبنای تشخیص: </strong>
                {card.participationBasis}
              </p>
            )}
          </div>

          <dl className="divide-y divide-ui-border text-xs">
            {(card.startDate || card.endDate) && (
              <div className="flex items-center justify-between gap-2 py-2">
                <dt className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                  <Calendar className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>تاریخ شروع و پایان</span>
                </dt>
                <dd className="font-medium text-brand-text tabular-nums">
                  {card.startDate ? `از ${toPersianDigits(card.startDate)}` : 'شروع نامشخص'} تا{' '}
                  {card.endDate ? toPersianDigits(card.endDate) : 'ادامه دارد'}
                </dd>
              </div>
            )}
            {categoryLabels && (
              <div className="py-2 space-y-0.5">
                <dt className="font-bold text-brand-primary">دسته‌های فعالیت</dt>
                <dd className="text-status-gray">{categoryLabels}</dd>
              </div>
            )}
            {audienceLabels && (
              <div className="py-2 space-y-0.5">
                <dt className="font-bold text-brand-primary">مخاطبان هدف</dt>
                <dd className="text-status-gray">{audienceLabels}</dd>
              </div>
            )}
            {card.outputs.length > 0 && (
              <div className="py-2 space-y-0.5">
                <dt className="font-bold text-brand-primary">قالب‌ها و خروجی‌ها</dt>
                <dd className="text-status-gray">{card.outputs.join(' · ')}</dd>
              </div>
            )}
          </dl>
        </div>
      </details>
        </>
      )}

      {/* Environments & Per-Link Metrics */}
      {card.environments.length > 0 && (
        <details className="group space-y-3 rounded-[16px] border border-ui-border bg-brand-surface p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 border-b border-ui-border pb-2.5 [&::-webkit-details-marker]:hidden">
            <span className="text-sm font-bold text-brand-primary">
              محیط‌های فعالیت و آمار اختصاصی
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-xs font-medium text-status-gray tabular-nums">
                {toPersianDigits(card.environments.length)} محیط
              </span>
              <ChevronDown className="h-4 w-4 text-brand-primary transition-transform group-open:rotate-180" />
            </span>
          </summary>

          <div className="space-y-3">
            {card.environments.map((env) => {
              const isSocial = isSocialOrMessengerPlatform(env.platform);
              const envMetrics =
                env.metrics ||
                (isSocial && env.id === firstSocialEnvId ? card.channelMetrics : undefined);
              const membersFmt = formatPersianMetric(envMetrics?.membersCount);
              const viewsFmt = formatPersianMetric(envMetrics?.avgViewsLast30Posts);
              const postsFmt = formatPersianMetric(envMetrics?.avgPostsLastWeek);
              const pulseInfo =
                envMetrics?.activityPulse && envMetrics.activityPulse !== 'unknown'
                  ? ACTIVITY_PULSE_LABELS[envMetrics.activityPulse]
                  : null;

              return (
                <div
                  key={env.id}
                  className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-ui-border bg-brand-surface text-brand-primary">
                        {renderPlatformIcon(env.platform, 'h-4 w-4')}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-brand-primary truncate">
                          {env.title}
                        </div>
                        <a
                          href={env.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-status-gray hover:text-brand-primary max-w-full"
                        >
                          <bdi dir="ltr" className="truncate max-w-[160px]">
                            {env.handleOrDomain}
                          </bdi>
                          <span>· {env.platformLabel}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    </div>
                  </div>

                  {isSocial && (
                    <>
                      <div className="grid grid-cols-3 gap-2 rounded-[8px] border border-ui-border bg-brand-surface p-2 text-center">
                        <div>
                          <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                            <Users className="h-3 w-3 text-brand-tertiary" />
                            <span>ممبرها</span>
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                            {membersFmt || '—'}
                          </div>
                        </div>
                        <div className="border-x border-ui-border">
                          <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                            <Eye className="h-3 w-3 text-brand-tertiary" />
                            <span>بازدید ۳۰ پست</span>
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                            {viewsFmt || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                            <BarChart3 className="h-3 w-3 text-brand-tertiary" />
                            <span>پست هفتگی</span>
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                            {postsFmt || '—'}
                          </div>
                        </div>
                      </div>

                      {(envMetrics?.engagementRate || pulseInfo) && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray">
                          {envMetrics?.engagementRate && (
                            <span className="inline-flex items-center gap-1 font-medium text-brand-primary tabular-nums">
                              <Percent className="h-3 w-3 text-brand-tertiary" />
                              <span>
                                تعامل: <bdi dir="ltr">{toPersianDigits(envMetrics.engagementRate)}</bdi>
                              </span>
                            </span>
                          )}
                          {pulseInfo && (
                            <span className="inline-flex items-center gap-1 font-medium text-brand-text">
                              <Activity className="h-3 w-3 text-brand-tertiary" />
                              <span>{pulseInfo.label}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {(() => {
                        const envHistory = getNormalizedMetricsHistory(envMetrics, env.id);
                        if (envHistory.length === 0) return null;
                        return (
                          <MetricsGrowthChart
                            history={envHistory}
                            title={`نمودار رشد ${env.title}`}
                            compact
                          />
                        );
                      })()}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}

      {/* Media Attachments */}

      {card.mediaAttachments && card.mediaAttachments.length > 0 && (
        <details className="group space-y-3 rounded-[16px] border border-ui-border bg-brand-surface p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold text-brand-primary [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <Paperclip className="h-4 w-4 text-brand-tertiary" />
              <span>پیوست‌های رسانه‌ای ({toPersianDigits(card.mediaAttachments.length)})</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-brand-primary transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-wrap gap-2">
            {card.mediaAttachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-ui-border bg-ui-subtle px-2.5 py-1.5 text-xs text-brand-text"
              >
                {renderMediaCategoryIcon(att.category, 'h-3.5 w-3.5 text-brand-tertiary')}
                <span className="max-w-[160px] truncate">{att.name}</span>
                <span className="text-[11px] text-status-gray">
                  ({getMediaCategoryLabel(att.category)})
                </span>
              </span>
            ))}
          </div>
        </details>
      )}

      {!isOwner && !readOnly && (
        <section className="rounded-[16px] border border-brand-primary/25 bg-ui-primary-soft p-4 space-y-3">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-brand-primary text-brand-surface">
              <Handshake className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-brand-primary">
                پیشنهاد همکاری روی این فعالیت
              </h3>
              <p className="mt-0.5 text-xs font-normal text-status-gray">
                برای تولید مشترک، بازنشر محتوا، پویش یا مشاوره تخصصی با {ownerFullName} درخواست
                همکاری ثبت کنید.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCollabModal(true)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface shadow-sm"
          >
            <Handshake className="h-5 w-5" />
            <span>
              {hasSentCollaboration
                ? 'پیشنهاد همکاری ثبت شد · ارسال پیشنهاد جدید'
                : 'ارسال پیشنهاد همکاری'}
            </span>
          </button>
        </section>
      )}

      {!isOwner && !readOnly && showCollabModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="collab-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCollabModal(false);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Handshake className="h-5 w-5 text-brand-primary" />
                <h3 id="collab-modal-title" className="text-sm font-bold text-brand-primary">
                  پیشنهاد همکاری
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCollabModal(false)}
                aria-label="بستن"
                className="flex h-11 w-11 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSendCollab} className="p-4 space-y-4">
              <div className="rounded-[12px] bg-ui-subtle p-3 text-xs">
                <div className="font-bold text-brand-primary">{card.title}</div>
                <div className="mt-0.5 text-status-gray">
                  مخاطب: {ownerFullName} (<bdi dir="ltr">@{ownerUsername}</bdi>)
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-brand-primary">
                  نوع همکاری پیشنهادی را انتخاب کنید
                </div>
                <div className="space-y-2">
                  {COLLABORATION_TYPES.map((type) => {
                    const selected = selectedCollabTypes.includes(type);
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => toggleCollabType(type)}
                        aria-pressed={selected}
                        className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[12px] border px-3 text-xs transition-colors duration-200 ${
                          selected
                            ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                            : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                        }`}
                      >
                        <span>{type}</span>
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-brand-primary bg-brand-primary text-brand-surface'
                              : 'border-ui-border-strong bg-brand-surface'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="collab-note-input"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  توضیح کوتاه پیشنهاد <span className="font-normal text-status-gray">(اختیاری)</span>
                </label>
                <textarea
                  id="collab-note-input"
                  rows={3}
                  value={collabNote}
                  onChange={(e) => setCollabNote(e.target.value)}
                  placeholder="موضوع، زمان‌بندی یا ایده همکاری خود را کوتاه بنویسید..."
                  className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCollabModal(false)}
                  className="min-h-[48px] rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
                >
                  <Send className="h-4 w-4" />
                  <span>ارسال پیشنهاد همکاری</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedRoleSkillDetail && (
        <RoleSkillValidityDetailModal
          row={selectedRoleSkillDetail}
          card={card}
          onClose={() => setSelectedRoleSkillDetailId(null)}
        />
      )}

      {isOwner && !readOnly && showEditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-card-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowEditModal(false);
          }}
        >
          <div className="motion-modal w-full max-w-[430px] max-h-[88dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Edit3 className="h-5 w-5 text-brand-primary" />
                <h3 id="edit-card-modal-title" className="text-sm font-bold text-brand-primary">
                  ویرایش و اصلاح کارت فعالیت
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                aria-label="بستن"
                className="flex h-11 w-11 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-4 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-status-red/10 p-3 text-xs text-status-red"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="edit-card-title"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  عنوان فعالیت
                </label>
                <input
                  id="edit-card-title"
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="min-h-[46px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-card-summary"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  شرح و خلاصه فعالیت
                </label>
                <textarea
                  id="edit-card-summary"
                  rows={4}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs leading-6 text-brand-text"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-brand-primary">نقش‌ها</div>
                <div className="flex flex-wrap gap-1.5">
                  {ESHRAGH_ROLES_QUICK.map((role) => {
                    const selected = editRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleEditRole(role)}
                        aria-pressed={selected}
                        className={`min-h-[38px] rounded-[10px] border px-3 text-xs transition-colors duration-200 ${
                          selected
                            ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                            : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-card-specialty"
                    className="block text-xs font-bold text-brand-primary mb-1.5"
                  >
                    تخصص اصلی
                  </label>
                  <input
                    id="edit-card-specialty"
                    type="text"
                    value={editSpecialty}
                    onChange={(e) => setEditSpecialty(e.target.value)}
                    className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-card-tendency"
                    className="block text-xs font-bold text-brand-primary mb-1.5"
                  >
                    گرایش
                  </label>
                  <input
                    id="edit-card-tendency"
                    type="text"
                    value={editTendency}
                    onChange={(e) => setEditTendency(e.target.value)}
                    className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-card-skills"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  مهارت‌ها <span className="font-normal text-status-gray">(با ویرگول جدا کنید)</span>
                </label>
                <input
                  id="edit-card-skills"
                  type="text"
                  value={editSkillsText}
                  onChange={(e) => setEditSkillsText(e.target.value)}
                  className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-card-topics"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  موضوعات محتوایی{' '}
                  <span className="font-normal text-status-gray">(با ویرگول جدا کنید)</span>
                </label>
                <input
                  id="edit-card-topics"
                  type="text"
                  value={editTopicsText}
                  onChange={(e) => setEditTopicsText(e.target.value)}
                  className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-card-outputs"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  قالب‌ها و خروجی‌ها{' '}
                  <span className="font-normal text-status-gray">(با ویرگول جدا کنید)</span>
                </label>
                <input
                  id="edit-card-outputs"
                  type="text"
                  value={editOutputsText}
                  onChange={(e) => setEditOutputsText(e.target.value)}
                  className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-card-experience"
                  className="block text-xs font-bold text-brand-primary mb-1.5"
                >
                  سابقه فعالیت
                </label>
                <select
                  id="edit-card-experience"
                  value={editExperience}
                  onChange={(e) => setEditExperience(e.target.value as ExperienceDuration | '')}
                  className="min-h-[46px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                >
                  <option value="">انتخاب کنید...</option>
                  {EXPERIENCE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-card-start"
                    className="block text-xs font-bold text-brand-primary mb-1.5"
                  >
                    تاریخ شروع
                  </label>
                  <input
                    id="edit-card-start"
                    type="text"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                    placeholder="مثلاً ۱۴۰۱/۰۳"
                    className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-card-end"
                    className="block text-xs font-bold text-brand-primary mb-1.5"
                  >
                    تاریخ پایان
                  </label>
                  <input
                    id="edit-card-end"
                    type="text"
                    value={editEndDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                    placeholder="یا ادامه دارد"
                    className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-brand-primary">نوع مشارکت</div>
                <div className="flex flex-wrap gap-1.5">
                  {PARTICIPATION_OPTIONS.map((opt) => {
                    const selected = editParticipations.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleEditParticipation(opt.id)}
                        aria-pressed={selected}
                        className={`min-h-[38px] rounded-[10px] border px-2.5 text-xs transition-colors duration-200 ${
                          selected
                            ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                            : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-brand-primary">دسته‌های فعالیت</div>
                <div className="flex flex-wrap gap-1.5">
                  {ACTIVITY_CATEGORIES.map((cat) => {
                    const selected = editCategories.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleEditCategory(cat.id)}
                        aria-pressed={selected}
                        className={`min-h-[38px] rounded-[10px] border px-2.5 text-[11px] transition-colors duration-200 ${
                          selected
                            ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                            : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                        }`}
                      >
                        {cat.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-brand-primary">مخاطبان هدف</div>
                <div className="flex flex-wrap gap-1.5">
                  {AUDIENCE_OPTIONS.map((aud) => {
                    const selected = editAudiences.includes(aud.id);
                    return (
                      <button
                        key={aud.id}
                        type="button"
                        onClick={() => toggleEditAudience(aud.id)}
                        aria-pressed={selected}
                        className={`min-h-[38px] rounded-[10px] border px-2.5 text-[11px] transition-colors duration-200 ${
                          selected
                            ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                            : 'border-ui-border-strong bg-brand-surface font-medium text-brand-text'
                        }`}
                      >
                        {aud.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 rounded-[14px] border border-ui-border bg-ui-subtle p-3">
                <div className="text-xs font-bold text-brand-primary">
                  محیط‌ها و لینک‌های فعالیت ({toPersianDigits(editEnvironments.length)})
                </div>

                {editEnvironments.map((env, index) => (
                  <div
                    key={env.id}
                    className="rounded-[12px] border border-ui-border bg-brand-surface p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-brand-primary">
                        {env.platformLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditEnvironments((prev) => prev.filter((item) => item.id !== env.id))
                        }
                        aria-label={`حذف ${env.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-[10px] text-status-red hover:bg-status-red/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={env.title}
                      onChange={(e) => {
                        const value = e.target.value;
                        setEditEnvironments((prev) =>
                          prev.map((item, i) => (i === index ? { ...item, title: value } : item))
                        );
                      }}
                      placeholder="عنوان محیط"
                      className="min-h-[40px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs text-brand-text"
                    />
                    <input
                      type="url"
                      dir="ltr"
                      value={env.url}
                      onChange={(e) => {
                        const value = e.target.value;
                        setEditEnvironments((prev) =>
                          prev.map((item, i) => (i === index ? { ...item, url: value } : item))
                        );
                      }}
                      placeholder="https://..."
                      className="min-h-[40px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs text-brand-text"
                    />
                  </div>
                ))}

                <div className="space-y-2 border-t border-ui-border pt-2.5">
                  <div className="text-[11px] font-bold text-status-gray">افزودن لینک جدید</div>
                  <input
                    type="text"
                    value={newEnvTitle}
                    onChange={(e) => setNewEnvTitle(e.target.value)}
                    placeholder="عنوان اختیاری (مثلاً کانال اصلی)"
                    className="min-h-[40px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs text-brand-text"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={newEnvUrl}
                      onChange={(e) => setNewEnvUrl(e.target.value)}
                      placeholder="https://eitaa.com/channel"
                      className="min-h-[44px] flex-1 rounded-[10px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs text-brand-text"
                    />
                    <button
                      type="button"
                      onClick={handleAddEnvironment}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-[10px] border border-brand-primary bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft"
                    >
                      <Plus className="h-4 w-4" />
                      <span>افزودن</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="min-h-[48px] rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
                >
                  <Check className="h-4 w-4" />
                  <span>ذخیره تغییرات</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage?.src || null}
        title={lightboxImage?.title || card.title}
        subtitle={`${ownerFullName} · @${ownerUsername}`}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};
