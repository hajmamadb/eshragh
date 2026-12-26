import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  FileAudio,
  FileText,
  FileVideo,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  MessageCircle,
  Paperclip,
  Percent,
  Plus,
  Send,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  ACTIVITY_CATEGORIES,
  AUDIENCE_OPTIONS,
  EXPERIENCE_OPTIONS,
  PARTICIPATION_OPTIONS,
} from '../../data/activity-catalog';
import { toPersianDigits } from '../../lib/normalization';
import {
  readScopedStorage,
  removeScopedStorage,
  STORAGE_KEYS,
  writeScopedStorage,
} from '../../lib/storage';
import {
  detectPlatformFromUrl,
  normalizeSafeHttpUrl,
  sanitizeDigitsOnly,
} from '../../lib/validation';
import { humanizePersianDisplayToken } from '../../lib/smart-dossier-engine';
import {
  analyzeLinksWithAi,
  generateVerificationCode,
} from '../../services/activity.service';
import { getReferenceCatalogList } from '../../services/catalog.service';
import {
  ActivityCategoryId,
  ActivityEnvironmentItem,
  ActivityMediaAttachment,
  ActivityMediaAttachmentPayload,
  ChannelMetrics,
  ClarificationAnswer,
  ExperienceDuration,
  LinkAnalysisPreview,
  LocalMediaAttachmentDraft,
  MediaAttachmentCategory,
  ParticipationType,
  PlatformChannelType,
  ProfileActivityCard,
  QuickActivityDraft,
  TargetAudience,
} from '../../types/activity';
import {
  ACTIVITY_PULSE_LABELS,
  ChannelMetricsDetectorModal,
  isSocialOrMessengerPlatform,
} from './ChannelMetricsDetectorModal';

interface LinkActivityIntroSectionProps {
  initialDraft?: QuickActivityDraft | null;
  onConsumeInitialDraft?: () => void;
  onAddProfileCard: (card: ProfileActivityCard) => void;
  onAnalyzingChange?: (analyzing: boolean) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface LinkInputRow {
  id: string;
  url: string;
  metrics?: ChannelMetrics;
}

type LocalMediaAttachment = LocalMediaAttachmentDraft;

interface EditableEnvironmentDraft {
  id: string;
  platform: PlatformChannelType;
  platformLabel: string;
  title: string;
  url: string;
  handleOrDomain: string;
  metrics?: ChannelMetrics;
}

interface ActiveMetricsModalTarget {
  scope: 'input' | 'preview' | 'edit';
  key: string;
  title: string;
  platformLabel: string;
  url: string;
  initialMetrics?: ChannelMetrics;
}

type ResumableCreationPhase = 'input' | 'clarify' | 'preview' | 'edit';

interface PersistedActivityCreationDraft {
  phase: ResumableCreationPhase;
  linkRows: LinkInputRow[];
  noteDescription: string;
  attachments: LocalMediaAttachment[];
  coverImageDataUrl: string | null;
  preview: LinkAnalysisPreview | null;
  clarificationSelections: Record<string, string[]>;
  lastValidatedLinks: string[];
  lastPrefilledMetrics: Record<string, ChannelMetrics>;
  thinkingSnapshot: {
    descSnippet: string;
    platformLabels: string[];
    attachmentsCount: number;
    hasCover: boolean;
  };
  editDraft: {
    title: string;
    roleHint: string;
    detectedRoles: string[];
    detectedSpecialty: string;
    detectedTendency: string;
    detectedSkillsText: string;
    contentTopicsText: string;
    summary: string;
    categories: ActivityCategoryId[];
    experience: ExperienceDuration | '';
    experienceBasis: string;
    participation: ParticipationType[];
    participationBasis: string;
    audiences: TargetAudience[];
    outputsText: string;
    startDate: string;
    endDate: string;
    environments: EditableEnvironmentDraft[];
  };
  updatedAt: string;
}

function resolveRestoredPhase(
  draft: Partial<PersistedActivityCreationDraft> | null
): ResumableCreationPhase {
  if (!draft) return 'input';
  const hasPreview = Boolean(draft.preview);
  const hasQuestions = Boolean(draft.preview?.clarificationQuestions?.length);
  if (draft.phase === 'edit' && (hasPreview || draft.editDraft?.title?.trim())) {
    return 'edit';
  }
  if (draft.phase === 'preview' && hasPreview) {
    return 'preview';
  }
  if (draft.phase === 'clarify' && hasQuestions) {
    return 'clarify';
  }
  if (hasPreview) {
    return hasQuestions ? 'clarify' : 'preview';
  }
  return 'input';
}

function saveResilientDraft(draft: PersistedActivityCreationDraft): void {
  const hasAnyData =
    draft.phase !== 'input' ||
    Boolean(draft.preview) ||
    draft.noteDescription.trim().length > 0 ||
    draft.linkRows.some((r) => r.url.trim().length > 0 || hasAnyMetricValue(r.metrics)) ||
    draft.attachments.length > 0 ||
    Boolean(draft.coverImageDataUrl);

  if (!hasAnyData) {
    removeScopedStorage(STORAGE_KEYS.ACTIVITY_CREATION_DRAFT);
    return;
  }

  if (writeScopedStorage(STORAGE_KEYS.ACTIVITY_CREATION_DRAFT, draft)) {
    return;
  }

  const lightAttachments = draft.attachments.map(
    ({ inlineImage: _i, thumbnailDataUrl: _t, ...meta }) => meta
  );
  if (
    writeScopedStorage(STORAGE_KEYS.ACTIVITY_CREATION_DRAFT, {
      ...draft,
      attachments: lightAttachments,
    })
  ) {
    return;
  }

  writeScopedStorage(STORAGE_KEYS.ACTIVITY_CREATION_DRAFT, {
    ...draft,
    attachments: lightAttachments,
    coverImageDataUrl: null,
  });
}

const FALLBACK_ESHRAGH_ROLES_QUICK = [
  'آفرینشگر',
  'توزیعگر',
  'متفکر رسانه',
  'پیشران',
  'تعاملگر',
  'سفیر',
  'مرجع پاسخ',
  'فناور',
];

function getEshraghRolesQuick(): string[] {
  const fromDb = getReferenceCatalogList<{ name: string }>('eshragh_core_roles', []);
  return fromDb.length > 0 ? fromDb.map((r) => r.name) : FALLBACK_ESHRAGH_ROLES_QUICK;
}

function createEmptyMetrics(): ChannelMetrics {
  return {
    membersCount: '',
    avgViewsLast30Posts: '',
    avgPostsLastWeek: '',
  };
}

function hasAnyMetricValue(m?: ChannelMetrics): boolean {
  if (!m) return false;
  return Boolean(m.membersCount || m.avgViewsLast30Posts || m.avgPostsLastWeek);
}

export function formatPersianMetric(raw?: string): string | null {
  if (!raw) return null;
  const digits = sanitizeDigitsOnly(raw, 10);
  if (!digits) return null;
  const num = Number(digits);
  if (Number.isNaN(num)) return null;
  return toPersianDigits(num.toLocaleString('en-US'));
}

export function renderPlatformIcon(platform: PlatformChannelType, className = 'h-4 w-4') {
  switch (platform) {
    case 'eitaa':
    case 'bale':
    case 'rubika':
    case 'soroush':
    case 'telegram':
      return <MessageCircle className={className} />;
    case 'aparat':
    case 'youtube':
      return <Video className={className} />;
    case 'website':
      return <Globe className={className} />;
    default:
      return <Link2 className={className} />;
  }
}

export function renderMediaCategoryIcon(
  category: MediaAttachmentCategory,
  className = 'h-4 w-4'
) {
  switch (category) {
    case 'image':
      return <ImageIcon className={className} />;
    case 'video':
      return <FileVideo className={className} />;
    case 'audio':
      return <FileAudio className={className} />;
    case 'document':
      return <FileText className={className} />;
    default:
      return <Paperclip className={className} />;
  }
}

export function getMediaCategoryLabel(category: MediaAttachmentCategory): string {
  switch (category) {
    case 'image':
      return 'تصویر';
    case 'video':
      return 'ویدئو';
    case 'audio':
      return 'صوت / پادکست';
    case 'document':
      return 'سند / ارائه';
    default:
      return 'فایل رسانه‌ای';
  }
}

function classifyMediaFile(file: File): MediaAttachmentCategory {
  const mime = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(name)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi)$/.test(name)) return 'video';
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac)$/.test(name)) return 'audio';
  if (
    mime.includes('pdf') ||
    mime.includes('word') ||
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    mime.startsWith('text/') ||
    /\.(pdf|docx?|pptx?|txt|md)$/.test(name)
  ) {
    return 'document';
  }
  return 'other';
}

export function formatSizeLabel(sizeKb: number): string {
  if (sizeKb >= 1024) {
    return `${toPersianDigits((sizeKb / 1024).toFixed(1))} مگابایت`;
  }
  return `${toPersianDigits(Math.max(1, sizeKb))} کیلوبایت`;
}

function formatDurationSeconds(sec: number): string | undefined {
  if (!Number.isFinite(sec) || sec <= 0) return undefined;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export async function readLocalMediaAttachment(file: File): Promise<LocalMediaAttachment> {
  const category = classifyMediaFile(file);
  const sizeKb = Math.max(1, Math.round(file.size / 1024));
  const base: LocalMediaAttachment = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name.slice(0, 120),
    mimeType: file.type || 'application/octet-stream',
    category,
    sizeKb,
  };

  if (category === 'image') {
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (dataUrl) {
      base.thumbnailDataUrl = dataUrl;
      const dims = await new Promise<string | undefined>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(`${img.width}×${img.height}`);
        img.onerror = () => resolve(undefined);
        img.src = dataUrl;
      });
      if (dims) base.dimensionsLabel = dims;

      const allowedVisionMime =
        file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp';
      if (allowedVisionMime && file.size <= 3.5 * 1024 * 1024) {
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx > 0) {
          base.inlineImage = {
            mimeType: file.type as 'image/png' | 'image/jpeg' | 'image/webp',
            data: dataUrl.slice(commaIdx + 1),
          };
        }
      }
    }
  } else if (category === 'video' || category === 'audio') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const mediaMeta = await new Promise<{ duration?: string; dims?: string }>((resolve) => {
        const el = document.createElement(category === 'video' ? 'video' : 'audio');
        el.preload = 'metadata';
        const timer = setTimeout(() => resolve({}), 2500);
        el.onloadedmetadata = () => {
          clearTimeout(timer);
          const duration = formatDurationSeconds(el.duration);
          const dims =
            category === 'video' && (el as HTMLVideoElement).videoWidth > 0
              ? `${(el as HTMLVideoElement).videoWidth}×${(el as HTMLVideoElement).videoHeight}`
              : undefined;
          resolve({ duration, dims });
        };
        el.onerror = () => {
          clearTimeout(timer);
          resolve({});
        };
        el.src = objectUrl;
      });
      if (mediaMeta.duration) base.durationLabel = mediaMeta.duration;
      if (mediaMeta.dims) base.dimensionsLabel = mediaMeta.dims;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } else if (
    category === 'document' &&
    (file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name)) &&
    file.size <= 512 * 1024
  ) {
    try {
      const text = await file.text();
      if (text.trim()) {
        base.textExcerpt = text.trim().slice(0, 500);
      }
    } catch {
      // ignore read failure for non-plain documents
    }
  }

  return base;
}

function stripHeavyAttachmentFields(
  items: LocalMediaAttachment[]
): ActivityMediaAttachment[] {
  return items.map(({ inlineImage: _i, thumbnailDataUrl: _t, ...meta }) => meta);
}

function compressCoverImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : null;
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxWidth = 720;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export const LinkActivityIntroSection: React.FC<LinkActivityIntroSectionProps> = ({
  initialDraft,
  onConsumeInitialDraft,
  onAddProfileCard,
  onAnalyzingChange,
  onNotify,
}) => {
  const restoredDraftRef = useRef<Partial<PersistedActivityCreationDraft> | null | undefined>(
    undefined
  );
  if (restoredDraftRef.current === undefined) {
    restoredDraftRef.current = initialDraft
      ? null
      : readScopedStorage<Partial<PersistedActivityCreationDraft> | null>(
          STORAGE_KEYS.ACTIVITY_CREATION_DRAFT,
          null
        );
  }
  const restoredDraft = restoredDraftRef.current;

  const [linkRows, setLinkRows] = useState<LinkInputRow[]>(() =>
    Array.isArray(restoredDraft?.linkRows) && restoredDraft.linkRows.length > 0
      ? restoredDraft.linkRows
      : [{ id: 'link-row-initial', url: '' }]
  );
  const [noteDescription, setNoteDescription] = useState(
    () => restoredDraft?.noteDescription || ''
  );
  const [attachments, setAttachments] = useState<LocalMediaAttachment[]>(() =>
    Array.isArray(restoredDraft?.attachments) ? restoredDraft.attachments : []
  );
  const [coverImageDataUrl, setCoverImageDataUrl] = useState<string | null>(
    () => restoredDraft?.coverImageDataUrl || null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const editFileInputRef = useRef<HTMLInputElement | null>(null);
  const editCoverInputRef = useRef<HTMLInputElement | null>(null);
  const consumedDraftIdRef = useRef<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedHelps, setExpandedHelps] = useState<
    Record<'description' | 'links' | 'attachments', boolean>
  >({
    description: false,
    links: false,
    attachments: false,
  });
  const [metricsModalTarget, setMetricsModalTarget] =
    useState<ActiveMetricsModalTarget | null>(null);

  const toggleHelpPanel = (field: 'description' | 'links' | 'attachments') => {
    setExpandedHelps((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  // Selected choice answers keyed by clarification question id -> array of selected option labels
  const [clarificationSelections, setClarificationSelections] = useState<
    Record<string, string[]>
  >(() =>
    restoredDraft?.clarificationSelections &&
    typeof restoredDraft.clarificationSelections === 'object'
      ? restoredDraft.clarificationSelections
      : {}
  );
  const [clarificationEvidenceNotes, setClarificationEvidenceNotes] = useState<
    Record<string, string>
  >({});

  // Keep validated links & prefilled metrics across Pass 1 -> Clarify -> Pass 2
  const [lastValidatedLinks, setLastValidatedLinks] = useState<string[]>(() =>
    Array.isArray(restoredDraft?.lastValidatedLinks) ? restoredDraft.lastValidatedLinks : []
  );
  const [lastPrefilledMetrics, setLastPrefilledMetrics] = useState<
    Record<string, ChannelMetrics>
  >(() =>
    restoredDraft?.lastPrefilledMetrics &&
    typeof restoredDraft.lastPrefilledMetrics === 'object'
      ? restoredDraft.lastPrefilledMetrics
      : {}
  );

  const [preview, setPreview] = useState<LinkAnalysisPreview | null>(
    () => restoredDraft?.preview || null
  );
  const [phase, setPhase] = useState<
    'input' | 'analyzing' | 'clarify' | 'preview' | 'edit'
  >(() => resolveRestoredPhase(restoredDraft));
  const [thinkingTick, setThinkingTick] = useState(0);
  const [activeThinkingStep, setActiveThinkingStep] = useState(0);
  const [thinkingSnapshot, setThinkingSnapshot] = useState<{
    descSnippet: string;
    platformLabels: string[];
    attachmentsCount: number;
    hasCover: boolean;
  }>(() => ({
    descSnippet: restoredDraft?.thinkingSnapshot?.descSnippet || '',
    platformLabels: Array.isArray(restoredDraft?.thinkingSnapshot?.platformLabels)
      ? restoredDraft.thinkingSnapshot.platformLabels
      : [],
    attachmentsCount: restoredDraft?.thinkingSnapshot?.attachmentsCount || 0,
    hasCover: Boolean(restoredDraft?.thinkingSnapshot?.hasCover),
  }));

  useEffect(() => {
    onAnalyzingChange?.(phase === 'analyzing' || isAnalyzing);
  }, [phase, isAnalyzing, onAnalyzingChange]);

  useEffect(() => {
    if (phase !== 'analyzing') return;

    const tickTimer = window.setInterval(() => {
      setThinkingTick((prev) => prev + 1);
    }, 420);

    const stepTimer = window.setInterval(() => {
      setActiveThinkingStep((prev) => (prev < 4 ? prev + 1 : prev));
    }, 1500);

    return () => {
      window.clearInterval(tickTimer);
      window.clearInterval(stepTimer);
    };
  }, [phase]);

  // Editable draft state
  const [editTitle, setEditTitle] = useState(() => restoredDraft?.editDraft?.title || '');
  const [editRoleHint, setEditRoleHint] = useState(
    () => restoredDraft?.editDraft?.roleHint || ''
  );
  const [editDetectedRoles, setEditDetectedRoles] = useState<string[]>(() =>
    Array.isArray(restoredDraft?.editDraft?.detectedRoles) &&
    restoredDraft.editDraft.detectedRoles.length > 0
      ? restoredDraft.editDraft.detectedRoles
      : ['آفرینشگر']
  );
  const [editDetectedSpecialty, setEditDetectedSpecialty] = useState(
    () => restoredDraft?.editDraft?.detectedSpecialty || ''
  );
  const [editDetectedTendency, setEditDetectedTendency] = useState(
    () => restoredDraft?.editDraft?.detectedTendency || ''
  );
  const [editDetectedSkillsText, setEditDetectedSkillsText] = useState(
    () => restoredDraft?.editDraft?.detectedSkillsText || ''
  );
  const [editContentTopicsText, setEditContentTopicsText] = useState(
    () => restoredDraft?.editDraft?.contentTopicsText || ''
  );
  const [editSummary, setEditSummary] = useState(
    () => restoredDraft?.editDraft?.summary || ''
  );
  const [editCategories, setEditCategories] = useState<ActivityCategoryId[]>(() =>
    Array.isArray(restoredDraft?.editDraft?.categories)
      ? restoredDraft.editDraft.categories
      : []
  );
  const [editExperience, setEditExperience] = useState<ExperienceDuration | ''>(
    () => restoredDraft?.editDraft?.experience || ''
  );
  const [editExperienceBasis, setEditExperienceBasis] = useState(
    () => restoredDraft?.editDraft?.experienceBasis || ''
  );
  const [editParticipation, setEditParticipation] = useState<ParticipationType[]>(() =>
    Array.isArray(restoredDraft?.editDraft?.participation)
      ? restoredDraft.editDraft.participation
      : []
  );
  const [editParticipationBasis, setEditParticipationBasis] = useState(
    () => restoredDraft?.editDraft?.participationBasis || ''
  );
  const [editAudiences, setEditAudiences] = useState<TargetAudience[]>(() =>
    Array.isArray(restoredDraft?.editDraft?.audiences)
      ? restoredDraft.editDraft.audiences
      : []
  );
  const [editOutputsText, setEditOutputsText] = useState(
    () => restoredDraft?.editDraft?.outputsText || ''
  );
  const [editStartDate, setEditStartDate] = useState(
    () => restoredDraft?.editDraft?.startDate || ''
  );
  const [editEndDate, setEditEndDate] = useState(
    () => restoredDraft?.editDraft?.endDate || ''
  );
  const [editEnvironments, setEditEnvironments] = useState<EditableEnvironmentDraft[]>(() =>
    Array.isArray(restoredDraft?.editDraft?.environments)
      ? restoredDraft.editDraft.environments
      : []
  );
  const [newEnvUrl, setNewEnvUrl] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    const safePhase: ResumableCreationPhase =
      phase === 'analyzing'
        ? preview?.clarificationQuestions?.length
          ? 'clarify'
          : preview
          ? 'preview'
          : 'input'
        : phase;

    saveResilientDraft({
      phase: safePhase,
      linkRows,
      noteDescription,
      attachments,
      coverImageDataUrl,
      preview,
      clarificationSelections,
      lastValidatedLinks,
      lastPrefilledMetrics,
      thinkingSnapshot,
      editDraft: {
        title: editTitle,
        roleHint: editRoleHint,
        detectedRoles: editDetectedRoles,
        detectedSpecialty: editDetectedSpecialty,
        detectedTendency: editDetectedTendency,
        detectedSkillsText: editDetectedSkillsText,
        contentTopicsText: editContentTopicsText,
        summary: editSummary,
        categories: editCategories,
        experience: editExperience,
        experienceBasis: editExperienceBasis,
        participation: editParticipation,
        participationBasis: editParticipationBasis,
        audiences: editAudiences,
        outputsText: editOutputsText,
        startDate: editStartDate,
        endDate: editEndDate,
        environments: editEnvironments,
      },
      updatedAt: new Date().toISOString(),
    });
  }, [
    phase,
    linkRows,
    noteDescription,
    attachments,
    coverImageDataUrl,
    preview,
    clarificationSelections,
    lastValidatedLinks,
    lastPrefilledMetrics,
    thinkingSnapshot,
    editTitle,
    editRoleHint,
    editDetectedRoles,
    editDetectedSpecialty,
    editDetectedTendency,
    editDetectedSkillsText,
    editContentTopicsText,
    editSummary,
    editCategories,
    editExperience,
    editExperienceBasis,
    editParticipation,
    editParticipationBasis,
    editAudiences,
    editOutputsText,
    editStartDate,
    editEndDate,
    editEnvironments,
  ]);

  useEffect(() => {
    if (!restoredDraft) return;
    const hasProgress =
      Boolean(restoredDraft.preview) ||
      Boolean(restoredDraft.noteDescription?.trim()) ||
      Boolean(restoredDraft.coverImageDataUrl) ||
      Boolean(restoredDraft.attachments?.length) ||
      Boolean(restoredDraft.linkRows?.some((r) => r.url.trim().length > 0));
    if (hasProgress) {
      onNotify(
        'info',
        'اطلاعات مرحله قبل بازیابی شد',
        'می‌توانید ادامه تکمیل و ثبت فعالیت خود را بدون نیاز به شروع مجدد انجام دهید.'
      );
    }
  }, []);

  const handleLinkUrlChange = (rowId: string, value: string) => {
    setErrorMsg(null);
    setLinkRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, url: value } : row))
    );
  };

  const handleAddLinkRow = () => {
    if (linkRows.length >= 10) return;
    setLinkRows((prev) => [
      ...prev,
      { id: `link-row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, url: '' },
    ]);
  };

  const handleRemoveLinkRow = (rowId: string) => {
    if (linkRows.length <= 1) {
      setLinkRows([{ id: 'link-row-initial', url: '' }]);
      return;
    }
    setLinkRows((prev) => prev.filter((row) => row.id !== rowId));
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    const remainingSlots = Math.max(0, 6 - attachments.length);
    if (remainingSlots === 0) {
      onNotify('info', 'حداکثر ۶ فایل رسانه‌ای قابل پیوست است');
      return;
    }

    const picked = files.slice(0, remainingSlots);
    const parsedList = await Promise.all(picked.map((file) => readLocalMediaAttachment(file)));
    setAttachments((prev) => [...prev, ...parsedList]);
    onNotify(
      'success',
      `${toPersianDigits(parsedList.length)} فایل رسانه‌ای پیوست شد`,
      'همیار هوشمند برای تکمیل پیشنهاد کارت فعالیت از این پیوست‌ها استفاده می‌کند.'
    );
  };

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  const handleCoverImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'لطفاً یک فایل تصویری معتبر برای تصویر شاخص انتخاب کنید');
      return;
    }
    const compressed = await compressCoverImageFile(file);
    if (!compressed) {
      onNotify('error', 'خوانش تصویر شاخص با خطا مواجه شد');
      return;
    }
    setCoverImageDataUrl(compressed);
    setErrorMsg(null);
    onNotify('success', 'تصویر شاخص فعالیت انتخاب شد');
  };

  const mergePrefilledMetricsIntoPreview = (
    rawPreview: LinkAnalysisPreview,
    prefilledMap: Record<string, ChannelMetrics>
  ): LinkAnalysisPreview => ({
    ...rawPreview,
    environments: rawPreview.environments.map((env) => {
      if (!isSocialOrMessengerPlatform(env.platform)) {
        return { ...env, metrics: undefined };
      }
      const prefilled = prefilledMap[env.url];
      if (!prefilled) return env;
      const aiM = env.metrics || createEmptyMetrics();
      return {
        ...env,
        metrics: {
          ...aiM,
          ...prefilled,
          membersCount: prefilled.membersCount || aiM.membersCount || '',
          avgViewsLast30Posts:
            prefilled.avgViewsLast30Posts || aiM.avgViewsLast30Posts || '',
          avgPostsLastWeek: prefilled.avgPostsLastWeek || aiM.avgPostsLastWeek || '',
        },
      };
    }),
  });

  const buildAttachmentsPayload = (
    items: LocalMediaAttachment[] = attachments,
    coverOverride: string | null = coverImageDataUrl
  ): ActivityMediaAttachmentPayload[] => {
    let inlineUsed = false;
    const mapped: ActivityMediaAttachmentPayload[] = items.map(
      ({ thumbnailDataUrl: _t, inlineImage, ...meta }) => {
        if (!inlineUsed && inlineImage) {
          inlineUsed = true;
          return { ...meta, inlineImage };
        }
        return meta;
      }
    );

    if (mapped.length === 0 && coverOverride) {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(coverOverride);
      if (match) {
        mapped.push({
          id: 'cover-image-attachment',
          name: 'تصویر شاخص فعالیت.jpg',
          mimeType: match[1].toLowerCase(),
          category: 'image',
          sizeKb: Math.max(1, Math.round((match[2].length * 3) / 4 / 1024)),
          inlineImage: {
            mimeType: match[1].toLowerCase() as 'image/png' | 'image/jpeg' | 'image/webp',
            data: match[2],
          },
        });
      }
    }

    return mapped;
  };

  const runAnalysis = async (
    rowsToAnalyze: LinkInputRow[],
    descText: string,
    attachmentsToAnalyze: LocalMediaAttachment[],
    coverUrlToAnalyze: string | null = coverImageDataUrl
  ) => {
    setErrorMsg(null);
    const hasCoverImage = Boolean(coverUrlToAnalyze);

    const nonEmptyRows = rowsToAnalyze.filter((row) => row.url.trim().length > 0);
    const hasEnoughDescription = descText.trim().length >= 10;
    if (
      nonEmptyRows.length === 0 &&
      attachmentsToAnalyze.length === 0 &&
      !hasEnoughDescription &&
      !hasCoverImage
    ) {
      setPhase('input');
      setErrorMsg(
        'لطفاً حداقل توضیح مختصری از فعالیت (حداقل ۱۰ کاراکتر)، یک لینک معتبر یا پیوست و تصویر شاخص ثبت کنید.'
      );
      return;
    }

    const validatedLinks: string[] = [];
    const prefilledMetricsObj: Record<string, ChannelMetrics> = {};
    const platformLabels: string[] = [];

    for (const row of nonEmptyRows) {
      const safe = normalizeSafeHttpUrl(row.url);
      if (!safe) {
        setPhase('input');
        setErrorMsg(`نشانی «${row.url}» نامعتبر است. لطفاً نشانی کامل و معتبر وارد کنید.`);
        return;
      }
      validatedLinks.push(safe);
      const meta = detectPlatformFromUrl(safe);
      if (!platformLabels.includes(meta.platformLabel)) {
        platformLabels.push(meta.platformLabel);
      }
      if (hasAnyMetricValue(row.metrics)) {
        prefilledMetricsObj[safe] = row.metrics!;
      }
    }

    setLastValidatedLinks(validatedLinks);
    setLastPrefilledMetrics(prefilledMetricsObj);
    setClarificationSelections({});
    setThinkingSnapshot({
      descSnippet: descText.trim().slice(0, 72),
      platformLabels,
      attachmentsCount: attachmentsToAnalyze.length,
      hasCover: hasCoverImage,
    });
    setThinkingTick(0);
    setActiveThinkingStep(0);
    setPhase('analyzing');
    setIsAnalyzing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const result = await analyzeLinksWithAi({
      links: validatedLinks,
      description: descText.trim(),
      attachments: buildAttachmentsPayload(attachmentsToAnalyze, coverUrlToAnalyze),
      provider: 'auto',
    });
    setIsAnalyzing(false);

    if (!result.ok) {
      setPhase('input');
      setErrorMsg(
        `${result.error} — اطلاعات واردشده شما به‌صورت موقت ذخیره شده است تا بدون شروع مجدد ادامه دهید.`
      );
      return;
    }

    const mergedPreview = mergePrefilledMetricsIntoPreview(
      result.preview,
      prefilledMetricsObj
    );
    setPreview(mergedPreview);

    if (
      mergedPreview.needsClarification &&
      Array.isArray(mergedPreview.clarificationQuestions) &&
      mergedPreview.clarificationQuestions.length > 0
    ) {
      setPhase('clarify');
      onNotify(
        'info',
        'تحلیل اولیه انجام شد؛ چند پرسش کوتاه برای تکمیل پیشنهادها',
        'می‌توانید گزینه‌ها را انتخاب کنید یا مستقیماً پیش‌نمایش فعلی را مشاهده و ویرایش نمایید.'
      );
    } else {
      setPhase('preview');
      onNotify(
        'success',
        'پیش‌نمایش پیشنهادی کارت فعالیت آماده شد',
        'می‌توانید آن را مستقیماً منتشر کنید یا با زدن «اصلاح» موارد را ویرایش نمایید.'
      );
    }
  };

  useEffect(() => {
    if (!initialDraft || consumedDraftIdRef.current === initialDraft.id) return;
    consumedDraftIdRef.current = initialDraft.id;

    const nextRows: LinkInputRow[] = [
      { id: `link-row-${Date.now()}`, url: initialDraft.link.trim() },
    ];
    const nextDesc = initialDraft.description || '';
    const nextAttachments = initialDraft.attachments || [];
    const nextCover = initialDraft.coverImageDataUrl || null;

    setPreview(null);
    setErrorMsg(null);
    setClarificationSelections({});
    setLinkRows(nextRows);
    setNoteDescription(nextDesc);
    setAttachments(nextAttachments);
    setCoverImageDataUrl(nextCover);
    onConsumeInitialDraft?.();

    const canAutoAnalyze =
      initialDraft.link.trim().length > 0 ||
      nextAttachments.length > 0 ||
      Boolean(nextCover) ||
      nextDesc.trim().length >= 10;

    if (initialDraft.autoAnalyze && canAutoAnalyze) {
      setPhase('analyzing');
      void runAnalysis(nextRows, nextDesc, nextAttachments, nextCover);
    } else {
      setPhase('input');
      if (nextDesc.trim().length > 0) {
        onNotify(
          'info',
          'توضیحات شما به صفحه ثبت فعالیت منتقل شد',
          'توضیحات را تکمیل کنید یا لینک و پیوست اضافه کرده و دکمه تحلیل هوشمند را بزنید.'
        );
      }
    }
  }, [initialDraft]);

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAnalysis(linkRows, noteDescription, attachments, coverImageDataUrl);
  };

  const handleToggleClarificationOption = (
    questionId: string,
    optionLabel: string,
    multiSelect: boolean
  ) => {
    setErrorMsg(null);
    setClarificationSelections((prev) => {
      const current = prev[questionId] || [];
      if (multiSelect) {
        const exists = current.includes(optionLabel);
        return {
          ...prev,
          [questionId]: exists
            ? current.filter((l) => l !== optionLabel)
            : [...current, optionLabel],
        };
      }
      return {
        ...prev,
        [questionId]: [optionLabel],
      };
    });
  };

  const handleSubmitClarificationAnswers = async () => {
    if (!preview || !preview.clarificationQuestions) return;
    setErrorMsg(null);

    const answers: ClarificationAnswer[] = preview.clarificationQuestions
      .map((q) => {
        const selectedLabels = clarificationSelections[q.id] || [];
        const matchedOpt = q.options.find((o) => selectedLabels.includes(o.label));
        return {
          questionId: q.id,
          question: q.question,
          targetField: q.targetField,
          itemType: q.itemType,
          itemName: q.itemName,
          itemDefinition: q.itemDefinition,
          claimAction: matchedOpt?.claimAction,
          selectedLabels,
          evidenceNote: (clarificationEvidenceNotes[q.id] || '').trim() || undefined,
        };
      })
      .filter((a) => a.selectedLabels.length > 0);

    if (answers.length === 0) {
      setPhase('preview');
      onNotify(
        'info',
        'پیش‌نمایش فعلی نمایش داده شد',
        'در صورت نیاز می‌توانید هر بخش را با دکمه «اصلاح» تکمیل یا ویرایش کنید.'
      );
      return;
    }

    setThinkingTick(0);
    setActiveThinkingStep(0);
    setPhase('analyzing');
    setIsAnalyzing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Extract any URL (with or without https://) pasted into evidence notes so server crawler inspects it automatically
    const extraLinksFromEvidence: string[] = [];
    for (const ans of answers) {
      if (!ans.evidenceNote) continue;
      const matches =
        ans.evidenceNote.match(
          /(?:https?:\/\/[^\s،,]+|(?:eitaa\.com|ble\.ir|rubika\.ir|splus\.ir|t\.me|instagram\.com|aparat\.com|youtube\.com|youtu\.be|virgool\.io|github\.com|www\.[a-z0-9-]+\.[a-z]{2,})\/[^\s،,]*)/gi
        ) || [];
      for (const rawMatch of matches) {
        const normalizedUrl = /^https?:\/\//i.test(rawMatch) ? rawMatch : `https://${rawMatch}`;
        if (!lastValidatedLinks.includes(normalizedUrl) && !extraLinksFromEvidence.includes(normalizedUrl)) {
          extraLinksFromEvidence.push(normalizedUrl);
        }
      }
    }

    const result = await analyzeLinksWithAi({
      links: [...lastValidatedLinks, ...extraLinksFromEvidence].slice(0, 5),
      description: noteDescription.trim(),
      attachments: buildAttachmentsPayload(),
      clarificationAnswers: answers,
      qaSessionId: preview?.qaSessionId,
      provider: 'auto',
    });
    setIsAnalyzing(false);

    if (!result.ok) {
      setPhase('clarify');
      setErrorMsg(
        `${result.error} — پاسخ‌ها و اطلاعات تحلیل‌شده شما ذخیره شده است؛ می‌توانید دوباره تلاش کنید یا پیش‌نمایش فعلی را ببینید.`
      );
      return;
    }

    const finalizedPreview = mergePrefilledMetricsIntoPreview(
      result.preview,
      lastPrefilledMetrics
    );
    setPreview(finalizedPreview);
    setPhase('preview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    onNotify(
      'success',
      'پیشنهاد کارت فعالیت تکمیل شد',
      'پیش‌نمایش کارت آماده تأیید و انتشار یا اصلاح است.'
    );
  };

  const handleApplyModalMetrics = (nextMetrics: ChannelMetrics) => {
    if (!metricsModalTarget) return;

    if (metricsModalTarget.scope === 'input') {
      setLinkRows((prev) =>
        prev.map((row) =>
          row.id === metricsModalTarget.key ? { ...row, metrics: nextMetrics } : row
        )
      );
      onNotify('success', 'آمار اختصاصی لینک ثبت شد');
    } else if (metricsModalTarget.scope === 'preview') {
      setPreview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          environments: prev.environments.map((env) =>
            env.url === metricsModalTarget.key ? { ...env, metrics: nextMetrics } : env
          ),
        };
      });
      onNotify('success', 'آمار لینک در پیش‌نمایش به‌روزرسانی شد');
    } else if (metricsModalTarget.scope === 'edit') {
      setEditEnvironments((prev) =>
        prev.map((env) =>
          env.id === metricsModalTarget.key ? { ...env, metrics: nextMetrics } : env
        )
      );
      onNotify('success', 'آمار لینک در فرم ویرایش به‌روزرسانی شد');
    }
  };

  const startEditingPreview = () => {
    if (!preview) return;
    setEditTitle(preview.title);
    setEditRoleHint(preview.roleHint);
    setEditDetectedRoles(
      preview.detectedRoles && preview.detectedRoles.length > 0
        ? preview.detectedRoles
        : [preview.detectedRole || 'آفرینشگر']
    );
    setEditDetectedSpecialty(preview.detectedSpecialty || '');
    setEditDetectedTendency(preview.detectedTendency || '');
    setEditDetectedSkillsText(preview.detectedSkills.join('، '));
    setEditContentTopicsText(preview.contentTopics.join('، '));
    setEditSummary(preview.summary);
    setEditCategories(preview.categories);
    setEditExperience(preview.experience);
    setEditExperienceBasis(preview.experienceBasis);
    setEditParticipation(preview.participationTypes);
    setEditParticipationBasis(preview.participationBasis);
    setEditAudiences(preview.audiences);
    setEditOutputsText(preview.outputs.join('، '));
    setEditStartDate(preview.startDate || '');
    setEditEndDate(preview.endDate || '');
    setEditEnvironments(
      preview.environments.map((env, idx) => ({
        id: `env-draft-${Date.now()}-${idx}`,
        platform: env.platform,
        platformLabel: env.platformLabel,
        title: env.title,
        url: env.url,
        handleOrDomain: env.handleOrDomain,
        metrics: isSocialOrMessengerPlatform(env.platform)
          ? env.metrics || createEmptyMetrics()
          : undefined,
      }))
    );
    setNewEnvUrl('');
    setEditError(null);
    setPhase('edit');
  };

  const buildEnvironmentItems = (
    items: Array<{
      platform: PlatformChannelType;
      platformLabel: string;
      title: string;
      url: string;
      handleOrDomain: string;
      metrics?: ChannelMetrics;
    }>
  ): ActivityEnvironmentItem[] => {
    return items.map((env, idx) => ({
      id: `env-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      platform: env.platform,
      platformLabel: env.platformLabel,
      title: env.title.trim() || `${env.platformLabel} (${env.handleOrDomain})`,
      url: env.url,
      handleOrDomain: env.handleOrDomain,
      metrics: isSocialOrMessengerPlatform(env.platform)
        ? env.metrics || createEmptyMetrics()
        : undefined,
      verificationStatus: 'unverified',
      verificationCode: generateVerificationCode(),
    }));
  };

  const pickSummaryMetrics = (
    envs: ActivityEnvironmentItem[],
    fallback?: ChannelMetrics
  ): ChannelMetrics => {
    const firstWithMetrics = envs.find(
      (e) => isSocialOrMessengerPlatform(e.platform) && hasAnyMetricValue(e.metrics)
    );
    if (firstWithMetrics?.metrics) return firstWithMetrics.metrics;
    return fallback || createEmptyMetrics();
  };

  const resetFormAfterSave = () => {
    removeScopedStorage(STORAGE_KEYS.ACTIVITY_CREATION_DRAFT);
    setPreview(null);
    setPhase('input');
    setLinkRows([{ id: `link-row-${Date.now()}`, url: '' }]);
    setNoteDescription('');
    setAttachments([]);
    setCoverImageDataUrl(null);
    setClarificationSelections({});
    setLastValidatedLinks([]);
    setLastPrefilledMetrics({});
    setEditTitle('');
    setEditRoleHint('');
    setEditDetectedRoles(['آفرینشگر']);
    setEditDetectedSpecialty('');
    setEditDetectedTendency('');
    setEditDetectedSkillsText('');
    setEditContentTopicsText('');
    setEditSummary('');
    setEditCategories([]);
    setEditExperience('');
    setEditExperienceBasis('');
    setEditParticipation([]);
    setEditParticipationBasis('');
    setEditAudiences([]);
    setEditOutputsText('');
    setEditStartDate('');
    setEditEndDate('');
    setEditEnvironments([]);
  };

  const handleApproveAiPreview = () => {
    if (!preview) return;
    const now = new Date().toISOString();
    const builtEnvs = buildEnvironmentItems(preview.environments);
    const card: ProfileActivityCard = {
      id: `card-${Date.now()}`,
      title: preview.title,
      summary: preview.summary,
      roleHint: preview.roleHint,
      detectedRole: preview.detectedRole,
      detectedRoles:
        preview.detectedRoles && preview.detectedRoles.length > 0
          ? preview.detectedRoles
          : [preview.detectedRole],
      detectedSpecialty: preview.detectedSpecialty,
      detectedTendency: preview.detectedTendency,
      detectedSkills: preview.detectedSkills,
      contentTopics: preview.contentTopics,
      initialRequirements: preview.initialRequirements,
      roleSkillVerdicts: preview.roleSkillVerdicts,
      demographicInsights: preview.demographicInsights,
      coverImageDataUrl: coverImageDataUrl || undefined,
      mediaAttachments: stripHeavyAttachmentFields(attachments),
      categories: preview.categories,
      experience: preview.experience,
      experienceBasis: preview.experienceBasis,
      participationTypes: preview.participationTypes,
      participationBasis: preview.participationBasis,
      audiences: preview.audiences,
      outputs: preview.outputs,
      startDate: preview.startDate,
      endDate: preview.endDate,
      channelMetrics: pickSummaryMetrics(builtEnvs, preview.channelMetrics),
      sourceNote: noteDescription.trim(),
      environments: builtEnvs,
      source: 'ai_approved',
      aiConfidence: preview.aiConfidence,
      aiConfidencePercent: preview.aiConfidencePercent,
      aiReasoning: preview.aiReasoning,
      createdAt: now,
      updatedAt: now,
    };

    onAddProfileCard(card);
    resetFormAfterSave();
    onNotify(
      'success',
      'کارت فعالیت با موفقیت منتشر شد',
      'این فعالیت اکنون در صفحه من و لیست کارت‌های ثبت‌شده قابل مشاهده است.'
    );
  };

  const handleAddEnvironmentInEdit = () => {
    setEditError(null);
    const safe = normalizeSafeHttpUrl(newEnvUrl);
    if (!safe) {
      setEditError('لطفاً یک لینک معتبر (http یا https) وارد کنید.');
      return;
    }
    if (editEnvironments.some((item) => item.url === safe)) {
      setEditError('این لینک قبلاً اضافه شده است.');
      return;
    }
    const meta = detectPlatformFromUrl(safe);
    setEditEnvironments((prev) => [
      ...prev,
      {
        id: `env-draft-${Date.now()}`,
        platform: meta.platform,
        platformLabel: meta.platformLabel,
        title: `${meta.platformLabel} (${meta.handleOrDomain})`,
        url: safe,
        handleOrDomain: meta.handleOrDomain,
        metrics: isSocialOrMessengerPlatform(meta.platform)
          ? createEmptyMetrics()
          : undefined,
      },
    ]);
    setNewEnvUrl('');
  };

  const handleUpdateEditEnvUrl = (id: string, nextUrl: string) => {
    setEditError(null);
    setEditEnvironments((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const meta = detectPlatformFromUrl(nextUrl);
        return {
          ...item,
          url: nextUrl,
          platform: meta.platform,
          platformLabel: meta.platformLabel,
          handleOrDomain: meta.handleOrDomain,
          metrics: isSocialOrMessengerPlatform(meta.platform)
            ? item.metrics || createEmptyMetrics()
            : undefined,
        };
      })
    );
  };

  const handleUpdateEditEnvMetric = (
    envId: string,
    field: 'membersCount' | 'avgViewsLast30Posts' | 'avgPostsLastWeek',
    rawVal: string
  ) => {
    const clean = sanitizeDigitsOnly(rawVal, field === 'avgPostsLastWeek' ? 6 : 10);
    setEditEnvironments((prev) =>
      prev.map((env) => {
        if (env.id !== envId) return env;
        const base = env.metrics || createEmptyMetrics();
        return {
          ...env,
          metrics: {
            ...base,
            [field]: clean,
            detectionSource: base.detectionSource || 'manual',
          },
        };
      })
    );
  };

  const handleSaveEditedCard = (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);

    if (editTitle.trim().length < 3) {
      setEditError('عنوان کارت فعالیت باید حداقل ۳ کاراکتر باشد.');
      return;
    }
    if (editSummary.trim().length < 10) {
      setEditError('لطفاً توضیحات کوتاهی (حداقل ۱۰ کاراکتر) وارد کنید.');
      return;
    }

    const validatedEnvs: Array<{
      platform: PlatformChannelType;
      platformLabel: string;
      title: string;
      url: string;
      handleOrDomain: string;
      metrics?: ChannelMetrics;
    }> = [];

    for (const env of editEnvironments) {
      const safe = normalizeSafeHttpUrl(env.url);
      if (!safe) {
        setEditError(`لینک «${env.url}» نامعتبر است.`);
        return;
      }
      const meta = detectPlatformFromUrl(safe);
      const isSocial = isSocialOrMessengerPlatform(meta.platform);
      const m = env.metrics;
      const cleanMembers = sanitizeDigitsOnly(m?.membersCount || '', 10);
      const cleanViews = sanitizeDigitsOnly(m?.avgViewsLast30Posts || '', 10);
      const cleanPosts = sanitizeDigitsOnly(m?.avgPostsLastWeek || '', 6);

      validatedEnvs.push({
        platform: meta.platform,
        platformLabel: meta.platformLabel,
        title: env.title.trim() || `${meta.platformLabel} (${meta.handleOrDomain})`,
        url: safe,
        handleOrDomain: meta.handleOrDomain,
        metrics: isSocial
          ? {
              ...m,
              membersCount: cleanMembers,
              avgViewsLast30Posts: cleanViews,
              avgPostsLastWeek: cleanPosts,
              metricsNote:
                m?.metricsNote ||
                (cleanMembers || cleanViews || cleanPosts
                  ? `آمار اختصاصی ${meta.platformLabel} ثبت شده است.`
                  : 'آمار این لینک هنوز ثبت نشده است.'),
            }
          : undefined,
      });
    }

    const splitList = (raw: string) =>
      raw
        .split(/[،,\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);

    const parsedSkills = splitList(editDetectedSkillsText);
    const parsedTopics = splitList(editContentTopicsText);
    const parsedOutputs = splitList(editOutputsText);

    const now = new Date().toISOString();
    const builtEnvs = buildEnvironmentItems(validatedEnvs);
    const card: ProfileActivityCard = {
      id: `card-${Date.now()}`,
      title: editTitle.trim(),
      summary: editSummary.trim(),
      roleHint:
        editRoleHint.trim() || editDetectedRoles.join(' · ') || 'کنشگر رسانه‌ای',
      detectedRole: editDetectedRoles[0] || 'آفرینشگر',
      detectedRoles: editDetectedRoles.length > 0 ? editDetectedRoles : ['آفرینشگر'],
      detectedSpecialty: editDetectedSpecialty.trim() || undefined,
      detectedTendency: editDetectedTendency.trim() || undefined,
      detectedSkills:
        parsedSkills.length > 0 ? parsedSkills : ['تولید محتوای رسانه‌ای'],
      contentTopics:
        parsedTopics.length > 0 ? parsedTopics : ['معارف دینی و فرهنگی'],
      initialRequirements: preview?.initialRequirements || [],
      roleSkillVerdicts: preview?.roleSkillVerdicts,
      demographicInsights: preview?.demographicInsights,
      coverImageDataUrl: coverImageDataUrl || undefined,
      mediaAttachments: stripHeavyAttachmentFields(attachments),
      categories: editCategories.length > 0 ? editCategories : ['media_content'],
      experience: editExperience,
      experienceBasis:
        editExperienceBasis.trim() || 'ثبت و ویرایش مستقیم توسط کاربر',
      participationTypes:
        editParticipation.length > 0 ? editParticipation : ['individual'],
      participationBasis:
        editParticipationBasis.trim() || 'ثبت و ویرایش مستقیم توسط کاربر',
      audiences: editAudiences.length > 0 ? editAudiences : ['general_public'],
      outputs: parsedOutputs,
      startDate: editStartDate.trim() || undefined,
      endDate: editEndDate.trim() || undefined,
      channelMetrics: pickSummaryMetrics(builtEnvs),
      sourceNote: noteDescription.trim(),
      environments: builtEnvs,
      source: 'ai_edited',
      aiConfidence: preview?.aiConfidence,
      aiConfidencePercent: preview?.aiConfidencePercent,
      aiReasoning: preview?.aiReasoning,
      createdAt: now,
      updatedAt: now,
    };

    onAddProfileCard(card);
    resetFormAfterSave();
    onNotify('success', 'کارت فعالیت اصلاح و منتشر شد');
  };

  const toggleEditCategory = (id: ActivityCategoryId) => {
    setEditCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const toggleEditParticipation = (id: ParticipationType) => {
    setEditParticipation((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const toggleEditAudience = (id: TargetAudience) => {
    setEditAudiences((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const answeredClarificationCount = preview?.clarificationQuestions
    ? preview.clarificationQuestions.filter(
        (q) => (clarificationSelections[q.id] || []).length > 0
      ).length
    : 0;

  const thinkingSteps = [
    {
      title: 'خوانش داده‌های ورودی فعالیت',
      detail: thinkingSnapshot.descSnippet
        ? `بررسی متن توضیحات («${thinkingSnapshot.descSnippet}${thinkingSnapshot.descSnippet.length >= 72 ? '...' : ''}»)`
        : 'بررسی ساختار اطلاعات اولیه و داده‌های ارسالی کاربر',
      subThoughts: [
        'استخراج کلیدواژه‌های نقش، موضوع و زمینه فعالیت...',
        'تحلیل بافت معنایی توضیح فعالیت...',
        'تشخیص نوع کنشگری و سطح تجربه...',
      ],
    },
    {
      title: 'پایش لینک‌ها و محیط‌های رسانه‌ای',
      detail:
        thinkingSnapshot.platformLabels.length > 0
          ? `بررسی بسترهای ${thinkingSnapshot.platformLabels.join('، ')} و شاخص‌های تعامل`
          : 'ارزیابی نیاز به لینک و بسترهای انتشار محتوا',
      subThoughts: [
        'تطبیق شناسه بسترهای رسانه‌ای و ساختار کانال...',
        'تخمین بازه مخاطب و شاخص‌های انتشار...',
        'بررسی ارتباط محیط با فعالیت معرفی‌شده...',
      ],
    },
    {
      title: 'تحلیل پیوست‌ها و تصویر شاخص',
      detail:
        thinkingSnapshot.attachmentsCount > 0 || thinkingSnapshot.hasCover
          ? `پردازش ${thinkingSnapshot.attachmentsCount > 0 ? `${toPersianDigits(thinkingSnapshot.attachmentsCount)} فایل پیوست` : 'تصویر شاخص'} برای شناسایی قالب اثر`
          : 'استنباط قالب‌های ارائه و مهارت‌ها از متن و لینک‌ها',
      subThoughts: [
        'شناسایی قالب‌های تولیدی و خروجی‌های محتوایی...',
        'استخراج مهارت‌های فنی و رسانه‌ای مرتبط...',
        'بررسی سبک ارائه و توانمندی‌های مکمل...',
      ],
    },
    {
      title: 'تنظیم ساختار ۸ بخشی کارت استاندارد',
      detail: 'تکمیل عنوان، مخاطبان، نوع مشارکت (گروهی/فردی) و بازه زمانی',
      subThoughts: [
        'ساختاردهی عنوان پیشنهادی و خلاصه شفاف کارت...',
        'تشخیص مخاطبان هدف و نوع مشارکت فعالیت...',
        'بررسی بخش‌های نیازمند پرسش تکمیلی از کاربر...',
      ],
    },
    {
      title: 'آماده‌سازی پیش‌نمایش هوشمند',
      detail: 'جمع‌بندی پیشنهادهای همیار هوشمند برای نمایش به کاربر',
      subThoughts: [
        'مرتب‌سازی پیشنهادها برای مرور سریع کاربر...',
        'بسته‌بندی نهایی پیش‌نمایش کارت استاندارد...',
        'آماده انتقال به مرحله پیش‌نمایش...',
      ],
    },
  ];

  const animatedDots = '.'.repeat((thinkingTick % 3) + 1);
  const progressPercent = Math.min(92, Math.round(((activeThinkingStep + 1) / thinkingSteps.length) * 85 + (thinkingTick % 4) * 2));

  return (
    <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4">

      {/* PHASE 0.5: DYNAMIC AI THINKING STREAM */}
      {phase === 'analyzing' && (
        <div className="motion-enter space-y-4">
          <div
            aria-live="polite"
            className="rounded-[16px] border border-brand-primary/25 bg-brand-surface overflow-hidden shadow-sm"
          >
            {/* Active AI Thinking Header */}
            <div className="flex items-center justify-between gap-2 border-b border-ui-border bg-ui-primary-soft/80 px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-3 w-3 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-tertiary opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-brand-tertiary" />
                </span>
                <Sparkles className="h-4 w-4 shrink-0 text-brand-primary animate-pulse" />
                <span className="text-xs font-bold text-brand-primary truncate">
                  روند تفکر و تحلیل همیار هوشمند
                </span>
              </div>
              <span className="shrink-0 text-[11px] font-bold text-brand-tertiary tabular-nums">
                در حال پردازش{animatedDots}
              </span>
            </div>

            {/* Dynamic Shimmer Progress Bar */}
            <div className="h-1.5 w-full bg-ui-subtle overflow-hidden">
              <div
                className="h-full bg-brand-gradient ai-thinking-shimmer transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Live Step-by-Step Reasoning Chain */}
            <div className="p-3.5 space-y-2.5">
              {thinkingSteps.map((step, idx) => {
                const isDone = idx < activeThinkingStep;
                const isCurrent = idx === activeThinkingStep;
                const subThought = step.subThoughts[thinkingTick % step.subThoughts.length];

                return (
                  <div
                    key={step.title}
                    className={`rounded-[12px] border p-2.5 transition-all duration-300 ${
                      isCurrent
                        ? 'border-brand-tertiary/50 bg-ui-tertiary-soft/40 shadow-xs'
                        : isDone
                        ? 'border-ui-border bg-ui-subtle/60'
                        : 'border-transparent bg-transparent opacity-55'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                        {isDone ? (
                          <CheckCircle2 className="h-4 w-4 text-status-green" />
                        ) : isCurrent ? (
                          <span className="relative flex h-2.5 w-2.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-primary opacity-70" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-primary" />
                          </span>
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-ui-border-strong" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-bold ${
                              isCurrent
                                ? 'text-brand-primary'
                                : isDone
                                ? 'text-brand-text'
                                : 'text-status-gray'
                            }`}
                          >
                            {step.title}
                          </span>
                          {isDone && (
                            <span className="text-[10px] font-medium text-status-green">
                              انجام شد
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] font-normal text-status-gray leading-5">
                          {step.detail}
                        </p>

                        {isCurrent && (
                          <div className="flex items-center gap-1.5 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-[11px] font-medium text-brand-primary">
                            <span className="truncate">{subThought}</span>
                            <span
                              aria-hidden="true"
                              className="ai-thinking-cursor text-brand-tertiary font-bold"
                            >
                              ▍
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Loading Icon + Wait Sentence Directly Below Thinking Frame */}
          <div className="flex items-center justify-center gap-2.5 py-2 text-brand-primary">
            <Loader2 className="h-5 w-5 animate-spin text-brand-primary shrink-0" />
            <span className="text-sm font-bold">منتظر بمانید...</span>
          </div>
        </div>
      )}

      {/* PHASE 1: INPUT */}
      {phase === 'input' && (
        <form onSubmit={handleAnalyzeSubmit} className="space-y-4">
          {/* 1. Description Box (Top of Form) */}
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <label
                htmlFor="link-intro-description"
                className="block flex-1 text-xs font-bold text-brand-primary leading-5"
              >
                در مورد یکی از فعالیت‌های خود در رسانه‌های نوین توضیح دهید{' '}
                <span className="font-normal text-status-gray">
                  (هر چه توضیحات شما دقیق‌تر باشد کمک بیشتری به ما خواهید کرد...)
                </span>
              </label>

              <button
                type="button"
                onClick={() => toggleHelpPanel('description')}
                aria-expanded={expandedHelps.description}
                aria-label="راهنمای تکمیل و نمونه‌های درست توضیحات"
                title="راهنمای تکمیل و نمونه‌های درست توضیحات"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  expandedHelps.description
                    ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                    : 'border-ui-border bg-ui-subtle text-brand-tertiary hover:bg-ui-primary-soft'
                }`}
              >
                <Info className="h-4 w-4" />
              </button>
            </div>

            {expandedHelps.description && (
              <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-[11px] space-y-2 motion-enter">
                <div className="font-bold text-brand-primary">
                  نحوه تکمیل درست این بخش:
                </div>
                <p className="text-brand-text leading-6">
                  توضیح دهید در رسانه‌های نوین دقیقاً چه کاری انجام می‌دهید (تولید محتوا،
                  تدوین، طراحی گرافیک، مدیریت کانال، نویسندگی یا هم‌افزایی)، موضوع اصلی
                  آثار و مخاطب شما کیست و سابقه فعالیتتان چقدر است.
                </p>
                <div className="space-y-1 border-t border-ui-border pt-2">
                  <div className="font-bold text-brand-primary">نمونه‌های درست:</div>
                  <p className="text-status-gray leading-6">
                    • «حدود ۳ سال است کانال ایتایی روایت روشن را مدیریت می‌کنم؛ سناریوی
                    ویدئوهای یک‌دقیقه‌ای پاسخ به شبهات دانشجویی را می‌نویسم و تدوین می‌کنم.»
                  </p>
                  <p className="text-status-gray leading-6">
                    • «طراح گرافیک و موشن‌پوستر پویش‌های فرهنگی در اینستاگرام و روبیکا هستم
                    و به‌صورت هفتگی برای مجموعه‌های مردمی محتوای بصری تولید می‌کنم.»
                  </p>
                </div>
              </div>
            )}

            <textarea
              id="link-intro-description"
              rows={3}
              value={noteDescription}
              onChange={(e) => {
                setNoteDescription(e.target.value);
                setErrorMsg(null);
              }}
              placeholder="بنویسید در رسانه‌های نوین چه نقشی دارید، چه محتواهایی تولید یا منتشر می‌کنید و چند سال سابقه دارید..."
              className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
            />
          </div>

          {/* 2. Links Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-brand-primary">
                لینک سایت، شبکه اجتماعی یا پیام‌رسان
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <bdi dir="ltr" className="text-status-gray tabular-nums">
                  {toPersianDigits(linkRows.length)} / {toPersianDigits(10)}
                </bdi>
                <button
                  type="button"
                  onClick={() => toggleHelpPanel('links')}
                  aria-expanded={expandedHelps.links}
                  aria-label="راهنمای تکمیل و نمونه‌های درست لینک‌ها"
                  title="راهنمای تکمیل و نمونه‌های درست لینک‌ها"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    expandedHelps.links
                      ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                      : 'border-ui-border bg-ui-subtle text-brand-tertiary hover:bg-ui-primary-soft'
                  }`}
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
            </div>

            {expandedHelps.links && (
              <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-[11px] space-y-2 motion-enter">
                <div className="font-bold text-brand-primary">
                  نحوه وارد کردن لینک محیط فعالیت:
                </div>
                <p className="text-brand-text leading-6">
                  آدرس دقیق کانال یا صفحه فعال خود در پیام‌رسان‌ها، شبکه‌های اجتماعی،
                  پادکست‌خوان‌ها یا وب‌سایت را وارد کنید. برای ثبت چند بستر، دکمه «افزودن
                  لینک دیگر» را بزنید.
                </p>
                <div className="space-y-1 border-t border-ui-border pt-2">
                  <div className="font-bold text-brand-primary">قالب استاندارد نشانی‌ها:</div>
                  <p className="text-status-gray leading-6">
                    • پیام‌رسان‌های بومی:{' '}
                    <bdi dir="ltr" className="font-medium text-brand-primary">
                      https://eitaa.com/channel_id
                    </bdi>{' '}
                    یا{' '}
                    <bdi dir="ltr" className="font-medium text-brand-primary">
                      https://ble.ir/channel_id
                    </bdi>
                  </p>
                  <p className="text-status-gray leading-6">
                    • شبکه‌های اجتماعی و ویدئو:{' '}
                    <bdi dir="ltr" className="font-medium text-brand-primary">
                      https://instagram.com/page_id
                    </bdi>{' '}
                    یا{' '}
                    <bdi dir="ltr" className="font-medium text-brand-primary">
                      https://aparat.com/channel_id
                    </bdi>
                  </p>
                  <p className="text-status-gray leading-6">
                    • وب‌سایت یا وبلاگ:{' '}
                    <bdi dir="ltr" className="font-medium text-brand-primary">
                      https://your-domain.ir
                    </bdi>
                  </p>
                </div>
              </div>
            )}

            {linkRows.map((row, idx) => {
              const detected = row.url.trim() ? detectPlatformFromUrl(row.url) : null;
              const safeUrl = row.url.trim() ? normalizeSafeHttpUrl(row.url) : null;
              const isValid = row.url.trim() ? Boolean(safeUrl) : true;
              const isSocial = Boolean(
                detected && safeUrl && isSocialOrMessengerPlatform(detected.platform)
              );

              return (
                <div
                  key={row.id}
                  className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        dir="ltr"
                        value={row.url}
                        onChange={(e) => handleLinkUrlChange(row.id, e.target.value)}
                        placeholder="https://eitaa.com/channel یا t.me/page"
                        className={`min-h-[48px] w-full rounded-[12px] border bg-brand-surface px-3 text-end text-xs text-brand-text placeholder:text-status-gray/60 ${
                          !isValid ? 'border-status-red' : 'border-ui-border-strong'
                        }`}
                      />
                    </div>

                    {linkRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLinkRow(row.id)}
                        aria-label={`حذف لینک ${toPersianDigits(idx + 1)}`}
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-ui-border bg-brand-surface text-status-gray hover:text-status-red"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {detected && isValid && (
                    <div className="flex items-center justify-between text-xs text-brand-primary">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        {renderPlatformIcon(detected.platform, 'h-3.5 w-3.5 text-brand-tertiary')}
                        <span>{detected.platformLabel}</span>
                      </span>
                      <bdi dir="ltr" className="text-[11px] text-status-gray truncate max-w-[180px]">
                        {detected.handleOrDomain}
                      </bdi>
                    </div>
                  )}

                  {/* Auto-Crawler & AI Demographics Info Strip */}
                  {isSocial && detected && safeUrl && (
                    <div className="flex items-center gap-2 rounded-[10px] border border-ui-border bg-brand-surface px-3 py-2 text-[11px] font-normal text-status-gray">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                      <span>
                        آمار ممبر، بازدید، انتشار هفتگی و دموگرافی این لینک به‌طور خودکار توسط کرالر و هوش مصنوعی تکمیل می‌شود.
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            {linkRows.length < 10 && (
              <button
                type="button"
                onClick={handleAddLinkRow}
                className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-ui-border-strong bg-ui-subtle px-3 text-xs font-bold text-brand-primary"
              >
                <Plus className="h-4 w-4 text-brand-tertiary" />
                <span>افزودن لینک دیگر</span>
              </button>
            )}
          </div>

          {/* 3. Media Attachments Box */}
          <div className="space-y-2">
            <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Paperclip className="h-4 w-4 text-brand-tertiary" />
                  <span>پیوست فایل</span>
                  <span className="font-normal text-status-gray">(اختیاری)</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <bdi dir="ltr" className="text-[11px] font-medium text-status-gray tabular-nums">
                    {toPersianDigits(attachments.length)} / {toPersianDigits(6)}
                  </bdi>
                  <button
                    type="button"
                    onClick={() => toggleHelpPanel('attachments')}
                    aria-expanded={expandedHelps.attachments}
                    aria-label="راهنمای تکمیل و نمونه‌های درست پیوست فایل"
                    title="راهنمای تکمیل و نمونه‌های درست پیوست فایل"
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      expandedHelps.attachments
                        ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                        : 'border-ui-border bg-brand-surface text-brand-tertiary hover:bg-ui-primary-soft'
                    }`}
                  >
                    <Info className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {expandedHelps.attachments && (
                <div className="rounded-[12px] border border-ui-border bg-brand-surface p-3 text-[11px] space-y-2 motion-enter">
                  <div className="font-bold text-brand-primary">
                    نحوه ارسال نمونه‌کار و پیوست‌ها:
                  </div>
                  <p className="text-brand-text leading-6">
                    می‌توانید تا ۶ فایل از آثار تولیدی یا گزارش فعالیت خود را پیوست کنید تا همیار
                    هوشمند کارت دقیق‌تری پیشنهاد دهد.
                  </p>
                  <div className="space-y-1 border-t border-ui-border pt-2">
                    <div className="font-bold text-brand-primary">نمونه‌های درست:</div>
                    <p className="text-status-gray leading-6">
                      • تصویر (PNG / JPG): پوستر طراحی‌شده، کاور فعالیت یا اینفوگرافیک
                    </p>
                    <p className="text-status-gray leading-6">
                      • ویدئو یا صوت (MP4 / MP3): کلیپ تدوین‌شده، موشن‌گرافی یا یک قسمت پادکست
                    </p>
                    <p className="text-status-gray leading-6">
                      • سند متنی (PDF / DOCX / PPTX): سناریو، یادداشت تحلیلی یا طرح پویش رسانه‌ای
                    </p>
                  </div>
                </div>
              )}

              <p className="text-[11px] font-normal text-status-gray">
                می‌توانید فایل‌های نمونه‌کار (تصویر، ویدئو، صوت یا سند) را بارگذاری کنید تا همیار
                هوشمند پیشنهادهای دقیق‌تری ارائه دهد.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.txt"
                onChange={handleFilesSelected}
                className="sr-only"
                aria-label="انتخاب فایل‌های رسانه‌ای برای پیوست"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={attachments.length >= 6}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-brand-primary/40 bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200 disabled:opacity-50"
              >
                <Upload className="h-4 w-4 text-brand-tertiary" />
                <span>انتخاب و پیوست فایل رسانه‌ای (تصویر، ویدئو، صوت، سند)</span>
              </button>

              {attachments.length > 0 && (
                <div className="space-y-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2.5 rounded-[12px] border border-ui-border bg-brand-surface p-2"
                    >
                      {att.thumbnailDataUrl ? (
                        <img
                          src={att.thumbnailDataUrl}
                          alt={att.name}
                          className="h-11 w-11 shrink-0 rounded-[8px] object-cover border border-ui-border"
                        />
                      ) : (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
                          {renderMediaCategoryIcon(att.category, 'h-5 w-5')}
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-brand-primary truncate">
                          {att.name}
                        </div>
                        <div className="text-[11px] font-normal text-status-gray truncate">
                          {getMediaCategoryLabel(att.category)} · {formatSizeLabel(att.sizeKb)}
                          {att.dimensionsLabel ? ` · ${toPersianDigits(att.dimensionsLabel)}` : ''}
                          {att.durationLabel ? ` · ${toPersianDigits(att.durationLabel)}` : ''}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.id)}
                        aria-label={`حذف پیوست ${att.name}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-red-soft hover:text-status-red transition-colors duration-200"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4. Featured Cover Image (Separate block below Attachments) */}
          <div className="space-y-2">
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              onChange={handleCoverImageSelected}
              className="sr-only"
              aria-label="انتخاب تصویر شاخص فعالیت"
            />

            {coverImageDataUrl ? (
              <div className="flex items-center gap-2.5 rounded-[12px] border border-brand-primary/25 bg-brand-surface p-2.5">
                <img
                  src={coverImageDataUrl}
                  alt="تصویر شاخص فعالیت"
                  className="h-14 w-20 shrink-0 rounded-[8px] object-cover border border-ui-border"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-brand-primary">تصویر شاخص فعالیت</div>
                  <div className="text-[11px] text-status-gray">روی کارت فعالیت نمایش داده می‌شود</div>
                </div>
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="min-h-[36px] rounded-[8px] border border-ui-border px-2.5 text-[11px] font-bold text-brand-primary"
                >
                  تغییر
                </button>
                <button
                  type="button"
                  onClick={() => setCoverImageDataUrl(null)}
                  aria-label="حذف تصویر شاخص"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-red-soft hover:text-status-red"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
              >
                <ImageIcon className="h-4 w-4 text-brand-gold" />
                <span>تصویر شاخص فعالیت (اختیاری)</span>
              </button>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs font-medium text-status-red"
            >
              <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isAnalyzing}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-60"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>در حال تحلیل و آماده‌سازی پیشنهاد کارت...</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                <span>تحلیل همیار هوشمند و پیش‌نمایش کارت</span>
              </>
            )}
          </button>
        </form>
      )}

      {/* PHASE 1.5: INTERACTIVE ASSISTANT CLARIFICATION FOR MISSING FIELDS */}
      {phase === 'clarify' && preview && preview.clarificationQuestions && (
        <div className="motion-enter space-y-4">
          {/* Initial AI Assistant Snapshot */}
          <div className="rounded-[12px] bg-ui-primary-soft p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-brand-primary">
              <span className="inline-flex items-center gap-1.5">
                <HelpCircle className="h-4 w-4 text-brand-tertiary" />
                <span>تکمیل پیشنهادهای کارت فعالیت با همیار هوشمند</span>
              </span>
              <span className="text-[11px] font-medium text-status-gray tabular-nums">
                {toPersianDigits(answeredClarificationCount)} از{' '}
                {toPersianDigits(preview.clarificationQuestions.length)}
              </span>
            </div>

            <p className="text-xs font-medium text-brand-text leading-6">
              برای تکمیل کارت فعالیت شما {toPersianDigits(preview.clarificationQuestions.length)} سوال را پاسخ بدهید
            </p>
          </div>

          {/* Choice-Only Questions */}
          <div className="space-y-4">
            {preview.clarificationQuestions.map((q, qIdx) => {
              const selectedList = clarificationSelections[q.id] || [];

              return (
                <div
                  key={q.id}
                  className="rounded-[12px] border border-ui-border bg-ui-subtle p-3.5 space-y-2.5"
                >
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-bold text-brand-primary">
                      {toPersianDigits(qIdx + 1)}. {q.question}
                    </h3>

                    {q.reason && (
                      <p className="text-[11px] font-normal text-status-gray leading-relaxed">
                        {q.reason}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    {q.options.map((opt) => {
                      const isSelected = selectedList.includes(opt.label);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            handleToggleClarificationOption(q.id, opt.label, q.multiSelect)
                          }
                          aria-pressed={isSelected}
                          className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[12px] border px-3 py-2.5 text-start transition-colors duration-200 ${
                            isSelected
                              ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                              : 'border-ui-border-strong bg-brand-surface text-brand-text hover:border-brand-primary/50'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold">{opt.label}</div>
                            {opt.hint && (
                              <div className="mt-0.5 text-[11px] font-normal text-status-gray">
                                {opt.hint}
                              </div>
                            )}
                          </div>
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                              isSelected
                                ? 'border-brand-primary bg-brand-primary text-brand-surface'
                                : 'border-ui-border-strong bg-brand-surface'
                            }`}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {q.allowEvidenceInput &&
                    q.options.some(
                      (o) => o.claimAction === 'confirm_claim' && selectedList.includes(o.label)
                    ) && (
                      <div className="rounded-[10px] border border-emerald-200 bg-emerald-50/40 p-2.5 space-y-2">
                        <input
                          type="text"
                          value={clarificationEvidenceNotes[q.id] || ''}
                          onChange={(e) =>
                            setClarificationEvidenceNotes((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          placeholder="لینک کانال، صفحه یا سایت (مثلاً https://eitaa.com/... یا توضیح کوتاه نمونه اثر)..."
                          className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-2 text-[11px] text-brand-text focus:border-brand-primary"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-primary/30 bg-white px-2.5 py-1.5 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft">
                            <Paperclip className="h-3.5 w-3.5" />
                            <span>پیوست فایل / اسکرین‌شات / PDF (اختیاری)</span>
                            <input
                              type="file"
                              multiple
                              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.txt"
                              onChange={handleFilesSelected}
                              className="sr-only"
                            />
                          </label>
                          {attachments.length > 0 && (
                            <span className="text-[10px] font-bold text-emerald-700">
                              {toPersianDigits(attachments.length)} فایل پیوست شده
                            </span>
                          )}
                        </div>
                        {q.privacyNotice && (
                          <p className="text-[10px] text-rose-700 leading-5">{q.privacyNotice}</p>
                        )}
                      </div>
                    )}
                </div>
              );
            })}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs font-medium text-status-red"
            >
              <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleSubmitClarificationAnswers}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
            >
              <Sparkles className="h-4 w-4" />
              <span>اعمال پاسخ‌ها و مشاهده پیش‌نمایش</span>
            </button>

            <button
              type="button"
              onClick={() => setPhase('preview')}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
            >
              <Eye className="h-4 w-4" />
              <span>مشاهده پیش‌نمایش فعلی (ولو ناقص)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPhase('input');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border bg-ui-subtle px-4 text-xs font-bold text-status-gray hover:text-brand-primary transition-colors duration-200"
            >
              <span>بازگشت و اصلاح فرم اولیه</span>
            </button>
          </div>
        </div>
      )}

      {/* PHASE 2: ASSISTANT SUGGESTED PREVIEW (پیشنهاد همیار هوشمند - 8 Standard Fields) */}
      {phase === 'preview' && preview && (
        <div className="motion-enter space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-2.5">
            <h2 className="text-sm font-bold text-brand-primary">
              پیشنمایش کارت فعالیت شما
            </h2>
            <button
              type="button"
              onClick={() => {
                setPhase('input');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border border-ui-border bg-ui-subtle px-2.5 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
            >
              <span>بازگشت به فرم اولیه</span>
            </button>
          </div>

          {/* 1. Title + AI Snapshot Header (CSS selector 2 target) */}
          <div className="rounded-[12px] bg-ui-primary-soft p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-brand-primary">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>پیشنهاد تحلیل هوشمند</span>
              </span>
              <span className="rounded-[6px] bg-brand-surface px-2 py-0.5 text-brand-primary font-bold">
                پیش‌نمایش کارت استاندارد
              </span>
            </div>
            <h3 className="text-base font-bold text-brand-primary">{preview.title}</h3>
            {preview.roleHint && (
              <p className="text-xs font-medium text-status-gray">{preview.roleHint}</p>
            )}
          </div>

          {/* 2. Description + Featured Cover Image */}
          <div className="space-y-2.5">
            {coverImageDataUrl && (
              <div className="overflow-hidden rounded-[12px] border border-ui-border bg-ui-subtle">
                <img
                  src={coverImageDataUrl}
                  alt={`تصویر شاخص ${preview.title}`}
                  className="h-44 w-full object-cover"
                />
              </div>
            )}
            <div className="rounded-[12px] border border-ui-border bg-brand-surface p-3 space-y-1">
              <div className="text-[11px] font-bold text-status-gray">توضیحات فعالیت</div>
              <p className="text-xs font-normal text-brand-text leading-6">{preview.summary}</p>
            </div>
          </div>

          {/* Tile 1: 3. Skill & Format + Suggested Role/Specialty (CSS selector 1 target) */}
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-brand-primary">
              <span className="inline-flex items-center gap-1.5">
                <Award className="h-4 w-4 text-brand-gold" />
                <span>پیشنهادهای هوشمند کارت فعالیت</span>
              </span>
              <span className="text-[11px] font-medium text-brand-tertiary">پیشنهاد همیار</span>
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-[8px] bg-brand-surface p-2.5 border border-ui-border text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="text-status-gray shrink-0">نقش‌های پیشنهادی</span>
                <span className="font-bold text-brand-primary text-end">
                  {(preview.detectedRoles && preview.detectedRoles.length > 0
                    ? preview.detectedRoles
                    : [preview.detectedRole]
                  ).join(' · ')}
                </span>
              </div>
              {preview.detectedSpecialty && (
                <div className="flex items-center justify-between gap-2 border-t border-ui-border pt-2">
                  <span className="text-status-gray">حوزه و تخصص</span>
                  <span className="font-bold text-brand-primary text-end">
                    {humanizePersianDisplayToken(preview.detectedSpecialty) || preview.detectedSpecialty}
                  </span>
                </div>
              )}
              {preview.detectedTendency && humanizePersianDisplayToken(preview.detectedTendency) && (
                <div className="flex items-center justify-between gap-2 border-t border-ui-border pt-2">
                  <span className="inline-flex items-center gap-1 text-status-gray">
                    <Compass className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>گرایش / مهارت رسمی</span>
                  </span>
                  <span className="font-bold text-brand-text text-end">
                    {humanizePersianDisplayToken(preview.detectedTendency)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div>
                <span className="font-bold text-brand-primary">مهارت‌ها: </span>
                <span className="font-normal text-brand-text">
                  {(() => {
                    const cleanSkills = (preview.detectedSkills || [])
                      .map((s) => humanizePersianDisplayToken(s))
                      .filter(Boolean);
                    return cleanSkills.length > 0
                      ? cleanSkills.join(' · ')
                      : 'پیشنهاد نشده — قابل تکمیل در اصلاح';
                  })()}
                </span>
              </div>
              <div>
                <span className="font-bold text-brand-primary">قالب‌های ارائه و تولید: </span>
                <span className="font-normal text-brand-text">
                  {(() => {
                    const cleanOutputs = (preview.outputs || [])
                      .map((o) => humanizePersianDisplayToken(o))
                      .filter(Boolean);
                    return cleanOutputs.length > 0
                      ? cleanOutputs.join(' · ')
                      : 'پیشنهاد نشده — قابل تکمیل در اصلاح';
                  })()}
                </span>
              </div>
            </div>
          </div>

          {/* 4. Target Audience & Demographics (Deduplicated & 100% Persian) */}
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <Users className="h-4 w-4 text-brand-tertiary" />
                <span>مخاطبان فعالیت</span>
              </span>
              <span className="text-[11px] font-medium text-brand-tertiary">پیشنهاد همیار</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-[8px] border border-ui-border bg-brand-surface p-2">
                <div className="text-[10px] text-status-gray">مخاطب اصلی</div>
                <div className="mt-0.5 font-bold text-brand-primary">
                  {preview.audiences && preview.audiences.length > 0
                    ? preview.audiences
                        .map((a) => AUDIENCE_OPTIONS.find((opt) => opt.id === a)?.label || humanizePersianDisplayToken(a))
                        .filter(Boolean)
                        .join(' · ')
                    : humanizePersianDisplayToken(preview.demographicInsights?.primaryAudience || '') ||
                      'عموم مردم'}
                </div>
              </div>
              <div className="rounded-[8px] border border-ui-border bg-brand-surface p-2">
                <div className="text-[10px] text-status-gray">گستره جغرافیایی</div>
                <div className="mt-0.5 font-bold text-brand-text">
                  {humanizePersianDisplayToken(preview.demographicInsights?.geographyScope || '') ||
                    'سراسر ایران'}
                </div>
              </div>
            </div>
          </div>

          {/* 7 & 8. Individual/Group + Start & End Dates + Experience */}
          <div className="space-y-2.5">
            <div className="rounded-[12px] border border-ui-border p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                  <Briefcase className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>گروهی یا فردی</span>
                </span>
                <span className="font-bold text-brand-primary">
                  {preview.participationTypes.length > 0
                    ? preview.participationTypes
                        .map((p) => PARTICIPATION_OPTIONS.find((o) => o.id === p)?.label || p)
                        .join(' · ')
                    : 'پیشنهاد نشده — قابل تکمیل در اصلاح'}
                </span>
              </div>
              {preview.participationBasis && (
                <p className="text-[11px] font-normal text-status-gray">
                  {preview.participationBasis}
                </p>
              )}
            </div>

            <div className="rounded-[12px] border border-ui-border p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                  <Calendar className="h-3.5 w-3.5 text-brand-tertiary" />
                  <span>تاریخ شروع و پایان</span>
                </span>
                <span className="font-bold text-brand-primary tabular-nums">
                  {preview.startDate || preview.endDate
                    ? `${preview.startDate ? `از ${toPersianDigits(preview.startDate)}` : 'شروع نامشخص'} تا ${
                        preview.endDate ? toPersianDigits(preview.endDate) : 'ادامه دارد'
                      }`
                    : 'پیشنهاد نشده — قابل تکمیل در اصلاح'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-status-gray pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-brand-tertiary" />
                  <span>سابقه تخمینی:</span>
                </span>
                <span className="font-medium text-brand-text">
                  {EXPERIENCE_OPTIONS.find((e) => e.id === preview.experience)?.label ||
                    'قابل تکمیل در اصلاح'}
                </span>
              </div>
            </div>
          </div>

          {/* Content Topics */}
          {preview.contentTopics.length > 0 && (
            <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-brand-primary">
                <span className="inline-flex items-center gap-1.5">
                  <Tag className="h-4 w-4 text-brand-tertiary" />
                  <span>موضوع محتوایی فعالیت</span>
                </span>
                <span className="text-[11px] font-medium text-brand-tertiary">پیشنهاد همیار</span>
              </div>
              <p className="text-xs font-medium text-brand-text">
                {preview.contentTopics.join(' · ')}
              </p>
            </div>
          )}

          {/* 6. Attached Media Summary */}
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-brand-primary">
              <span className="inline-flex items-center gap-1.5">
                <Paperclip className="h-3.5 w-3.5 text-brand-tertiary" />
                <span>پیوست‌ها و تصویر شاخص</span>
              </span>
              <span className="text-[11px] font-medium text-status-gray tabular-nums">
                {attachments.length > 0
                  ? `${toPersianDigits(attachments.length)} فایل`
                  : coverImageDataUrl
                  ? 'تصویر شاخص انتخاب شده'
                  : 'ثبت نشده'}
              </span>
            </div>
            {attachments.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1 text-[11px] font-medium text-brand-text"
                  >
                    {renderMediaCategoryIcon(att.category, 'h-3.5 w-3.5 text-brand-tertiary')}
                    <span className="max-w-[160px] truncate">{att.name}</span>
                  </span>
                ))}
              </div>
            ) : !coverImageDataUrl ? (
              <p className="text-[11px] text-status-gray">
                فایل یا تصویر شاخصی بارگذاری نشده است (قابل افزودن در بخش اصلاح).
              </p>
            ) : null}
          </div>

          {/* 5. Per-Link Environments & Metrics (NO verification notices) */}
          {preview.environments.length > 0 ? (
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-brand-primary">
                لینک‌ها و محیط‌های فعالیت ({toPersianDigits(preview.environments.length)})
              </div>

              {preview.environments.map((env) => {
                const isSocial = isSocialOrMessengerPlatform(env.platform);
                const m = env.metrics;
                const membersFormatted = formatPersianMetric(m?.membersCount);
                const viewsFormatted = formatPersianMetric(m?.avgViewsLast30Posts);
                const postsFormatted = formatPersianMetric(m?.avgPostsLastWeek);
                const pulseInfo =
                  m?.activityPulse && m.activityPulse !== 'unknown'
                    ? ACTIVITY_PULSE_LABELS[m.activityPulse]
                    : null;

                return (
                  <div
                    key={env.url}
                    className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-brand-surface text-brand-primary border border-ui-border">
                        {renderPlatformIcon(env.platform)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-brand-primary truncate">
                          {env.title}
                        </div>
                        <a
                          href={env.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-status-gray max-w-full"
                        >
                          <bdi dir="ltr" className="truncate max-w-[180px]">
                            {env.handleOrDomain}
                          </bdi>
                          <span>· {env.platformLabel}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    </div>

                    {isSocial && (
                      <>
                        <div className="grid grid-cols-3 gap-2 rounded-[8px] bg-brand-surface p-2 text-center border border-ui-border">
                          <div>
                            <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                              <Users className="h-3 w-3 text-brand-tertiary" />
                              <span>ممبرها</span>
                            </div>
                            <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                              {membersFormatted || '—'}
                            </div>
                          </div>
                          <div className="border-x border-ui-border">
                            <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                              <Eye className="h-3 w-3 text-brand-tertiary" />
                              <span>بازدید ۳۰ پست</span>
                            </div>
                            <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                              {viewsFormatted || '—'}
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center justify-center gap-1 text-[10px] text-status-gray">
                              <BarChart3 className="h-3 w-3 text-brand-tertiary" />
                              <span>پست هفتگی</span>
                            </div>
                            <div className="mt-0.5 text-xs font-bold text-brand-primary tabular-nums">
                              {postsFormatted || '—'}
                            </div>
                          </div>
                        </div>

                        {(m?.engagementRate || pulseInfo) && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-status-gray">
                            {m?.engagementRate && (
                              <span className="inline-flex items-center gap-1 font-medium text-brand-primary tabular-nums">
                                <Percent className="h-3 w-3 text-brand-tertiary" />
                                <span>
                                  تعامل: <bdi dir="ltr">{toPersianDigits(m.engagementRate)}</bdi>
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
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs text-status-gray">
              لینکی برای این فعالیت ثبت نشده است (قابل افزودن از بخش اصلاح).
            </div>
          )}

          {/* Per-field Evidence Status & Score Breakdown (AI Pre-Review vs Human Approval) */}
          {preview.fieldAssessments && preview.fieldAssessments.length > 0 && (
            <div className="rounded-[12px] border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-brand-primary">
                  وضعیت شواهد فیلدهای کارت (پیش‌بررسی هوشمند — در انتظار بررسی کارشناس)
                </span>
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  تأیید نهایی صرفاً با کارشناس انسانی
                </span>
              </div>
              {preview.scoreBreakdown && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <span className="text-slate-500 block">اطمینان AI</span>
                    <strong className="text-brand-primary">{preview.scoreBreakdown.aiConfidence}٪</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <span className="text-slate-500 block">امتیاز شواهد</span>
                    <strong className="text-brand-primary">{preview.scoreBreakdown.evidenceScore}/100</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <span className="text-slate-500 block">تکمیل فیلدها</span>
                    <strong className="text-brand-primary">{preview.scoreBreakdown.completenessScore}٪</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <span className="text-slate-500 block">مالکیت محیط</span>
                    <strong className="text-brand-primary">{preview.scoreBreakdown.ownershipScore}٪</strong>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                {preview.fieldAssessments
                  .filter((f) => f.status !== 'not_applicable')
                  .map((f) => {
                    const statusLabel =
                      f.status === 'verified_by_human'
                        ? 'تأیید کارشناس'
                        : f.status === 'rejected_by_human'
                        ? 'رد کارشناس'
                        : f.status === 'supported_by_evidence'
                        ? 'دارای شواهد'
                        : f.status === 'needs_document'
                        ? 'نیازمند مدرک'
                        : f.status === 'needs_clarification'
                        ? 'نیازمند شفاف‌سازی'
                        : f.status === 'conflicting'
                        ? 'دارای تناقض'
                        : f.status === 'user_declared'
                        ? 'خوداظهاری کاربر'
                        : 'پیشنهاد AI';
                    const originLabel =
                      f.origin === 'crawler'
                        ? 'خزنده'
                        : f.origin === 'file'
                        ? 'فایل'
                        : f.origin === 'human'
                        ? 'کارشناس'
                        : f.origin === 'user'
                        ? 'کاربر'
                        : 'AI';
                    return (
                      <div
                        key={f.fieldKey}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[10.5px]"
                      >
                        <span className="font-bold text-slate-700 truncate">{f.label}</span>
                        <span className="shrink-0 flex items-center gap-1">
                          <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[9.5px] text-slate-700">
                            {originLabel}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                              f.status === 'supported_by_evidence' || f.status === 'verified_by_human'
                                ? 'bg-emerald-50 text-emerald-700'
                                : f.status === 'needs_document' || f.status === 'conflicting'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Verification Next Steps Checklist */}
          <div className="rounded-[12px] border border-indigo-200 bg-indigo-50/50 p-3 space-y-1.5 text-xs">
            <div className="font-bold text-indigo-950">
              گام بعدی پس از ثبت (در انتظار بررسی کارشناس انسانی و تکمیل مستندات در میزکار):
            </div>
            <ul className="list-disc pr-4 space-y-1 text-[11px] text-slate-700 leading-5">
              {preview.environments && preview.environments.length > 0 && (
                <li>
                  <strong>احراز محیط فعالیت (مالک یا ادمین):</strong> لینک صرفاً شناسایی و آمار عمومی آن خوانده شد.
                  اگر <strong>مالک</strong> هستید: درج موقت کد احراز در بیو یا اسکرین‌شات صفحه مالکیت کانال؛
                  اگر <strong>ادمین (غیرمالک)</strong> هستید: اسکرین‌شات لیست ادمین‌ها با دسترسی انتشار + پنل ارسال پست/آمار.
                </li>
              )}
              {(preview.detectedRoles?.includes('آفرینشگر') || preview.detectedRole === 'آفرینشگر') && (
                <li>
                  <strong>اثبات تولید اصیل (آفرینشگر):</strong> برای تفکیک تولیدکننده اصلی از گردآورنده/بازنشرکننده، ارائه فایل خام یا پروژه، نمونه با صدای/نام خود فرد یا سند خلق اثر در میزکار لازم است.
                </li>
              )}
              <li>
                <strong>بررسی کارشناسی:</strong> دلایل تشخیص همیار هوشمند برای هر نقش و مهارت همراه با پرونده شما در پنل مدیریت نمایش داده می‌شود.
              </li>
            </ul>
          </div>

          <div className="rounded-[12px] bg-ui-subtle p-3 text-xs font-normal text-status-gray">
            <strong className="font-bold text-brand-primary">توضیح همیار هوشمند: </strong>
            {preview.aiReasoning}
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleApproveAiPreview}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>ثبت و ارسال برای بررسی کارشناس</span>
            </button>

            <button
              type="button"
              onClick={startEditingPreview}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
            >
              <Edit3 className="h-4 w-4" />
              <span>اصلاح</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPhase('input');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border bg-ui-subtle px-4 text-xs font-bold text-status-gray hover:text-brand-primary transition-colors"
            >
              <span>بازگشت و اصلاح فرم اولیه</span>
            </button>
          </div>
        </div>
      )}

      {/* PHASE 3: INLINE CARD EDITOR (CHOICE-FIRST) */}
      {phase === 'edit' && (
        <form onSubmit={handleSaveEditedCard} className="motion-enter space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-brand-primary">ویرایش کارت فعالیت</h3>
            {preview && (
              <button
                type="button"
                onClick={() => setPhase('preview')}
                className="min-h-[40px] text-xs font-bold text-brand-primary underline underline-offset-4"
              >
                بازگشت به پیش‌نمایش
              </button>
            )}
          </div>

          <div>
            <label htmlFor="edit-card-title" className="block text-xs font-bold text-brand-primary mb-1">
              عنوان کارت فعالیت
            </label>
            <input
              id="edit-card-title"
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
            />
          </div>

          <div>
            <label htmlFor="edit-card-summary" className="block text-xs font-bold text-brand-primary mb-1">
              خلاصه فعالیت
            </label>
            <textarea
              id="edit-card-summary"
              rows={3}
              value={editSummary}
              onChange={(e) => setEditSummary(e.target.value)}
              className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text"
            />
          </div>

          {/* PHASE 3: INLINE CARD EDITOR (ALL 8 STANDARD FIELDS) */}
          <div className="space-y-3 rounded-[12px] bg-ui-subtle p-3">
            <div className="text-xs font-bold text-brand-primary">
              مهارت‌ها، قالب ارائه و نقش‌ها
            </div>
            <input
              type="text"
              value={editDetectedSkillsText}
              onChange={(e) => setEditDetectedSkillsText(e.target.value)}
              placeholder="مهارت‌ها (با ویرگول جدا کنید)"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
            />
            <input
              type="text"
              value={editOutputsText}
              onChange={(e) => setEditOutputsText(e.target.value)}
              placeholder="قالب ارائه یا خروجی‌ها (مثلاً کلیپ، پادکست، پوستر، یادداشت)"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {getEshraghRolesQuick().map((roleOpt) => {
                const active = editDetectedRoles.includes(roleOpt);
                return (
                  <button
                    key={roleOpt}
                    type="button"
                    onClick={() =>
                      setEditDetectedRoles((prev) =>
                        prev.includes(roleOpt)
                          ? prev.length > 1
                            ? prev.filter((r) => r !== roleOpt)
                            : prev
                          : [...prev, roleOpt]
                      )
                    }
                    className={`min-h-[40px] rounded-[8px] border px-2.5 text-xs ${
                      active
                        ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                        : 'border-ui-border-strong bg-brand-surface text-brand-text font-medium'
                    }`}
                  >
                    {active && <Check className="inline h-3.5 w-3.5 me-1" />}
                    {roleOpt}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={editDetectedSpecialty}
              onChange={(e) => setEditDetectedSpecialty(e.target.value)}
              placeholder="تخصص (مثلاً مستندسازی و تدوین، مدیریت کانال...)"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
            />
            <input
              type="text"
              value={editDetectedTendency}
              onChange={(e) => setEditDetectedTendency(e.target.value)}
              placeholder="گرایش (مثلاً تبیین معارف، سبک زندگی و خانواده...)"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
            />
            <input
              type="text"
              value={editContentTopicsText}
              onChange={(e) => setEditContentTopicsText(e.target.value)}
              placeholder="موضوعات محتوایی (با ویرگول جدا کنید)"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
            />
          </div>

          {/* 8. Start & End Dates */}
          <div className="space-y-2.5 rounded-[12px] bg-ui-subtle p-3">
            <div className="text-xs font-bold text-brand-primary">تاریخ شروع و پایان</div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="edit-start-date" className="block text-[11px] text-status-gray mb-1">
                  تاریخ شروع
                </label>
                <input
                  id="edit-start-date"
                  type="text"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  placeholder="مثلاً ۱۴۰۲/۰۶/۰۱"
                  className="min-h-[44px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />
              </div>
              <div>
                <label htmlFor="edit-end-date" className="block text-[11px] text-status-gray mb-1">
                  تاریخ پایان
                </label>
                <input
                  id="edit-end-date"
                  type="text"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  placeholder="ادامه دارد یا ۱۴۰۳/۱۲/۲۰"
                  className="min-h-[44px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditEndDate('ادامه دارد')}
              className={`min-h-[36px] rounded-[8px] border px-2.5 text-[11px] font-bold ${
                editEndDate === 'ادامه دارد'
                  ? 'border-brand-primary bg-brand-primary text-brand-surface'
                  : 'border-ui-border-strong bg-brand-surface text-brand-primary'
              }`}
            >
              فعالیت در حال ادامه است
            </button>
          </div>

          {/* 6. Cover Image & Attachments in Edit Mode */}
          <div className="space-y-2.5 rounded-[12px] bg-ui-subtle p-3">
            <div className="text-xs font-bold text-brand-primary">پیوست‌ها و تصویر شاخص</div>
            <input
              ref={editCoverInputRef}
              type="file"
              accept="image/*"
              onChange={handleCoverImageSelected}
              className="sr-only"
              aria-label="تغییر تصویر شاخص فعالیت"
            />
            {coverImageDataUrl ? (
              <div className="flex items-center gap-2 rounded-[10px] border border-ui-border bg-brand-surface p-2">
                <img
                  src={coverImageDataUrl}
                  alt="تصویر شاخص"
                  className="h-12 w-16 shrink-0 rounded-[6px] object-cover border border-ui-border"
                />
                <span className="min-w-0 flex-1 text-xs font-medium text-brand-primary truncate">
                  تصویر شاخص انتخاب شده
                </span>
                <button
                  type="button"
                  onClick={() => editCoverInputRef.current?.click()}
                  className="min-h-[36px] rounded-[8px] border border-ui-border px-2.5 text-[11px] font-bold text-brand-primary"
                >
                  تغییر
                </button>
                <button
                  type="button"
                  onClick={() => setCoverImageDataUrl(null)}
                  aria-label="حذف تصویر شاخص"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-status-gray hover:text-status-red"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => editCoverInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary"
              >
                <ImageIcon className="h-4 w-4 text-brand-gold" />
                <span>افزودن تصویر شاخص</span>
              </button>
            )}

            <input
              ref={editFileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.txt"
              onChange={handleFilesSelected}
              className="sr-only"
              aria-label="افزودن فایل پیوست"
            />
            <button
              type="button"
              onClick={() => editFileInputRef.current?.click()}
              disabled={attachments.length >= 6}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-brand-primary/40 bg-brand-surface px-3 text-xs font-bold text-brand-primary disabled:opacity-50"
            >
              <Upload className="h-4 w-4 text-brand-tertiary" />
              <span>افزودن فایل پیوست ({toPersianDigits(attachments.length)} / {toPersianDigits(6)})</span>
            </button>

            {attachments.length > 0 && (
              <div className="space-y-1.5">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-brand-text">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(att.id)}
                      aria-label={`حذف ${att.name}`}
                      className="text-status-gray hover:text-status-red"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Choice-based Experience */}
          <div className="space-y-2.5 rounded-[12px] bg-ui-subtle p-3">
            <div className="text-xs font-bold text-brand-primary">سابقه فعالیت</div>
            <div className="flex flex-wrap gap-1.5">
              {EXPERIENCE_OPTIONS.map((opt) => {
                const active = editExperience === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEditExperience(opt.id)}
                    className={`min-h-[40px] rounded-[8px] border px-2.5 text-xs ${
                      active
                        ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                        : 'border-ui-border-strong bg-brand-surface text-brand-text font-medium'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 7. Choice-based Participation (Individual or Group) */}
          <div className="space-y-2.5 rounded-[12px] bg-ui-subtle p-3">
            <div className="text-xs font-bold text-brand-primary">گروهی یا فردی</div>
            <div className="flex flex-wrap gap-1.5">
              {PARTICIPATION_OPTIONS.map((opt) => {
                const active = editParticipation.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleEditParticipation(opt.id)}
                    className={`min-h-[40px] rounded-[8px] border px-2.5 text-xs font-medium ${
                      active
                        ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                        : 'border-ui-border-strong bg-brand-surface text-brand-text'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editable Environments */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-brand-primary">
              محیط‌های فعالیت و آمار اختصاصی هر لینک
            </div>
            {editEnvironments.map((env) => {
              const isSocial = isSocialOrMessengerPlatform(env.platform);
              return (
                <div
                  key={env.id}
                  className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={env.title}
                      onChange={(e) =>
                        setEditEnvironments((prev) =>
                          prev.map((item) =>
                            item.id === env.id ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      placeholder="عنوان محیط"
                      className="min-h-[44px] flex-1 rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditEnvironments((prev) =>
                          prev.filter((item) => item.id !== env.id)
                        )
                      }
                      aria-label="حذف محیط"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-status-gray hover:text-status-red"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    dir="ltr"
                    value={env.url}
                    onChange={(e) => handleUpdateEditEnvUrl(env.id, e.target.value)}
                    placeholder="https://..."
                    className="min-h-[44px] w-full rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-end text-xs text-brand-text"
                  />

                  {isSocial && (
                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setMetricsModalTarget({
                            scope: 'edit',
                            key: env.id,
                            title: env.title,
                            platformLabel: env.platformLabel,
                            url: env.url,
                            initialMetrics: env.metrics,
                          })
                        }
                        className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[8px] bg-ui-primary-soft px-3 text-xs font-bold text-brand-primary"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
                        <span>تشخیص هوشمند آمار</span>
                      </button>

                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={env.metrics?.membersCount || ''}
                          onChange={(e) =>
                            handleUpdateEditEnvMetric(env.id, 'membersCount', e.target.value)
                          }
                          placeholder="ممبرها"
                          className="min-h-[44px] w-full rounded-[8px] border border-ui-border-strong bg-brand-surface px-2 text-end text-xs font-bold text-brand-primary tabular-nums"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={env.metrics?.avgViewsLast30Posts || ''}
                          onChange={(e) =>
                            handleUpdateEditEnvMetric(
                              env.id,
                              'avgViewsLast30Posts',
                              e.target.value
                            )
                          }
                          placeholder="بازدید"
                          className="min-h-[44px] w-full rounded-[8px] border border-ui-border-strong bg-brand-surface px-2 text-end text-xs font-bold text-brand-primary tabular-nums"
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={env.metrics?.avgPostsLastWeek || ''}
                          onChange={(e) =>
                            handleUpdateEditEnvMetric(
                              env.id,
                              'avgPostsLastWeek',
                              e.target.value
                            )
                          }
                          placeholder="پست/هفته"
                          className="min-h-[44px] w-full rounded-[8px] border border-ui-border-strong bg-brand-surface px-2 text-end text-xs font-bold text-brand-primary tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={newEnvUrl}
                onChange={(e) => setNewEnvUrl(e.target.value)}
                placeholder="https://eitaa.com/..."
                className="min-h-[48px] flex-1 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-end text-xs text-brand-text"
              />
              <button
                type="button"
                onClick={handleAddEnvironmentInEdit}
                className="inline-flex min-h-[48px] items-center justify-center gap-1 rounded-[12px] border border-brand-primary bg-brand-surface px-3 text-xs font-bold text-brand-primary whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>افزودن</span>
              </button>
            </div>
          </div>

          {/* Categories & Audiences */}
          <div className="space-y-3">
            <div>
              <div className="text-xs font-bold text-brand-primary mb-1.5">دسته‌های فعالیت</div>
              <div className="flex flex-wrap gap-1.5">
                {ACTIVITY_CATEGORIES.map((cat) => {
                  const selected = editCategories.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleEditCategory(cat.id)}
                      className={`min-h-[40px] rounded-[8px] border px-2.5 text-xs font-medium ${
                        selected
                          ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                          : 'border-ui-border-strong bg-brand-surface text-brand-text'
                      }`}
                    >
                      {selected && <Check className="inline h-3.5 w-3.5 me-1" />}
                      {cat.title}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-brand-primary mb-1.5">مخاطبان اصلی</div>
              <div className="flex flex-wrap gap-1.5">
                {AUDIENCE_OPTIONS.map((opt) => {
                  const active = editAudiences.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleEditAudience(opt.id)}
                      className={`min-h-[40px] rounded-[8px] border px-2.5 text-xs font-medium ${
                        active
                          ? 'border-brand-primary bg-brand-primary text-brand-surface font-bold'
                          : 'border-ui-border-strong bg-brand-surface text-brand-text'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {editError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs font-medium text-status-red"
            >
              <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
              <span>{editError}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPhase(preview ? 'preview' : 'input')}
              className="min-h-[48px] rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>ذخیره و انتشار</span>
            </button>
          </div>
        </form>
      )}

      {metricsModalTarget && (
        <ChannelMetricsDetectorModal
          environmentTitle={metricsModalTarget.title}
          platformLabel={metricsModalTarget.platformLabel}
          environmentUrl={metricsModalTarget.url}
          initialDescription={noteDescription}
          initialMetrics={metricsModalTarget.initialMetrics}
          onApplyMetrics={handleApplyModalMetrics}
          onClose={() => setMetricsModalTarget(null)}
        />
      )}
    </section>
  );
};
