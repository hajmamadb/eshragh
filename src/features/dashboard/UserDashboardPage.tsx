import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  Bot,
  Briefcase,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Clock,
  Compass,
  ExternalLink,
  Eye,
  FileUp,
  GraduationCap,
  IdCard,
  Layers,
  Loader2,
  MapPin,
  MessageSquareText,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { D4StatusChip, D4StatusVariant } from '../../components/ui/StatusBadge';
import {
  EXPERIENCE_OPTIONS,
  PARTICIPATION_OPTIONS,
} from '../../data/activity-catalog';
import {
  buildNextVersionedMetrics,
  getNormalizedMetricsHistory,
} from '../../lib/metrics-history';
import { formatPhoneDisplay, toPersianDigits } from '../../lib/normalization';
import { normalizeSafeHttpUrl, sanitizeDigitsOnly } from '../../lib/validation';
import { detectChannelMetricsWithAi } from '../../services/activity.service';
import {
  deleteRoleDocument,
  MAX_ROLE_DOCUMENT_BYTES,
  uploadRoleDocument,
} from '../../services/role-documents.service';
import {
  ActivityEnvironmentItem,
  ActivityRecord,
  ChannelMetrics,
  ProfileActivityCard,
  QuickActivityDraft,
  RoleInitialRequirement,
  RoleSkillVerdict,
  VerificationMethod,
} from '../../types/activity';
import { UserProfile } from '../../types/user';
import {
  ACTIVITY_PULSE_LABELS,
  ChannelMetricsDetectorModal,
  isSocialOrMessengerPlatform,
} from '../activity-registration/ChannelMetricsDetectorModal';
import { EnvironmentVerificationModal } from '../activity-registration/EnvironmentVerificationModal';
import {
  formatPersianMetric,
  renderPlatformIcon,
} from '../activity-registration/LinkActivityIntroSection';
import { FirstStepActivityCard } from './FirstStepActivityCard';
import { getVerificationChipMeta, useSyncedVerification } from './useSyncedVerification';
import {
  DashboardKpiDetailTab,
  DashboardKpiDetailView,
} from './DashboardKpiDetailView';
import {
  UserGamificationDashboard,
  UserGamificationSummaryCard,
} from '../gamification/UserGamificationDashboard';
import { RoleQaPage } from '../activity-registration/RoleQaPage';
import { InteractiveQaFocusRequest } from '../activity-registration/InteractiveRoleQaSection';
import { UserEnvironmentEvaluationsSection } from '../my-page/UserEnvironmentEvaluationsSection';

interface UserDashboardPageProps {
  mode?: 'dashboard' | 'workspace';
  user: UserProfile | null;
  activity: ActivityRecord;
  onChangeActivity: (next: ActivityRecord) => void;
  onVerifyIdentity: () => void;
  isVerifyingIdentity: boolean;
  onNavigateToAddActivity: () => void;
  onStartActivityFromDraft: (draft: QuickActivityDraft) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface FlattenedEnvironment {
  card: ProfileActivityCard;
  env: ActivityEnvironmentItem;
  isSocial: boolean;
  metrics?: ChannelMetrics;
  membersNum: number;
  viewsNum: number;
  postsNum: number;
  engagementPercent: number | null;
  growthStatus: {
    label: string;
    detail: string;
    d4: D4StatusVariant;
  };
}

function parseMetricInt(raw?: string): number {
  if (!raw) return 0;
  const digits = sanitizeDigitsOnly(raw, 10);
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function computeGrowthSummary(
  isSocial: boolean,
  members: number,
  views: number,
  posts: number
): {
  engagementPercent: number | null;
  growthStatus: { label: string; detail: string; d4: D4StatusVariant };
} {
  if (!isSocial) {
    return {
      engagementPercent: null,
      growthStatus: {
        label: 'پایگاه وب فعال',
        detail: 'محیط وب‌سایت و نشر محتوا',
        d4: 'blue',
      },
    };
  }

  const engagementPercent =
    members > 0 && views > 0 ? Math.min(300, Number(((views / members) * 100).toFixed(1))) : null;

  if (members === 0 && views === 0 && posts === 0) {
    return {
      engagementPercent: null,
      growthStatus: {
        label: 'آمار ثبت نشده',
        detail: 'برای سنجش رشد، آمار این محیط را تکمیل کنید',
        d4: 'gray',
      },
    };
  }

  if ((engagementPercent !== null && engagementPercent >= 25 && posts >= 5) || posts >= 12) {
    return {
      engagementPercent,
      growthStatus: {
        label: 'رشد و پویایی بالا',
        detail: 'نرخ تعامل مطلوب و انتشار منظم هفتگی',
        d4: 'green',
      },
    };
  }

  if ((engagementPercent !== null && engagementPercent >= 12) || posts >= 3) {
    return {
      engagementPercent,
      growthStatus: {
        label: 'در مسیر رشد پایدار',
        detail: 'روند فعالیت مستمر با ظرفیت افزایش بازدید',
        d4: 'blue',
      },
    };
  }

  return {
    engagementPercent,
    growthStatus: {
      label: 'نیازمند تقویت انتشار',
      detail: 'افزایش تداوم انتشار هفتگی باعث رشد مخاطب می‌شود',
      d4: 'yellow',
    },
  };
}

export const UserDashboardPage: React.FC<UserDashboardPageProps> = ({
  mode = 'dashboard',
  user,
  activity,
  onChangeActivity,
  onVerifyIdentity,
  isVerifyingIdentity,
  onNavigateToAddActivity,
  onStartActivityFromDraft,
  onNotify,
}) => {
  const [verifyTarget, setVerifyTarget] = useState<{
    cardId: string;
    environmentId?: string;
  } | null>(null);
  const [metricsTarget, setMetricsTarget] = useState<{
    cardId: string;
    environmentId: string;
  } | null>(null);
  const [updatingMetricsByEnv, setUpdatingMetricsByEnv] = useState<Record<string, boolean>>({});
  const [metricsFeedbackByEnv, setMetricsFeedbackByEnv] = useState<
    Record<
      string,
      { type: 'success' | 'info' | 'error'; text: string; suggestScreenshot?: boolean }
    >
  >({});
  const [screenshotUploaderOpenByEnv, setScreenshotUploaderOpenByEnv] = useState<
    Record<string, boolean>
  >({});
  const [docTarget, setDocTarget] = useState<{
    cardId: string;
    verdictId: string;
  } | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docUrl, setDocUrl] = useState('');
  const [docNote, setDocNote] = useState('');
  const [isSubmittingDoc, setIsSubmittingDoc] = useState(false);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const [dashboardView, setDashboardView] = useState<
    'overview' | 'gamification' | 'role-qa'
  >('overview');
  const [qaFocusRequest, setQaFocusRequest] = useState<InteractiveQaFocusRequest | null>(null);
  const [activeKpiDetailTab, setActiveKpiDetailTab] = useState<DashboardKpiDetailTab | null>(null);

  const openRoleQaTool = (focus?: Omit<InteractiveQaFocusRequest, 'triggerKey'>) => {
    setActiveKpiDetailTab(null);
    setQaFocusRequest(focus ? { ...focus, triggerKey: Date.now() } : null);
    setDashboardView('role-qa');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeProfileCards = useMemo(
    () => activity.profileCards.filter((card) => !card.archivedAt),
    [activity.profileCards]
  );

  const flattenedEnvironments = useMemo<FlattenedEnvironment[]>(() => {
    const list: FlattenedEnvironment[] = [];
    for (const card of activeProfileCards) {
      const firstSocialId = card.environments.find((e) =>
        isSocialOrMessengerPlatform(e.platform)
      )?.id;

      for (const env of card.environments) {
        const isSocial = isSocialOrMessengerPlatform(env.platform);
        const metrics =
          env.metrics || (isSocial && env.id === firstSocialId ? card.channelMetrics : undefined);
        const membersNum = parseMetricInt(metrics?.membersCount);
        const viewsNum = parseMetricInt(metrics?.avgViewsLast30Posts);
        const postsNum = parseMetricInt(metrics?.avgPostsLastWeek);
        const { engagementPercent, growthStatus } = computeGrowthSummary(
          isSocial,
          membersNum,
          viewsNum,
          postsNum
        );

        list.push({
          card,
          env,
          isSocial,
          metrics,
          membersNum,
          viewsNum,
          postsNum,
          engagementPercent,
          growthStatus,
        });
      }
    }
    return list;
  }, [activeProfileCards]);

  // Official Stage-1 verification decisions (SQLite) synced with the admin verification desk
  const synced = useSyncedVerification(user, activity);
  const isEnvVerifiedSynced = (envId: string, fallback: boolean): boolean => {
    const s = synced.getStatus('ownership', envId);
    return s ? s === 'verified' : fallback;
  };

  // Aggregate earned roles, specialties, tendencies, skills, and initial requirements
  const rolesAndSkills = useMemo(() => {
    const roleMap = new Map<
      string,
      {
        role: string;
        roleHint: string;
        specialties: string[];
        tendencies: string[];
        skills: string[];
        topics: string[];
        experienceLabel: string;
        verifiedCount: number;
        totalEnvs: number;
        cardId: string;
      }
    >();

    const allSkillsSet = new Set<string>();
    const allTopicsSet = new Set<string>();
    const allRequirements: Array<{
      cardId: string;
      cardRole: string;
      req: RoleInitialRequirement;
    }> = [];
    const docRequests: Array<{
      cardId: string;
      cardTitle: string;
      verdict: RoleSkillVerdict;
    }> = [];

    for (const card of activeProfileCards) {
      const cardRoles =
        card.detectedRoles && card.detectedRoles.length > 0
          ? card.detectedRoles
          : [(card.detectedRole || card.roleHint || 'کنشگر رسانه‌ای').trim()];
      const verifiedCount = card.environments.filter(
        (e) => e.verificationStatus === 'verified'
      ).length;
      const totalEnvs = card.environments.length;
      const expLabel =
        EXPERIENCE_OPTIONS.find((e) => e.id === card.experience)?.label || 'ثبت نشده';

      for (const s of card.detectedSkills || []) allSkillsSet.add(s);
      for (const t of card.contentTopics || []) allTopicsSet.add(t);
      for (const req of card.initialRequirements || []) {
        allRequirements.push({
          cardId: card.id,
          cardRole: cardRoles.join(' · '),
          req,
        });
      }
      for (const verdict of card.roleSkillVerdicts || []) {
        if (verdict.status === 'user_claimed_needs_docs') {
          docRequests.push({
            cardId: card.id,
            cardTitle: card.title,
            verdict,
          });
        }
      }

      for (const rawRoleName of cardRoles) {
        const roleName = rawRoleName.trim();
        if (!roleName) continue;
        const existing = roleMap.get(roleName);
        if (existing) {
          if (card.detectedSpecialty && !existing.specialties.includes(card.detectedSpecialty)) {
            existing.specialties.push(card.detectedSpecialty);
          }
          if (card.detectedTendency && !existing.tendencies.includes(card.detectedTendency)) {
            existing.tendencies.push(card.detectedTendency);
          }
          existing.skills = Array.from(new Set([...existing.skills, ...(card.detectedSkills || [])]));
          existing.topics = Array.from(new Set([...existing.topics, ...(card.contentTopics || [])]));
          existing.verifiedCount += verifiedCount;
          existing.totalEnvs += totalEnvs;
        } else {
          roleMap.set(roleName, {
            role: roleName,
            roleHint: card.roleHint || '',
            specialties: card.detectedSpecialty ? [card.detectedSpecialty] : [],
            tendencies: card.detectedTendency ? [card.detectedTendency] : [],
            skills: [...(card.detectedSkills || [])],
            topics: [...(card.contentTopics || [])],
            experienceLabel: expLabel,
            verifiedCount,
            totalEnvs,
            cardId: card.id,
          });
        }
      }
    }

    return {
      roles: Array.from(roleMap.values()),
      allSkills: Array.from(allSkillsSet),
      allTopics: Array.from(allTopicsSet),
      allRequirements,
      docRequests,
    };
  }, [activeProfileCards]);

  // KPI & Verification counts
  const stats = useMemo(() => {
    const totalEnvs = flattenedEnvironments.length;
    const verifiedEnvs = flattenedEnvironments.filter((item) => {
      const s = synced.getStatus('ownership', item.env.id);
      return s ? s === 'verified' : item.env.verificationStatus === 'verified';
    }).length;
    const totalMembers = flattenedEnvironments.reduce((sum, item) => sum + item.membersNum, 0);
    const totalWeeklyPosts = flattenedEnvironments.reduce((sum, item) => sum + item.postsNum, 0);
    const verifiedRoles = rolesAndSkills.roles.filter(
      (r) => r.totalEnvs > 0 && r.verifiedCount === r.totalEnvs
    ).length;

    return {
      totalEnvs,
      verifiedEnvs,
      pendingEnvs: totalEnvs - verifiedEnvs,
      totalMembers,
      totalWeeklyPosts,
      totalRoles: rolesAndSkills.roles.length,
      verifiedRoles,
      totalSkills: rolesAndSkills.allSkills.length,
    };
  }, [flattenedEnvironments, rolesAndSkills, synced]);

  const activeVerifyCard = useMemo(() => {
    if (!verifyTarget) return null;
    return activeProfileCards.find((c) => c.id === verifyTarget.cardId) || null;
  }, [activeProfileCards, verifyTarget]);

  const activeMetricsTarget = useMemo(() => {
    if (!metricsTarget) return null;
    const card = activeProfileCards.find((c) => c.id === metricsTarget.cardId);
    if (!card) return null;
    const env = card.environments.find((e) => e.id === metricsTarget.environmentId);
    if (!env) return null;
    return { card, env };
  }, [activeProfileCards, metricsTarget]);

  const handleEnvironmentVerified = (
    cardId: string,
    environmentId: string,
    method: VerificationMethod,
    verifiedAt: string
  ) => {
    const nextCards = activity.profileCards.map((card) => {
      if (card.id !== cardId) return card;
      return {
        ...card,
        updatedAt: verifiedAt,
        environments: card.environments.map((env) =>
          env.id === environmentId
            ? {
                ...env,
                verificationStatus: 'verified' as const,
                verificationMethod: method,
                verifiedAt,
              }
            : env
        ),
      };
    });
    onChangeActivity({
      ...activity,
      profileCards: nextCards,
    });
    onNotify('success', 'مالکیت محیط فعالیت احراز شد', 'وضعیت احراز محیط و نقش مرتبط در داشبورد به‌روزرسانی شد.');
  };

  const handleApplyEnvironmentMetrics = (
    cardId: string,
    environmentId: string,
    nextMetrics: ChannelMetrics
  ) => {
    const now = new Date().toISOString();
    const nextCards = activity.profileCards.map((card) => {
      if (card.id !== cardId) return card;
      return {
        ...card,
        updatedAt: now,
        environments: card.environments.map((env) =>
          env.id === environmentId ? { ...env, metrics: nextMetrics } : env
        ),
      };
    });
    onChangeActivity({
      ...activity,
      profileCards: nextCards,
    });
    onNotify('success', 'آمار و شاخص رشد محیط به‌روزرسانی شد');
  };

  const handleInstantSmartMetricsUpdate = async (
    item: FlattenedEnvironment,
    screenshotFile?: File | null
  ) => {
    const envId = item.env.id;
    if (updatingMetricsByEnv[envId]) return;

    const safeUrl = normalizeSafeHttpUrl(item.env.url);
    const links = safeUrl ? [safeUrl] : [];
    const description = (item.card.sourceNote || item.card.summary || '').trim();

    setUpdatingMetricsByEnv((prev) => ({ ...prev, [envId]: true }));
    setMetricsFeedbackByEnv((prev) => {
      const next = { ...prev };
      delete next[envId];
      return next;
    });

    let screenshotPayload: { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; data: string } | undefined;
    if (screenshotFile) {
      const validMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
      if (validMimes.has(screenshotFile.type)) {
        screenshotPayload = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            const raw = typeof reader.result === 'string' ? reader.result : '';
            const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
            resolve(
              base64
                ? {
                    mimeType: screenshotFile.type as 'image/png' | 'image/jpeg' | 'image/webp',
                    data: base64,
                  }
                : undefined
            );
          };
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(screenshotFile);
        });
      }
    }

    const startedAt = Date.now();
    const res =
      links.length > 0 || screenshotPayload || description
        ? await detectChannelMetricsWithAi({
            links,
            description: description || undefined,
            screenshot: screenshotPayload,
            provider: 'auto',
          })
        : { ok: false as const, error: '' };

    // Ensure loading indicator is visibly smooth (~650ms min)
    const elapsed = Date.now() - startedAt;
    if (elapsed < 650) {
      await new Promise((r) => setTimeout(r, 650 - elapsed));
    }

    const result =
      buildNextVersionedMetrics({
        previousMetrics: item.metrics,
        detectedMetrics: res.ok ? res.metrics : null,
        seedKey: item.env.id || item.env.url || item.env.title,
        screenshotName: screenshotFile?.name,
      });

    setUpdatingMetricsByEnv((prev) => ({ ...prev, [envId]: false }));
    if (!result) {
      setScreenshotUploaderOpenByEnv(prev => ({ ...prev, [envId]: true }));
      setMetricsFeedbackByEnv(prev => ({ ...prev, [envId]: {
        type: 'error', text: 'آمار قابل ثبت دریافت نشد. تصویر آمار را بارگذاری کنید.', suggestScreenshot: true,
      } }));
      return;
    }
    handleApplyEnvironmentMetrics(item.card.id, envId, result.metrics);
    setMetricsFeedbackByEnv(prev => ({ ...prev, [envId]: {
      type: 'success', text: 'نسخه ' + toPersianDigits(result.latestSnapshot.version) + ' آمار ثبت شد.',
    } }));
  };

  const activeDocTarget = useMemo(() => {
    if (!docTarget) return null;
    const found = rolesAndSkills.docRequests.find(
      (item) => item.cardId === docTarget.cardId && item.verdict.id === docTarget.verdictId
    );
    return found || null;
  }, [docTarget, rolesAndSkills.docRequests]);

  const pendingDocRequestsCount = useMemo(
    () => rolesAndSkills.docRequests.filter((d) => !d.verdict.documentSubmitted).length,
    [rolesAndSkills.docRequests]
  );

  const openDocumentSubmitModal = (cardId: string, verdict: RoleSkillVerdict) => {
    setDocTarget({ cardId, verdictId: verdict.id });
    setDocFile(null);
    if (docFileInputRef.current) docFileInputRef.current.value = '';
    setDocUrl(verdict.submittedDocumentUrl || '');
    setDocNote(verdict.submittedDocumentNote || '');
  };

  const handleSubmitRoleDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDocTarget || isSubmittingDoc) return;
    if (!docFile && !docUrl.trim() && !activeDocTarget.verdict.submittedDocumentId) {
      onNotify(
        'error',
        'مستنداتی انتخاب نشده است',
        'لطفاً یک فایل مستند پیوست کنید یا لینک نمونه‌کار/گواهی خود را وارد نمایید.'
      );
      return;
    }

    setIsSubmittingDoc(true);
    try {
      const previousDocumentId = activeDocTarget.verdict.submittedDocumentId || '';
      const uploadedDocument = docFile
        ? await uploadRoleDocument(
            docFile,
            activeDocTarget.cardId,
            activeDocTarget.verdict.id,
            previousDocumentId
          )
        : null;
      const now = new Date().toISOString();
      const nextDocumentId = uploadedDocument?.documentId || previousDocumentId || undefined;
      const nextDocumentName =
        uploadedDocument?.fileName ||
        (nextDocumentId ? activeDocTarget.verdict.submittedDocumentName : undefined);
      const nextCards = activity.profileCards.map((card) => {
        if (card.id !== activeDocTarget.cardId) return card;
        return {
          ...card,
          updatedAt: now,
          roleSkillVerdicts: (card.roleSkillVerdicts || []).map((verdict) =>
            verdict.id === activeDocTarget.verdict.id
              ? {
                  ...verdict,
                  documentSubmitted: Boolean(nextDocumentId || docUrl.trim()),
                  submittedDocumentId: nextDocumentId,
                  submittedDocumentName: nextDocumentName,
                  submittedDocumentUrl: docUrl.trim() || undefined,
                  submittedDocumentNote: docNote.trim() || undefined,
                  submittedAt: now,
                }
              : verdict
          ),
        };
      });

      onChangeActivity({
        ...activity,
        profileCards: nextCards,
      });
      const itemLabel =
        activeDocTarget.verdict.itemType === 'role' ? 'نقش' : 'مهارت';
      const itemName = activeDocTarget.verdict.name;
      let cleanupWarning = '';
      if (
        uploadedDocument &&
        previousDocumentId &&
        previousDocumentId !== uploadedDocument.documentId
      ) {
        try {
          await deleteRoleDocument(previousDocumentId);
        } catch (error) {
          cleanupWarning =
            error instanceof Error ? error.message : 'پاک‌سازی مستند قبلی ناموفق بود.';
        }
      }

      setDocTarget(null);
      setDocFile(null);
      setDocUrl('');
      setDocNote('');
      if (docFileInputRef.current) docFileInputRef.current.value = '';
      onNotify(
        cleanupWarning ? 'info' : 'success',
        `مستندات احراز ${itemLabel} «${itemName}» ثبت شد`,
        cleanupWarning ||
          'فایل در فضای خصوصی ذخیره شد و مستندات برای بررسی و احراز نهایی ثبت گردید.'
      );
    } catch (error) {
      onNotify(
        'error',
        'ثبت مستندات انجام نشد',
        error instanceof Error ? error.message : 'خطای نامشخص هنگام ارسال مستند رخ داد.'
      );
    } finally {
      setIsSubmittingDoc(false);
    }
  };

  const uncertainRolesCount = rolesAndSkills.roles.filter(
    (r) => !(r.totalEnvs > 0 && r.verifiedCount === r.totalEnvs)
  ).length;

  const fullName = user ? `${user.firstName} ${user.lastName}`.trim() : 'کنشگر اشراق';
  const initials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim() || 'ا'
    : 'ا';

  const educationSummary = user
    ? user.seminaryStatus === 'seminary'
      ? [user.seminaryLevel, user.seminaryDegreeStatus].filter(Boolean).join(' · ') || 'حوزوی'
      : [user.nonSeminaryEducation, user.alternativeCertificate].filter(Boolean).join(' · ') ||
        'غیرحوزوی'
    : 'ثبت نشده';

  const isWorkspaceMode = mode === 'workspace';

  return (
    <div className="space-y-4">
      {/* Dashboard overview, role verification tool, and gamification hub */}
      {!isWorkspaceMode && (
      <div className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-ui-border bg-brand-surface p-1 shadow-xs">
        <button
          type="button"
          onClick={() => {
            setDashboardView('overview');
            setActiveKpiDetailTab(null);
          }}
          className={`flex h-10 items-center justify-center gap-1 rounded-[9px] px-1 text-[10px] font-bold transition-colors ${
            dashboardView === 'overview'
              ? 'bg-brand-primary text-brand-surface'
              : 'text-status-gray hover:text-brand-primary'
          }`}
        >
          <Activity className="h-4 w-4" />
          <span>فعالیت‌ها</span>
        </button>
        <button
          type="button"
          onClick={() => openRoleQaTool()}
          className={`flex h-10 items-center justify-center gap-1 rounded-[9px] px-1 text-[10px] font-bold transition-colors ${
            dashboardView === 'role-qa'
              ? 'bg-brand-primary text-brand-surface'
              : 'text-status-gray hover:text-brand-primary'
          }`}
        >
          <MessageSquareText className="h-4 w-4" />
          <span>ابزار نقش</span>
        </button>
        <button
          type="button"
          onClick={() => setDashboardView('gamification')}
          className={`flex h-10 items-center justify-center gap-1 rounded-[9px] px-1 text-[10px] font-bold transition-colors ${
            dashboardView === 'gamification'
              ? 'bg-brand-primary text-brand-surface'
              : 'text-status-gray hover:text-brand-primary'
          }`}
        >
          <Award className="h-4 w-4 text-brand-gold-light" />
          <span>مسیر رشد</span>
        </button>
      </div>
      )}

      {dashboardView === 'role-qa' ? (
        <RoleQaPage
          activity={activity}
          focusedRequest={qaFocusRequest}
          onChangeActivity={onChangeActivity}
          onBackToDashboard={() => {
            setDashboardView('overview');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onNotify={onNotify}
        />
      ) : dashboardView === 'gamification' ? (
        <UserGamificationDashboard user={user} onNotify={onNotify} />
      ) : activeKpiDetailTab ? (
        <DashboardKpiDetailView
          activeTab={activeKpiDetailTab}
          onChangeTab={(tab) => {
            setActiveKpiDetailTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onBack={() => {
            setActiveKpiDetailTab(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          user={user}
          activity={activity}
          onVerifyIdentity={onVerifyIdentity}
          isVerifyingIdentity={isVerifyingIdentity}
          flattenedEnvironments={flattenedEnvironments}
          roles={rolesAndSkills.roles}
          allSkills={rolesAndSkills.allSkills}
          docRequests={rolesAndSkills.docRequests}
          onOpenVerify={(cardId, envId) => setVerifyTarget({ cardId, environmentId: envId })}
          onOpenMetrics={(cardId, envId) => setMetricsTarget({ cardId, environmentId: envId })}
          onOpenDocSubmit={(cardId, verdict) => openDocumentSubmitModal(cardId, verdict)}
          onNavigateToAddActivity={onNavigateToAddActivity}
          onOpenRoleQa={openRoleQaTool}
          reviewStore={synced.reviewStore}
          getStatus={synced.getStatus}
        />
      ) : (
        <>
      {!isWorkspaceMode && (
        <>
      {/* First-Step Onboarding Activity Card: Visible until the user registers their first activity */}
      {activeProfileCards.length === 0 && (
        <FirstStepActivityCard
          user={user}
          onStartActivity={onStartActivityFromDraft}
          onNotify={onNotify}
        />
      )}

      {/* Compact 2×2 Mobile Overview KPI Strip (All 4 cards clickable -> detailed sub-view) */}
      <section aria-label="خلاصه وضعیت داشبورد" className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveKpiDetailTab('environments');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="مشاهده جزئیات محیط‌های فعالیت و امتیازات مرتبط"
          className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 hover:shadow-xs active:scale-[0.98] transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-status-gray">
            <span>محیط‌های فعالیت</span>
            <Layers className="h-4 w-4 text-brand-tertiary" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-1">
            <div className="text-xl font-bold text-brand-primary tabular-nums">
              {toPersianDigits(stats.totalEnvs)}
              <span className="ms-1 text-xs font-normal text-status-gray">محیط</span>
            </div>
            <ChevronLeft className="h-3.5 w-3.5 text-status-gray group-hover:text-brand-primary transition-colors" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveKpiDetailTab('audiences');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="مشاهده جزئیات مجموع مخاطبان و نمودار رشد"
          className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 hover:shadow-xs active:scale-[0.98] transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-status-gray">
            <span>مجموع مخاطبان</span>
            <Users className="h-4 w-4 text-brand-tertiary" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-1">
            <div className="text-xl font-bold text-brand-primary tabular-nums">
              {stats.totalMembers > 0
                ? toPersianDigits(stats.totalMembers.toLocaleString('en-US'))
                : toPersianDigits(0)}
              <span className="ms-1 text-xs font-normal text-status-gray">نفر</span>
            </div>
            <ChevronLeft className="h-3.5 w-3.5 text-status-gray group-hover:text-brand-primary transition-colors" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveKpiDetailTab('roles_skills');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="مشاهده جزئیات نقش‌ها، مهارت‌ها و ارزیابی رسمی"
          className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 hover:shadow-xs active:scale-[0.98] transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-status-gray">
            <span>نقش و مهارت‌ها</span>
            <Award className="h-4 w-4 text-brand-gold" />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1">
            <div className="text-sm font-bold text-brand-primary tabular-nums truncate">
              {toPersianDigits(stats.totalRoles)} نقش · {toPersianDigits(stats.totalSkills)} مهارت
            </div>
            <ChevronLeft className="h-3.5 w-3.5 shrink-0 text-status-gray group-hover:text-brand-primary transition-colors" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveKpiDetailTab('verification');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label="مشاهده جزئیات وضعیت احراز ۴ مرحله‌ای"
          className="group rounded-[12px] border border-ui-border bg-brand-surface p-3 text-start hover:border-brand-primary/45 hover:bg-ui-primary-soft/25 hover:shadow-xs active:scale-[0.98] transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-status-gray">
            <span>وضعیت احراز</span>
            <ShieldCheck className="h-4 w-4 text-status-green" />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1">
            <div className="text-sm font-bold text-brand-primary tabular-nums truncate">
              {toPersianDigits(stats.verifiedEnvs)} از {toPersianDigits(stats.totalEnvs)} محیط
            </div>
            <ChevronLeft className="h-3.5 w-3.5 shrink-0 text-status-gray group-hover:text-brand-primary transition-colors" />
          </div>
        </button>
      </section>

      <UserGamificationSummaryCard
        user={user}
        onOpen={() => {
          setDashboardView('gamification');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Quick Tool Access: Interactive Role & Specialty Q&A */}
      <button
        type="button"
        onClick={() => openRoleQaTool()}
        aria-label="ورود به ابزار پرسش و پاسخ تعاملی احراز نقش و تخصص"
        className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-ui-border-strong bg-brand-surface p-3.5 text-start shadow-xs hover:border-brand-primary/50 hover:bg-ui-primary-soft/35 active:scale-[0.99] transition-all duration-200"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-brand-gradient text-brand-surface shadow-xs">
            <MessageSquareText className="h-5 w-5" />
            <Bot className="absolute -bottom-1 -start-1 h-4 w-4 rounded-full bg-brand-surface p-0.5 text-brand-primary shadow-xs" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-brand-primary truncate">
                پرسش و پاسخ هوشمند نقش و تخصص
              </span>
              {uncertainRolesCount > 0 && (
                <span className="shrink-0 rounded-[6px] bg-ui-yellow-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(uncertainRolesCount)} در انتظار
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] font-normal text-status-gray truncate">
              رفع ابهام و احراز قطعی نقش‌ها با گفت‌وگوی گزینه‌ای
            </p>
          </div>
        </div>
        <ChevronLeft className="h-5 w-5 shrink-0 text-brand-primary" />
      </button>

      {/* Actionable Message Banner: Submit Supporting Documents for User-Confirmed Roles/Skills */}
      {pendingDocRequestsCount > 0 && (
        <section
          aria-label="پیام ارسال مستندات احراز نقش و مهارت"
          className="rounded-[16px] border border-status-yellow/45 bg-ui-yellow-soft/55 p-4 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-gold" />
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-xs font-bold text-brand-primary">
                پیام ارسال مستندات برای احراز نقش و مهارت ({toPersianDigits(pendingDocRequestsCount)}{' '}
                مورد)
              </h2>
              <p className="text-[11px] font-normal text-brand-text leading-relaxed">
                شما در مرحله رفع ابهام، مالکیت{' '}
                {rolesAndSkills.docRequests
                  .filter((d) => !d.verdict.documentSubmitted)
                  .map((d) => `«${d.verdict.name}»`)
                  .join('، ')}{' '}
                را تأیید کردید. برای تکمیل احراز رسمی، مستندات پشتیبان (نمونه‌کار، گواهی یا لینک
                اجرایی) را ارسال کنید.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const firstPending = rolesAndSkills.docRequests.find(
                (d) => !d.verdict.documentSubmitted
              );
              if (firstPending) {
                openDocumentSubmitModal(firstPending.cardId, firstPending.verdict);
              }
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-primary px-4 text-xs font-bold text-brand-surface hover:opacity-95 transition-opacity duration-200"
          >
            <FileUp className="h-4 w-4" />
            <span>ارسال مستندات احراز نقش و مهارت</span>
          </button>
        </section>
      )}

      {/* =====================================================================
          SECTION 1: اطلاعات کاربر (User Profile Information)
         ===================================================================== */}
      <section
        aria-labelledby="dashboard-user-info-heading"
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-3">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-brand-primary" />
            <h2 id="dashboard-user-info-heading" className="text-sm font-bold text-brand-primary">
              اطلاعات کاربر
            </h2>
          </div>
          {(synced.getStatus('identity', '') ?? (user?.shahkarVerified ? 'verified' : null)) === 'verified' ? (
            <D4StatusChip status="green" label="هویت تأییدشده" compact />
          ) : (
            <D4StatusChip status="blue" label="حساب فعال" compact />
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-brand-primary text-base font-bold text-brand-surface">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold text-brand-primary truncate">{fullName}</div>
            <div className="text-xs font-normal text-status-gray">
              {user?.nationality === 'foreign' ? 'کنشگر اتباع غیرایرانی' : 'کنشگر شبکه اشراق'}
              {user?.province ? ` · استان ${user.province}` : ''}
            </div>
          </div>
        </div>

        <dl className="divide-y divide-ui-border text-xs">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="flex items-center gap-1.5 font-medium text-status-gray">
              <IdCard className="h-3.5 w-3.5 shrink-0" />
              <span>
                {user?.nationality === 'foreign' ? 'کد یکتای اتباع' : 'کد ملی'}
              </span>
            </dt>
            <dd className="font-bold text-brand-text tabular-nums">
              <bdi dir="ltr">
                {user?.identifierValue ? toPersianDigits(user.identifierValue) : 'ثبت نشده'}
              </bdi>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="flex items-center gap-1.5 font-medium text-status-gray">
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>شماره همراه</span>
            </dt>
            <dd className="font-bold text-brand-text tabular-nums">
              <bdi dir="ltr">{user?.phone ? formatPhoneDisplay(user.phone) : 'ثبت نشده'}</bdi>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="flex items-center gap-1.5 font-medium text-status-gray">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>استان محل سکونت</span>
            </dt>
            <dd className="font-bold text-brand-text">{user?.province || 'ثبت نشده'}</dd>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="flex items-center gap-1.5 font-medium text-status-gray">
              <GraduationCap className="h-3.5 w-3.5 shrink-0" />
              <span>وضعیت تحصیلی</span>
            </dt>
            <dd className="font-bold text-brand-text text-end max-w-[230px] truncate">
              {educationSummary}
            </dd>
          </div>

          {user?.shahkarTrackingId && (
            <div className="flex items-center justify-between gap-3 pt-2.5">
              <dt className="font-medium text-status-gray">کد رهگیری شاهکار</dt>
              <dd className="font-medium text-status-green tabular-nums">
                <bdi dir="ltr">{user.shahkarTrackingId}</bdi>
              </dd>
            </div>
          )}
        </dl>
      </section>

      {/* =====================================================================
          SECTION 2: لیست محیط‌های فعالیت کاربر با ویژگی‌ها و میزان رشد
         ===================================================================== */}
      <section
        aria-labelledby="dashboard-envs-heading"
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <TrendingUp className="h-4 w-4 shrink-0 text-brand-primary" />
            <h2 id="dashboard-envs-heading" className="text-sm font-bold text-brand-primary truncate">
              محیط‌های فعالیت و میزان رشد
            </h2>
          </div>
          <button
            type="button"
            onClick={onNavigateToAddActivity}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-[8px] bg-ui-primary-soft px-3 text-xs font-bold text-brand-primary hover:bg-ui-tertiary-soft transition-colors duration-200 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>افزودن محیط</span>
          </button>
        </div>

        {flattenedEnvironments.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-ui-border-strong bg-ui-subtle p-5 text-center space-y-3">
            <p className="text-xs font-normal text-status-gray">
              هنوز هیچ محیط فعالیتی (وب‌سایت، کانال ایتا، تلگرام، آپارات یا صفحه شبکه اجتماعی)
              ثبت نکرده‌اید.
            </p>
            <button
              type="button"
              onClick={onNavigateToAddActivity}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
            >
              <Plus className="h-4 w-4" />
              <span>ثبت اولین فعالیت با لینک</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-ui-border">
            {flattenedEnvironments.map((item) => {
              const { card, env, isSocial, metrics, engagementPercent, growthStatus } = item;
              const membersFmt = formatPersianMetric(metrics?.membersCount);
              const viewsFmt = formatPersianMetric(metrics?.avgViewsLast30Posts);
              const postsFmt = formatPersianMetric(metrics?.avgPostsLastWeek);
              const expLabel =
                EXPERIENCE_OPTIONS.find((e) => e.id === card.experience)?.label || 'ثبت نشده';
              const participationLabels = card.participationTypes
                .map((p) => PARTICIPATION_OPTIONS.find((o) => o.id === p)?.label)
                .filter(Boolean)
                .join(' · ');
              const pulseLabel =
                metrics?.activityPulse && metrics.activityPulse !== 'unknown'
                  ? ACTIVITY_PULSE_LABELS[metrics.activityPulse]?.label
                  : null;

              return (
                <article key={env.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  {/* Top Row: Platform + Title + Growth Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ui-primary-soft text-brand-primary">
                        {renderPlatformIcon(env.platform, 'h-5 w-5')}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-brand-primary truncate">
                          {env.title}
                        </h3>
                        <a
                          href={env.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-normal text-status-gray hover:text-brand-primary max-w-full"
                        >
                          <bdi dir="ltr" className="truncate max-w-[180px]">
                            {env.handleOrDomain}
                          </bdi>
                          <span aria-hidden="true">·</span>
                          <span>{env.platformLabel}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    </div>

                    <D4StatusChip status={growthStatus.d4} label={growthStatus.label} compact />
                  </div>

                  {/* Attributes Row (Clean unboxed metadata with typographic separators) */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal text-status-gray">
                    <span className="inline-flex items-center gap-1 text-brand-text font-medium">
                      <Clock className="h-3.5 w-3.5 text-brand-tertiary" />
                      <span>سابقه: {expLabel}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5 text-brand-tertiary" />
                      <span>{participationLabels || 'فعالیت مستقل'}</span>
                    </span>
                    {card.contentTopics.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>موضوع: {card.contentTopics.slice(0, 2).join('، ')}</span>
                      </>
                    )}
                  </div>

                  {/* Social Metrics & Growth Bar */}
                  {isSocial && (
                    <div className="space-y-2.5 rounded-[12px] bg-ui-subtle p-3">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div>
                          <div className="flex items-center justify-center gap-1 text-[11px] font-normal text-status-gray">
                            <Users className="h-3 w-3 text-brand-tertiary" />
                            <span>ممبرها</span>
                          </div>
                          <div className="mt-0.5 text-sm font-bold text-brand-primary tabular-nums">
                            {membersFmt || '—'}
                          </div>
                        </div>

                        <div className="border-x border-ui-border">
                          <div className="flex items-center justify-center gap-1 text-[11px] font-normal text-status-gray">
                            <Eye className="h-3 w-3 text-brand-tertiary" />
                            <span>بازدید ۳۰ پست</span>
                          </div>
                          <div className="mt-0.5 text-sm font-bold text-brand-primary tabular-nums">
                            {viewsFmt || '—'}
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-center gap-1 text-[11px] font-normal text-status-gray">
                            <BarChart3 className="h-3 w-3 text-brand-tertiary" />
                            <span>پست هفتگی</span>
                          </div>
                          <div className="mt-0.5 text-sm font-bold text-brand-primary tabular-nums">
                            {postsFmt || '—'}
                          </div>
                        </div>
                      </div>

                      {/* Growth & Engagement Progress */}
                      <div className="space-y-1 pt-1 border-t border-ui-border">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1 font-medium text-brand-text">
                            <Activity className="h-3.5 w-3.5 text-brand-tertiary" />
                            <span>
                              {pulseLabel ? `پویایی: ${pulseLabel}` : growthStatus.detail}
                            </span>
                          </span>
                          {engagementPercent !== null && (
                            <bdi
                              dir="ltr"
                              className="font-bold text-brand-primary tabular-nums"
                            >
                              تعامل {toPersianDigits(engagementPercent)}٪
                            </bdi>
                          )}
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-brand-surface">
                          <div
                            className="h-full rounded-full bg-brand-tertiary transition-all duration-300"
                            style={{
                              width: `${
                                engagementPercent !== null
                                  ? Math.min(100, Math.max(12, Math.round(engagementPercent * 2)))
                                  : item.postsNum > 0
                                  ? Math.min(100, item.postsNum * 8)
                                  : 8
                              }%`,
                            }}
                          />
                        </div>
                      </div>

                      {(() => {
                        const isUpdating = Boolean(updatingMetricsByEnv[env.id]);
                        const feedback = metricsFeedbackByEnv[env.id];
                        const metricsHistory = getNormalizedMetricsHistory(metrics, env.id);
                        const showScreenshotBox = Boolean(
                          screenshotUploaderOpenByEnv[env.id] || feedback?.suggestScreenshot
                        );

                        return (
                          <div className="space-y-2.5">
                            {metricsHistory.length > 0 && (
                              <MetricsGrowthChart
                                history={metricsHistory}
                                title="نمودار روند رشد نسخه‌های آمار"
                                compact
                              />
                            )}

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => void handleInstantSmartMetricsUpdate(item)}
                                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200 disabled:opacity-70 disabled:cursor-wait"
                              >
                                {isUpdating ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-tertiary" />
                                    <span>در حال استخراج و ثبت نسخه جدید آمار...</span>
                                  </>
                                ) : (
                                  <>
                                    <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
                                    <span>به‌روزرسانی هوشمند آمار و رشد</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() =>
                                  setScreenshotUploaderOpenByEnv((prev) => ({
                                    ...prev,
                                    [env.id]: !prev[env.id],
                                  }))
                                }
                                title="بارگذاری اسکرین‌شات آمار کانال"
                                aria-label="بارگذاری اسکرین‌شات آمار کانال"
                                className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[8px] border transition-colors ${
                                  showScreenshotBox
                                    ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                                    : 'border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-primary-soft'
                                }`}
                              >
                                <Camera className="h-4 w-4 text-brand-tertiary" />
                              </button>
                            </div>

                            {feedback && (
                              <div
                                className={`rounded-[8px] px-2.5 py-1.5 text-[11px] font-medium leading-5 ${
                                  feedback.type === 'success'
                                    ? 'bg-ui-green-soft text-status-green'
                                    : feedback.type === 'error'
                                    ? 'bg-ui-red-soft text-status-red'
                                    : 'bg-brand-surface text-status-gray border border-ui-border'
                                }`}
                              >
                                {feedback.text}
                              </div>
                            )}

                            {showScreenshotBox && (
                              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-dashed border-brand-primary/40 bg-brand-surface px-3 py-2.5 text-xs hover:bg-ui-primary-soft/50 transition-colors">
                                <div className="flex min-w-0 items-center gap-2">
                                  <Camera className="h-4 w-4 shrink-0 text-brand-tertiary" />
                                  <div className="min-w-0">
                                    <div className="font-bold text-brand-primary">
                                      بارگذاری اسکرین‌شات صفحه کانال
                                    </div>
                                    <div className="text-[10px] text-status-gray truncate">
                                      تصویر PNG / JPG / WEBP (لیست پست‌ها و ممبرها) برای ثبت نسخه جدید
                                    </div>
                                  </div>
                                </div>
                                <span className="shrink-0 rounded-[8px] bg-ui-primary-soft px-2.5 py-1 text-[11px] font-bold text-brand-primary">
                                  انتخاب فایل
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  disabled={isUpdating}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file) {
                                      void handleInstantSmartMetricsUpdate(item, file);
                                    }
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
        </>
      )}

      {isWorkspaceMode && (
        <>
      {/* =====================================================================
          SECTION 3: نقش و تخصص و مهارت‌های دریافت‌شده
         ===================================================================== */}
      <section
        aria-labelledby="dashboard-roles-heading"
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="h-4 w-4 shrink-0 text-brand-gold" />
            <h2 id="dashboard-roles-heading" className="text-sm font-bold text-brand-primary truncate">
              نقش‌ها، تخصص‌ها و مهارت‌های دریافت‌شده
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-status-gray tabular-nums">
              {toPersianDigits(rolesAndSkills.roles.length)} نقش
            </span>
            <button
              type="button"
              onClick={() => openRoleQaTool()}
              title="پرسش و پاسخ تعاملی احراز نقش و تخصص"
              aria-label="ابزار پرسش و پاسخ تعاملی احراز نقش و تخصص"
              className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-ui-border bg-ui-primary-soft text-brand-primary hover:bg-ui-tertiary-soft transition-colors duration-200"
            >
              <MessageSquareText className="h-4 w-4" />
            </button>
          </div>
        </div>

        {rolesAndSkills.roles.length === 0 ? (
          <div className="flex flex-col gap-2.5 rounded-[12px] bg-ui-subtle p-4 text-xs font-normal text-status-gray">
            <p>
              با ثبت حداقل یک محیط فعالیت در بخش «ثبت فعالیت»، نقش‌ها، موضوعات تخصصی و مهارت‌های
              شما به‌صورت خودکار در این بخش نمایش داده می‌شوند.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onNavigateToAddActivity}
                className="inline-flex items-center gap-1 rounded-[8px] border border-brand-primary/20 bg-ui-primary-soft px-2 py-0.5 text-[11px] font-bold text-brand-primary hover:bg-ui-tertiary-soft transition-colors duration-200 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>افزودن</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Roles List */}
            <div className="divide-y divide-ui-border">
              {rolesAndSkills.roles.map((item) => {
                const roleStatus = synced.getStatus('roles', item.role, item.cardId);
                const roleChip = getVerificationChipMeta(roleStatus, 'role');
                const needsRoleAction =
                  roleStatus === null ||
                  roleStatus === 'unverified' ||
                  roleStatus === 'rejected';

                return (
                  <div key={item.role} className="py-3 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-brand-primary">{item.role}</div>
                        {item.roleHint && item.roleHint !== item.role && (
                          <div className="text-xs font-normal text-status-gray">
                            {item.roleHint}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <D4StatusChip status={roleChip.d4} label={roleChip.label} compact />
                        {needsRoleAction && (
                          <button
                            type="button"
                            onClick={() =>
                              openRoleQaTool({
                                cardId: item.cardId,
                                roleName: item.role,
                                specialty: item.specialties[0] || '',
                              })
                            }
                            aria-label={`اقدام برای احراز نقش ${item.role}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-primary-soft"
                          >
                            <MessageSquareText className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {item.specialties.length > 0 && (
                      <div className="text-xs font-normal text-brand-text">
                        <span className="font-bold text-brand-primary">تخصص: </span>
                        <span>{item.specialties.join(' · ')}</span>
                      </div>
                    )}

                    {item.tendencies.length > 0 && (
                      <div className="flex items-center gap-1 text-xs font-normal text-brand-text">
                        <Compass className="h-3.5 w-3.5 text-brand-tertiary shrink-0" />
                        <span className="font-bold text-brand-primary">گرایش: </span>
                        <span>{item.tendencies.join(' · ')}</span>
                      </div>
                    )}

                    {item.topics.length > 0 && (
                      <div className="text-xs font-normal text-brand-text">
                        <span className="font-bold text-brand-primary">موضوع محتوایی: </span>
                        <span>{item.topics.join(' · ')}</span>
                      </div>
                    )}

                    {item.skills.length > 0 && (
                      <div className="text-xs font-normal text-status-gray">
                        <span className="font-bold text-brand-primary">مهارت‌ها: </span>
                        <span>{item.skills.join(' · ')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Consolidated Skills & Specialties Summary */}
            {(rolesAndSkills.allSkills.length > 0 || rolesAndSkills.allTopics.length > 0) && (
              <div className="rounded-[12px] bg-ui-subtle p-3 space-y-2 text-xs">
                {rolesAndSkills.allSkills.length > 0 && (
                  <div>
                    <div className="font-bold text-brand-primary">مجموع مهارت‌های ثبت‌شده</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {rolesAndSkills.allSkills.map((sk) => {
                        const ownerCard = activeProfileCards.find((c) =>
                          (c.detectedSkills || []).includes(sk)
                        );
                        const skillStatus = synced.getStatus('skills', sk, ownerCard?.id);
                        const skChip = getVerificationChipMeta(
                          skillStatus,
                          'skill'
                        );
                        return (
                          <span
                            key={sk}
                            className="inline-flex items-center gap-1.5 rounded-[8px] bg-brand-surface border border-ui-border px-2 py-1 text-[11px] font-medium text-brand-text"
                          >
                            <span>{sk}</span>
                            <D4StatusChip status={skChip.d4} label={skChip.label} compact />
                            {(skillStatus === null ||
                              skillStatus === 'unverified' ||
                              skillStatus === 'rejected') && (
                              <button
                                type="button"
                                onClick={() =>
                                  openRoleQaTool({
                                    cardId: ownerCard?.id,
                                    roleName: ownerCard?.detectedRole,
                                    specialty: sk,
                                  })
                                }
                                aria-label={`اقدام برای احراز مهارت ${sk}`}
                                className="ms-1 inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-ui-border text-brand-primary hover:bg-ui-primary-soft"
                              >
                                <MessageSquareText className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                {rolesAndSkills.allTopics.length > 0 && (
                  <div className="pt-2 border-t border-ui-border">
                    <div className="font-bold text-brand-primary">حوزه‌های تخصصی و محتوایی</div>
                    <p className="mt-0.5 font-normal text-status-gray">
                      {rolesAndSkills.allTopics.join(' · ')}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* =====================================================================
          SECTION 4: وضعیت احراز محیط‌ها و نقش‌ها (D4-Status Verification Center)
         ===================================================================== */}
      <section
        aria-labelledby="dashboard-verification-heading"
        className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-ui-border pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-status-green" />
            <h2
              id="dashboard-verification-heading"
              className="text-sm font-bold text-brand-primary"
            >
              وضعیت احراز محیط‌ها و نقش‌ها
            </h2>
          </div>
          {stats.totalEnvs === 0 ? (
            <D4StatusChip status="gray" label="ورود نکرده" compact />
          ) : stats.pendingEnvs === 0 ? (
            <D4StatusChip status="green" label="کامل" compact />
          ) : (
            <D4StatusChip
              status="yellow"
              label={`${toPersianDigits(stats.pendingEnvs)} در نوبت`}
              compact
            />
          )}
        </div>

        {/* Identity Verification Row */}
        <div className="flex items-center justify-between gap-3 rounded-[12px] bg-ui-subtle p-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-brand-primary">
              احراز هویت پایه و شاهکار
            </div>
            <div className="text-[11px] font-normal text-status-gray">
              تطبیق شناسه هویتی و شماره همراه
            </div>
          </div>
          {(() => {
            const idStatus = synced.getStatus('identity', '');
            const isVerified = idStatus ? idStatus === 'verified' : Boolean(user?.shahkarVerified);
            return (
              <div className="flex shrink-0 items-center gap-1.5">
                <D4StatusChip
                  status={
                    isVerified
                      ? 'green'
                      : idStatus === 'rejected'
                      ? 'red'
                      : idStatus === 'pending'
                      ? 'yellow'
                      : 'blue'
                  }
                  label={
                    isVerified
                      ? 'تأیید شده'
                      : idStatus === 'rejected'
                      ? 'نیازمند بررسی مجدد'
                      : idStatus === 'pending'
                      ? 'در انتظار بررسی'
                      : 'نیازمند احراز'
                  }
                  compact
                />
                {user && !isVerified && (
                  <button
                    type="button"
                    onClick={onVerifyIdentity}
                    disabled={isVerifyingIdentity}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[10px] font-bold text-brand-surface disabled:opacity-60"
                  >
                    {isVerifyingIdentity ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    <span>{isVerifyingIdentity ? 'در حال بررسی' : 'احراز هویت'}</span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        {/* Environments Verification Checklist */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-brand-primary">احراز مالکیت محیط‌های فعالیت</h3>

          {flattenedEnvironments.length === 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border p-3 text-xs text-status-gray">
              <span className="min-w-0 truncate">محیطی برای احراز ثبت نشده است</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <D4StatusChip status="gray" label="ثبت نشده" compact />
                <button
                  type="button"
                  onClick={onNavigateToAddActivity}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-brand-primary/20 bg-ui-primary-soft px-2 py-0.5 text-[11px] font-bold text-brand-primary hover:bg-ui-tertiary-soft transition-colors duration-200 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span>افزودن</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-ui-border rounded-[12px] border border-ui-border px-3">
              {flattenedEnvironments.map(({ card, env, isSocial, membersNum }) => {
                const envSynced = synced.getStatus('ownership', env.id);
                const isVerified = isEnvVerifiedSynced(env.id, env.verificationStatus === 'verified');
                const missingSocialMetrics = isSocial && membersNum === 0;

                return (
                  <div
                    key={env.id}
                    className="flex flex-col gap-2.5 py-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-brand-primary truncate">
                          {env.title}
                        </div>
                        <div className="text-[11px] font-normal text-status-gray truncate">
                          {env.platformLabel} · <bdi dir="ltr">{env.handleOrDomain}</bdi>
                        </div>
                      </div>
                      {isVerified ? (
                        <D4StatusChip status="green" label="احراز کامل" compact />
                      ) : envSynced === 'rejected' ? (
                        <D4StatusChip status="red" label="رد شده توسط کارشناس" compact />
                      ) : missingSocialMetrics ? (
                        <D4StatusChip status="red" label="ناقص / احراز نشده" compact />
                      ) : (
                        <D4StatusChip status="yellow" label="در نوبت احراز" compact />
                      )}
                    </div>

                    {!isVerified && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setVerifyTarget({ cardId: card.id, environmentId: env.id })
                          }
                          className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-brand-primary px-3 text-xs font-bold text-brand-surface hover:opacity-95 transition-opacity duration-200"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>شروع احراز مالکیت</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Roles Verification Checklist */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-brand-primary">وضعیت احراز نقش‌ها و تخصص‌ها</h3>

          {rolesAndSkills.roles.length === 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border p-3 text-xs text-status-gray">
              <span className="min-w-0 truncate">نقشی ثبت نشده است</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <D4StatusChip status="gray" label="ورود نکرده" compact />
                <button
                  type="button"
                  onClick={onNavigateToAddActivity}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-brand-primary/20 bg-ui-primary-soft px-2 py-0.5 text-[11px] font-bold text-brand-primary hover:bg-ui-tertiary-soft transition-colors duration-200 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span>افزودن</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-ui-border rounded-[12px] border border-ui-border px-3">
              {rolesAndSkills.roles.map((r) => {
                const roleStatus2 = synced.getStatus('roles', r.role, r.cardId);
                const roleChip2 = getVerificationChipMeta(roleStatus2, 'role');
                const needsRoleAction =
                  roleStatus2 === null ||
                  roleStatus2 === 'unverified' ||
                  roleStatus2 === 'rejected';

                return (
                  <div
                    key={r.role}
                    className="flex flex-col gap-2 py-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-brand-primary truncate">
                          {r.role}
                        </div>
                        <div className="text-[11px] font-normal text-status-gray tabular-nums">
                          {toPersianDigits(r.verifiedCount)} از {toPersianDigits(r.totalEnvs)} محیط
                          مرتبط احراز شده
                        </div>
                      </div>

                      <D4StatusChip status={roleChip2.d4} label={roleChip2.label} compact />
                    </div>

                    {needsRoleAction && (
                      <button
                        type="button"
                        onClick={() =>
                          openRoleQaTool({
                            cardId: r.cardId,
                            roleName: r.role,
                            specialty: r.specialties[0] || '',
                          })
                        }
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-ui-subtle px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
                        <span>رفع عدم قطعیت این نقش با پرسش و پاسخ هوشمند</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Role & Skill Supporting Documents Submission (for User-Confirmed Uncertain Claims) */}
        {rolesAndSkills.docRequests.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <FileUp className="h-4 w-4 text-brand-gold" />
                <span>ارسال مستندات برای احراز نقش و مهارت</span>
              </h3>
              <span className="text-[11px] font-medium text-status-gray tabular-nums">
                {toPersianDigits(
                  rolesAndSkills.docRequests.filter((d) => d.verdict.documentSubmitted).length
                )}{' '}
                از {toPersianDigits(rolesAndSkills.docRequests.length)}
              </span>
            </div>

            <div className="divide-y divide-ui-border rounded-[12px] border border-ui-border px-3">
              {rolesAndSkills.docRequests.map(({ cardId, cardTitle, verdict }) => {
                const submitted = Boolean(verdict.documentSubmitted);
                const typeLabel = verdict.itemType === 'role' ? 'نقش' : 'مهارت';

                return (
                  <div key={`${cardId}-${verdict.id}`} className="flex flex-col gap-2 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-brand-primary">
                          احراز {typeLabel} «{verdict.name}»
                        </div>
                        <div className="text-[11px] font-normal text-status-gray truncate">
                          فعالیت: {cardTitle}
                        </div>
                      </div>
                      {submitted ? (
                        <D4StatusChip status="blue" label="مستندات ارسال شد" compact />
                      ) : (
                        <D4StatusChip status="yellow" label="نیازمند ارسال مستندات" compact />
                      )}
                    </div>

                    <p className="text-[11px] font-normal text-brand-text leading-relaxed">
                      {verdict.requiredDocumentHint ||
                        `لطفاً مستندات اجرایی، نمونه‌کار یا گواهی مرتبط با ${typeLabel} «${verdict.name}» را برای بررسی نهایی ارسال کنید.`}
                    </p>

                    {submitted && (verdict.submittedDocumentName || verdict.submittedDocumentUrl) && (
                      <div className="rounded-[8px] bg-ui-blue-soft/60 px-2.5 py-1.5 text-[11px] font-medium text-brand-primary">
                        مستند ثبت‌شده:{' '}
                        {verdict.submittedDocumentName || verdict.submittedDocumentUrl}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => openDocumentSubmitModal(cardId, verdict)}
                      className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] px-3 text-xs font-bold transition-colors duration-200 ${
                        submitted
                          ? 'border border-ui-border-strong bg-brand-surface text-brand-primary hover:bg-ui-subtle'
                          : 'bg-brand-primary text-brand-surface hover:opacity-95'
                      }`}
                    >
                      <FileUp className="h-4 w-4" />
                      <span>
                        {submitted ? 'به‌روزرسانی مستندات ارسالی' : 'ارسال مستندات احراز'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* AI-Decided Initial Role & Skill Requirements (Read-Only) */}
        {rolesAndSkills.allRequirements.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                <ClipboardCheck className="h-4 w-4 text-brand-tertiary" />
                <span>تصمیمات قطعی هوش مصنوعی برای نقش و مهارت</span>
              </h3>
              <span className="text-[11px] font-medium text-status-gray tabular-nums">
                {toPersianDigits(rolesAndSkills.allRequirements.length)} مورد
              </span>
            </div>

            <div className="divide-y divide-ui-border rounded-[12px] border border-ui-border px-3">
              {rolesAndSkills.allRequirements.map(({ cardId, cardRole, req }) => {
                const chipD4: D4StatusVariant =
                  req.aiDecision === 'verified_ai'
                    ? 'green'
                    : req.aiDecision === 'requires_docs_dashboard'
                    ? 'yellow'
                    : req.aiDecision === 'not_eligible'
                    ? 'red'
                    : req.aiDecision === 'deferred_env_ownership'
                    ? 'blue'
                    : req.status === 'met'
                    ? 'green'
                    : req.status === 'needs_action'
                    ? 'yellow'
                    : 'blue';
                const chipLabel =
                  req.aiDecision === 'verified_ai'
                    ? 'احراز قطعی هوش مصنوعی'
                    : req.aiDecision === 'requires_docs_dashboard'
                    ? 'ارسال مستندات'
                    : req.aiDecision === 'not_eligible'
                    ? 'عدم احراز قطعی'
                    : req.aiDecision === 'deferred_env_ownership'
                    ? 'احراز مالکیت در داشبورد'
                    : req.status === 'met'
                    ? 'احراز قطعی'
                    : req.status === 'needs_action'
                    ? 'ارسال مستندات'
                    : 'مرحله پسینی';

                return (
                  <div
                    key={`${cardId}-${req.id}`}
                    className="flex w-full flex-col gap-1.5 py-3 text-start"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-brand-primary">{req.title}</div>
                        <div className="text-[11px] font-normal text-status-gray">
                          نقش: {cardRole}
                        </div>
                      </div>
                      <D4StatusChip status={chipD4} label={chipLabel} compact />
                    </div>
                    <p className="text-[11px] font-normal text-brand-text">{req.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
        </>
      )}

      {!isWorkspaceMode && (
        <UserEnvironmentEvaluationsSection userId={user?.id} userPhone={user?.phone} />
      )}

      {/* Modals */}
      {activeVerifyCard && (
        <EnvironmentVerificationModal
          card={activeVerifyCard}
          initialEnvironmentId={verifyTarget?.environmentId}
          onVerified={handleEnvironmentVerified}
          onClose={() => setVerifyTarget(null)}
        />
      )}

      {activeMetricsTarget && (
        <ChannelMetricsDetectorModal
          environmentTitle={activeMetricsTarget.env.title}
          platformLabel={activeMetricsTarget.env.platformLabel}
          environmentUrl={activeMetricsTarget.env.url}
          initialDescription={
            activeMetricsTarget.card.sourceNote || activeMetricsTarget.card.summary
          }
          initialMetrics={activeMetricsTarget.env.metrics}
          onApplyMetrics={(nextMetrics) =>
            handleApplyEnvironmentMetrics(
              activeMetricsTarget.card.id,
              activeMetricsTarget.env.id,
              nextMetrics
            )
          }
          onClose={() => setMetricsTarget(null)}
        />
      )}

      {/* Centered Modal: Submit Supporting Documents for Role/Skill Verification */}
      {activeDocTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-doc-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmittingDoc) setDocTarget(null);
          }}
        >
          <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileUp className="h-5 w-5 shrink-0 text-brand-gold" />
                <h3
                  id="role-doc-modal-title"
                  className="text-sm font-bold text-brand-primary truncate"
                >
                  ارسال مستندات احراز{' '}
                  {activeDocTarget.verdict.itemType === 'role' ? 'نقش' : 'مهارت'} «
                  {activeDocTarget.verdict.name}»
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDocTarget(null)}
                disabled={isSubmittingDoc}
                aria-label="بستن"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRoleDocument} className="p-4 space-y-4">
              <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-1.5 text-xs">
                <div className="font-bold text-brand-primary">
                  تعریف {activeDocTarget.verdict.itemType === 'role' ? 'نقش' : 'مهارت'}:
                </div>
                <p className="text-[11px] font-normal text-brand-text leading-relaxed">
                  {activeDocTarget.verdict.definition}
                </p>
                {activeDocTarget.verdict.requiredDocumentHint && (
                  <p className="pt-1 border-t border-ui-border text-[11px] font-medium text-brand-primary">
                    مستند پیشنهادی: {activeDocTarget.verdict.requiredDocumentHint}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-brand-primary">
                  پیوست فایل مستند (PDF یا تصویر)
                </label>
                <input
                  ref={docFileInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  disabled={isSubmittingDoc}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (
                      !['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(
                        file.type
                      )
                    ) {
                      setDocFile(null);
                      e.target.value = '';
                      onNotify(
                        'error',
                        'نوع فایل پشتیبانی نمی‌شود',
                        'فقط PDF و تصویر PNG، JPEG یا WebP پذیرفته می‌شود.'
                      );
                      return;
                    }
                    if (file.size === 0 || file.size > MAX_ROLE_DOCUMENT_BYTES) {
                      setDocFile(null);
                      e.target.value = '';
                      onNotify(
                        'error',
                        'اندازهٔ فایل نامعتبر است',
                        'اندازهٔ فایل باید بیشتر از صفر و حداکثر ۱۰ مگابایت باشد.'
                      );
                      return;
                    }
                    setDocFile(file);
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => docFileInputRef.current?.click()}
                  disabled={isSubmittingDoc}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-brand-primary/40 bg-ui-subtle px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
                >
                  <FileUp className="h-4 w-4 text-brand-tertiary" />
                  <span className="truncate">
                    {docFile
                      ? `فایل جدید: ${docFile.name}`
                      : activeDocTarget.verdict.submittedDocumentId
                        ? `مستند ثبت‌شده: ${activeDocTarget.verdict.submittedDocumentName || 'فایل خصوصی'}`
                        : 'انتخاب فایل مستند از دستگاه'}
                  </span>
                </button>
                <p className="text-[10px] leading-5 text-status-gray">
                  حداکثر ۱۰ مگابایت؛ فایل پس از ورود پیامکی در فضای خصوصی ذخیره می‌شود.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="role-doc-url"
                  className="block text-xs font-bold text-brand-primary"
                >
                  یا لینک نمونه‌کار / گواهی آنلاین (اختیاری)
                </label>
                <input
                  id="role-doc-url"
                  type="url"
                  dir="ltr"
                  disabled={isSubmittingDoc}
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-end text-xs text-brand-text"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="role-doc-note"
                  className="block text-xs font-bold text-brand-primary"
                >
                  توضیح کوتاه برای ارزیاب (اختیاری)
                </label>
                <textarea
                  id="role-doc-note"
                  rows={2}
                  maxLength={500}
                  disabled={isSubmittingDoc}
                  value={docNote}
                  onChange={(e) => setDocNote(e.target.value)}
                  placeholder="توضیح مختصر درباره نقش شما در این مستند..."
                  className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingDoc}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:cursor-wait disabled:opacity-60"
              >
                {isSubmittingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>{isSubmittingDoc ? 'در حال بارگذاری امن…' : 'ثبت و ارسال مستندات احراز'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
