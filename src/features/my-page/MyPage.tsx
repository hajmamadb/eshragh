import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Award,
  Bell,
  Building2,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Flag,
  Fingerprint,
  Handshake,
  HelpCircle,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Link2,
  Loader2,
  List,
  LockKeyhole,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  PlusCircle,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { ActivityCardDeleteModal } from '../../components/activity/ActivityCardDeleteModal';
import { ActivityCardSpecs } from '../../components/activity/ActivityCardSpecs';
import { ActivityCoverPreview } from '../../components/activity/ActivityCoverPreview';
import { MetricsGrowthChart } from '../../components/activity/MetricsGrowthChart';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { RoleSkillsCarousel } from '../../components/profile/RoleSkillsCarousel';
import { RoleSkillDetailModal } from '../../components/profile/RoleSkillDetailModal';
import { PwaSettingsInstallRow } from '../../components/pwa/PwaInstallPrompt';
import { OfficialOrgIcon } from '../../components/ui/EntityAvatar';
import { IRAN_PROVINCES } from '../../data/activity-catalog';
import { resolveGroupProfile } from '../../data/groups-catalog';
import { getNormalizedMetricsHistory } from '../../lib/metrics-history';
import { toPersianDigits } from '../../lib/normalization';
import {
  computeEvaluationLifecycle,
  findEvaluationsForCard,
} from '../../lib/skill-evaluation';
import {
  getAccountScopeKey,
  readScopedStorage,
  STORAGE_KEYS,
  writeScopedStorage,
} from '../../lib/storage';
import {
  changeUserPassword,
  hasConfiguredPassword,
  hasQuickLoginCredential,
  isPlatformAuthenticatorAvailable,
  registerQuickLoginCredential,
  removeQuickLoginCredential,
  setUserPassword,
} from '../../services/auth.service';
import { reportDiagnosticEvent } from '../../lib/diagnostics';
import { getReferenceCatalogList } from '../../services/catalog.service';
import {
  resolveUserRoleSkills,
  useRoleSkillsCatalog,
} from '../../services/role-skills.service';
import {
  dismissRenewalNotificationInDb,
  fetchRenewalNotificationsFromDb,
  fetchSkillEvaluationsFromDb,
  getCachedSkillEvaluations,
  respondToSkillRenewalInDb,
} from '../../services/state-sync.service';
import { smartDossierService } from '../../services/smart-dossier.service';
import { ActivityRecord, ProfileActivityCard } from '../../types/activity';
import { ActivityRenewalNotification, SkillEvaluationStore } from '../../types/admin';
import { ResolvedUserRoleSkill } from '../../types/role';
import { AuthSession, UserProfile } from '../../types/user';
import { renderPlatformIcon } from '../activity-registration/LinkActivityIntroSection';
import { ActivityDetailPage } from './ActivityDetailPage';
import { useSyncedVerification } from '../dashboard/useSyncedVerification';

interface MyPageProps {
  user: UserProfile | null;
  authMethod?: AuthSession['authMethod'];
  activity: ActivityRecord;
  onChangeActivity: (next: ActivityRecord) => void;
  onUpdateProfile?: (
    patch: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'province'>>
  ) => void;
  onVerifyIdentity?: () => void;
  isVerifyingIdentity?: boolean;
  onNavigateToAddActivity: () => void;
  onOpenGroupProfile?: (groupName: string) => void;
  onOpenDirect?: () => void;
  onLogout?: () => void;
  unreadDirectCount?: number;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface StoredSocialProfile {
  username: string;
  bio?: string;
  avatarDataUrl: string | null;
  coverDataUrl?: string | null;
  groups: string[];
  isFollowing: boolean;
  followersCount: number;
  directMessages: Array<{ id: string; text: string; sentAt: string }>;
  collaboratedCardIds: string[];
}

type ProfileScreenView = 'profile' | 'edit_profile' | 'settings' | 'security';
type ProfileTabKey = 'grid' | 'details';

const SYNERGY_TOPICS = [
  'تولید و انتشار پویش رسانه‌ای مشترک',
  'تبادل مخاطب و هم‌افزایی کانال‌ها',
  'تشکیل کارگروه تخصصی محتوا و پژوهش',
  'اشتراک‌گذاری تجهیزات، استودیو یا توان فنی',
];

const REPORT_REASONS = [
  'اطلاعات نادرست یا انتساب غیرواقعی محیط فعالیت',
  'محتوای مغایر با اخلاق و چارچوب رسانه‌ای شبکه اشراق',
  'ارسال پیام‌های مزاحم یا سوءاستفاده از صفحه',
  'نقض حقوق پدیدآورندگان و مالکیت معنوی آثار',
];

const QUICK_GROUPS_SUGGESTIONS = [
  'شبکه کنشگری رسانه‌ای اشراق',
  'مجمع فعالان فضای مجازی',
  'نهضت تولید محتوای دیجیتال',
  'گروه رسانه‌ای تبیین',
  'اتحادیه انجمن‌های فرهنگی و هنری',
];

const COVER_FALLBACK_GRADIENTS = [
  'from-[#1B2150] via-[#2B3375] to-[#174E63]',
  'from-[#242760] via-[#3A3F8F] to-[#1E5B70]',
  'from-[#1F2557] via-[#2C4A7A] to-[#21646B]',
];

function buildDefaultUsername(user: UserProfile | null): string {
  if (!user) return 'eshragh_member';
  const suffix = (user.phone || user.identifierValue || '1404').slice(-4);
  return `eshragh_${suffix}`;
}

function createDefaultSocialProfile(user: UserProfile | null): StoredSocialProfile {
  return {
    username: buildDefaultUsername(user),
    bio: '',
    avatarDataUrl: null,
    coverDataUrl: null,
    groups: [],
    isFollowing: false,
    followersCount: 0,
    directMessages: [],
    collaboratedCardIds: [],
  };
}

function compressImageFile(
  file: File,
  targetW: number,
  targetH: number,
  quality = 0.82
): Promise<string | null> {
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
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        const targetRatio = targetW / targetH;
        const imgRatio = img.width / img.height;
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (imgRatio > targetRatio) {
          sw = img.height * targetRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / targetRatio;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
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

export const MyPage: React.FC<MyPageProps> = ({
  user,
  authMethod,
  activity,
  onChangeActivity,
  onUpdateProfile,
  onVerifyIdentity,
  isVerifyingIdentity = false,
  onNavigateToAddActivity,
  onOpenGroupProfile,
  onOpenDirect,
  onLogout,
  unreadDirectCount = 0,
  onNotify,
}) => {
  const accountScopeKey = useMemo(() => getAccountScopeKey(user), [user]);
  const syncedVerification = useSyncedVerification(user, activity);
  const identityReviewStatus = syncedVerification.getStatus('identity', '');
  const identityVerified = identityReviewStatus
    ? identityReviewStatus === 'verified'
    : Boolean(user?.shahkarVerified);

  const loadSocialForAccount = (
    targetUser: UserProfile | null,
    scope: string
  ): StoredSocialProfile => {
    const saved = readScopedStorage<Partial<StoredSocialProfile>>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      {},
      scope
    );
    const defaults = createDefaultSocialProfile(targetUser);
    return {
      ...defaults,
      ...saved,
      username: saved.username?.trim() || defaults.username,
      bio: typeof saved.bio === 'string' ? saved.bio : '',
      coverDataUrl: typeof saved.coverDataUrl === 'string' ? saved.coverDataUrl : null,
      groups: Array.isArray(saved.groups) ? saved.groups : defaults.groups,
      followersCount:
        typeof saved.followersCount === 'number'
          ? saved.followersCount
          : defaults.followersCount,
      directMessages: Array.isArray(saved.directMessages) ? saved.directMessages : [],
      collaboratedCardIds: Array.isArray(saved.collaboratedCardIds)
        ? saved.collaboratedCardIds
        : [],
    };
  };

  const [social, setSocial] = useState<StoredSocialProfile>(() =>
    loadSocialForAccount(user, accountScopeKey)
  );

  // Profile, Edit Profile, Settings, and Security screens
  const [screenView, setScreenView] = useState<ProfileScreenView>('profile');
  const [activeTab, setActiveTab] = useState<ProfileTabKey>('grid');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isQuickLoginEnabled, setIsQuickLoginEnabled] = useState(() =>
    Boolean(user && hasQuickLoginCredential(user))
  );
  const [platformAuthenticatorState, setPlatformAuthenticatorState] = useState<
    'checking' | 'available' | 'unavailable' | 'unknown'
  >('checking');
  const [isUpdatingQuickLogin, setIsUpdatingQuickLogin] = useState(false);

  useEffect(() => {
    setIsQuickLoginEnabled(Boolean(user && hasQuickLoginCredential(user)));
    if (!user) {
      setPlatformAuthenticatorState('unavailable');
      return;
    }

    let isCurrent = true;
    setPlatformAuthenticatorState('checking');
    void isPlatformAuthenticatorAvailable()
      .then((available) => {
        if (!isCurrent) return;
        setPlatformAuthenticatorState(available ? 'available' : 'unavailable');
        reportDiagnosticEvent('auth.passkey.availability.checked', {
          errorCode: available
            ? 'PLATFORM_AUTHENTICATOR_AVAILABLE'
            : 'PLATFORM_AUTHENTICATOR_UNAVAILABLE',
        });
      })
      .catch((error: unknown) => {
        if (!isCurrent) return;
        setPlatformAuthenticatorState('unknown');
        reportDiagnosticEvent('auth.passkey.availability.failed', {
          errorName: error instanceof Error ? error.name : 'AvailabilityCheckError',
        });
      });

    return () => {
      isCurrent = false;
    };
  }, [accountScopeKey, user]);

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || isChangingPassword) return;
    if (newPassword.length < 8 || newPassword.length > 128) {
      onNotify('error', 'رمز عبور نامعتبر است', 'رمز باید بین ۸ تا ۱۲۸ نویسه باشد.');
      return;
    }
    if (newPassword !== passwordConfirmation) {
      onNotify('error', 'تغییر رمز انجام نشد', 'تکرار رمز عبور با رمز جدید یکسان نیست.');
      return;
    }

    setIsChangingPassword(true);
    reportDiagnosticEvent('auth.password.change.started', {
      authMethod: authMethod === 'otp' ? 'otp' : 'password',
    });
    try {
      if (hasConfiguredPassword(user) && authMethod !== 'otp') {
        await changeUserPassword(user, currentPassword, newPassword);
      } else {
        await setUserPassword(user, newPassword);
      }
      setCurrentPassword('');
      setNewPassword('');
      setPasswordConfirmation('');
      reportDiagnosticEvent('auth.password.change.succeeded', {
        authMethod: authMethod === 'otp' ? 'otp' : 'password',
      });
      onNotify('success', 'رمز عبور با موفقیت تغییر کرد');
    } catch (error) {
      reportDiagnosticEvent('auth.password.change.failed', {
        authMethod: authMethod === 'otp' ? 'otp' : 'password',
        errorName: error instanceof Error ? error.name : 'PasswordChangeError',
      });
      onNotify(
        'error',
        'تغییر رمز انجام نشد',
        error instanceof Error ? error.message : 'خطای نامشخص در تغییر رمز عبور.'
      );
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleToggleQuickLogin = async () => {
    if (!user || isUpdatingQuickLogin) return;
    setIsUpdatingQuickLogin(true);
    try {
      if (isQuickLoginEnabled) {
        removeQuickLoginCredential(user);
        setIsQuickLoginEnabled(false);
        onNotify('success', 'ورود سریع در این دستگاه غیرفعال شد');
      } else {
        await registerQuickLoginCredential(user);
        setIsQuickLoginEnabled(true);
        onNotify('success', 'ورود سریع در این دستگاه فعال شد');
      }
    } catch (error) {
      onNotify(
        'error',
        'تنظیم ورود سریع انجام نشد',
        error instanceof Error ? error.message : 'این دستگاه نتوانست ورود سریع را تنظیم کند.'
      );
    } finally {
      setIsUpdatingQuickLogin(false);
    }
  };

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [openRenewalFormOnCard, setOpenRenewalFormOnCard] = useState(false);
  const [initialRenewalItemId, setInitialRenewalItemId] = useState<string | null>(null);
  const [skillEvaluations, setSkillEvaluations] = useState<SkillEvaluationStore>(() =>
    getCachedSkillEvaluations()
  );
  const [renewalNotifications, setRenewalNotifications] = useState<ActivityRenewalNotification[]>(
    []
  );
  const [actionNotifIdx, setActionNotifIdx] = useState(0);
  const [infoNotifIdx, setInfoNotifIdx] = useState(0);
  const [envSlideIdx, setEnvSlideIdx] = useState(0);
  const [respondingNotifId, setRespondingNotifId] = useState<string | null>(null);
  const [selectedRoleSkill, setSelectedRoleSkill] = useState<ResolvedUserRoleSkill | null>(
    null
  );
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(
    null
  );
  const { entries: catalogEntries } = useRoleSkillsCatalog();

  const reloadEvaluationsAndNotifications = () => {
    void fetchSkillEvaluationsFromDb().then((store) => setSkillEvaluations(store));
    if (user?.id || user?.phone) {
      void fetchRenewalNotificationsFromDb({
        userId: user.id,
        phone: user.phone,
        limit: 20,
      }).then((list) => setRenewalNotifications(list));
    }
  };

  useEffect(() => {
    reloadEvaluationsAndNotifications();
    const onUpdated = () => reloadEvaluationsAndNotifications();
    window.addEventListener('eshragh:evaluations-updated', onUpdated);
    return () => window.removeEventListener('eshragh:evaluations-updated', onUpdated);
  }, [user?.id, user?.phone]);

  // Deep-link support from expiry reminder notifications (?renewalCard=...&renewalItem=...)
  useEffect(() => {
    if (typeof window === 'undefined' || activity.profileCards.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const renewalCardParam = params.get('renewalCard')?.trim() || '';
    const renewalItemParam = params.get('renewalItem')?.trim() || '';
    if (!renewalCardParam && !renewalItemParam) return;

    const targetCard =
      (renewalCardParam && activity.profileCards.find((c) => c.id === renewalCardParam)) ||
      (renewalItemParam &&
        activity.profileCards.find((c) => {
          const ev = skillEvaluations[renewalItemParam];
          return ev && ev.cardId === c.id;
        })) ||
      activity.profileCards[0];

    if (targetCard) {
      setSelectedCardId(targetCard.id);
      setOpenRenewalFormOnCard(true);
      if (renewalItemParam) {
        setInitialRenewalItemId(renewalItemParam);
      }
      // Clean URL parameters so refreshing doesn't loop
      params.delete('renewalCard');
      params.delete('renewalItem');
      const nextQs = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}`
      );
    }
  }, [activity.profileCards, skillEvaluations]);

  const activeProfileCards = useMemo(
    () => activity.profileCards.filter((card) => !card.archivedAt),
    [activity.profileCards]
  );

  // Owner sees both active and archived cards (active first, then archived with badge)
  const ownerProfileCards = useMemo(() => {
    const active = activity.profileCards.filter((card) => !card.archivedAt);
    const archived = activity.profileCards.filter((card) => Boolean(card.archivedAt));
    return [...active, ...archived];
  }, [activity.profileCards]);

  const [pendingDeleteCard, setPendingDeleteCard] = useState<ProfileActivityCard | null>(null);
  const [isDeletingCard, setIsDeletingCard] = useState(false);

  const handleToggleArchiveCard = (targetCard: ProfileActivityCard) => {
    const now = new Date().toISOString();
    const isCurrentlyArchived = Boolean(targetCard.archivedAt);
    onChangeActivity({
      ...activity,
      profileCards: activity.profileCards.map((c) =>
        c.id === targetCard.id
          ? {
              ...c,
              archivedAt: isCurrentlyArchived ? undefined : now,
              updatedAt: now,
            }
          : c
      ),
      updatedAt: now,
    });
    if (isCurrentlyArchived) {
      onNotify(
        'success',
        'کارت از آرشیو خارج و فعال شد',
        `کارت «${targetCard.title}» دوباره برای سایر کاربران نمایش داده می‌شود.`
      );
    } else {
      onNotify(
        'info',
        'کارت فعالیت آرشیو شد',
        `کارت «${targetCard.title}» از دید سایر کاربران پنهان و غیرفعال شد و تنها برای خود شما با برچسب «آرشیو شده» نمایش داده می‌شود.`
      );
    }
  };

  const handleConfirmDeleteCard = async (targetCard: ProfileActivityCard) => {
    if (isDeletingCard) return;
    setIsDeletingCard(true);
    try {
      const remainingActiveCardsCount = activity.profileCards.filter(
        (c) => c.id !== targetCard.id && !c.archivedAt
      ).length;

      const cleanup = await smartDossierService.deleteCardArtifacts({
        cardId: targetCard.id,
        caseId: targetCard.dossierCaseId,
        cardTitle: targetCard.title,
        remainingActiveCardsCount,
      });

      const now = new Date().toISOString();
      onChangeActivity({
        ...activity,
        profileCards: activity.profileCards.filter((c) => c.id !== targetCard.id),
        updatedAt: now,
      });

      if (selectedCardId === targetCard.id) {
        setSelectedCardId(null);
        setOpenRenewalFormOnCard(false);
        setInitialRenewalItemId(null);
      }
      setPendingDeleteCard(null);

      const totalRevoked =
        cleanup.revokedFieldPointsTotal + cleanup.revokedGamificationPointsTotal;
      onNotify(
        'success',
        'کارت فعالیت حذف شد',
        totalRevoked > 0
          ? `کارت «${targetCard.title}» حذف و ${toPersianDigits(totalRevoked)} امتیاز مرتبط با آن غیرفعال شد.`
          : `کارت «${targetCard.title}» و سوابق مرتبط با آن از صفحه شما حذف شد.`
      );
    } catch (error) {
      onNotify(
        'error',
        'خطا در حذف کارت فعالیت',
        error instanceof Error ? error.message : 'لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setIsDeletingCard(false);
    }
  };

  const resolvedRoleSkills = useMemo(() => {
    const reviewStore = syncedVerification.reviewStore;
    return resolveUserRoleSkills(
      activeProfileCards.map((card) => ({ card })),
      catalogEntries,
      reviewStore
    );
  }, [activeProfileCards, catalogEntries, syncedVerification.reviewStore]);

  const [activeSheet, setActiveSheet] = useState<null | 'dm' | 'synergy' | 'report'>(null);

  const synergyTopics = getReferenceCatalogList<string>('synergy_topics', SYNERGY_TOPICS);
  const reportReasons = getReferenceCatalogList<string>('report_reasons', REPORT_REASONS);
  const quickGroupSuggestions = getReferenceCatalogList<string>(
    'quick_groups_suggestions',
    QUICK_GROUPS_SUGGESTIONS
  );

  // Modal form states
  const [dmInput, setDmInput] = useState('');
  const [selectedSynergyTopic, setSelectedSynergyTopic] = useState(
    synergyTopics[0] || SYNERGY_TOPICS[0]
  );
  const [synergyNote, setSynergyNote] = useState('');
  const [selectedReportReason, setSelectedReportReason] = useState(
    reportReasons[0] || REPORT_REASONS[0]
  );
  const [reportNote, setReportNote] = useState('');

  // Edit Profile screen states
  const [editFirstName, setEditFirstName] = useState(user?.firstName || '');
  const [editLastName, setEditLastName] = useState(user?.lastName || '');
  const [editProvince, setEditProvince] = useState(user?.province || '');
  const [editUsername, setEditUsername] = useState(social.username);
  const [editBio, setEditBio] = useState(social.bio || '');
  const [editGroups, setEditGroups] = useState<string[]>(social.groups);
  const [newGroupInput, setNewGroupInput] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSocial(loadSocialForAccount(user, accountScopeKey));
    setSelectedCardId(null);
  }, [accountScopeKey, user]);

  useEffect(() => {
    writeScopedStorage(STORAGE_KEYS.SOCIAL_PROFILE, social, accountScopeKey);
  }, [social, accountScopeKey]);

  const fullName = user ? `${user.firstName} ${user.lastName}`.trim() : 'کنشگر اشراق';
  const initials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim() || 'ا'
    : 'ا';

  const primaryRoleSubtitle = useMemo(() => {
    return social.bio?.trim() || '';
  }, [social.bio]);

  const locationDisplay = useMemo(() => {
    if (user?.province?.trim()) return `${user.province.trim()}، ایران`;
    return `@${social.username}`;
  }, [user?.province, social.username]);

  type ProfileActivityCardEnv = ActivityRecord['profileCards'][number]['environments'][number];

  const aggregated = useMemo(() => {
    const skillsMap = new Map<string, boolean>();
    const envLinks: Array<{
      cardId: string;
      envId: string;
      platform: ProfileActivityCardEnv['platform'];
      platformLabel: string;
      title: string;
      url: string;
      handleOrDomain: string;
      verified: boolean;
    }> = [];

    for (const card of activeProfileCards) {
      const cardHasVerifiedEnv = card.environments.some(
        (e) => e.verificationStatus === 'verified'
      );
      for (const skill of card.detectedSkills || []) {
        const prev = skillsMap.get(skill) || false;
        skillsMap.set(skill, prev || cardHasVerifiedEnv);
      }
      for (const env of card.environments) {
        envLinks.push({
          cardId: card.id,
          envId: env.id,
          platform: env.platform,
          platformLabel: env.platformLabel,
          title: env.title,
          url: env.url,
          handleOrDomain: env.handleOrDomain,
          verified: env.verificationStatus === 'verified',
        });
      }
    }

    return {
      skills: Array.from(skillsMap.entries()).map(([label, verified]) => ({
        label,
        verified,
      })),
      envLinks,
      verifiedEnvsCount: envLinks.filter((e) => e.verified).length,
      unverifiedEnvsCount: envLinks.filter((e) => !e.verified).length,
    };
  }, [activeProfileCards]);

  const selectedCard = useMemo(
    () => activity.profileCards.find((c) => c.id === selectedCardId) || null,
    [activity.profileCards, selectedCardId]
  );

  const openEditProfileScreen = () => {
    setEditFirstName(user?.firstName || '');
    setEditLastName(user?.lastName || '');
    setEditProvince(user?.province || '');
    setEditUsername(social.username);
    setEditBio(social.bio || '');
    setEditGroups(social.groups);
    setScreenView('edit_profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'لطفاً یک فایل تصویری معتبر انتخاب کنید');
      return;
    }
    const compressed = await compressImageFile(file, 280, 280, 0.84);
    if (!compressed) {
      onNotify('error', 'خوانش تصویر پروفایل با خطا مواجه شد');
      return;
    }
    setSocial((prev) => ({ ...prev, avatarDataUrl: compressed }));
    onNotify('success', 'عکس پروفایل در دیتابیس ذخیره شد');
  };

  const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'لطفاً یک فایل تصویری معتبر برای کاور انتخاب کنید');
      return;
    }
    const compressed = await compressImageFile(file, 900, 360, 0.8);
    if (!compressed) {
      onNotify('error', 'خوانش تصویر کاور با خطا مواجه شد');
      return;
    }
    setSocial((prev) => ({ ...prev, coverDataUrl: compressed }));
    onNotify('success', 'تصویر کاور پروفایل به‌روزرسانی شد');
  };

  const handleToggleFollow = () => {
    setSocial((prev) => {
      const nextFollow = !prev.isFollowing;
      return {
        ...prev,
        isFollowing: nextFollow,
        followersCount: Math.max(0, prev.followersCount + (nextFollow ? 1 : -1)),
      };
    });
    onNotify(
      social.isFollowing ? 'info' : 'success',
      social.isFollowing ? 'دنبال کردن صفحه لغو شد' : 'صفحه با موفقیت دنبال شد'
    );
  };

  const handleSendDirectMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = dmInput.trim();
    if (!clean) return;
    setSocial((prev) => ({
      ...prev,
      directMessages: [
        ...prev.directMessages.slice(-14),
        {
          id: `dm-${Date.now()}`,
          text: clean,
          sentAt: new Date().toLocaleTimeString('fa-IR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ],
    }));
    setDmInput('');
    onNotify('success', 'پیام دایرکت ارسال شد');
  };

  const handleSendSynergy = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSheet(null);
    setSynergyNote('');
    onNotify(
      'success',
      'پیشنهاد هم‌افزایی ثبت و ارسال شد',
      `محور پیشنهادی: ${selectedSynergyTopic}`
    );
  };

  const handleSendReport = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSheet(null);
    setReportNote('');
    onNotify(
      'info',
      'گزارش تخلف ثبت شد',
      'گزارش شما برای بررسی کارشناسان شبکه اشراق ارسال گردید.'
    );
  };

  const handleSaveProfileMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFirst = editFirstName.trim().slice(0, 60);
    const cleanLast = editLastName.trim().slice(0, 60);
    const cleanProvince = editProvince.trim().slice(0, 60);
    const cleanBio = editBio.trim().slice(0, 90);
    if (!cleanFirst && !cleanLast) {
      onNotify('error', 'لطفاً حداقل نام یا نام خانوادگی خود را وارد کنید');
      return;
    }

    const rawUserInput = editUsername.trim().replace(/^@+/, '');
    const cleanUser = rawUserInput
      .replace(/\s+/g, '_')
      .replace(/[^A-Za-z0-9._-]/g, '')
      .slice(0, 32);

    if (rawUserInput && cleanUser.length < 3) {
      onNotify(
        'error',
        'نام کاربری معتبر نیست',
        'نام کاربری باید حداقل ۳ کاراکتر با حروف انگلیسی، عدد، نقطه یا زیرخط (_) باشد.'
      );
      return;
    }

    onUpdateProfile?.({
      firstName: cleanFirst || user?.firstName || 'کاربر',
      lastName: cleanLast,
      province: cleanProvince,
    });

    const nextSocial = {
      ...social,
      username: cleanUser || buildDefaultUsername(user),
      bio: cleanBio,
      groups: editGroups,
    };
    writeScopedStorage(STORAGE_KEYS.SOCIAL_PROFILE, nextSocial, accountScopeKey);
    setSocial(nextSocial);
    setEditUsername(nextSocial.username);
    setScreenView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    onNotify('success', 'تغییرات پروفایل و نام کاربری با موفقیت ذخیره شد');
  };

  const handleAddGroup = () => {
    const clean = newGroupInput.trim().slice(0, 60);
    if (!clean) return;
    if (!editGroups.includes(clean)) {
      setEditGroups((prev) => [...prev, clean]);
    }
    setNewGroupInput('');
  };

  const handleSubmitCollaboration = (payload: {
    cardId: string;
    cardTitle: string;
    types: string[];
    note: string;
  }) => {
    setSocial((prev) => ({
      ...prev,
      collaboratedCardIds: Array.from(
        new Set([...prev.collaboratedCardIds, payload.cardId])
      ),
    }));
    onNotify(
      'success',
      'پیشنهاد همکاری با موفقیت ارسال شد',
      `${payload.cardTitle} · ${payload.types.join('، ')}`
    );
  };

  // Hidden file inputs shared across views
  const hiddenMediaInputs = (
    <>
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarChange}
        className="sr-only"
        aria-label="تغییر عکس پروفایل"
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        onChange={handleCoverChange}
        className="sr-only"
        aria-label="تغییر عکس کاور پروفایل"
      />
    </>
  );

  // Activity Detail sub-view
  if (selectedCard) {
    const handleUpdateCard = (updatedCard: ProfileActivityCard) => {
      onChangeActivity({
        ...activity,
        profileCards: activity.profileCards.map((c) =>
          c.id === updatedCard.id ? updatedCard : c
        ),
        updatedAt: new Date().toISOString(),
      });
      onNotify('success', 'تغییرات کارت فعالیت ذخیره شد');
    };

    return (
      <>
        <ActivityDetailPage
          card={selectedCard}
          ownerFullName={fullName}
          ownerUsername={social.username}
          hasSentCollaboration={social.collaboratedCardIds.includes(selectedCard.id)}
          isOwner
          openRenewalFormInitially={openRenewalFormOnCard}
          initialRenewalItemId={initialRenewalItemId}
          onBack={() => {
            setSelectedCardId(null);
            setOpenRenewalFormOnCard(false);
            setInitialRenewalItemId(null);
            reloadEvaluationsAndNotifications();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onUpdateCard={handleUpdateCard}
          onToggleArchiveCard={handleToggleArchiveCard}
          onRequestDeleteCard={(cardToDelete) => setPendingDeleteCard(cardToDelete)}
          onRenewalCompleted={reloadEvaluationsAndNotifications}
          onNotify={onNotify}
          onSubmitCollaboration={handleSubmitCollaboration}
        />
        <ActivityCardDeleteModal
          card={pendingDeleteCard}
          isDeleting={isDeletingCard}
          onClose={() => setPendingDeleteCard(null)}
          onConfirmDelete={(cardToDelete) => void handleConfirmDeleteCard(cardToDelete)}
          onArchiveInstead={(cardToArchive) => {
            setPendingDeleteCard(null);
            handleToggleArchiveCard(cardToArchive);
          }}
        />
      </>
    );
  }

  const actionableRenewalNotifications = renewalNotifications.filter(
    (n) => n.notificationType === 'pre_expiry_reminder' && n.actionStatus === 'pending'
  );
  const visibleInfoNotifications = renewalNotifications
    .filter((n) => n.notificationType === 'initial_grant' && n.actionStatus !== 'dismissed')
    .slice(0, 2);

  const handleNotificationYes = (notif: ActivityRenewalNotification) => {
    const targetCard =
      activity.profileCards.find((c) => notif.cardId && c.id === notif.cardId) ||
      activity.profileCards.find(
        (c) => c.title.trim().toLowerCase() === (notif.activityTitle || '').trim().toLowerCase()
      ) ||
      activity.profileCards[0];
    if (!targetCard) {
      onNotify('error', 'کارت فعالیت مرتبط یافت نشد');
      return;
    }
    setInitialRenewalItemId(notif.itemId);
    setOpenRenewalFormOnCard(true);
    setSelectedCardId(targetCard.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNotificationNo = async (notif: ActivityRenewalNotification) => {
    if (respondingNotifId) return;
    setRespondingNotifId(notif.id);
    try {
      const res = await respondToSkillRenewalInDb(notif.itemId, {
        response: 'no',
        actorName: fullName,
      });
      if (!res) {
        onNotify('error', 'خطا در ثبت وضعیت راکد فعالیت', 'لطفاً دوباره تلاش کنید.');
        return;
      }
      const now = new Date().toISOString();
      onChangeActivity({
        ...activity,
        profileCards: activity.profileCards.map((c) => {
          const isTarget =
            (notif.cardId && c.id === notif.cardId) ||
            c.title.trim().toLowerCase() === (notif.activityTitle || '').trim().toLowerCase();
          if (!isTarget) return c;
          return {
            ...c,
            lifecycleStatus: 'stagnant_closed',
            closedAt: now,
            updatedAt: now,
          };
        }),
        updatedAt: now,
      });
      reloadEvaluationsAndNotifications();
      onNotify(
        'info',
        'کارت فعالیت راکد و بسته شد',
        `کارت فعالیت «${notif.activityTitle}» بر اساس پاسخ «خیر» شما بسته شد.`
      );
    } finally {
      setRespondingNotifId(null);
    }
  };

  const handleDismissInfoNotif = async (notifId: string) => {
    setRenewalNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, actionStatus: 'dismissed' } : n))
    );
    await dismissRenewalNotificationInDb(notifId);
  };

  // =========================================================================
  // VIEW 2: FIGMA-MODELED EDIT PROFILE SCREEN (ویرایش پروفایل)
  // =========================================================================
  if (screenView === 'edit_profile') {
    return (
      <div
        data-eshragh-module="MyPage"
        data-eshragh-section="EditProfileScreen"
        className="-mx-4 -mt-4 min-h-[calc(100dvh-140px)] bg-white px-5 pb-8 pt-4"
      >
        {hiddenMediaInputs}

        {/* Top Bar: Back Chevron + Centered Title (Figma Edit Profile style) */}
        <div className="relative flex items-center justify-center pb-5">
          <button
            type="button"
            onClick={() => {
              setScreenView('profile');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="بازگشت به پروفایل"
            className="absolute start-0 flex h-10 w-10 items-center justify-center rounded-full text-[#181A2A] hover:bg-[#F4F4F7] transition-colors"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
          <h2 className="text-[17px] font-extrabold text-[#111322]">ویرایش پروفایل</h2>
        </div>

        {/* Centered Circular Avatar with Deep-Navy Ring & Camera Badge */}
        <div className="flex flex-col items-center pb-6">
          <div className="relative">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="group relative block rounded-full p-[4px] ring-[1.5px] ring-[#242760]/75 transition-transform active:scale-[0.98]"
              aria-label="تغییر عکس پروفایل"
            >
              {social.avatarDataUrl ? (
                <img
                  src={social.avatarDataUrl}
                  alt={`عکس پروفایل ${fullName}`}
                  className="h-[132px] w-[132px] rounded-full object-cover"
                />
              ) : (
                <div className="flex h-[132px] w-[132px] items-center justify-center rounded-full bg-brand-gradient text-4xl font-extrabold text-white">
                  {initials}
                </div>
              )}
              <span className="absolute bottom-1.5 end-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#242760] text-white shadow-md ring-2 ring-white group-hover:scale-105 transition-transform">
                <Camera className="h-4 w-4" />
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => coverInputRef.current?.click()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F7] px-3 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#E9EAF2] transition-colors"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>{social.coverDataUrl ? 'تغییر تصویر کاور صفحه' : 'انتخاب تصویر کاور صفحه'}</span>
          </button>
        </div>

        {/* Vertical Form Fields matching Figma Edit Profile */}
        <form onSubmit={handleSaveProfileMeta} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="figma-edit-firstname"
                className="mb-1.5 block text-[13px] font-bold text-[#111322]"
              >
                نام
              </label>
              <input
                id="figma-edit-firstname"
                type="text"
                value={editFirstName}
                onChange={(e) => setEditFirstName(e.target.value)}
                placeholder="مثلاً: محمد"
                className="h-[46px] w-full rounded-[10px] border border-[#DFDFEA] bg-white px-3.5 text-[13px] font-medium text-[#222437] outline-none transition-colors focus:border-[#242760]"
              />
            </div>

            <div>
              <label
                htmlFor="figma-edit-lastname"
                className="mb-1.5 block text-[13px] font-bold text-[#111322]"
              >
                نام خانوادگی
              </label>
              <input
                id="figma-edit-lastname"
                type="text"
                value={editLastName}
                onChange={(e) => setEditLastName(e.target.value)}
                placeholder="مثلاً: بختیاری"
                className="h-[46px] w-full rounded-[10px] border border-[#DFDFEA] bg-white px-3.5 text-[13px] font-medium text-[#222437] outline-none transition-colors focus:border-[#242760]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="figma-edit-bio"
              className="mb-1.5 block text-[13px] font-bold text-[#111322]"
            >
              عنوان نقش یا معرفی کوتاه
            </label>
            <input
              id="figma-edit-bio"
              type="text"
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="مثلاً: تولیدکننده محتوای دینی و رسانه‌ای"
              className="h-[46px] w-full rounded-[10px] border border-[#DFDFEA] bg-white px-3.5 text-[13px] font-medium text-[#222437] outline-none transition-colors focus:border-[#242760]"
            />
          </div>

          <div>
            <label
              htmlFor="figma-edit-username"
              className="mb-1.5 block text-[13px] font-bold text-[#111322]"
            >
              شناسه کاربری (Username)
            </label>
            <input
              id="figma-edit-username"
              type="text"
              dir="ltr"
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              placeholder="eshragh_media"
              className="h-[46px] w-full rounded-[10px] border border-[#DFDFEA] bg-white px-3.5 text-end text-[13px] font-medium text-[#222437] outline-none transition-colors focus:border-[#242760]"
            />
          </div>

          <div>
            <label
              htmlFor="figma-edit-province"
              className="mb-1.5 block text-[13px] font-bold text-[#111322]"
            >
              استان / منطقه
            </label>
            <div className="relative">
              <select
                id="figma-edit-province"
                value={editProvince}
                onChange={(e) => setEditProvince(e.target.value)}
                style={{
                  appearance: 'none',
                  WebkitAppearance: 'none',
                  backgroundImage: 'none',
                }}
                className="h-[46px] w-full rounded-[10px] border border-[#DFDFEA] bg-white pe-3.5 ps-9 text-[13px] font-medium text-[#222437] outline-none transition-colors focus:border-[#242760]"
              >
                <option value="">انتخاب استان</option>
                {IRAN_PROVINCES.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#54586A]" />
            </div>
          </div>

          {/* Groups & Organizations membership inside Edit Profile */}
          <div className="space-y-2.5 pt-1">
            <label className="block text-[13px] font-bold text-[#111322]">
              عضویت در گروه‌ها و تشکل‌ها
            </label>
            <div className="flex flex-wrap gap-1.5">
              {quickGroupSuggestions.map((grp) => {
                const active = editGroups.includes(grp);
                return (
                  <button
                    key={grp}
                    type="button"
                    onClick={() =>
                      setEditGroups((prev) =>
                        prev.includes(grp)
                          ? prev.filter((item) => item !== grp)
                          : [...prev, grp]
                      )
                    }
                    className={`min-h-[36px] rounded-[9px] border px-2.5 text-[11px] transition-colors ${
                      active
                        ? 'border-[#242760] bg-[#242760] font-bold text-white'
                        : 'border-[#DFDFEA] bg-[#F7F7FA] font-medium text-[#373A4D] hover:border-[#242760]/40'
                    }`}
                  >
                    {active && <Check className="me-1 inline h-3 w-3" />}
                    {grp}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newGroupInput}
                onChange={(e) => setNewGroupInput(e.target.value)}
                placeholder="افزودن نام گروه یا تشکل دلخواه..."
                className="h-[44px] flex-1 rounded-[10px] border border-[#DFDFEA] bg-white px-3 text-xs text-[#222437] outline-none focus:border-[#242760]"
              />
              <button
                type="button"
                onClick={handleAddGroup}
                className="inline-flex h-[44px] items-center justify-center rounded-[10px] border border-[#242760] bg-white px-4 text-xs font-bold text-[#242760] hover:bg-[#F4F4F7]"
              >
                افزودن
              </button>
            </div>
          </div>

          <div className="pt-3 flex justify-center">
            <button
              type="submit"
              className="flex h-[48px] w-full max-w-[260px] items-center justify-center gap-2 rounded-[10px] bg-[#242760] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#1C1F4F] active:scale-[0.98] transition-all"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>ذخیره تغییرات</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: SECURITY SETTINGS
  // =========================================================================
  if (screenView === 'security') {
    return (
      <div
        data-eshragh-module="MyPage"
        data-eshragh-section="SecuritySettingsScreen"
        className="-mx-4 -mt-4 min-h-[calc(100dvh-140px)] bg-white px-5 pb-8 pt-4"
      >
        <div className="relative flex items-center justify-center pb-5">
          <button
            type="button"
            onClick={() => {
              setScreenView('settings');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="بازگشت به تنظیمات"
            className="absolute start-0 flex h-10 w-10 items-center justify-center rounded-full text-[#181A2A] hover:bg-[#F4F4F7] transition-colors"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
          <h2 className="text-[17px] font-extrabold text-[#111322]">تنظیمات امنیتی</h2>
        </div>

        {user ? (
          <div className="space-y-5 rounded-[12px] bg-[#F4F4F7] p-4">
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="flex items-center gap-2.5">
                <LockKeyhole className="h-5 w-5 shrink-0 text-[#2E3142]" />
                <div>
                  <h4 className="text-[13px] font-extrabold text-[#111322]">
                    {hasConfiguredPassword(user) && authMethod !== 'otp'
                      ? 'تغییر رمز عبور'
                      : 'تنظیم رمز عبور'}
                  </h4>
                  <p className="text-[11px] text-[#6C7182]">
                    {hasConfiguredPassword(user) && authMethod !== 'otp'
                      ? 'برای تغییر، رمز فعلی را هم وارد کنید.'
                      : authMethod === 'otp'
                        ? 'ورود شما با کد یک‌بارمصرف تأیید شده است؛ رمز جدید را ثبت کنید.'
                        : 'برای این حساب هنوز رمزی ثبت نشده است.'}{' '}
                    رمز جدید باید حداقل ۸ نویسه داشته باشد.
                  </p>
                </div>
              </div>

              {hasConfiguredPassword(user) && authMethod !== 'otp' && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#2E3142]">
                    رمز عبور فعلی
                  </span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    className="min-h-11 w-full rounded-[9px] border border-[#D8D9E1] bg-white px-3 text-sm text-[#1D1F2E]"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#2E3142]">رمز جدید</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="min-h-11 w-full rounded-[9px] border border-[#D8D9E1] bg-white px-3 text-sm text-[#1D1F2E]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#2E3142]">
                  تکرار رمز جدید
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={passwordConfirmation}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  className="min-h-11 w-full rounded-[9px] border border-[#D8D9E1] bg-white px-3 text-sm text-[#1D1F2E]"
                />
              </label>

              <button
                type="submit"
                disabled={isChangingPassword}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[9px] bg-[#242760] px-4 text-xs font-bold text-white disabled:opacity-60"
              >
                {isChangingPassword && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {hasConfiguredPassword(user) && authMethod !== 'otp'
                  ? 'ثبت رمز جدید'
                  : 'ثبت رمز عبور'}
              </button>
            </form>

            <div className="space-y-3 border-t border-[#D8D9E1] pt-4">
              <div className="flex items-center gap-2.5">
                <Fingerprint className="h-5 w-5 shrink-0 text-[#2E3142]" />
                <div>
                  <h4 className="text-[13px] font-extrabold text-[#111322]">
                    ورود سریع بیومتریک
                  </h4>
                  <p className="text-[11px] leading-5 text-[#6C7182]">
                    در موبایل، مرورگر از حسگر داخلی دستگاه استفاده می‌کند؛ خود گوشی
                    اثر انگشت، تشخیص چهره یا قفل صفحه را انتخاب می‌کند.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={
                  isUpdatingQuickLogin ||
                  (!isQuickLoginEnabled &&
                    (platformAuthenticatorState === 'checking' ||
                      platformAuthenticatorState === 'unavailable'))
                }
                onClick={() => void handleToggleQuickLogin()}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[9px] border border-[#242760]/20 bg-white px-4 text-xs font-bold text-[#242760] disabled:opacity-60"
              >
                {isUpdatingQuickLogin ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Fingerprint className="h-4 w-4" aria-hidden="true" />
                )}
                {isQuickLoginEnabled
                  ? 'غیرفعال‌سازی ورود سریع'
                  : 'فعال‌سازی ورود سریع با بیومتریک'}
              </button>
              <p className="text-[10px] text-[#6C7182]">
                وضعیت:{' '}
                <span className="font-bold">
                  {isQuickLoginEnabled ? 'فعال در این دستگاه' : 'غیرفعال'}
                </span>
              </p>
              {!isQuickLoginEnabled && (
                <p className="text-[10px] leading-5 text-[#6C7182]" role="status">
                  {platformAuthenticatorState === 'checking'
                    ? 'در حال بررسی سازگاری حسگر امنیتی دستگاه...'
                    : platformAuthenticatorState === 'unavailable'
                      ? 'برای فعال‌سازی، قفل صفحه یا اثر انگشت گوشی را فعال و از مرورگر امن و به‌روز استفاده کنید.'
                      : platformAuthenticatorState === 'unknown'
                        ? 'بررسی خودکار ممکن نشد؛ می‌توانید فعال‌سازی را امتحان کنید.'
                        : 'تأیید نهایی را گوشی با اثر انگشت، تشخیص چهره یا قفل صفحه انجام می‌دهد.'}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="rounded-[12px] bg-[#F4F4F7] p-4 text-sm text-[#6C7182]">
            برای مشاهدهٔ تنظیمات امنیتی ابتدا وارد حساب کاربری شوید.
          </p>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 4: FIGMA-MODELED SETTINGS SCREEN (تنظیمات)
  // =========================================================================
  if (screenView === 'settings') {
    return (
      <div
        data-eshragh-module="MyPage"
        data-eshragh-section="SettingsScreen"
        className="-mx-4 -mt-4 min-h-[calc(100dvh-140px)] bg-white px-5 pb-8 pt-4"
      >
        {hiddenMediaInputs}

        {/* Top Bar: Back Chevron + Centered Settings Title */}
        <div className="relative flex items-center justify-center pb-5">
          <button
            type="button"
            onClick={() => {
              setScreenView('profile');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="بازگشت به پروفایل"
            className="absolute start-0 flex h-10 w-10 items-center justify-center rounded-full text-[#181A2A] hover:bg-[#F4F4F7] transition-colors"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
          <h2 className="text-[17px] font-extrabold text-[#111322]">تنظیمات</h2>
        </div>

        <div className="space-y-5">
          {/* Section 1: Account (حساب کاربری) */}
          <section className="space-y-2">
            <h3 className="px-1 text-[13px] font-extrabold text-[#111322]">حساب کاربری</h3>
            <div className="rounded-[12px] bg-[#F4F4F7] px-3.5 py-2 space-y-0.5">
              <button
                type="button"
                onClick={openEditProfileScreen}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <User className="h-[19px] w-[19px] shrink-0 text-[#2E3142]" strokeWidth={1.8} />
                <span>ویرایش پروفایل و نام نمایشی</span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setScreenView('security');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
                >
                  <ShieldCheck
                    className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                    strokeWidth={1.8}
                  />
                  <span>تنظیمات امنیتی</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <ImageIcon
                  className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                  strokeWidth={1.8}
                />
                <span>تغییر تصویر کاور صفحه</span>
              </button>

              <button
                type="button"
                disabled={isVerifyingIdentity}
                onClick={() => {
                  if (identityVerified) {
                    onNotify(
                      'success',
                      'هویت شما تأیید شده است',
                      user?.phone ? `شماره ثبت‌شده: ${toPersianDigits(user.phone)}` : undefined
                    );
                    return;
                  }
                  onVerifyIdentity?.();
                }}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <Shield className="h-[19px] w-[19px] shrink-0 text-[#2E3142]" strokeWidth={1.8} />
                <span>
                  {isVerifyingIdentity
                    ? 'در حال تطبیق شاهکار...'
                    : identityVerified
                    ? 'امنیت و وضعیت احراز هویت'
                    : 'شروع احراز هویت شاهکار'}
                </span>
              </button>

              <button
                type="button"
                onClick={openEditProfileScreen}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <Users className="h-[19px] w-[19px] shrink-0 text-[#2E3142]" strokeWidth={1.8} />
                <span>مدیریت عضویت در گروه‌ها و تشکل‌ها</span>
              </button>
            </div>
          </section>

          {/* Section 2: Network & Communication (ارتباط و شبکه) */}
          <section className="space-y-2">
            <h3 className="px-1 text-[13px] font-extrabold text-[#111322]">ارتباط و هم‌افزایی</h3>
            <div className="rounded-[12px] bg-[#F4F4F7] px-3.5 py-2 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  if (onOpenDirect) {
                    onOpenDirect();
                  } else {
                    setActiveSheet('dm');
                  }
                }}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <MessageCircle
                  className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                  strokeWidth={1.8}
                />
                <span>پیام‌های دایرکت</span>
                {unreadDirectCount > 0 && (
                  <span className="ms-auto rounded-full bg-[#242760] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    {toPersianDigits(unreadDirectCount)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet('synergy')}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <Handshake
                  className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                  strokeWidth={1.8}
                />
                <span>ارسال پیشنهاد هم‌افزایی</span>
              </button>

              <button
                type="button"
                onClick={handleToggleFollow}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                {social.isFollowing ? (
                  <UserCheck
                    className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                    strokeWidth={1.8}
                  />
                ) : (
                  <UserPlus
                    className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                    strokeWidth={1.8}
                  />
                )}
                <span>{social.isFollowing ? 'لغو دنبال کردن پیش‌نمایش صفحه' : 'پیش‌نمایش دنبال کردن صفحه'}</span>
              </button>
            </div>
          </section>

          {/* Section 3: Support & About (پشتیبانی و راهنما) */}
          <section className="space-y-2">
            <h3 className="px-1 text-[13px] font-extrabold text-[#111322]">نسخه اپلیکیشن (PWA)</h3>
            <PwaSettingsInstallRow onNotify={onNotify} />
          </section>

          {/* Section 4: Support & About (پشتیبانی و راهنما) */}
          <section className="space-y-2">
            <h3 className="px-1 text-[13px] font-extrabold text-[#111322]">پشتیبانی و درباره اشراق</h3>
            <div className="rounded-[12px] bg-[#F4F4F7] px-3.5 py-2 space-y-0.5">
              <button
                type="button"
                onClick={() =>
                  onNotify(
                    'info',
                    'راهنمای گزارش سریع',
                    'در هر بخش از سامانه با کلیک راست یا نگه‌داشتن لمس به مدت ۷ ثانیه می‌توانید گزارش اشکال یا پیشنهاد ثبت کنید.'
                  )
                }
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <HelpCircle
                  className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                  strokeWidth={1.8}
                />
                <span>راهنما و پشتیبانی سامانه</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onNotify(
                    'info',
                    'قوانین و حریم خصوصی شبکه اشراق',
                    'تمامی اطلاعات کاربری و فعالیت‌های شما به‌صورت ایمن در دیتابیس مرکزی سامانه نگهداری می‌شود.'
                  )
                }
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <Info className="h-[19px] w-[19px] shrink-0 text-[#2E3142]" strokeWidth={1.8} />
                <span>قوانین و سیاست‌های سامانه</span>
              </button>
            </div>
          </section>

          {/* Section 4: Actions (عملیات) */}
          <section className="space-y-2">
            <h3 className="px-1 text-[13px] font-extrabold text-[#111322]">عملیات</h3>
            <div className="rounded-[12px] bg-[#F4F4F7] px-3.5 py-2 space-y-0.5">
              <button
                type="button"
                onClick={() => setActiveSheet('report')}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <Flag className="h-[19px] w-[19px] shrink-0 text-[#2E3142]" strokeWidth={1.8} />
                <span>گزارش مشکل یا تخلف</span>
              </button>

              <button
                type="button"
                onClick={onNavigateToAddActivity}
                className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
              >
                <PlusCircle
                  className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                  strokeWidth={1.8}
                />
                <span>ثبت فعالیت جدید</span>
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex h-[44px] w-full items-center gap-3.5 rounded-[8px] px-1.5 text-start text-[13px] font-semibold text-[#1D1F2E] hover:bg-black/[0.04] transition-colors"
                >
                  <LogOut
                    className="h-[19px] w-[19px] shrink-0 text-[#2E3142]"
                    strokeWidth={1.8}
                  />
                  <span>خروج از حساب کاربری</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: FIGMA-MODELED MAIN USER PROFILE SCREEN (صفحه من)
  // =========================================================================
  return (
    <div
      data-eshragh-module="MyPage"
      data-eshragh-section="ProfileMainScreen"
      className="-mx-4 -mt-4 min-h-[calc(100dvh-140px)] bg-white pb-6"
    >
      {hiddenMediaInputs}

      {/* =====================================================================
          HERO COVER BANNER + CONCENTRIC ARCHED WHITE DOME + RINGED AVATAR
         ===================================================================== */}
      <section aria-label="هدر صفحه شخصی" className="relative bg-white">
        {/* Full-bleed Top Cover Image / Architectural Gradient */}
        <div className="relative h-[136px] w-full overflow-hidden bg-[#1D2356]">
          {social.coverDataUrl ? (
            <img
              src={social.coverDataUrl}
              alt="تصویر کاور پروفایل"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="relative h-full w-full bg-gradient-to-br from-[#1C2152] via-[#273174] to-[#1A5A6C]">
              {/* Subtle architectural arches overlay echoing clean modern editorial cover */}
              <svg
                aria-hidden="true"
                viewBox="0 0 450 136"
                preserveAspectRatio="none"
                className="h-full w-full opacity-20"
              >
                <defs>
                  <linearGradient id="eshraghCoverGlow" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.6" />
                    <stop offset="100%" stopColor="#D4AF37" stopOpacity="0.1" />
                  </linearGradient>
                </defs>
                <circle cx="85" cy="24" r="80" fill="url(#eshraghCoverGlow)" />
                <circle cx="385" cy="95" r="95" fill="url(#eshraghCoverGlow)" />
                <path
                  d="M 40 136 L 40 58 Q 95 16 150 58 L 150 136 M 300 136 L 300 48 Q 355 10 410 48 L 410 136"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="1.2"
                  strokeOpacity="0.45"
                />
              </svg>
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/20" />

          {/* Subtle floating cover corner actions (Settings + Direct + Cover photo) */}
          <div className="absolute inset-x-3 top-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setScreenView('settings');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-label="تنظیمات صفحه من"
              title="تنظیمات"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md hover:bg-black/45 transition-colors"
            >
              <Settings className="h-[16px] w-[16px]" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (onOpenDirect) {
                    onOpenDirect();
                  } else {
                    setActiveSheet('dm');
                  }
                }}
                aria-label="پیام‌های دایرکت"
                title="پیام‌های دایرکت"
                className="relative flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md hover:bg-black/45 transition-colors"
              >
                <MessageCircle className="h-[15px] w-[15px]" />
                {unreadDirectCount > 0 && (
                  <span className="absolute -top-0.5 -end-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-red px-1 text-[9px] font-bold text-white tabular-nums">
                    {toPersianDigits(unreadDirectCount > 9 ? '۹+' : unreadDirectCount)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                aria-label="تغییر تصویر کاور"
                title="تغییر کاور"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-md hover:bg-black/45 transition-colors"
              >
                <Camera className="h-[15px] w-[15px]" />
              </button>
            </div>
          </div>

          {/* Exact Concentric Circular White Arch Cutout (center=(225,66), R=59, smooth r=22 fillets) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 450 68"
            className="pointer-events-none absolute bottom-0 left-1/2 h-[68px] w-[450px] max-w-none -translate-x-1/2"
          >
            <path
              d="M 0,68 L 146.51,68 A 22,22 0 0,0 167.83,51.43 A 59,59 0 0,1 282.17,51.43 A 22,22 0 0,0 303.49,68 L 450,68 L 450,70 L 0,70 Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>

        {/* Compact Centered Circular Avatar Concentric Inside the White Arch (96px box + 1.5px ring -> exact 9.5px uniform white band) */}
        <div className="relative -mt-[50px] flex flex-col items-center px-5">
          <button
            type="button"
            onClick={openEditProfileScreen}
            aria-label="مشاهده یا ویرایش عکس پروفایل"
            title="ویرایش پروفایل"
            className="relative h-[96px] w-[96px] rounded-full bg-white p-[3px] ring-[1.5px] ring-[#242760]/85 transition-transform active:scale-[0.98]"
          >
            {social.avatarDataUrl ? (
              <img
                src={social.avatarDataUrl}
                alt={`عکس پروفایل ${fullName}`}
                className="h-full w-full rounded-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full bg-brand-gradient text-2xl font-extrabold text-white">
                {initials}
              </div>
            )}
          </button>

          {/* Compact Centered Identity Block: Name + Role · Location on one clean line */}
          <div className="mt-1.5 flex flex-col items-center text-center">
            <button
              type="button"
              onClick={openEditProfileScreen}
              title="برای ویرایش نام کلیک کنید"
              className="group inline-flex items-center gap-1"
            >
              <h2 className="text-[17px] font-extrabold leading-tight text-[#242760] group-hover:underline">
                {fullName}
              </h2>
            </button>

            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[11.5px] font-medium text-[#64697B]">
              {primaryRoleSubtitle && (
                <>
                  <span>{primaryRoleSubtitle}</span>
                  <span aria-hidden="true" className="text-[#C5C8D4]">
                    ·
                  </span>
                </>
              )}
              <span className="inline-flex items-center gap-0.5 text-[#5A5F72]">
                <MapPin className="h-3 w-3 fill-[#5A5F72] text-white shrink-0" />
                {user?.province?.trim() ? (
                  <span>{locationDisplay}</span>
                ) : (
                  <bdi dir="ltr">@{social.username}</bdi>
                )}
              </span>
            </div>
          </div>

          {/* Compact 3-Column Centered Metrics Row */}
          <div className="mt-2.5 grid w-full max-w-[270px] grid-cols-3 gap-1 text-center tabular-nums">
            <div className="flex flex-col items-center">
              <span className="text-[18px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(activeProfileCards.length)}
              </span>
              <span className="text-[10.5px] font-medium text-[#757B8C]">فعالیت‌ها</span>
            </div>

            <div className="flex flex-col items-center">
              <span className="text-[18px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(social.followersCount)}
              </span>
              <span className="text-[10.5px] font-medium text-[#757B8C]">دنبال‌کننده</span>
            </div>

            <div className="flex flex-col items-center">
              <span className="text-[18px] font-extrabold leading-tight text-[#242760]">
                {toPersianDigits(aggregated.envLinks.length)}
              </span>
              <span className="text-[10.5px] font-medium text-[#757B8C]">محیط‌ها</span>
            </div>
          </div>
        </div>

        {/* Profile Actions, Role-Skills, Primary Environment & Groups (Directly below stats) */}
        <section
          aria-label="مهارت‌ها و پیوندهای صفحه من"
          className="mt-3 px-4 space-y-2"
        >
          {/* Quick Interactive Social Actions Bar */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={handleToggleFollow}
              aria-pressed={social.isFollowing}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] px-1.5 py-1.5 text-[11px] font-bold transition-colors ${
                social.isFollowing
                  ? 'bg-[#242760] text-white'
                  : 'bg-[#F4F4F7] text-[#242760] hover:bg-[#EAEBF2]'
              }`}
            >
              {social.isFollowing ? (
                <UserCheck className="h-4 w-4 shrink-0" />
              ) : (
                <UserPlus className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate leading-none">
                {social.isFollowing ? 'دنبال شده' : 'فالو کردن'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenDirect) {
                  onOpenDirect();
                } else {
                  setActiveSheet('dm');
                }
              }}
              className="relative flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] bg-[#F4F4F7] px-1.5 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span className="truncate leading-none">دایرکت</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet('synergy')}
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] bg-[#F4F4F7] px-1.5 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <Handshake className="h-4 w-4 shrink-0 text-brand-gold" />
              <span className="truncate leading-none">هم‌افزایی</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScreenView('settings');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-[11px] bg-[#F4F4F7] px-1.5 py-1.5 text-[11px] font-bold text-[#242760] hover:bg-[#EAEBF2] transition-colors"
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span className="truncate leading-none">تنظیمات</span>
            </button>
          </div>

          {/* Role-Skills Section */}
          <div className="space-y-1.5 rounded-[11px] bg-[#F4F4F7] p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#111322]">
              <span className="inline-flex items-center gap-1.5">
                <Award className="h-4 w-4 text-brand-gold" />
                <span>نقش-مهارت‌های من</span>
              </span>
            </div>

            {resolvedRoleSkills.length === 0 ? (
              <p className="text-xs font-normal text-[#6C7182]">
                نقش-مهارت‌های شما پس از ثبت اولین فعالیت هوشمند به‌صورت خودکار اینجا نمایش داده
                می‌شود.
              </p>
            ) : (
              <RoleSkillsCarousel
                items={resolvedRoleSkills}
                evaluations={skillEvaluations}
                onSelect={(rs) => setSelectedRoleSkill(rs)}
              />
            )}
          </div>

          {/* Multi-Channel Validity & Pre-Expiry Renewal Notifications (Carousels when > 1) */}
          {(actionableRenewalNotifications.length > 0 || visibleInfoNotifications.length > 0) && (
            <div className="space-y-2.5">
              {actionableRenewalNotifications.length > 0 && (() => {
                const total = actionableRenewalNotifications.length;
                const safeIdx = Math.min(actionNotifIdx, total - 1);
                const notif = actionableRenewalNotifications[safeIdx];
                const cleanMessage = (notif.messageFa || '')
                  .replace(/https?:\/\/\S+/gi, '')
                  .replace(/:\s*$/, '')
                  .trim();
                return (
                  <div className="overflow-hidden rounded-[12px] border border-amber-300 bg-amber-50 p-3 text-xs space-y-2.5 shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-extrabold text-amber-950 min-w-0">
                        <Bell className="h-4 w-4 shrink-0 text-amber-700" />
                        <span className="truncate">استعلام استمرار فعالیت ({notif.skillName})</span>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-200/80 px-2 py-0.5 text-[9.5px] font-bold text-amber-950">
                        درون‌برنامه‌ای · پیامک · ربات
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-5 text-amber-950 break-words [overflow-wrap:anywhere]">
                      {cleanMessage}
                    </p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={respondingNotifId === notif.id}
                        onClick={() => handleNotificationYes(notif)}
                        className="flex h-9 flex-1 items-center justify-center gap-1 rounded-[9px] bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>اعلام وضعیت و تمدید</span>
                      </button>
                      <button
                        type="button"
                        disabled={respondingNotifId === notif.id}
                        onClick={() => void handleNotificationNo(notif)}
                        className="flex h-9 flex-1 items-center justify-center gap-1 rounded-[9px] border border-rose-300 bg-white px-3 text-xs font-extrabold text-rose-700 hover:bg-rose-50 transition-colors"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>اتمام فعالیت</span>
                      </button>
                    </div>
                    {total > 1 && (
                      <div className="flex items-center justify-between border-t border-amber-200/80 pt-2">
                        <button
                          type="button"
                          onClick={() => setActionNotifIdx((safeIdx - 1 + total) % total)}
                          aria-label="اعلان قبلی"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                        <div className="flex items-center gap-1.5">
                          {actionableRenewalNotifications.map((n, i) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => setActionNotifIdx(i)}
                              aria-label={`اسلاید ${i + 1}`}
                              className={`h-1.5 rounded-full transition-all ${
                                i === safeIdx ? 'w-4 bg-amber-700' : 'w-1.5 bg-amber-300'
                              }`}
                            />
                          ))}
                          <span className="ms-1 text-[10px] font-bold text-amber-900 tabular-nums">
                            {toPersianDigits(safeIdx + 1)} / {toPersianDigits(total)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActionNotifIdx((safeIdx + 1) % total)}
                          aria-label="اعلان بعدی"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {visibleInfoNotifications.length > 0 && (() => {
                const total = visibleInfoNotifications.length;
                const safeIdx = Math.min(infoNotifIdx, total - 1);
                const notif = visibleInfoNotifications[safeIdx];
                return (
                  <div className="overflow-hidden rounded-[12px] border border-sky-200 bg-sky-50/85 p-3 text-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-sky-950">
                        <CalendarClock className="h-4 w-4 shrink-0 text-sky-700" />
                        <span>اعلام مدت اعتبار مهارتی</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDismissInfoNotif(notif.id)}
                        aria-label="بستن اعلان"
                        className="flex h-6 w-6 items-center justify-center rounded-full text-sky-700 hover:bg-sky-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] leading-5 text-sky-900 break-words [overflow-wrap:anywhere]">
                      {(notif.messageFa || '').replace(/https?:\/\/\S+/gi, '').trim()}
                    </p>
                    <div className="text-[9.5px] font-medium text-sky-700">
                      اطلاع‌رسانی‌شده در: اعلان درون نرم‌افزاری، پیامک و ربات شبکه‌های اجتماعی
                    </div>
                    {total > 1 && (
                      <div className="flex items-center justify-between border-t border-sky-200/80 pt-2">
                        <button
                          type="button"
                          onClick={() => setInfoNotifIdx((safeIdx - 1 + total) % total)}
                          aria-label="اطلاعیه قبلی"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-sky-300 bg-white text-sky-900 hover:bg-sky-100"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                        <div className="flex items-center gap-1.5">
                          {visibleInfoNotifications.map((n, i) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => setInfoNotifIdx(i)}
                              aria-label={`اسلاید ${i + 1}`}
                              className={`h-1.5 rounded-full transition-all ${
                                i === safeIdx ? 'w-4 bg-sky-700' : 'w-1.5 bg-sky-300'
                              }`}
                            />
                          ))}
                          <span className="ms-1 text-[10px] font-bold text-sky-900 tabular-nums">
                            {toPersianDigits(safeIdx + 1)} / {toPersianDigits(total)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInfoNotifIdx((safeIdx + 1) % total)}
                          aria-label="اطلاعیه بعدی"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-sky-300 bg-white text-sky-900 hover:bg-sky-100"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Activity Environments Carousel */}
          <div className="space-y-2 rounded-[11px] bg-[#F4F4F7] p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#111322]">
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="h-4 w-4 text-[#242760]" />
                <span>محیط‌های فعالیت واقعی</span>
              </span>
              {aggregated.envLinks.length > 1 && (
                <span className="text-[10px] font-bold text-[#6C7182] tabular-nums">
                  {toPersianDigits(Math.min(envSlideIdx, aggregated.envLinks.length - 1) + 1)} /{' '}
                  {toPersianDigits(aggregated.envLinks.length)}
                </span>
              )}
            </div>

            {(() => {
              const sortedEnvs = [...aggregated.envLinks].sort(
                (a, b) => Number(Boolean(b.verified)) - Number(Boolean(a.verified))
              );

              if (sortedEnvs.length === 0) {
                return (
                  <p className="text-xs font-normal text-[#6C7182]">
                    هنوز لینکی به محیط فعالیت واقعی (کانال، سایت یا صفحه شبکه اجتماعی) متصل نشده
                    است.
                  </p>
                );
              }

              const total = sortedEnvs.length;
              const safeIdx = Math.min(envSlideIdx, total - 1);
              const activeEnv = sortedEnvs[safeIdx];

              return (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    {total > 1 && (
                      <button
                        type="button"
                        onClick={() => setEnvSlideIdx((safeIdx - 1 + total) % total)}
                        aria-label="محیط قبلی"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#DFDFEA] bg-white text-[#242760] hover:bg-[#FAFBFD]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    )}

                    <a
                      href={activeEnv.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[10px] bg-white px-3 py-2.5 text-xs font-bold text-[#242760] shadow-2xs hover:bg-[#FAFBFD]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#F4F4F7] text-[#242760]">
                        {renderPlatformIcon(activeEnv.platform, 'h-4 w-4')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{activeEnv.title}</div>
                        <div className="text-[10px] font-normal text-[#757B8C] truncate">
                          {activeEnv.platformLabel} ·{' '}
                          <bdi dir="ltr">{activeEnv.handleOrDomain}</bdi>
                        </div>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#757B8C]" />
                    </a>

                    {total > 1 && (
                      <button
                        type="button"
                        onClick={() => setEnvSlideIdx((safeIdx + 1) % total)}
                        aria-label="محیط بعدی"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#DFDFEA] bg-white text-[#242760] hover:bg-[#FAFBFD]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {total > 1 && (
                    <div className="flex items-center justify-center gap-1">
                      {sortedEnvs.slice(0, 10).map((envItem, i) => (
                        <button
                          key={envItem.url || i}
                          type="button"
                          onClick={() => setEnvSlideIdx(i)}
                          aria-label={`محیط ${i + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            i === safeIdx ? 'w-4 bg-[#242760]' : 'w-1.5 bg-[#C8CBD9]'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Groups & Organizations Membership */}
          <div className="space-y-1.5 rounded-[11px] bg-[#F4F4F7] p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#111322]">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-[#242760]" />
                <span>عضویت در گروه‌ها و تشکل‌ها</span>
              </span>
              <button
                type="button"
                onClick={openEditProfileScreen}
                className="text-[11px] font-bold text-[#242760] underline underline-offset-4"
              >
                ویرایش
              </button>
            </div>

            {social.groups.length === 0 ? (
              <p className="text-xs font-normal text-[#6C7182]">
                هنوز عضویتی در گروه یا تشکلی ثبت نشده است.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {social.groups.map((grp) => {
                  const isOfficialOrg = resolveGroupProfile(grp).entityKind === 'official_org';
                  return (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => onOpenGroupProfile?.(grp)}
                      title={isOfficialOrg ? 'تشکل رسمی' : 'گروه'}
                      className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-semibold text-[#242760] shadow-2xs transition-colors cursor-pointer ${
                        isOfficialOrg
                          ? 'bg-ui-gold-soft/75 hover:bg-ui-gold-soft'
                          : 'bg-white hover:bg-[#ECEEF6]'
                      }`}
                    >
                      {isOfficialOrg ? (
                        <OfficialOrgIcon className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                      ) : (
                        <Users className="h-3.5 w-3.5 shrink-0 text-[#242760]" />
                      )}
                      <span>{grp}</span>
                      <ChevronLeft className="h-3 w-3 shrink-0 text-[#757B8C]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Horizontal 2-Tab Switcher over Full-Width Hairline Divider (Figma Style) */}
        <div className="mt-3.5 border-b border-[#E6E7EE] px-5">
          <div className="grid grid-cols-2">
            <button
              type="button"
              onClick={() => setActiveTab('grid')}
              className={`relative inline-flex items-center justify-center gap-1.5 pb-2.5 text-center text-[13px] transition-colors ${
                activeTab === 'grid'
                  ? 'font-extrabold text-[#242760]'
                  : 'font-semibold text-[#8E93A4] hover:text-[#242760]/75'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>فعالیت‌ها</span>
              {activeTab === 'grid' && (
                <span className="absolute bottom-0 left-1/2 h-[2.5px] w-20 -translate-x-1/2 rounded-full bg-[#242760]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`relative inline-flex items-center justify-center gap-1.5 pb-2.5 text-center text-[13px] transition-colors ${
                activeTab === 'details'
                  ? 'font-extrabold text-[#242760]'
                  : 'font-semibold text-[#8E93A4] hover:text-[#242760]/75'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>نمای کامل و آمار</span>
              {activeTab === 'details' && (
                <span className="absolute bottom-0 left-1/2 h-[2.5px] w-24 -translate-x-1/2 rounded-full bg-[#242760]" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACTIVITIES GALLERY & DETAILED VIEW WITH GROWTH CHARTS
         ===================================================================== */}
      <section aria-label="فعالیت‌های صفحه من" className="px-4 pt-4 space-y-3.5">
        {ownerProfileCards.length === 0 ? (
          <div className="rounded-[14px] bg-[#F4F4F7] p-6 text-center space-y-2.5">
            <Sparkles className="mx-auto h-7 w-7 text-[#242760]" />
            <div className="text-sm font-bold text-[#242760]">
              هنوز کارت فعالیتی در صفحه شما منتشر نشده است
            </div>
            <p className="text-xs leading-6 text-[#6C7182]">
              از دکمه «افزودن فعالیت» لینک‌ها و پیوست‌های رسانه‌ای خود را ثبت کنید تا در گالری
              فعالیت‌های صفحه شما نمایش داده شود.
            </p>
            <button
              type="button"
              onClick={onNavigateToAddActivity}
              className="mt-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#242760] px-4 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>ثبت اولین فعالیت</span>
            </button>
          </div>
        ) : activeTab === 'grid' ? (
          /* 3-Column Rounded Visual Grid matching Figma Photos Grid */
          <div className="grid grid-cols-3 gap-2">
            {ownerProfileCards.map((card, idx) => {
              const grad = COVER_FALLBACK_GRADIENTS[idx % COVER_FALLBACK_GRADIENTS.length];
              const firstPlatform = card.environments[0]?.platform;
              const cardEvals = findEvaluationsForCard(card, skillEvaluations).filter((e) =>
                ['A', 'B', 'C'].includes(e.grade)
              );
              const primaryEval = cardEvals[0] || null;
              const primaryLc = primaryEval ? computeEvaluationLifecycle(primaryEval) : null;
              const isArchived = Boolean(card.archivedAt);
              const isStagnant =
                card.lifecycleStatus === 'stagnant_closed' || Boolean(primaryLc?.isStagnantClosed);

              return (
                <div
                  key={card.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setOpenRenewalFormOnCard(false);
                    setInitialRenewalItemId(null);
                    setSelectedCardId(card.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setOpenRenewalFormOnCard(false);
                      setInitialRenewalItemId(null);
                      setSelectedCardId(card.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`group relative aspect-[3/3.6] w-full cursor-pointer overflow-hidden rounded-[12px] bg-[#F4F4F7] text-start shadow-xs ring-1 transition-transform active:scale-[0.98] ${
                    isArchived
                      ? 'opacity-80 grayscale-[45%] ring-amber-400/70'
                      : isStagnant
                        ? 'opacity-70 grayscale-[35%] ring-black/5'
                        : 'ring-black/5'
                  }`}
                >
                  {isArchived ? (
                    <span className="absolute top-1.5 start-1.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-amber-600/95 px-1.5 py-0.5 text-[8.5px] font-extrabold text-white shadow-xs">
                      <Archive className="h-2.5 w-2.5" />
                      آرشیو شده
                    </span>
                  ) : isStagnant ? (
                    <span className="absolute top-1.5 start-1.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-rose-600/95 px-1.5 py-0.5 text-[8.5px] font-extrabold text-white shadow-xs">
                      <XCircle className="h-2.5 w-2.5" />
                      راکد / بسته
                    </span>
                  ) : primaryLc ? (
                    <span
                      className={`absolute top-1.5 start-1.5 z-10 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[8.5px] font-extrabold text-white shadow-xs tabular-nums ${
                        primaryLc.needsRenewalAction ? 'bg-amber-500/95' : 'bg-emerald-600/90'
                      }`}
                    >
                      <CalendarClock className="h-2.5 w-2.5" />
                      {toPersianDigits(primaryLc.remainingDays)} روز فعال
                    </span>
                  ) : null}

                  {/* Quick Archive & Delete Controls */}
                  <div
                    className="absolute top-1.5 end-1.5 z-20 flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleArchiveCard(card)}
                      aria-label={isArchived ? `خروج از آرشیو ${card.title}` : `آرشیو کردن ${card.title}`}
                      title={isArchived ? 'خروج از آرشیو و فعال‌سازی مجدد' : 'آرشیو کردن کارت (مخفی از دیگران)'}
                      className={`flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-xs shadow-xs transition-colors ${
                        isArchived
                          ? 'bg-amber-500 text-white hover:bg-amber-600'
                          : 'bg-black/45 text-white hover:bg-amber-600'
                      }`}
                    >
                      {isArchived ? (
                        <ArchiveRestore className="h-3 w-3" />
                      ) : (
                        <Archive className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteCard(card)}
                      aria-label={`حذف کارت ${card.title}`}
                      title="حذف کارت فعالیت"
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs shadow-xs hover:bg-rose-600 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  {card.coverImageDataUrl ? (
                    <img
                      src={card.coverImageDataUrl}
                      alt={card.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${grad} p-2.5 pt-8 text-white`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15 backdrop-blur-xs">
                          {firstPlatform ? (
                            renderPlatformIcon(firstPlatform, 'h-3.5 w-3.5 text-white')
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-white" />
                          )}
                        </span>
                        <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold tabular-nums">
                          {toPersianDigits(card.environments.length)} محیط
                        </span>
                      </div>
                      <div>
                        <div className="line-clamp-2 text-[11px] font-extrabold leading-4">
                          {card.title}
                        </div>
                        <div className="mt-1 line-clamp-1 text-[9px] text-white/80">
                          {card.detectedRole || card.roleHint || 'فعالیت رسانه‌ای'}
                        </div>
                      </div>
                    </div>
                  )}

                  {card.coverImageDataUrl && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-2 pt-6">
                      <div className="line-clamp-2 text-[10px] font-bold leading-3.5 text-white">
                        {card.title}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick + Add Activity Tile inside the 3-column grid */}
            <button
              type="button"
              onClick={onNavigateToAddActivity}
              className="flex aspect-[3/3.6] w-full flex-col items-center justify-center gap-1.5 rounded-[12px] border border-dashed border-[#242760]/30 bg-[#F4F4F7] p-2 text-center text-[#242760] hover:bg-[#ECEEF6] transition-colors"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#242760] text-white shadow-xs">
                <Plus className="h-5 w-5" />
              </span>
              <span className="text-[10px] font-bold">فعالیت جدید</span>
            </button>
          </div>
        ) : (
          /* Detailed Activity Cards + Metrics Growth Charts */
          <div className="space-y-3.5">
            {(() => {
              const trackedEnvs = activeProfileCards.flatMap((card) =>
                card.environments
                  .map((env) => {
                    const m = env.metrics || card.channelMetrics;
                    const history = getNormalizedMetricsHistory(m, env.id);
                    return history.length > 0 ? { env, history } : null;
                  })
                  .filter(
                    (
                      x
                    ): x is {
                      env: (typeof card.environments)[number];
                      history: ReturnType<typeof getNormalizedMetricsHistory>;
                    } => Boolean(x)
                  )
              );
              if (trackedEnvs.length === 0) return null;
              return (
                <div className="space-y-2.5">
                  {trackedEnvs.slice(0, 2).map(({ env, history }) => (
                    <MetricsGrowthChart
                      key={env.id}
                      history={history}
                      title={`روند رشد ${env.title}`}
                      compact
                    />
                  ))}
                </div>
              );
            })()}

            <div className="space-y-3">
              {ownerProfileCards.map((card) => {
                const cardRoles =
                  card.detectedRoles && card.detectedRoles.length > 0
                    ? card.detectedRoles
                    : [card.detectedRole || card.roleHint || 'کنشگر رسانه‌ای'];
                const cardEvals = findEvaluationsForCard(card, skillEvaluations).filter((e) =>
                  ['A', 'B', 'C'].includes(e.grade)
                );
                const primaryEval = cardEvals[0] || null;
                const primaryLc = primaryEval ? computeEvaluationLifecycle(primaryEval) : null;
                const isArchived = Boolean(card.archivedAt);
                const isStagnant =
                  card.lifecycleStatus === 'stagnant_closed' || Boolean(primaryLc?.isStagnantClosed);

                return (
                  <article
                    key={card.id}
                    onClick={() => {
                      setOpenRenewalFormOnCard(false);
                      setInitialRenewalItemId(null);
                      setSelectedCardId(card.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenRenewalFormOnCard(false);
                        setInitialRenewalItemId(null);
                        setSelectedCardId(card.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className={`cursor-pointer rounded-[14px] border bg-white p-3.5 space-y-3 transition-colors ${
                      isArchived
                        ? 'border-amber-300/80 bg-amber-50/25 opacity-90'
                        : isStagnant
                          ? 'border-rose-200 bg-rose-50/30 opacity-85'
                          : 'border-[#E6E7EE] hover:border-[#242760]/40'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-medium text-[#757B8C] tabular-nums">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>
                            {card.source === 'ai_approved'
                              ? 'تأییدشده از پیشنهاد هوشمند'
                              : 'تکمیل و منتشرشده توسط کاربر'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {toPersianDigits(cardRoles.length)} نقش ·{' '}
                            {toPersianDigits(card.detectedSkills.length)} مهارت ·{' '}
                            {toPersianDigits(card.environments.length)} محیط
                          </span>
                        </div>

                        {isArchived ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                            <Archive className="h-3 w-3" />
                            آرشیو شده (مخفی از دیگران)
                          </span>
                        ) : isStagnant ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                            <XCircle className="h-3 w-3" />
                            راکد و بسته‌شده
                          </span>
                        ) : primaryLc ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              primaryLc.needsRenewalAction
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            <CalendarClock className="h-3 w-3" />
                            فعال تا {toPersianDigits(primaryLc.remainingDays)} روز دیگر
                          </span>
                        ) : null}
                      </div>
                      <h4 className="text-[14px] font-bold text-[#242760] leading-6">
                        {card.title}
                      </h4>
                    </div>

                    {card.coverImageDataUrl && (
                      <ActivityCoverPreview
                        src={card.coverImageDataUrl}
                        title={card.title}
                        heightClassName="h-40"
                        onZoom={(src, title) => setLightboxImage({ src, title })}
                      />
                    )}

                    <p className="text-xs font-normal text-[#2D3142] leading-6 line-clamp-3">
                      {card.summary}
                    </p>

                    <ActivityCardSpecs card={card} showSkillsInline />

                    {card.environments.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                        {card.environments.map((env) => (
                          <a
                            key={env.id}
                            href={env.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex min-h-[30px] items-center gap-1.5 font-medium text-[#242760] hover:underline"
                          >
                            {renderPlatformIcon(
                              env.platform,
                              'h-3.5 w-3.5 text-brand-tertiary shrink-0'
                            )}
                            <span className="font-bold">{env.platformLabel}</span>
                            <bdi dir="ltr" className="max-w-[130px] truncate text-[#757B8C]">
                              {env.handleOrDomain}
                            </bdi>
                            <ExternalLink className="h-3 w-3 shrink-0 text-[#757B8C]" />
                          </a>
                        ))}
                      </div>
                    )}

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEEF4] pt-2.5 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOpenRenewalFormOnCard(false);
                          setInitialRenewalItemId(null);
                          setSelectedCardId(card.id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1.5 font-bold text-[#242760] hover:underline"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>مشاهده جزئیات و ویرایش</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleArchiveCard(card)}
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border px-2.5 text-[11px] font-bold transition-colors ${
                            isArchived
                              ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              : 'border-[#DCE0EC] bg-[#F8F9FC] text-[#242760] hover:bg-[#ECEEF6]'
                          }`}
                        >
                          {isArchived ? (
                            <>
                              <ArchiveRestore className="h-3.5 w-3.5" />
                              <span>خروج از آرشیو</span>
                            </>
                          ) : (
                            <>
                              <Archive className="h-3.5 w-3.5" />
                              <span>آرشیو</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteCard(card)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border border-rose-200 bg-rose-50/70 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* =====================================================================
          INTERACTIVE MODALS (DM, SYNERGY, REPORT)
         ===================================================================== */}
      {activeSheet === 'dm' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242760]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dm-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-white px-4 py-3.5">
              <div className="flex items-center gap-2">
                <MessageCircle className="h-5 w-5 text-[#242760]" />
                <h3 id="dm-sheet-title" className="text-sm font-bold text-[#242760]">
                  ارسال پیام دایرکت به {fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[12px] text-[#757B8C] hover:bg-[#F4F4F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {social.directMessages.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {social.directMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-[12px] bg-[#F4F4F7] px-3 py-2 text-xs text-[#242760]"
                    >
                      <p className="font-medium">{msg.text}</p>
                      <div className="mt-1 text-[10px] text-[#757B8C] text-end">{msg.sentAt}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-[12px] bg-[#F4F4F7] p-3 text-xs text-[#6C7182]">
                  پیام خود را برای گفت‌وگو با <strong className="text-[#242760]">{fullName}</strong>{' '}
                  (<bdi dir="ltr">@{social.username}</bdi>) بنویسید.
                </p>
              )}

              <form onSubmit={handleSendDirectMessage} className="space-y-3">
                <textarea
                  rows={3}
                  value={dmInput}
                  onChange={(e) => setDmInput(e.target.value)}
                  placeholder="متن پیام دایرکت خود را بنویسید..."
                  className="w-full rounded-[12px] border border-[#DFDFEA] bg-white p-3 text-xs text-[#222437]"
                />
                <button
                  type="submit"
                  disabled={!dmInput.trim()}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#242760] px-4 text-sm font-bold text-white disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>ارسال پیام</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {activeSheet === 'synergy' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242760]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="synergy-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-white px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Handshake className="h-5 w-5 text-brand-gold" />
                <h3 id="synergy-sheet-title" className="text-sm font-bold text-[#242760]">
                  پیشنهاد هم‌افزایی
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[12px] text-[#757B8C] hover:bg-[#F4F4F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSendSynergy} className="p-4 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#242760]">
                  محور هم‌افزایی را انتخاب کنید
                </div>
                {synergyTopics.map((topic) => {
                  const selected = selectedSynergyTopic === topic;
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSelectedSynergyTopic(topic)}
                      className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-[10px] border px-3 text-xs text-start ${
                        selected
                          ? 'border-[#242760] bg-[#F4F4F7] font-bold text-[#242760]'
                          : 'border-[#DFDFEA] bg-white font-medium text-[#222437]'
                      }`}
                    >
                      <span>{topic}</span>
                      {selected && <Check className="h-4 w-4 shrink-0 text-[#242760]" />}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={2}
                value={synergyNote}
                onChange={(e) => setSynergyNote(e.target.value)}
                placeholder="توضیح کوتاه درباره طرح پیشنهادی (اختیاری)..."
                className="w-full rounded-[10px] border border-[#DFDFEA] bg-white p-3 text-xs text-[#222437]"
              />

              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#242760] px-4 text-sm font-bold text-white"
              >
                <Handshake className="h-4 w-4" />
                <span>ارسال پیشنهاد هم‌افزایی</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {activeSheet === 'report' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#242760]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSheet(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-white px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Flag className="h-5 w-5 text-status-red" />
                <h3 id="report-sheet-title" className="text-sm font-bold text-[#242760]">
                  گزارش تخلف صفحه
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheet(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[12px] text-[#757B8C] hover:bg-[#F4F4F7]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSendReport} className="p-4 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#242760]">علت گزارش را انتخاب کنید</div>
                {reportReasons.map((reason) => {
                  const selected = selectedReportReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedReportReason(reason)}
                      className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-[10px] border px-3 text-xs text-start ${
                        selected
                          ? 'border-status-red bg-ui-red-soft font-bold text-status-red'
                          : 'border-[#DFDFEA] bg-white font-medium text-[#222437]'
                      }`}
                    >
                      <span>{reason}</span>
                      {selected && <Check className="h-4 w-4 shrink-0 text-status-red" />}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={2}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="توضیحات تکمیلی برای تیم بررسی (اختیاری)..."
                className="w-full rounded-[10px] border border-[#DFDFEA] bg-white p-3 text-xs text-[#222437]"
              />

              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-status-red px-4 text-sm font-bold text-white"
              >
                <Flag className="h-4 w-4" />
                <span>ثبت گزارش تخلف</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {selectedRoleSkill && (
        <RoleSkillDetailModal
          roleSkill={selectedRoleSkill}
          onClose={() => setSelectedRoleSkill(null)}
          onSelectActivity={(act) => {
            setSelectedCardId(act.cardId);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        src={lightboxImage?.src || null}
        title={lightboxImage?.title || ''}
        subtitle={`${fullName} · @${social.username}`}
        onClose={() => setLightboxImage(null)}
      />

      <ActivityCardDeleteModal
        card={pendingDeleteCard}
        isDeleting={isDeletingCard}
        onClose={() => setPendingDeleteCard(null)}
        onConfirmDelete={(cardToDelete) => void handleConfirmDeleteCard(cardToDelete)}
        onArchiveInstead={(cardToArchive) => {
          setPendingDeleteCard(null);
          handleToggleArchiveCard(cardToArchive);
        }}
      />
    </div>
  );
};
