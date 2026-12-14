import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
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
  Handshake,
  Paperclip,
  Percent,
  Plus,
  Send,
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
import {
  computeEvaluationLifecycle,
  findEvaluationsForCard,
  getGradeShortFa,
} from '../../lib/skill-evaluation';
import { getReferenceCatalogList } from '../../services/catalog.service';
import {
  fetchSkillEvaluationsFromDb,
  getCachedSkillEvaluations,
  respondToSkillRenewalInDb,
} from '../../services/state-sync.service';
import { SkillEvaluationStore } from '../../types/admin';
import { detectPlatformFromUrl, normalizeSafeHttpUrl } from '../../lib/validation';
import {
  ActivityCategoryId,
  ActivityEnvironmentItem,
  ExperienceDuration,
  ParticipationType,
  ProfileActivityCard,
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
  activityTeamMembers?: Array<{
    id: string;
    fullName: string;
    roleSkills: string[];
    userId: string | null;
  }>;
  onBack: () => void;
  onRequestVerifyEnvironment?: (cardId: string, environmentId?: string) => void;
  onUpdateCard?: (updatedCard: ProfileActivityCard) => void;
  onRenewalCompleted?: () => void;
  onNotify?: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
  onSubmitCollaboration: (payload: {
    cardId: string;
    cardTitle: string;
    types: string[];
    note: string;
  }) => void;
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
  activityTeamMembers = [],
  onBack,
  onUpdateCard,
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

  const roleSkillValidityRows = useMemo(() => {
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

    return [
      ...ownerRoleSkills.map((roleSkill) => ({
        id: `owner-${normalize(roleSkill)}`,
        fullName: ownerFullName,
        roleSkill,
        evaluation: findMatchingEvaluation(ownerRecords, roleSkill),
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
        }))
      ),
    ];
  }, [activityTeamMembers, card, cardEvaluations, evaluations, ownerFullName, ownerUserId]);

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

  const handleConfirmStillActive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRenewalTarget || isSubmittingRenewal) return;
    const cleanNote = continuationNote.trim();
    if (!cleanNote) {
      onNotify?.(
        'error',
        'لطفاً توضیحات ادامه فعالیت را وارد کنید',
        'شرح کوتاهی از استمرار فعالیت یا تولیدات جدید خود بنویسید.'
      );
      return;
    }

    setIsSubmittingRenewal(true);
    try {
      const res = await respondToSkillRenewalInDb(activeRenewalTarget.itemId, {
        response: 'yes',
        continuationNote: cleanNote,
        continuationLink: continuationLink.trim() || undefined,
        actorName: ownerFullName,
      });
      if (!res) {
        onNotify?.('error', 'خطا در ثبت استمرار فعالیت', 'لطفاً دوباره تلاش کنید.');
        return;
      }
      const now = new Date().toISOString();
      const updatedCard: ProfileActivityCard = {
        ...card,
        lifecycleStatus: 'active',
        closedAt: undefined,
        lastRenewedAt: now,
        renewalCount: (card.renewalCount || 0) + 1,
        continuationLogs: [
          {
            id: `cont-${Date.now()}`,
            note: cleanNote,
            link: continuationLink.trim() || undefined,
            skillName: activeRenewalTarget.skillName,
            createdAt: now,
          },
          ...(card.continuationLogs || []),
        ].slice(0, 20),
        updatedAt: now,
      };
      onUpdateCard?.(updatedCard);
      setEvaluations(getCachedSkillEvaluations());
      setContinuationNote('');
      setContinuationLink('');
      setShowContinuationForm(false);
      onRenewalCompleted?.();
      onNotify?.(
        'success',
        'استمرار فعالیت شما ثبت و اعتبار تمدید شد',
        `کارت فعالیت «${card.title}» برای ${toPersianDigits(
          res.evaluation.validityDays
        )} روز دیگر فعال است.`
      );
    } finally {
      setIsSubmittingRenewal(false);
    }
  };

  const handleDeclineAndCloseCard = async () => {
    if (!activeRenewalTarget || isSubmittingRenewal) return;
    setIsSubmittingRenewal(true);
    try {
      const res = await respondToSkillRenewalInDb(activeRenewalTarget.itemId, {
        response: 'no',
        actorName: ownerFullName,
      });
      if (!res) {
        onNotify?.('error', 'خطا در ثبت وضعیت راکد', 'لطفاً دوباره تلاش کنید.');
        return;
      }
      const now = new Date().toISOString();
      const updatedCard: ProfileActivityCard = {
        ...card,
        lifecycleStatus: 'stagnant_closed',
        closedAt: now,
        updatedAt: now,
      };
      onUpdateCard?.(updatedCard);
      setEvaluations(getCachedSkillEvaluations());
      setShowContinuationForm(false);
      onRenewalCompleted?.();
      onNotify?.(
        'info',
        'کارت فعالیت راکد و بسته شد',
        `بر اساس اعلام شما، فعالیت «${card.title}» در وضعیت راکد قرار گرفت.`
      );
    } finally {
      setIsSubmittingRenewal(false);
    }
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

  return (
    <div className="motion-enter space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
        >
          <ArrowRight className="h-4 w-4" />
          <span>{backLabel}</span>
        </button>

        {!readOnly &&
          (isOwner ? (
            <button
              type="button"
              onClick={handleOpenEditModal}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] bg-brand-gradient px-3.5 text-xs font-bold text-brand-surface shadow-sm"
            >
              <Edit3 className="h-4 w-4" />
              <span>ویرایش و اصلاح</span>
            </button>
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

      {/* Skill Validity Countdown, Multi-Channel Status & Continuation Form */}
      {(passingCardEvaluations.length > 0 ||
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
                  <div
                    key={row.id}
                    className="rounded-[12px] border border-white/80 bg-white/90 p-3 text-xs shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 font-bold text-brand-primary">
                      <span>{row.fullName}</span>
                      <span aria-hidden="true">|</span>
                      <span>{row.roleSkill}</span>
                      <span className="rounded-[6px] border border-ui-border bg-ui-subtle px-1.5 py-0.5 text-[10px] text-status-gray">
                        ارزیابی نشده
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-status-gray">
                      برای این فرد و این نقش‌مهارت در همین فعالیت، ارزیابی و اعتبار ثبت نشده است.
                    </p>
                  </div>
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
                <div
                  key={row.id}
                  className="rounded-[12px] border border-white/80 bg-white/90 p-3 text-xs space-y-2 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-brand-primary">
                      <Award className="h-3.5 w-3.5 text-brand-gold" />
                      <span>{row.fullName}</span>
                      <span aria-hidden="true">|</span>
                      <span>{row.roleSkill}</span>
                      <span
                        className={`rounded-[6px] border px-1.5 py-0.5 text-[10px] font-extrabold ${gradeStyle}`}
                      >
                        {getGradeShortFa(ev.grade)}
                      </span>
                    </div>
                    <span className="text-[11px] font-extrabold text-brand-primary tabular-nums">
                      {statusLabel}
                    </span>
                  </div>

                  {['A', 'B', 'C'].includes(ev.grade) && !lc.isStagnantClosed && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-ui-subtle">
                      <div
                        className={`h-full rounded-full transition-all ${
                          lc.needsRenewalAction ? 'bg-amber-500' : 'bg-brand-primary'
                        }`}
                        style={{ width: `${lc.progressPercent}%` }}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-status-gray">
                    <span>
                      مدت کل اعتبار:{' '}
                      <strong className="text-brand-text">
                        {toPersianDigits(lc.validityDays)} روز
                      </strong>
                    </span>
                    <span>
                      زمان یادآوری:{' '}
                      <strong className="text-brand-text">
                        {ev.reminderAt ? formatDateTimeFa(ev.reminderAt) : 'ثبت نشده'}
                        {' · '}{toPersianDigits(lc.reminderDaysBefore)} روز مانده به پایان
                      </strong>
                    </span>
                    <span>
                      اعتبار تا:{' '}
                      <strong className="text-brand-text">
                        {lc.validUntilIso ? formatDateTimeFa(lc.validUntilIso) : 'ندارد'}
                      </strong>
                    </span>
                    <span>
                      زمان ارزیابی:{' '}
                      <strong className="text-brand-text">
                        {ev.evaluatedAt ? formatDateTimeFa(ev.evaluatedAt) : 'ثبت نشده'}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 text-[10.5px] text-status-gray">
            <Bell className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
            <span>
              کانال‌های اطلاع‌رسانی اعتبار و یادآوری: اعلان درون‌برنامه‌ای، پیامک و ربات شبکه‌های
              اجتماعی
            </span>
          </div>

          {/* Owner Interactive Yes / No Prompt + Continuation Form */}
          {isOwner && !readOnly && activeRenewalTarget && (
            <div className="rounded-[12px] border border-brand-primary/20 bg-white p-3 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="text-xs font-extrabold text-brand-primary">
                  آیا این فعالیت توسط شما هنوز در حال انجام است؟
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSubmittingRenewal}
                    onClick={() => setShowContinuationForm(true)}
                    className={`inline-flex h-9 items-center gap-1 rounded-[9px] px-3 text-xs font-bold transition-colors ${
                      showContinuationForm
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>بله، ادامه دارد</span>
                  </button>
                  {!isCardStagnantClosed && (
                    <button
                      type="button"
                      disabled={isSubmittingRenewal}
                      onClick={() => void handleDeclineAndCloseCard()}
                      className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>خیر (راکد شود)</span>
                    </button>
                  )}
                </div>
              </div>

              {showContinuationForm && (
                <form
                  onSubmit={handleConfirmStillActive}
                  className="space-y-2.5 border-t border-ui-border pt-3"
                >
                  <div className="text-xs font-bold text-brand-primary">
                    فرم ادامه فعالیت و تمدید اعتبار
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
                    placeholder="توضیحات ادامه فعالیت (گزارش کوتاه از استمرار فعالیت، آثار جدید، برنامه‌ها یا خروجی‌های اخیر) را بنویسید..."
                    className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-2.5 text-xs leading-6 text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:outline-none"
                  />

                  <input
                    type="url"
                    dir="ltr"
                    value={continuationLink}
                    onChange={(e) => setContinuationLink(e.target.value)}
                    placeholder="https://... (لینک جدید یا نمونه‌کار تازه — اختیاری)"
                    className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs text-brand-text placeholder:text-status-gray focus:border-brand-primary focus:outline-none"
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSubmittingRenewal}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {isSubmittingRenewal ? 'در حال ثبت...' : 'این فعالیت هنوز ادامه دارد'}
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

      {/* Role, Specialty, Tendency, Skills & Content Topics */}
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
