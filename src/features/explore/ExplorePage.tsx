import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bookmark,
  Calendar,
  Check,
  ChevronLeft,
  Edit3,
  ExternalLink,
  Handshake,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  Send,
  Star,
  X,
} from 'lucide-react';
import { ActivityCardSpecs } from '../../components/activity/ActivityCardSpecs';
import { ActivityCoverPreview } from '../../components/activity/ActivityCoverPreview';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { ImageLightboxModal } from '../../components/media/ImageLightboxModal';
import { ExploreFeedSkeleton } from '../../components/feedback/PageSkeletons';
import { EXPERIENCE_OPTIONS, PARTICIPATION_OPTIONS } from '../../data/activity-catalog';
import {
  EXPLORE_FILTERS,
  ExploreActivityItem,
  ExploreComment,
  ExploreFilterId,
  SynergyRequester,
} from '../../data/explore-activities';
import { toPersianDigits } from '../../lib/normalization';
import {
  getAccountScopeKey,
  readScopedStorage,
  STORAGE_KEYS,
  writeScopedStorage,
} from '../../lib/storage';
import {
  ExplorePeerEvaluationRecord,
  fetchPublicExploreSnapshotFromDb,
  getCachedExploreSavesByCardId,
  getCachedExploreSnapshot,
  PublicExploreFeedEntry,
  PublicExploreProfileEntry,
  PublicExploreSkillEvaluation,
} from '../../services/state-sync.service';
import { getReferenceCatalogList } from '../../services/catalog.service';
import { ActivityRecord, ProfileActivityCard } from '../../types/activity';
import { UserProfile } from '../../types/user';
import { isSocialOrMessengerPlatform } from '../activity-registration/ChannelMetricsDetectorModal';
import {
  formatPersianMetric,
  renderPlatformIcon,
} from '../activity-registration/LinkActivityIntroSection';
import { ActivityDetailPage } from '../my-page/ActivityDetailPage';
import {
  ExploreEnvironmentsTab,
  ExploreGroupsTab,
  ExploreProductsTab,
  ExploreProfilesTab,
  ExploreRoleSkillsTab,
  ExploreSynergyTab,
  extractEnvironmentsFromActivities,
  extractGroupsFromExplore,
  extractProductsFromActivities,
  extractRoleSkillsFromActivities,
} from './ExploreDiscoveryTabs';
import {
  EXPLORE_TABS_META,
  ExploreTabId,
  ExploreTabsBar,
  parseExploreTabFromUrl,
  syncExploreTabToUrl,
} from './ExploreTabsBar';
import { ExploreUserProfilePage } from './ExploreUserProfilePage';

interface ExplorePageProps {
  user: UserProfile | null;
  activity: ActivityRecord;
  initialProfileUsername?: string | null;
  onSelectedProfileChange?: (username: string | null) => void;
  onChangeActivity?: (next: ActivityRecord) => void;
  onOpenMyPage?: () => void;
  onOpenGroupProfile?: (groupName: string) => void;
  onOpenDirectWithUser?: (peer: {
    username: string;
    fullName: string;
    initials: string;
    subtitle?: string;
    groupName?: string;
    isVerified?: boolean;
  }) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

interface StoredExploreInteractions {
  followedUsernames: string[];
  savedItemIds: string[];
  collaboratedCardIds: string[];
  commentsByItemId: Record<string, ExploreComment[]>;
  ratingsByItemId: Record<string, { score: number; criteria: string[] }>;
}

const FALLBACK_EVALUATION_CRITERIA = [
  'محتوای اثرگذار و دقیق',
  'تداوم و نظم در انتشار',
  'خلاقیت در قالب رسانه‌ای',
  'پاسخگویی و تعامل سازنده',
];

function inferFilterGroupsFromCard(card: ProfileActivityCard): ExploreFilterId[] {
  const groups = new Set<ExploreFilterId>();
  const cats = new Set(card.categories || []);
  const textBlob = [
    card.title,
    card.summary,
    card.detectedRole,
    ...(card.detectedRoles || []),
    card.detectedSpecialty || '',
    ...(card.detectedSkills || []),
    ...(card.contentTopics || []),
  ].join(' ');

  if (
    cats.has('media_content') ||
    cats.has('religious_propagation') ||
    cats.has('religious_research') ||
    /تبیین|شبهات|معارف|نویسند|پژوهش/.test(textBlob)
  ) {
    groups.add('content_tabyin');
  }
  if (
    cats.has('graphic_design') ||
    cats.has('art_production') ||
    /گرافیک|پوستر|موشن|تصویرساز/.test(textBlob)
  ) {
    groups.add('design_motion');
  }
  if (cats.has('film_documentary') || /فیلم|مستند|پادکست|گوینده|تدوین/.test(textBlob)) {
    groups.add('film_podcast');
  }
  if (
    cats.has('programming_tech') ||
    cats.has('social_media_mgmt') ||
    /برنامه‌نویس|فناوری|وب|بات|ادمین/.test(textBlob)
  ) {
    groups.add('tech_media');
  }
  if (
    card.audiences.includes('family') ||
    card.audiences.includes('children_teens') ||
    /کودک|نوجوان|خانواده|تربیت/.test(textBlob)
  ) {
    groups.add('family_kids');
  }
  if (
    cats.has('social_organizational') ||
    cats.has('cultural_mgmt') ||
    cats.has('group_activity') ||
    /پویش|تشکیلات|کمپین|شبکه‌ساز/.test(textBlob)
  ) {
    groups.add('campaign_org');
  }

  if (groups.size === 0) {
    groups.add('content_tabyin');
  }
  return Array.from(groups);
}

function formatPersianCreationDate(isoDate?: string): string {
  if (!isoDate) return 'ثبت اخیر';
  try {
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return 'ثبت اخیر';
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return 'ثبت اخیر';
  }
}

function getAvatarToneClass(tone: SynergyRequester['tone']): string {
  switch (tone) {
    case 'tertiary':
      return 'bg-brand-tertiary text-brand-surface';
    case 'gold':
      return 'bg-brand-gold text-brand-surface';
    case 'green':
      return 'bg-status-green text-brand-surface';
    default:
      return 'bg-brand-primary text-brand-surface';
  }
}

export const ExplorePage: React.FC<ExplorePageProps> = ({
  user,
  activity,
  initialProfileUsername,
  onSelectedProfileChange,
  onChangeActivity,
  onOpenMyPage,
  onOpenGroupProfile,
  onOpenDirectWithUser,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<ExploreTabId>(() => parseExploreTabFromUrl());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<ExploreFilterId>('all');
  const [viewMode, setViewMode] = useState<'feed' | 'grid'>('feed');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedProfileUsername, setSelectedProfileUsername] = useState<string | null>(
    initialProfileUsername || null
  );

  const handleChangeTab = (nextTab: ExploreTabId) => {
    setActiveTab(nextTab);
    syncExploreTabToUrl(nextTab);
  };

  useEffect(() => {
    setSelectedProfileUsername(initialProfileUsername || null);
    if (initialProfileUsername) {
      setSelectedItemId(null);
    }
  }, [initialProfileUsername]);

  // Per-card expandable popovers (multiple external links & extra skills)
  const [expandedLinksId, setExpandedLinksId] = useState<string | null>(null);
  const [expandedSkillsId, setExpandedSkillsId] = useState<string | null>(null);

  // Interactive bottom sheets: Comment & Evaluation + Lightbox
  const [commentItemId, setCommentItemId] = useState<string | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const EVALUATION_CRITERIA = getReferenceCatalogList<string>(
    'explore_evaluation_criteria',
    FALLBACK_EVALUATION_CRITERIA
  );
  const [evaluateItemId, setEvaluateItemId] = useState<string | null>(null);
  const [draftScore, setDraftScore] = useState(5);
  const [draftCriteria, setDraftCriteria] = useState<string[]>([EVALUATION_CRITERIA[0]]);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  const accountScopeKey = useMemo(() => getAccountScopeKey(user), [user]);

  const loadInteractionsForAccount = (scope: string): StoredExploreInteractions => {
    const saved = readScopedStorage<Partial<StoredExploreInteractions>>(
      STORAGE_KEYS.EXPLORE_INTERACTIONS,
      {},
      scope
    );
    return {
      followedUsernames: Array.isArray(saved.followedUsernames) ? saved.followedUsernames : [],
      savedItemIds: Array.isArray(saved.savedItemIds) ? saved.savedItemIds : [],
      collaboratedCardIds: Array.isArray(saved.collaboratedCardIds)
        ? saved.collaboratedCardIds
        : [],
      commentsByItemId:
        saved.commentsByItemId && typeof saved.commentsByItemId === 'object'
          ? saved.commentsByItemId
          : {},
      ratingsByItemId:
        saved.ratingsByItemId && typeof saved.ratingsByItemId === 'object'
          ? saved.ratingsByItemId
          : {},
    };
  };

  const [interactions, setInteractions] = useState<StoredExploreInteractions>(() =>
    loadInteractionsForAccount(accountScopeKey)
  );
  const [dbCommunityEntries, setDbCommunityEntries] = useState<PublicExploreFeedEntry[]>([]);
  const [dbProfiles, setDbProfiles] = useState<PublicExploreProfileEntry[]>(
    () => getCachedExploreSnapshot().profiles
  );
  const [dbReviewStatuses, setDbReviewStatuses] = useState<Record<string, string>>(
    () => getCachedExploreSnapshot().reviewStatuses
  );
  const [dbSkillEvaluations, setDbSkillEvaluations] = useState<
    Record<string, PublicExploreSkillEvaluation>
  >(() => getCachedExploreSnapshot().skillEvaluations);
  const [dbPeerEvaluations, setDbPeerEvaluations] = useState<
    Record<string, ExplorePeerEvaluationRecord[]>
  >(() => getCachedExploreSnapshot().peerEvaluations);
  const [savesByCardId, setSavesByCardId] = useState<Record<string, string[]>>(() =>
    getCachedExploreSavesByCardId()
  );
  const [isLoadingExplore, setIsLoadingExplore] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    void fetchPublicExploreSnapshotFromDb()
      .then((snap) => {
        if (active) {
          setDbCommunityEntries(snap.entries);
          setDbProfiles(snap.profiles);
          setDbReviewStatuses(snap.reviewStatuses);
          setDbSkillEvaluations(snap.skillEvaluations);
          setDbPeerEvaluations(snap.peerEvaluations);
          setSavesByCardId(snap.savesByCardId);
        }
      })
      .finally(() => {
        if (active) setIsLoadingExplore(false);
      });
    return () => {
      active = false;
    };
  }, [accountScopeKey, activity.profileCards.length]);

  const handlePeerEvaluationsUpdated = (
    targetKey: string,
    updatedList: ExplorePeerEvaluationRecord[]
  ) => {
    setDbPeerEvaluations((prev) => ({
      ...prev,
      [targetKey]: updatedList,
    }));
  };

  useEffect(() => {
    setInteractions(loadInteractionsForAccount(accountScopeKey));
  }, [accountScopeKey]);

  useEffect(() => {
    writeScopedStorage(STORAGE_KEYS.EXPLORE_INTERACTIONS, interactions, accountScopeKey);
  }, [interactions, accountScopeKey]);

  const currentUserFullName = user ? `${user.firstName} ${user.lastName}`.trim() : 'کاربر اشراق';
  const currentUserInitials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim() || 'ا'
    : 'ا';

  // Combine user's own confirmed activity cards with REAL SQLite users' published cards
  const allItems = useMemo<ExploreActivityItem[]>(() => {
    const socialMeta = readScopedStorage<{
      username?: string;
      groups?: string[];
      followersCount?: number;
      avatarDataUrl?: string;
    }>(STORAGE_KEYS.SOCIAL_PROFILE, {}, accountScopeKey);

    const avatarByUserKey = new Map<string, string>();
    for (const p of dbProfiles) {
      if (p.avatarDataUrl) {
        if (p.userId) avatarByUserKey.set(p.userId, p.avatarDataUrl);
        if (p.username) avatarByUserKey.set(p.username.toLowerCase(), p.avatarDataUrl);
      }
    }

    const ownerUsername =
      socialMeta.username?.trim() ||
      `eshragh_${(user?.phone || user?.identifierValue || '1404').slice(-4)}`;
    const ownerGroup = socialMeta.groups?.[0] || '';
    const ownerProvince = user?.province || 'ثبت نشده';
    const ownerCity = user?.province || 'ثبت نشده';
    const ownAvatar =
      socialMeta.avatarDataUrl ||
      (user?.id ? avatarByUserKey.get(user.id) : undefined) ||
      avatarByUserKey.get(ownerUsername.toLowerCase());

    const activeOwnCards = activity.profileCards.filter((card) => !card.archivedAt);
    const ownItems: ExploreActivityItem[] = activeOwnCards.map((card) => ({
      id: `own-${card.id}`,
      ownerFullName: currentUserFullName,
      ownerUsername,
      ownerInitials: currentUserInitials,
      ownerAvatarDataUrl: ownAvatar,
      ownerProvince,
      ownerCity,
      ownerGroup,
      followersCount: socialMeta.followersCount ?? 0,
      filterGroups: inferFilterGroupsFromCard(card),
      synergyRequesters: [],
      initialComments: [],
      initialRating: 0,
      initialRatingsCount: 0,
      isOwnActivity: true,
      card,
    }));

    const ownCardIds = new Set(activeOwnCards.map((c) => c.id));
    const dbOtherItems: ExploreActivityItem[] = [];

    for (const entry of dbCommunityEntries) {
      if (user?.id && entry.userId === user.id) continue;
      if (entry.username.toLowerCase() === ownerUsername.toLowerCase()) continue;
      const entryAvatar =
        avatarByUserKey.get(entry.userId) ||
        avatarByUserKey.get(entry.username.toLowerCase());
      for (const card of entry.profileCards || []) {
        if (!card?.id || card.archivedAt || ownCardIds.has(card.id)) continue;
        dbOtherItems.push({
          id: `db-${entry.userId}-${card.id}`,
          ownerFullName: entry.fullName,
          ownerIdentityVerified: entry.identityVerified,
          ownerUsername: entry.username,
          ownerInitials: entry.initials,
          ownerAvatarDataUrl: entryAvatar,
          ownerProvince: entry.province,
          ownerCity: entry.province,
          ownerGroup: entry.groups[0] || '',
          followersCount: entry.followersCount,
          filterGroups: inferFilterGroupsFromCard(card),
          synergyRequesters: [],
          initialComments: [],
          initialRating: 0,
          initialRatingsCount: 0,
          isOwnActivity: false,
          card,
        });
      }
    }

    return [...ownItems, ...dbOtherItems];
  }, [
    activity.profileCards,
    user,
    currentUserFullName,
    currentUserInitials,
    accountScopeKey,
    dbCommunityEntries,
    dbProfiles,
  ]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allItems.filter((item) => {
      if (activeFilter === 'saved' && !interactions.savedItemIds.includes(item.id)) {
        return false;
      }
      if (
        activeFilter !== 'all' &&
        activeFilter !== 'saved' &&
        !item.filterGroups.includes(activeFilter)
      ) {
        return false;
      }
      if (!q) return true;

      const haystack = [
        item.ownerFullName,
        item.ownerUsername,
        item.ownerCity,
        item.ownerProvince,
        item.ownerGroup,
        item.card.title,
        item.card.summary,
        item.card.detectedRole,
        ...(item.card.detectedRoles || []),
        item.card.detectedSpecialty || '',
        item.card.detectedTendency || '',
        ...(item.card.detectedSkills || []),
        ...(item.card.contentTopics || []),
        ...item.card.environments.map((e) => `${e.platformLabel} ${e.title} ${e.handleOrDomain}`),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [allItems, activeFilter, searchQuery, interactions.savedItemIds]);

  const selectedItem = useMemo(
    () => allItems.find((item) => item.id === selectedItemId) || null,
    [allItems, selectedItemId]
  );

  const selectedProfileItems = useMemo(() => {
    if (!selectedProfileUsername) return [];
    return allItems.filter((item) => item.ownerUsername === selectedProfileUsername);
  }, [allItems, selectedProfileUsername]);

  const activeCommentItem = useMemo(
    () => allItems.find((item) => item.id === commentItemId) || null,
    [allItems, commentItemId]
  );

  const activeEvaluateItem = useMemo(
    () => allItems.find((item) => item.id === evaluateItemId) || null,
    [allItems, evaluateItemId]
  );

  const toggleFollow = (username: string, ownerFullName: string) => {
    const isFollowing = interactions.followedUsernames.includes(username);
    setInteractions((prev) => ({
      ...prev,
      followedUsernames: isFollowing
        ? prev.followedUsernames.filter((u) => u !== username)
        : [...prev.followedUsernames, username],
    }));
    onNotify(
      isFollowing ? 'info' : 'success',
      isFollowing ? `دنبال کردن ${ownerFullName} لغو شد` : `${ownerFullName} دنبال شد`
    );
  };

  const toggleSave = (itemId: string, cardTitle: string) => {
    const isSaved = interactions.savedItemIds.includes(itemId);
    setInteractions((prev) => ({
      ...prev,
      savedItemIds: isSaved
        ? prev.savedItemIds.filter((id) => id !== itemId)
        : [...prev.savedItemIds, itemId],
    }));
    onNotify(
      isSaved ? 'info' : 'success',
      isSaved ? 'از ذخیره‌شده‌ها حذف شد' : 'فعالیت ذخیره شد',
      cardTitle
    );
  };

  const handleOpenProfile = (item: ExploreActivityItem) => {
    if (item.isOwnActivity && onOpenMyPage) {
      onSelectedProfileChange?.(null);
      onOpenMyPage();
      return;
    }
    setSelectedItemId(null);
    setSelectedProfileUsername(item.ownerUsername);
    onSelectedProfileChange?.(item.ownerUsername);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenActivityDetail = (itemId: string) => {
    setSelectedItemId(itemId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitCollaboration = (payload: {
    cardId: string;
    cardTitle: string;
    types: string[];
    note: string;
  }) => {
    setInteractions((prev) => ({
      ...prev,
      collaboratedCardIds: Array.from(new Set([...prev.collaboratedCardIds, payload.cardId])),
    }));
    onNotify(
      'success',
      'پیشنهاد همکاری ثبت و ارسال شد',
      `${payload.cardTitle} · ${payload.types.join('، ')}`
    );
  };

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentItem) return;
    const clean = commentInput.trim();
    if (!clean) return;

    const nextComment: ExploreComment = {
      id: `user-cm-${Date.now()}`,
      authorName: currentUserFullName,
      text: clean,
      createdAt: 'هم‌اکنون',
    };

    setInteractions((prev) => ({
      ...prev,
      commentsByItemId: {
        ...prev.commentsByItemId,
        [activeCommentItem.id]: [
          ...(prev.commentsByItemId[activeCommentItem.id] || []),
          nextComment,
        ],
      },
    }));
    setCommentInput('');
    onNotify('success', 'نظر شما ثبت شد');
  };

  const handleOpenEvaluateSheet = (itemId: string) => {
    const existing = interactions.ratingsByItemId[itemId];
    setDraftScore(existing?.score || 5);
    setDraftCriteria(existing?.criteria?.length ? existing.criteria : [EVALUATION_CRITERIA[0]]);
    setEvaluateItemId(itemId);
  };

  const handleSubmitEvaluation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvaluateItem) return;
    setInteractions((prev) => ({
      ...prev,
      ratingsByItemId: {
        ...prev.ratingsByItemId,
        [activeEvaluateItem.id]: {
          score: draftScore,
          criteria: draftCriteria,
        },
      },
    }));
    setEvaluateItemId(null);
    onNotify(
      'success',
      'ارزیابی شما ثبت شد',
      `امتیاز ${toPersianDigits(draftScore)} از ۵ برای «${activeEvaluateItem.card.title}»`
    );
  };

  const discoveredProducts = useMemo(
    () => extractProductsFromActivities(allItems),
    [allItems]
  );

  const discoveredEnvironments = useMemo(
    () => extractEnvironmentsFromActivities(allItems, dbReviewStatuses),
    [allItems, dbReviewStatuses]
  );

  const discoveredRoleSkills = useMemo(
    () => extractRoleSkillsFromActivities(allItems, dbReviewStatuses, dbSkillEvaluations),
    [allItems, dbReviewStatuses, dbSkillEvaluations]
  );

  const discoveredGroups = useMemo(
    () => extractGroupsFromExplore(dbProfiles, allItems),
    [dbProfiles, allItems]
  );

  const synergyCount = useMemo(
    () =>
      allItems.filter((item) => {
        const pTypes = item.card.participationTypes || [];
        return (
          pTypes.includes('group_member') ||
          pTypes.includes('group_leader') ||
          pTypes.includes('project_based') ||
          pTypes.includes('volunteer') ||
          item.synergyRequesters.length > 0 ||
          Boolean(item.card.detectedSkills?.length)
        );
      }).length,
    [allItems]
  );

  const tabCounts = useMemo<Record<ExploreTabId, number>>(
    () => ({
      activities: allItems.length,
      profiles: dbProfiles.length,
      products: discoveredProducts.length,
      environments: discoveredEnvironments.filter((e) => e.verified).length || discoveredEnvironments.length,
      'role-skills': discoveredRoleSkills.length,
      groups: discoveredGroups.filter((g) => g.entityKind === 'group').length,
      organizations: discoveredGroups.filter((g) => g.entityKind === 'organization').length,
      synergy: synergyCount,
    }),
    [
      allItems.length,
      dbProfiles.length,
      discoveredProducts.length,
      discoveredEnvironments,
      discoveredRoleSkills.length,
      discoveredGroups,
      synergyCount,
    ]
  );

  const activeTabMeta = useMemo(
    () => EXPLORE_TABS_META.find((t) => t.id === activeTab) || EXPLORE_TABS_META[0],
    [activeTab]
  );

  const handleOpenProfileByUsername = (username: string) => {
    const clean = username.trim().toLowerCase();
    const hasActivities = allItems.some(
      (item) => item.ownerUsername.trim().toLowerCase() === clean
    );
    const isCurrentUser = allItems.some(
      (item) => item.isOwnActivity && item.ownerUsername.trim().toLowerCase() === clean
    );
    if (isCurrentUser && onOpenMyPage) {
      onOpenMyPage();
      return;
    }
    if (!hasActivities) {
      onNotify(
        'info',
        'این کاربر هنوز فعالیت منتشرشده‌ای ندارد',
        'می‌توانید از طریق دکمه پیام دایرکت با او گفتگو و هم‌افزایی کنید.'
      );
      return;
    }
    setSelectedItemId(null);
    setSelectedProfileUsername(username);
    onSelectedProfileChange?.(username);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (selectedItem) {
    const isOwnCard = Boolean(selectedItem.isOwnActivity);
    const handleUpdateOwnCard = (updatedCard: ProfileActivityCard) => {
      if (!onChangeActivity) return;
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
      <ActivityDetailPage
        card={selectedItem.card}
        ownerFullName={selectedItem.ownerFullName}
        ownerUsername={selectedItem.ownerUsername}
        hasSentCollaboration={interactions.collaboratedCardIds.includes(selectedItem.card.id)}
        isOwner={isOwnCard}
        backLabel={selectedProfileUsername ? 'بازگشت به پروفایل فرد' : 'بازگشت به اکسپلور'}
        canVerify={false}
        onBack={() => {
          setSelectedItemId(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onUpdateCard={isOwnCard && onChangeActivity ? handleUpdateOwnCard : undefined}
        onNotify={onNotify}
        onSubmitCollaboration={handleSubmitCollaboration}
      />
    );
  }

  // Sub-page 2: Public User Profile Page (when clicking profile info inside folder tab)
  if (selectedProfileUsername && selectedProfileItems.length > 0) {
    const profilePrimary = selectedProfileItems[0];
    return (
      <ExploreUserProfilePage
        ownerUsername={selectedProfileUsername}
        items={selectedProfileItems}
        isFollowing={interactions.followedUsernames.includes(selectedProfileUsername)}
        onToggleFollow={() =>
          toggleFollow(selectedProfileUsername, profilePrimary.ownerFullName)
        }
        onBack={() => {
          setSelectedProfileUsername(null);
          onSelectedProfileChange?.(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSelectActivityCard={(itemId) => handleOpenActivityDetail(itemId)}
        onOpenGroupProfile={onOpenGroupProfile}
        onOpenDirectWithUser={onOpenDirectWithUser}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Search Bar + Primary Discovery Tabs */}
      <section aria-label="جستجو در اکسپلور فعالیت‌ها" className="space-y-2.5">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute start-3.5 h-4 w-4 text-status-gray"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={activeTabMeta.searchPlaceholder}
            aria-label="جستجو در کارت‌های فعالیت کاربران"
            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-10 text-xs font-medium text-brand-text placeholder:text-status-gray/70"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="پاک کردن جستجو"
              className="absolute end-1 flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:text-brand-primary"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <ExploreTabsBar
          activeTab={activeTab}
          counts={tabCounts}
          onChangeTab={handleChangeTab}
        />

        {activeTab === 'activities' && (
          <>
            {/* Horizontal Interactive Category Filters */}
            <div
              role="tablist"
              aria-label="فیلتر انواع کارت‌های فعالیت"
              className="flex items-center gap-1.5 overflow-x-auto pb-1"
            >
              {EXPLORE_FILTERS.map((filter) => {
                const isActive = activeFilter === filter.id;
                const savedCount = filter.id === 'saved' ? interactions.savedItemIds.length : 0;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveFilter(filter.id)}
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 text-xs transition-colors duration-200 ${
                      isActive
                        ? 'border-brand-primary bg-brand-primary font-bold text-brand-surface'
                        : 'border-ui-border bg-brand-surface font-medium text-brand-text hover:border-ui-border-strong'
                    }`}
                  >
                    {filter.id === 'saved' && <Bookmark className="h-3.5 w-3.5 shrink-0" />}
                    <span>{filter.label}</span>
                    {filter.id === 'saved' && savedCount > 0 && (
                      <span className="tabular-nums opacity-85">({toPersianDigits(savedCount)})</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Results Summary + Verified Filter + Feed/Grid Switcher */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="text-xs font-medium text-status-gray tabular-nums">
                <strong className="font-bold text-brand-primary">
                  {toPersianDigits(filteredItems.length)}
                </strong>{' '}
                کارت فعالیت کاربران
              </div>

              <div className="flex items-center gap-1.5">
                <div
                  className="inline-flex items-center rounded-[10px] border border-ui-border bg-brand-surface p-0.5"
                  role="group"
                  aria-label="نحوه نمایش کارت‌ها"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('feed')}
                    aria-pressed={viewMode === 'feed'}
                    aria-label="نمای پوشه‌ای کارتی"
                    title="نمای پوشه‌ای کارتی"
                    className={`flex h-9 w-9 items-center justify-center rounded-[8px] transition-colors duration-200 ${
                      viewMode === 'feed'
                        ? 'bg-ui-primary-soft text-brand-primary'
                        : 'text-status-gray hover:text-brand-primary'
                    }`}
                  >
                    <List className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-pressed={viewMode === 'grid'}
                    aria-label="نمای شبکه‌ای اکسپلور"
                    title="نمای شبکه‌ای اکسپلور"
                    className={`flex h-9 w-9 items-center justify-center rounded-[8px] transition-colors duration-200 ${
                      viewMode === 'grid'
                        ? 'bg-ui-primary-soft text-brand-primary'
                        : 'text-status-gray hover:text-brand-primary'
                    }`}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Specialized Discovery Tabs (Tabs 2..7) */}
      {activeTab === 'profiles' && (
        <ExploreProfilesTab
          profiles={dbProfiles}
          searchQuery={searchQuery}
          followedUsernames={interactions.followedUsernames}
          skillEvaluations={dbSkillEvaluations}
          onToggleFollow={toggleFollow}
          onOpenProfile={handleOpenProfileByUsername}
          onOpenDirect={onOpenDirectWithUser}
        />
      )}

      {activeTab === 'products' && (
        <ExploreProductsTab
          products={discoveredProducts}
          searchQuery={searchQuery}
          evaluator={{
            scopeKey: accountScopeKey,
            userId: user?.id,
            fullName: currentUserFullName,
            username:
              readScopedStorage<{ username?: string }>(
                STORAGE_KEYS.SOCIAL_PROFILE,
                {},
                accountScopeKey
              ).username || undefined,
          }}
          peerEvaluations={dbPeerEvaluations}
          onPeerEvaluationsUpdated={handlePeerEvaluationsUpdated}
          onNotify={onNotify}
          onOpenActivity={handleOpenActivityDetail}
          onOpenProfile={handleOpenProfileByUsername}
          onOpenLightbox={(img) => setLightboxImage(img)}
          onOpenDirect={onOpenDirectWithUser}
        />
      )}

      {activeTab === 'environments' && (
        <ExploreEnvironmentsTab
          environments={discoveredEnvironments}
          searchQuery={searchQuery}
          evaluator={{
            scopeKey: accountScopeKey,
            userId: user?.id,
            fullName: currentUserFullName,
            username:
              readScopedStorage<{ username?: string }>(
                STORAGE_KEYS.SOCIAL_PROFILE,
                {},
                accountScopeKey
              ).username || undefined,
          }}
          peerEvaluations={dbPeerEvaluations}
          onPeerEvaluationsUpdated={handlePeerEvaluationsUpdated}
          onNotify={onNotify}
          onOpenActivity={handleOpenActivityDetail}
          onOpenProfile={handleOpenProfileByUsername}
          onOpenDirect={onOpenDirectWithUser}
        />
      )}

      {activeTab === 'role-skills' && (
        <ExploreRoleSkillsTab
          roleSkills={discoveredRoleSkills}
          searchQuery={searchQuery}
          onOpenActivity={handleOpenActivityDetail}
          onOpenProfile={handleOpenProfileByUsername}
          onOpenDirect={onOpenDirectWithUser}
        />
      )}

      {activeTab === 'groups' && (
        <ExploreGroupsTab
          kind="group"
          groups={discoveredGroups}
          searchQuery={searchQuery}
          onOpenGroup={onOpenGroupProfile}
          onOpenProfile={handleOpenProfileByUsername}
        />
      )}

      {activeTab === 'organizations' && (
        <ExploreGroupsTab
          kind="organization"
          groups={discoveredGroups}
          searchQuery={searchQuery}
          onOpenGroup={onOpenGroupProfile}
          onOpenProfile={handleOpenProfileByUsername}
        />
      )}

      {activeTab === 'synergy' && (
        <ExploreSynergyTab
          items={allItems}
          searchQuery={searchQuery}
          collaboratedCardIds={interactions.collaboratedCardIds}
          onOpenActivity={handleOpenActivityDetail}
          onOpenProfile={handleOpenProfileByUsername}
          onQuickCollaborate={(cardId, cardTitle, ownerName) =>
            handleSubmitCollaboration({
              cardId,
              cardTitle,
              types: ['هم‌افزایی و همکاری مشترک'],
              note: `اعلام آمادگی برای همکاری و هم‌افزایی با ${ownerName}`,
            })
          }
          onOpenDirect={onOpenDirectWithUser}
        />
      )}

      {/* Tab 1: Ongoing Activities Feed / Grid */}
      {activeTab === 'activities' && (isLoadingExplore && filteredItems.length === 0 ? (
        <ExploreFeedSkeleton />
      ) : filteredItems.length === 0 ? (
        <section className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2.5">
          <Search className="mx-auto h-7 w-7 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            کارت فعالیتی با این فیلتر پیدا نشد
          </div>
          <p className="text-xs font-normal text-status-gray">
            {activeFilter === 'saved'
              ? 'هنوز کارت فعالیتی را ذخیره نکرده‌اید. روی آیکن ذخیره هر کارت بزنید تا اینجا نمایش داده شود.'
              : 'عبارت جستجو یا دسته‌بندی را تغییر دهید تا سایر کارت‌های فعالیت کاربران نمایش داده شوند.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveFilter('all');
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-ui-primary-soft px-4 text-xs font-bold text-brand-primary"
          >
            نمایش همه فعالیت‌ها
          </button>
        </section>
      ) : viewMode === 'grid' ? (
        /* ===================================================================
           2-COLUMN INSTAGRAM-EXPLORE DISCOVERY MOSAIC
           =================================================================== */
        <section
          aria-label="نمای شبکه‌ای کارت‌های فعالیت کاربران"
          className="grid grid-cols-2 gap-2.5"
        >
          {filteredItems.map((item) => {
            const { card } = item;
            const cardRoles =
              card.detectedRoles && card.detectedRoles.length > 0
                ? card.detectedRoles
                : [card.detectedRole];
            const expLabel = EXPERIENCE_OPTIONS.find((e) => e.id === card.experience)?.label;
            const firstParticipation = card.participationTypes[0]
              ? PARTICIPATION_OPTIONS.find((o) => o.id === card.participationTypes[0])?.label
              : null;
            const primaryEnv = card.environments[0];
            const primarySocial = card.environments.find((e) =>
              isSocialOrMessengerPlatform(e.platform)
            );
            const metrics = primarySocial?.metrics || card.channelMetrics;
            const membersFmt = formatPersianMetric(metrics?.membersCount);
            const viewsFmt = formatPersianMetric(metrics?.avgViewsLast30Posts);
            const isSaved = interactions.savedItemIds.includes(item.id);

            return (
              <article
                key={item.id}
                onClick={() => handleOpenActivityDetail(item.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenActivityDetail(item.id);
                  }
                }}
                className="flex cursor-pointer flex-col justify-between rounded-[16px] border border-ui-border bg-brand-surface p-3 space-y-2.5 hover:border-brand-primary/40 transition-colors duration-200"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-ui-primary-soft text-brand-primary">
                      {primaryEnv ? (
                        renderPlatformIcon(primaryEnv.platform, 'h-4 w-4')
                      ) : (
                        <Award className="h-4 w-4" />
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSave(item.id, card.title);
                      }}
                      aria-label={isSaved ? 'حذف از ذخیره‌شده‌ها' : 'ذخیره کارت'}
                      className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
                    >
                      <Bookmark
                        className={`h-4 w-4 ${
                          isSaved ? 'fill-brand-primary text-brand-primary' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {card.coverImageDataUrl && (
                    <ActivityCoverPreview
                      src={card.coverImageDataUrl}
                      title={card.title}
                      compact
                      onZoom={(src, title) =>
                        setLightboxImage({
                          src,
                          title,
                          subtitle: `${item.ownerFullName} · @${item.ownerUsername}`,
                        })
                      }
                    />
                  )}

                  <div>
                    <h3 className="text-xs font-bold text-brand-primary line-clamp-2 leading-6">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-[11px] font-medium text-status-gray truncate">
                      {cardRoles[0]}
                    </p>
                    {(firstParticipation || expLabel) && (
                      <p className="mt-0.5 text-[10px] text-status-gray truncate tabular-nums">
                        {[firstParticipation, expLabel].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="border-t border-ui-border pt-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenProfile(item);
                    }}
                    className="flex w-full items-center gap-1.5 min-w-0 text-start"
                  >
                    {item.ownerAvatarDataUrl ? (
                      <img
                        src={item.ownerAvatarDataUrl}
                        alt={item.ownerFullName}
                        className="h-6 w-6 shrink-0 rounded-full object-cover ring-1 ring-ui-border"
                      />
                    ) : (
                      <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-[10px] font-bold text-brand-surface">
                        {item.ownerInitials}
                      </span>
                    )}
                    <span className="text-[11px] font-bold text-brand-text truncate">
                      {item.ownerFullName}
                    </span>
                  </button>
                  <div className="flex items-center justify-between gap-1 text-[10px] text-status-gray tabular-nums">
                    <span className="truncate">{item.ownerCity}</span>
                    {membersFmt ? (
                      <span className="font-bold text-brand-primary shrink-0">
                        {membersFmt} عضو{viewsFmt ? ` · ${viewsFmt}` : ''}
                      </span>
                    ) : (
                      <span className="shrink-0">
                        {toPersianDigits(card.environments.length)} محیط
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        /* ===================================================================
           FOLDER-SHAPED ACTIVITY CARDS FEED (قالب پوشه‌ای کارت‌های فعالیت)
           =================================================================== */
        <section aria-label="لیست کارت‌های فعالیت کاربران" className="space-y-4">
          {filteredItems.map((item) => {
            const { card } = item;
            const isSaved = interactions.savedItemIds.includes(item.id);
            const hasCollab = interactions.collaboratedCardIds.includes(card.id);

            const primaryEnv = card.environments[0] || null;
            const extraEnvsCount = Math.max(0, card.environments.length - 1);
            const isLinksExpanded = expandedLinksId === item.id;

            const primarySkill = card.detectedSkills[0] || null;
            const extraSkillsCount = Math.max(0, card.detectedSkills.length - 1);
            const isSkillsExpanded = expandedSkillsId === item.id;

            const itemComments = [
              ...item.initialComments,
              ...(interactions.commentsByItemId[item.id] || []),
            ];
            const userRating = interactions.ratingsByItemId[item.id];
            const displayedRating = userRating
              ? (
                  (item.initialRating * item.initialRatingsCount + userRating.score) /
                  (item.initialRatingsCount + 1)
                ).toFixed(1)
              : item.initialRating.toFixed(1);

            const requesters: SynergyRequester[] = hasCollab
              ? [
                  {
                    id: `me-${item.id}`,
                    fullName: currentUserFullName,
                    initials: currentUserInitials,
                    tone: 'green',
                  },
                  ...item.synergyRequesters,
                ]
              : item.synergyRequesters;

            return (
              <article key={item.id} className="relative">
                {/* =========================================================
                    TOP FOLDER TAB (خمیدگی بالای کارت پوشه‌ای: تصویر، آیدی، شهر)
                   ========================================================= */}
                <div className="flex items-end">
                  <div className="relative z-10 -mb-[1px] max-w-[78%] rounded-t-[20px] border border-b-0 border-ui-border bg-brand-surface px-3 pt-2.5 pb-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenProfile(item);
                      }}
                      aria-label={`مشاهده پروفایل ${item.ownerFullName}`}
                      className="flex min-h-[44px] max-w-full cursor-pointer items-center gap-2.5 text-start group"
                    >
                      {/* Circular Profile Avatar */}
                      <div className="relative shrink-0">
                        {item.ownerAvatarDataUrl ? (
                          <img
                            src={item.ownerAvatarDataUrl}
                            alt={item.ownerFullName}
                            className="h-10 w-10 rounded-full object-cover ring-1 ring-ui-border"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-brand-surface">
                            {item.ownerInitials}
                          </div>
                        )}
                      </div>

                      {/* Profile ID & City inside Folder Tab */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-brand-primary truncate group-hover:underline">
                            <bdi dir="ltr">@{item.ownerUsername}</bdi>
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-status-gray truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-brand-tertiary" />
                          <span className="truncate">{item.ownerCity}</span>
                        </div>
                      </div>
                    </button>

                    {/* Seamless Concave Folder Curve Fillet (matches reference silhouette) */}
                    <svg
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 -end-[19px] h-[20px] w-[20px]"
                    >
                      <path
                        d="M 19.5 0 A 19.5 19.5 0 0 1 0 19.5 L 0 20.5 L 20.5 20.5 L 20.5 0 Z"
                        fill="var(--color-surface)"
                      />
                      <path
                        d="M 19.5 0.5 A 19 19 0 0 1 0.5 19.5"
                        fill="none"
                        stroke="var(--color-border)"
                        strokeWidth="1"
                      />
                    </svg>
                  </div>

                  {/* Open Folder Cutaway Notch Space (shows quiet marker only for own card) */}
                  <div className="flex flex-1 items-center justify-end pb-2 pe-1">
                    {item.isOwnActivity && (
                      <span className="text-[10px] font-bold text-brand-tertiary">
                        فعالیت شما
                      </span>
                    )}
                  </div>
                </div>

                {/* =========================================================
                    MAIN FOLDER BODY (بدنه اصلی کارت پوشه‌ای)
                   ========================================================= */}
                <div className="rounded-b-[20px] rounded-se-[20px] rounded-ss-none border border-ui-border bg-brand-surface px-4 pt-3.5 pb-3.5 space-y-3">
                  {/* 1) External Reference Link Above Title + Tiny Plus Dropdown */}
                  {primaryEnv && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <a
                          href={primaryEnv.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-w-0 items-center gap-1 text-[11px] font-medium text-status-gray hover:text-brand-primary transition-colors duration-200"
                        >
                          <span className="shrink-0 text-brand-tertiary">
                            {renderPlatformIcon(primaryEnv.platform, 'h-3 w-3')}
                          </span>
                          <bdi dir="ltr" className="truncate max-w-[210px]">
                            {primaryEnv.handleOrDomain}
                          </bdi>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
                        </a>

                        {extraEnvsCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLinksId((prev) => (prev === item.id ? null : item.id))
                            }
                            aria-expanded={isLinksExpanded}
                            aria-label={`نمایش ${toPersianDigits(extraEnvsCount)} لینک مرجع بیشتر`}
                            title="مشاهده سایر لینک‌های مرجع"
                            className={`inline-flex h-6 shrink-0 items-center gap-0.5 rounded-[6px] border px-1.5 text-[10px] font-bold transition-colors duration-200 tabular-nums ${
                              isLinksExpanded
                                ? 'border-brand-primary bg-brand-primary text-brand-surface'
                                : 'border-ui-border-strong bg-ui-subtle text-brand-primary hover:bg-ui-primary-soft'
                            }`}
                          >
                            <Plus className="h-2.5 w-2.5 shrink-0" />
                            <span>{toPersianDigits(extraEnvsCount)}</span>
                          </button>
                        )}
                      </div>

                      {/* Expandable Dropdown for Multiple External Links */}
                      {isLinksExpanded && extraEnvsCount > 0 && (
                        <div className="motion-enter rounded-[10px] border border-ui-border bg-ui-subtle p-2 space-y-1.5">
                          <div className="text-[10px] font-bold text-status-gray">
                            لینک‌های مرجع بیرونی این فعالیت ({toPersianDigits(card.environments.length)})
                          </div>
                          {card.environments.map((env) => (
                            <a
                              key={env.id}
                              href={env.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-[11px] font-medium text-brand-primary hover:border-brand-primary/40"
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                {renderPlatformIcon(env.platform, 'h-3.5 w-3.5 text-brand-tertiary shrink-0')}
                                <span className="shrink-0 font-bold">{env.platformLabel}</span>
                                <span aria-hidden="true" className="text-status-gray">·</span>
                                <bdi dir="ltr" className="truncate text-status-gray">
                                  {env.handleOrDomain}
                                </bdi>
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                <ExternalLink className="h-3 w-3 text-status-gray" />
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {card.coverImageDataUrl && (
                    <ActivityCoverPreview
                      src={card.coverImageDataUrl}
                      title={card.title}
                      heightClassName="h-44"
                      onZoom={(src, title) =>
                        setLightboxImage({
                          src,
                          title,
                          subtitle: `${item.ownerFullName} · @${item.ownerUsername}`,
                        })
                      }
                    />
                  )}

                  {/* 2) Clickable Activity Title + Description Only */}
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenActivityDetail(item.id)}
                      className="block w-full text-start group"
                    >
                      <h3 className="text-[15px] font-bold text-brand-primary leading-7 group-hover:underline">
                        {card.title}
                      </h3>
                    </button>

                    <p className="text-xs font-normal text-brand-text leading-6 line-clamp-3">
                      {card.summary}
                    </p>
                  </div>

                  <ActivityCardSpecs card={card} showSkillsInline={false} />

                  {/* 3) Creation Date + 1 Related Skill Tag + Plus Expandable Skills Box */}
                  <div className="space-y-2 pt-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-status-gray tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-brand-tertiary" />
                        <span>{formatPersianCreationDate(card.createdAt)}</span>
                      </span>

                      {primarySkill && (
                        <div className="inline-flex items-center gap-1 max-w-full">
                          <span className="inline-flex max-w-[175px] items-center gap-1 truncate rounded-[8px] border border-ui-border bg-ui-subtle px-2 py-0.5 text-[11px] font-medium text-brand-primary">
                            <Award className="h-3 w-3 shrink-0 text-brand-gold" />
                            <span className="truncate">{primarySkill}</span>
                          </span>

                          {extraSkillsCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSkillsId((prev) =>
                                  prev === item.id ? null : item.id
                                )
                              }
                              aria-expanded={isSkillsExpanded}
                              aria-label={`نمایش ${toPersianDigits(extraSkillsCount)} مهارت بیشتر`}
                              title="مشاهده سایر مهارت‌های این فعالیت"
                              className={`inline-flex h-6 shrink-0 items-center gap-0.5 rounded-[6px] border px-1.5 text-[10px] font-bold transition-colors duration-200 tabular-nums ${
                                isSkillsExpanded
                                  ? 'border-brand-primary bg-brand-primary text-brand-surface'
                                  : 'border-ui-border-strong bg-ui-primary-soft text-brand-primary hover:border-brand-primary'
                              }`}
                            >
                              <Plus className="h-3 w-3 shrink-0" />
                              <span>{toPersianDigits(extraSkillsCount)}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Expandable Box for All Detected Skills */}
                    {isSkillsExpanded && extraSkillsCount > 0 && (
                      <div className="motion-enter rounded-[10px] border border-ui-border bg-ui-subtle p-2.5 space-y-1.5">
                        <div className="text-[10px] font-bold text-status-gray">
                          مهارت‌های شناسایی‌شده در این فعالیت ({toPersianDigits(card.detectedSkills.length)})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {card.detectedSkills.map((skill) => (
                            <span
                              key={skill}
                              className="inline-flex items-center gap-1 rounded-[7px] border border-ui-border bg-brand-surface px-2 py-0.5 text-[11px] font-medium text-brand-primary"
                            >
                              <Award className="h-3 w-3 shrink-0 text-brand-gold" />
                              <span>{skill}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4) Card Footer: Right (Details & Collaboration + Overlapping Avatar Train) | Left (Save, Comment, Evaluate) */}
                  <div className="flex items-end justify-between gap-2 border-t border-ui-border pt-3">
                    {/* Right Side (Start in RTL) */}
                    <div className="min-w-0 flex-1 space-y-2">
                      <button
                        type="button"
                        onClick={() => handleOpenActivityDetail(item.id)}
                        className="inline-flex max-w-full items-center gap-1 text-xs font-bold text-brand-primary hover:underline text-start"
                      >
                        {item.isOwnActivity ? (
                          <>
                            <Edit3 className="h-4 w-4 shrink-0 text-brand-tertiary" />
                            <span className="truncate">مشاهده جزئیات و ویرایش</span>
                          </>
                        ) : (
                          <>
                            <Handshake className="h-4 w-4 shrink-0 text-brand-tertiary" />
                            <span className="truncate">مشاهده جزئیات و پیشنهاد همکاری</span>
                          </>
                        )}
                        <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                      </button>

                      {/* Tightly Overlapping Horizontal Avatar Train of Synergy Requesters */}
                      {requesters.length > 0 && (
                        <div
                          className="flex items-center gap-2"
                          title={`درخواست‌کنندگان هم‌افزایی: ${requesters
                            .map((r) => r.fullName)
                            .join('، ')}`}
                        >
                          <div className="flex items-center">
                            {requesters.slice(0, 5).map((req, idx) => (
                              <span
                                key={req.id}
                                title={req.fullName}
                                className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ring-2 ring-brand-surface ${getAvatarToneClass(
                                  req.tone
                                )} ${idx > 0 ? '-ms-2.5' : ''}`}
                              >
                                {req.initials}
                              </span>
                            ))}
                          </div>
                          <span className="text-[10px] font-medium text-status-gray tabular-nums truncate">
                            {toPersianDigits(requesters.length)} هم‌افزا
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Left Side (End in RTL): Save + Comment + Evaluate Icons (number centered under each icon) */}
                    {(() => {
                      const otherSaversCount = (
                        savesByCardId[card.id] ||
                        savesByCardId[item.id] ||
                        []
                      ).filter((sk) => sk !== accountScopeKey).length;
                      const totalSavesCount = otherSaversCount + (isSaved ? 1 : 0);

                      return (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleSave(item.id, card.title)}
                            aria-pressed={isSaved}
                            aria-label={
                              isSaved
                                ? `حذف از ذخیره‌شده‌ها (${toPersianDigits(totalSavesCount)} ذخیره)`
                                : `ذخیره فعالیت (${toPersianDigits(totalSavesCount)} ذخیره)`
                            }
                            title={isSaved ? 'ذخیره شده' : 'ذخیره'}
                            className={`flex h-11 min-w-[38px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 transition-colors duration-200 ${
                              isSaved
                                ? 'bg-ui-primary-soft text-brand-primary'
                                : 'text-status-gray hover:bg-ui-subtle hover:text-brand-primary'
                            }`}
                          >
                            <Bookmark
                              className={`h-4 w-4 shrink-0 ${isSaved ? 'fill-brand-primary' : ''}`}
                            />
                            <span className="text-[10px] font-bold tabular-nums leading-none">
                              {toPersianDigits(totalSavesCount)}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCommentInput('');
                              setCommentItemId(item.id);
                            }}
                            aria-label={`نظردهی (${toPersianDigits(itemComments.length)} نظر)`}
                            title="نظردهی"
                            className="flex h-11 min-w-[38px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 text-status-gray hover:bg-ui-subtle hover:text-brand-primary transition-colors duration-200"
                          >
                            <MessageCircle className="h-4 w-4 shrink-0" />
                            <span className="text-[10px] font-bold text-brand-primary tabular-nums leading-none">
                              {toPersianDigits(itemComments.length)}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEvaluateSheet(item.id)}
                            aria-label={`ارزیابی فعالیت (امتیاز ${toPersianDigits(displayedRating)})`}
                            title="ارزیابی"
                            className={`flex h-11 min-w-[38px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 transition-colors duration-200 ${
                              userRating
                                ? 'bg-ui-gold-soft text-brand-gold'
                                : 'text-status-gray hover:bg-ui-subtle hover:text-brand-gold'
                            }`}
                          >
                            <AssessmentIcon
                              className={`h-4 w-4 shrink-0 ${
                                userRating ? 'text-brand-gold' : ''
                              }`}
                            />
                            <span className="text-[10px] font-bold tabular-nums leading-none">
                              {toPersianDigits(displayedRating)}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ))}

      {/* =====================================================================
          CENTERED MODAL: COMMENTS (نظردهی)
         ===================================================================== */}
      {activeCommentItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="explore-comments-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommentItemId(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle className="h-5 w-5 shrink-0 text-brand-primary" />
                <h3
                  id="explore-comments-title"
                  className="text-sm font-bold text-brand-primary truncate"
                >
                  دیدگاه‌ها · {activeCommentItem.card.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCommentItemId(null)}
                aria-label="بستن"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {(() => {
                const list = [
                  ...activeCommentItem.initialComments,
                  ...(interactions.commentsByItemId[activeCommentItem.id] || []),
                ];
                if (list.length === 0) {
                  return (
                    <p className="rounded-[12px] bg-ui-subtle p-3 text-xs text-status-gray">
                      هنوز دیدگاهی ثبت نشده است. نخستین نظر خود را درباره این فعالیت بنویسید.
                    </p>
                  );
                }
                return (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {list.map((cm) => (
                      <div
                        key={cm.id}
                        className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-brand-primary">{cm.authorName}</span>
                          <span className="text-status-gray">{cm.createdAt}</span>
                        </div>
                        <p className="text-xs font-normal text-brand-text leading-6">{cm.text}</p>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <form onSubmit={handleSubmitComment} className="space-y-2.5">
                <textarea
                  rows={3}
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="نظر، پیشنهاد یا بازخورد خود را بنویسید..."
                  className="w-full rounded-[12px] border border-ui-border-strong bg-brand-surface p-3 text-xs text-brand-text placeholder:text-status-gray/60"
                />
                <button
                  type="submit"
                  disabled={!commentInput.trim()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span>ثبت نظر</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          CENTERED MODAL: EVALUATION / RATING (ارزیابی)
         ===================================================================== */}
      {activeEvaluateItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="explore-evaluate-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEvaluateItemId(null);
          }}
        >
          <div className="motion-modal w-full max-w-[418px] max-h-[85dvh] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-4 py-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <AssessmentIcon className="h-5 w-5 shrink-0 text-brand-gold" />
                <h3
                  id="explore-evaluate-title"
                  className="text-sm font-bold text-brand-primary truncate"
                >
                  ارزیابی فعالیت
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEvaluateItemId(null)}
                aria-label="بستن"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEvaluation} className="p-4 space-y-4">
              <div className="rounded-[12px] bg-ui-subtle p-3 text-xs">
                <div className="font-bold text-brand-primary">{activeEvaluateItem.card.title}</div>
                <div className="mt-0.5 text-status-gray">
                  {activeEvaluateItem.ownerFullName} ·{' '}
                  <bdi dir="ltr">@{activeEvaluateItem.ownerUsername}</bdi>
                </div>
              </div>

              <div className="space-y-2 text-center">
                <div className="text-xs font-bold text-brand-primary">
                  امتیاز شما به کیفیت این فعالیت
                </div>
                <div className="flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= draftScore;
                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setDraftScore(star)}
                        aria-label={`امتیاز ${toPersianDigits(star)} از ۵`}
                        className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-ui-border bg-brand-surface hover:bg-ui-gold-soft transition-colors duration-200"
                      >
                        <Star
                          className={`h-6 w-6 ${
                            active ? 'fill-brand-gold text-brand-gold' : 'text-status-gray/50'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="text-xs font-bold text-brand-gold tabular-nums">
                  {toPersianDigits(draftScore)} از ۵ ستاره
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-brand-primary">نقاط قوت شاخص (اختیاری)</div>
                <div className="space-y-1.5">
                  {EVALUATION_CRITERIA.map((criterion) => {
                    const selected = draftCriteria.includes(criterion);
                    return (
                      <button
                        key={criterion}
                        type="button"
                        onClick={() =>
                          setDraftCriteria((prev) =>
                            prev.includes(criterion)
                              ? prev.filter((c) => c !== criterion)
                              : [...prev, criterion]
                          )
                        }
                        aria-pressed={selected}
                        className={`flex min-h-[44px] w-full items-center justify-between rounded-[10px] border px-3 text-xs transition-colors duration-200 ${
                          selected
                            ? 'border-brand-primary bg-ui-primary-soft font-bold text-brand-primary'
                            : 'border-ui-border bg-brand-surface text-brand-text'
                        }`}
                      >
                        <span>{criterion}</span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-brand-primary bg-brand-primary text-brand-surface'
                              : 'border-ui-border-strong'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
              >
                <AssessmentIcon className="h-4 w-4" />
                <span>ثبت ارزیابی</span>
              </button>
            </form>
          </div>
        </div>
      )}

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
