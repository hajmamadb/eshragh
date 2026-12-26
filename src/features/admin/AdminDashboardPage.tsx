import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Activity,
  Award,
  Bot,
  Bug,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Filter,
  FolderKanban,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutList,
  Menu,
  Megaphone,
  MessageSquareText,
  RotateCcw,
  Search,
  ServerCog,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Table2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { EshraghLogo } from '../../components/brand/EshraghLogo';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { formatPhoneDisplay, toPersianDigits } from '../../lib/normalization';
import {
  buildAdminDossiers,
  DbUserActivityPair,
  exportAdminItemsToCsv,
  getAdminStageLabel,
  getAdminStatusLabel,
  loadAdminReviewStore,
  saveAdminReviewStore,
} from '../../services/admin.service';
import {
  fetchAdminDossiersResultFromDb,
  fetchSkillEvaluationsFromDb,
} from '../../services/state-sync.service';
import {
  emitGamificationEvent,
  getGamificationUserId,
  syncLiveUserToGamification,
} from '../../services/gamification.service';
import {
  AdminAuditNote,
  AdminDashboardProps,
  AdminReviewStore,
  AdminUserDossier,
  AdminVerificationItem,
  AdminVerificationStage,
  AdminVerificationStatus,
  SkillEvaluationRecord,
  SkillEvaluationStore,
} from '../../types/admin';
import {
  ADMIN_NAV_GROUPS,
  ADMIN_SECTION_META,
  AdminNavGroupKey,
  AdminSectionKey,
  getAdminSectionMeta,
} from '../../lib/routes';
import { fetchFeedbackReports } from '../../services/feedback.service';
import { AdminInspectorPanel } from './AdminInspectorPanel';
const EvaluationAdminWorkspace = lazy(() =>
  import('./EvaluationAdminWorkspace').then((m) => ({ default: m.EvaluationAdminWorkspace }))
);
const EvaluationPolicyAdminWorkspace = lazy(() =>
  import('./EvaluationPolicyAdminWorkspace').then((m) => ({
    default: m.EvaluationPolicyAdminWorkspace,
  }))
);
const FeedbackAdminWorkspace = lazy(() =>
  import('./FeedbackAdminWorkspace').then((m) => ({ default: m.FeedbackAdminWorkspace }))
);
const SystemAnnouncementsAdminWorkspace = lazy(() =>
  import('./SystemAnnouncementsAdminWorkspace').then((m) => ({
    default: m.SystemAnnouncementsAdminWorkspace,
  }))
);
const HubServicesAdminWorkspace = lazy(() =>
  import('./HubServicesAdminWorkspace').then((m) => ({
    default: m.HubServicesAdminWorkspace,
  }))
);
const RoleSkillsAdminWorkspace = lazy(() =>
  import('./RoleSkillsAdminWorkspace').then((m) => ({ default: m.RoleSkillsAdminWorkspace }))
);
const ActivityCardsAdminWorkspace = lazy(() =>
  import('./ActivityCardsAdminWorkspace').then((m) => ({ default: m.ActivityCardsAdminWorkspace }))
);
const RoleSkillIdentityPage = lazy(() =>
  import('./RoleSkillIdentityPage').then((m) => ({ default: m.RoleSkillIdentityPage }))
);
const UsersAdminWorkspace = lazy(() =>
  import('./UsersAdminWorkspace').then((m) => ({ default: m.UsersAdminWorkspace }))
);
import {
  ADMIN_STAGE_CONFIG,
  ADMIN_STAGE_ORDER,
  ADMIN_STATUS_CONFIG,
  ADMIN_STATUS_ORDER,
  AdminQuickStatusButtons,
  AdminStatusDisplay,
} from './AdminStatusConfig';

type StageFilter = 'all' | AdminVerificationStage;
type StatusFilter = 'all' | AdminVerificationStatus;
type ViewMode = 'rows' | 'dossiers';

function summarizeStageStatus(
  items: AdminVerificationItem[],
  stage: AdminVerificationStage
): {
  status: AdminVerificationStatus | null;
  total: number;
  verified: number;
  pending: number;
  unverified: number;
  rejected: number;
} {
  const stageItems = items.filter((i) => i.stage === stage);
  const total = stageItems.length;
  if (total === 0) {
    return { status: null, total: 0, verified: 0, pending: 0, unverified: 0, rejected: 0 };
  }
  const verified = stageItems.filter((i) => i.status === 'verified').length;
  const pending = stageItems.filter((i) => i.status === 'pending').length;
  const unverified = stageItems.filter((i) => i.status === 'unverified').length;
  const rejected = stageItems.filter((i) => i.status === 'rejected').length;

  let status: AdminVerificationStatus = 'verified';
  if (rejected > 0) status = 'rejected';
  else if (unverified > 0) status = 'unverified';
  else if (pending > 0) status = 'pending';

  return { status, total, verified, pending, unverified, rejected };
}

export const AdminDashboardPage: React.FC<AdminDashboardProps> = ({
  currentUser,
  currentUserActivity,
  initialSection,
  initialRoleSkillEntryId,
  onSectionChange,
  onRoleSkillEntryChange,
  onExitAdmin,
  onNotify,
}) => {
  const [reviewStore, setReviewStore] = useState<AdminReviewStore>(() =>
    loadAdminReviewStore()
  );
  const [dbUsers, setDbUsers] = useState<DbUserActivityPair[]>([]);
  const [evaluationStore, setEvaluationStore] = useState<SkillEvaluationStore>({});
  const [adminSection, setAdminSectionState] = useState<AdminSectionKey>(
    initialSection || 'overview'
  );
  const [selectedRoleSkillEntryId, setSelectedRoleSkillEntryId] = useState<string | null>(
    initialRoleSkillEntryId || null
  );
  const [newFeedbackCount, setNewFeedbackCount] = useState<number>(0);
  const [loadingDossiers, setLoadingDossiers] = useState<boolean>(true);
  const [hasCheckedAdminAccess, setHasCheckedAdminAccess] = useState<boolean>(false);
  const [dossiersUnauthorized, setDossiersUnauthorized] = useState<boolean>(false);
  const [dossiersError, setDossiersError] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<AdminNavGroupKey, boolean>>({
    dashboard: false,
    'verification-eval': false,
    'users-activities': false,
    'knowledge-skills': false,
    'comms-content': false,
    settings: false,
  });

  const reloadDbDossiers = () => {
    setLoadingDossiers(true);
    setDossiersError(null);
    void fetchAdminDossiersResultFromDb()
      .then((res) => {
        if (!res.ok) {
          if (res.unauthorized) {
            setDossiersUnauthorized(true);
            setDossiersError(null);
          } else {
            setDossiersUnauthorized(false);
            setDossiersError(res.message);
          }
          return;
        }
        setDossiersUnauthorized(false);
        setDossiersError(null);
        setDbUsers(res.data.users || []);
        if (res.data.adminReviews && Object.keys(res.data.adminReviews).length > 0) {
          setReviewStore((prev) => {
            const merged: AdminReviewStore = { ...res.data.adminReviews };
            for (const [k, v] of Object.entries(prev)) {
              if (!merged[k] || Date.parse(v.updatedAt || '') > Date.parse(merged[k].updatedAt || '')) {
                merged[k] = v;
              }
            }
            return merged;
          });
        }
      })
      .finally(() => {
        setLoadingDossiers(false);
        setHasCheckedAdminAccess(true);
      });
    void fetchSkillEvaluationsFromDb().then((evals) => {
      setEvaluationStore(evals || {});
    });
  };

  useEffect(() => {
    reloadDbDossiers();
  }, [adminSection]);

  const setAdminSection = (next: AdminSectionKey) => {
    setAdminSectionState(next);
    onSectionChange?.(next);
    const nextMeta = getAdminSectionMeta(next);
    setCollapsedGroups((prev) =>
      prev[nextMeta.groupKey] ? { ...prev, [nextMeta.groupKey]: false } : prev
    );
    if (next !== 'role-skills') {
      setSelectedRoleSkillEntryId(null);
      onRoleSkillEntryChange?.(null);
    }
  };

  const setRoleSkillEntry = (entryId: string | null) => {
    setSelectedRoleSkillEntryId(entryId);
    onRoleSkillEntryChange?.(entryId);
  };

  useEffect(() => {
    if (initialSection && initialSection !== adminSection) {
      setAdminSectionState(initialSection);
    }
  }, [initialSection, adminSection]);

  useEffect(() => {
    if (adminSection === 'verification-identity') {
      setStageFilter('identity');
      setViewMode('rows');
    } else if (adminSection === 'verification-ownership') {
      setStageFilter('ownership');
      setViewMode('rows');
    } else if (adminSection === 'verification-roles') {
      setStageFilter('roles');
      setViewMode('rows');
    } else if (adminSection === 'verification-skills') {
      setStageFilter('skills');
      setViewMode('rows');
    } else if (adminSection === 'dossiers') {
      setStageFilter('all');
      setViewMode('dossiers');
    } else if (adminSection === 'verification') {
      setStageFilter('all');
    }
  }, [adminSection]);

  useEffect(() => {
    setSelectedRoleSkillEntryId(initialRoleSkillEntryId || null);
  }, [initialRoleSkillEntryId]);

  useEffect(() => {
    const refreshBadge = () => {
      void fetchFeedbackReports()
        .then((res) => setNewFeedbackCount(res.stats.newCount))
        .catch(() => {});
    };
    refreshBadge();
    window.addEventListener('eshragh:feedback-created', refreshBadge);
    return () => window.removeEventListener('eshragh:feedback-created', refreshBadge);
  }, []);
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'status' | 'name_asc' | 'stage'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('rows');

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    if (!mobileSidebarOpen && !mobileInspectorOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (mobileInspectorOpen) setMobileInspectorOpen(false);
        else if (mobileSidebarOpen) setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen, mobileInspectorOpen]);

  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [bulkNote, setBulkNote] = useState('');
  const [expandedDossierIds, setExpandedDossierIds] = useState<Record<string, boolean>>({});

  const dossiers = useMemo(
    () => buildAdminDossiers(currentUser, currentUserActivity, reviewStore, dbUsers),
    [currentUser, currentUserActivity, reviewStore, dbUsers]
  );

  const allItems = useMemo(
    () => dossiers.flatMap((d) => d.items),
    [dossiers]
  );

  const allSkillItems = useMemo(
    () => allItems.filter((i) => i.stage === 'skills'),
    [allItems]
  );

  const verifiedSkillsCount = useMemo(
    () => allSkillItems.filter((i) => i.status === 'verified').length,
    [allSkillItems]
  );

  const pendingEvaluationCount = useMemo(
    () =>
      allSkillItems.filter(
        (i) =>
          i.status === 'verified' &&
          (!evaluationStore[i.id] || evaluationStore[i.id].grade === 'pending')
      ).length,
    [allSkillItems, evaluationStore]
  );

  const handleEvaluationUpdated = (itemId: string, record: SkillEvaluationRecord) => {
    setEvaluationStore((prev) => ({ ...prev, [itemId]: record }));
  };

  const provinces = useMemo(() => {
    const set = new Set<string>();
    dossiers.forEach((d) => {
      if (d.province && d.province !== 'ثبت نشده') set.add(d.province);
    });
    return Array.from(set);
  }, [dossiers]);

  // Global counts for sidebar and KPI cards
  const statusCounts = useMemo(() => {
    const scope =
      stageFilter === 'all'
        ? allItems
        : allItems.filter((i) => i.stage === stageFilter);
    return {
      total: scope.length,
      verified: scope.filter((i) => i.status === 'verified').length,
      pending: scope.filter((i) => i.status === 'pending').length,
      unverified: scope.filter((i) => i.status === 'unverified').length,
      rejected: scope.filter((i) => i.status === 'rejected').length,
    };
  }, [allItems, stageFilter]);

  const stageCounts = useMemo(() => {
    const result: Record<StageFilter, { total: number; pending: number }> = {
      all: {
        total: allItems.length,
        pending: allItems.filter((i) => i.status === 'pending').length,
      },
      identity: { total: 0, pending: 0 },
      ownership: { total: 0, pending: 0 },
      roles: { total: 0, pending: 0 },
      skills: { total: 0, pending: 0 },
    };
    for (const item of allItems) {
      result[item.stage].total += 1;
      if (item.status === 'pending') result[item.stage].pending += 1;
    }
    return result;
  }, [allItems]);

  // Filtered rows
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (stageFilter !== 'all' && item.stage !== stageFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (provinceFilter !== 'all' && item.userProvince !== provinceFilter) return false;
      if (onlyWithNotes && !item.latestNote.trim()) return false;
      if (q) {
        const haystack = [
          item.userFullName,
          item.userNationalCode,
          item.userPhone,
          item.userProvince,
          item.activityTitle,
          item.title,
          item.subtitle,
          item.latestNote,
          item.evidence.handleOrDomain || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    }).slice().sort((a, b) => {
      const tA = Date.parse(a.updatedAt || a.submittedAt || '') || 0;
      const tB = Date.parse(b.updatedAt || b.submittedAt || '') || 0;
      const statusRank: Record<string, number> = { pending: 1, needs_info: 2, verified: 3, rejected: 4 };
      switch (sortBy) {
        case 'oldest':
          return tA - tB;
        case 'status':
          return (statusRank[a.status] || 9) - (statusRank[b.status] || 9) || tB - tA;
        case 'name_asc':
          return (a.userFullName || '').localeCompare(b.userFullName || '', 'fa');
        case 'stage':
          return (a.stage || '').localeCompare(b.stage || '', 'fa') || tB - tA;
        case 'newest':
        default:
          return tB - tA;
      }
    });
  }, [allItems, stageFilter, statusFilter, provinceFilter, onlyWithNotes, sortBy, searchQuery]);

  // Filtered dossiers for User Dossier mode
  const filteredDossiers = useMemo(() => {
    const visibleItemIds = new Set(filteredItems.map((i) => i.id));
    return dossiers
      .map((dossier) => ({
        ...dossier,
        items: dossier.items.filter((i) => visibleItemIds.has(i.id)),
      }))
      .filter((d) => d.items.length > 0);
  }, [dossiers, filteredItems]);

  // Active selected item in inspector (auto-fallback to first filtered item on widescreen)
  const effectiveSelectedItem = useMemo(() => {
    if (selectedItemId) {
      const found = allItems.find((i) => i.id === selectedItemId);
      if (found) return found;
    }
    return filteredItems[0] || null;
  }, [allItems, filteredItems, selectedItemId]);

  const effectiveSelectedIndex = useMemo(() => {
    if (!effectiveSelectedItem) return -1;
    return filteredItems.findIndex((i) => i.id === effectiveSelectedItem.id);
  }, [effectiveSelectedItem, filteredItems]);

  const reviewerName = currentUser
    ? `مدیر ارزیابی (${currentUser.firstName})`
    : 'کارشناس ارزیابی اشراق';

  const commitItemUpdate = (
    itemId: string,
    nextStatus: AdminVerificationStatus,
    noteText?: string,
    silent = false
  ) => {
    const target = allItems.find((i) => i.id === itemId);
    if (!target) return;

    const now = new Date().toISOString();
    const trimmedNote =
      noteText !== undefined ? noteText.trim() : target.latestNote.trim();
    const auditNoteText =
      trimmedNote ||
      `وضعیت به «${getAdminStatusLabel(nextStatus)}» تغییر داده شد.`;

    const newEntry: AdminAuditNote = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      author: reviewerName,
      note: auditNoteText,
      fromStatus: target.status,
      toStatus: nextStatus,
      createdAt: now,
    };

    const nextStore: AdminReviewStore = {
      ...reviewStore,
      [itemId]: {
        status: nextStatus,
        latestNote: trimmedNote,
        notesHistory: [newEntry, ...target.notesHistory].slice(0, 20),
        updatedAt: now,
      },
    };

    setReviewStore(nextStore);
    saveAdminReviewStore(nextStore);

    // Emit real platform verification event to Gamification Engine when approved
    if (nextStatus === 'verified') {
      const targetUserId = target.isLiveCurrentUser
        ? getGamificationUserId(currentUser)
        : `usr-${target.userUsername}`;
      const mappedEvent =
        target.stage === 'identity'
          ? 'PersonalIdentityVerified'
          : target.stage === 'ownership'
          ? 'ActivityEnvironmentVerified'
          : 'SkillVerified';

      if (target.isLiveCurrentUser && currentUser) {
        void syncLiveUserToGamification(currentUser, currentUserActivity, nextStore);
      }
      void emitGamificationEvent({
        userId: targetUserId,
        eventType: mappedEvent,
        trustTier: 'verified',
        payload: { itemId: target.id, stage: target.stage, title: target.title },
        idempotencyKey: `admin_verify::${target.id}::${nextStatus}`,
      });
    }

    if (!silent) {
      const stage2Hint =
        target.stage === 'skills' && nextStatus === 'verified'
          ? ' · به میز ارزیابی و سطح‌بندی (مرحله ۲) منتقل شد'
          : '';
      onNotify(
        'success',
        `وضعیت «${target.title}» ثبت شد`,
        `وضعیت جدید: ${getAdminStatusLabel(nextStatus)}${
          trimmedNote ? ' · همراه با یادداشت کارشناس' : ''
        }${stage2Hint}`
      );
    }
  };

  const handleBulkStatusApply = (nextStatus: AdminVerificationStatus) => {
    if (selectedRowIds.length === 0) return;
    const now = new Date().toISOString();
    const nextStore: AdminReviewStore = { ...reviewStore };
    const trimmedBulkNote = bulkNote.trim();

    let updatedCount = 0;
    for (const id of selectedRowIds) {
      const target = allItems.find((i) => i.id === id);
      if (!target) continue;
      updatedCount += 1;
      const finalNote = trimmedBulkNote || target.latestNote;
      const auditEntry: AdminAuditNote = {
        id: `audit-bulk-${Date.now()}-${updatedCount}`,
        author: reviewerName,
        note:
          trimmedBulkNote ||
          `تغییر گروهی وضعیت به «${getAdminStatusLabel(nextStatus)}»`,
        fromStatus: target.status,
        toStatus: nextStatus,
        createdAt: now,
      };
      nextStore[id] = {
        status: nextStatus,
        latestNote: finalNote,
        notesHistory: [auditEntry, ...target.notesHistory].slice(0, 20),
        updatedAt: now,
      };
    }

    setReviewStore(nextStore);
    saveAdminReviewStore(nextStore);
    setSelectedRowIds([]);
    setBulkNote('');
    onNotify(
      'success',
      `وضعیت ${toPersianDigits(updatedCount)} ردیف به‌صورت گروهی به‌روزرسانی شد`,
      `وضعیت اعمال‌شده: ${getAdminStatusLabel(nextStatus)}`
    );
  };

  const handleInspectRow = (itemId: string) => {
    setSelectedItemId(itemId);
    setMobileInspectorOpen(true);
  };

  const handleNavigateInspector = (direction: 'prev' | 'next') => {
    if (effectiveSelectedIndex < 0) return;
    const nextIdx =
      direction === 'next' ? effectiveSelectedIndex + 1 : effectiveSelectedIndex - 1;
    if (nextIdx >= 0 && nextIdx < filteredItems.length) {
      setSelectedItemId(filteredItems[nextIdx].id);
    }
  };

  const toggleSelectRow = (rowId: string) => {
    setSelectedRowIds((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
    );
  };

  const allFilteredSelected =
    filteredItems.length > 0 &&
    filteredItems.every((i) => selectedRowIds.includes(i.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedRowIds([]);
    } else {
      setSelectedRowIds(filteredItems.map((i) => i.id));
    }
  };

  const toggleDossierExpand = (userId: string) => {
    setExpandedDossierIds((prev) => {
      const current = prev[userId] ?? true;
      return { ...prev, [userId]: !current };
    });
  };

  const hasActiveFilters =
    stageFilter !== 'all' ||
    statusFilter !== 'all' ||
    provinceFilter !== 'all' ||
    onlyWithNotes ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setStageFilter('all');
    setStatusFilter('all');
    setProvinceFilter('all');
    setOnlyWithNotes(false);
    setSearchQuery('');
  };

  const handleExportCsv = () => {
    exportAdminItemsToCsv(filteredItems);
    onNotify(
      'info',
      'فایل گزارش خروجی آماده شد',
      `${toPersianDigits(filteredItems.length)} ردیف فیلترشده در قالب CSV ذخیره گردید.`
    );
  };

  const activeSectionMeta = getAdminSectionMeta(adminSection);

  const getSectionIcon = (section: AdminSectionKey, isActive: boolean) => {
    const cls = `h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-brand-tertiary'}`;
    switch (section) {
      case 'overview':
        return <LayoutDashboard className={cls} />;
      case 'verification':
        return <ShieldCheck className={cls} />;
      case 'evaluation':
        return (
          <AssessmentIcon
            className={`h-4 w-4 shrink-0 ${isActive ? 'text-brand-gold-light' : 'text-emerald-600'}`}
          />
        );
      case 'verification-identity': {
        const Icon = ADMIN_STAGE_CONFIG.identity.icon;
        return <Icon className={cls} />;
      }
      case 'verification-ownership': {
        const Icon = ADMIN_STAGE_CONFIG.ownership.icon;
        return <Icon className={cls} />;
      }
      case 'verification-roles': {
        const Icon = ADMIN_STAGE_CONFIG.roles.icon;
        return <Icon className={cls} />;
      }
      case 'verification-skills': {
        const Icon = ADMIN_STAGE_CONFIG.skills.icon;
        return <Icon className={cls} />;
      }
      case 'users':
        return <Users className={cls} />;
      case 'activity-cards':
        return <Activity className={cls} />;
      case 'dossiers':
        return <FolderKanban className={cls} />;
      case 'role-skills':
        return <Table2 className={cls} />;
      case 'gamification':
        return <Trophy className={cls} />;
      case 'announcements':
        return <Megaphone className={cls} />;
      case 'hub-services':
        return <Layers className={cls} />;
      case 'feedback':
        return <Bug className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-rose-500'}`} />;
      case 'core-settings':
        return <SlidersHorizontal className={cls} />;
      case 'permissions':
        return <KeyRound className={cls} />;
      case 'services':
      case 'ai-models':
      case 'tsms':
      case 'bale':
        return <ServerCog className={cls} />;
      default:
        return <Layers className={cls} />;
    }
  };

  const getSectionBadge = (
    section: AdminSectionKey
  ): { count: number; tone: 'amber' | 'rose' | 'neutral' } | null => {
    switch (section) {
      case 'evaluation':
        return pendingEvaluationCount > 0
          ? { count: pendingEvaluationCount, tone: 'amber' }
          : null;
      case 'verification-identity':
        return stageCounts.identity.pending > 0
          ? { count: stageCounts.identity.pending, tone: 'amber' }
          : null;
      case 'verification-ownership':
        return stageCounts.ownership.pending > 0
          ? { count: stageCounts.ownership.pending, tone: 'amber' }
          : null;
      case 'verification-roles':
        return stageCounts.roles.pending > 0
          ? { count: stageCounts.roles.pending, tone: 'amber' }
          : null;
      case 'verification-skills':
        return stageCounts.skills.pending > 0
          ? { count: stageCounts.skills.pending, tone: 'amber' }
          : null;
      case 'users':
        return (dbUsers.length || dossiers.length) > 0
          ? { count: dbUsers.length || dossiers.length, tone: 'neutral' }
          : null;
      case 'feedback':
        return newFeedbackCount > 0 ? { count: newFeedbackCount, tone: 'rose' } : null;
      default:
        return null;
    }
  };

  const isSectionItemActive = (section: AdminSectionKey): boolean => {
    if (adminSection === section) return true;
    if (
      section === 'services' &&
      (adminSection === 'ai-models' || adminSection === 'tsms' || adminSection === 'bale')
    ) {
      return true;
    }
    return false;
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-brand-surface">
      {/* Sidebar Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-ui-border px-4">
        <a
          href="/admin"
          onClick={(e) => {
            e.preventDefault();
            setAdminSection('overview');
            setMobileSidebarOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0"
        >
          <EshraghLogo size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-brand-primary truncate">مدیریت اشراق</div>
            <div className="text-[11px] text-status-gray truncate">پنل عملیات و نظارت</div>
          </div>
        </a>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="بستن منو"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-subtle lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* 6 Standard Collapsible Navigation Groups */}
      <nav
        aria-label="ناوبری بخش‌های پنل مدیریت"
        className="flex-1 overflow-y-auto px-3 py-3.5 space-y-3"
      >
        {ADMIN_NAV_GROUPS.map((group) => {
          const isCollapsed = collapsedGroups[group.key];
          return (
            <div key={group.key} className="space-y-1">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() =>
                  setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                }
                className="flex w-full items-center justify-between rounded-[8px] px-2 py-1.5 text-[11px] font-bold text-status-gray hover:bg-ui-subtle/70 hover:text-brand-primary transition-colors"
              >
                <span className="truncate">{group.label}</span>
                {isCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>

              {!isCollapsed && (
                <div className="space-y-0.5">
                  {group.sections.map((sectionKey) => {
                    const meta = ADMIN_SECTION_META[sectionKey];
                    const active = isSectionItemActive(sectionKey);
                    const badge = getSectionBadge(sectionKey);
                    return (
                      <a
                        key={sectionKey}
                        href={meta.routePath}
                        title={meta.fullTitle}
                        aria-current={active ? 'page' : undefined}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                            return;
                          }
                          e.preventDefault();
                          setAdminSection(sectionKey);
                          setMobileSidebarOpen(false);
                        }}
                        className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[9px] px-2.5 text-xs transition-colors ${
                          active
                            ? 'bg-brand-primary font-bold text-brand-surface shadow-xs'
                            : 'font-medium text-brand-text hover:bg-ui-subtle'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {getSectionIcon(sectionKey, active)}
                          <span className="truncate">{meta.navLabel}</span>
                        </span>
                        {badge && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              active
                                ? 'bg-white/20 text-white'
                                : badge.tone === 'rose'
                                ? 'bg-rose-500 text-white'
                                : badge.tone === 'amber'
                                ? 'bg-amber-500 text-white'
                                : 'bg-ui-primary-soft text-brand-primary'
                            }`}
                          >
                            {toPersianDigits(badge.count)}
                          </span>
                        )}
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Footer: Return to User Portal */}
      <div className="border-t border-ui-border p-3">
        <button
          type="button"
          onClick={onExitAdmin}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
        >
          <ArrowRight className="h-4 w-4 shrink-0" />
          <span>بازگشت به سامانه کاربر</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-eshragh-page={`admin-${adminSection}`}
      data-eshragh-module="AdminDashboardPage"
      className="min-h-dvh w-full max-w-full overflow-x-clip bg-brand-bg text-brand-text flex flex-col lg:flex-row"
    >
      {/* Desktop / Laptop Persistent Right Sidebar (lg+) */}
      <aside
        data-eshragh-section="admin-sidebar"
        className="hidden lg:block lg:w-[252px] xl:w-[264px] shrink-0 border-e border-ui-border sticky top-0 h-dvh"
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile & Tablet Slide-Over Navigation Drawer (< lg) */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="منوی داشبورد مدیریت"
        >
          <div
            className="fixed inset-0 bg-brand-primary/45 backdrop-blur-[1px]"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full border-e border-ui-border bg-brand-surface shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Center Main Operations Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar with Semantic Breadcrumb + Short Title & Subtitle */}
        <header
          data-eshragh-section="admin-header"
          className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-ui-border bg-brand-surface/95 px-4 py-2.5 sm:px-6 backdrop-blur-md"
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="باز کردن منوی مدیریت"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <nav
                aria-label="مسیر صفحه"
                className="flex items-center gap-1.5 text-[11px] text-status-gray overflow-hidden"
              >
                <a
                  href="/admin"
                  onClick={(e) => {
                    e.preventDefault();
                    setAdminSection('overview');
                  }}
                  className="whitespace-nowrap hover:text-brand-primary transition-colors"
                >
                  داشبورد مدیریت
                </a>
                {adminSection !== 'overview' && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline">/</span>
                    <span className="hidden sm:inline whitespace-nowrap">
                      {activeSectionMeta.groupLabel}
                    </span>
                  </>
                )}
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-brand-primary truncate">
                  {adminSection === 'role-skills' && selectedRoleSkillEntryId
                    ? 'جزئیات مهارت'
                    : activeSectionMeta.navLabel}
                </span>
              </nav>
              <h1 className="text-sm sm:text-base font-bold text-brand-primary truncate leading-snug">
                {adminSection === 'role-skills' && selectedRoleSkillEntryId
                  ? 'شناسنامه نقش‌ـ‌مهارت'
                  : activeSectionMeta.fullTitle}
              </h1>
              <p className="hidden md:block text-xs text-status-gray truncate">
                {activeSectionMeta.subtitle}
              </p>
            </div>
          </div>
        </header>

        {/* Main Scrollable Content Area */}
        <main
          data-eshragh-section={`admin-section-${adminSection}`}
          className="min-w-0 w-full max-w-full flex-1 p-4 sm:p-5 lg:p-6 space-y-5"
        >
          {dossiersError && !dossiersUnauthorized && (
            <section
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
            >
              <span className="font-medium leading-6">{dossiersError}</span>
              <button
                type="button"
                onClick={reloadDbDossiers}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-rose-700 px-3.5 text-xs font-bold text-white hover:bg-rose-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>تلاش مجدد</span>
              </button>
            </section>
          )}
          {!hasCheckedAdminAccess && loadingDossiers ? (
            <AdminTableSkeleton label="در حال بررسی دسترسی و بارگذاری پنل مدیریت" rows={6} />
          ) : dossiersUnauthorized && !loadingDossiers ? (
            <section
              role="alert"
              className="mx-auto max-w-lg rounded-[16px] border border-rose-200 bg-brand-surface p-6 text-center space-y-3 shadow-xs"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h2 className="text-base font-bold text-brand-primary">
                دسترسی محدود به مدیران سامانه
              </h2>
              <p className="text-xs leading-6 text-status-gray">
                نشست ورود معتبر مدیر شناسایی نشد یا حساب فعلی مجوز مشاهده این بخش را ندارد. برای
                ادامه با حساب مدیر وارد سامانه شوید.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                <a
                  href="/auth"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-white hover:opacity-95"
                >
                  ورود به سامانه
                </a>
                <button
                  type="button"
                  onClick={reloadDbDossiers}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>بررسی مجدد دسترسی</span>
                </button>
                <button
                  type="button"
                  onClick={onExitAdmin}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-ui-border-strong px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                >
                  بازگشت
                </button>
              </div>
            </section>
          ) : (
          <Suspense
            fallback={<AdminTableSkeleton label="در حال بارگذاری بخش مدیریت" rows={6} />}
          >
          {adminSection === 'overview' ? (
            <div className="space-y-5">
              {/* Executive KPI Summary Strip */}
              <section
                aria-label="شاخص‌های اصلی مدیریت"
                className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
              >
                <a
                  href="/admin/users"
                  onClick={(e) => {
                    e.preventDefault();
                    setAdminSection('users');
                  }}
                  className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
                >
                  <div className="text-xs font-semibold text-status-gray">کاربران ثبت‌شده</div>
                  <div className="mt-2 text-2xl font-bold text-brand-primary tabular-nums">
                    {toPersianDigits(dbUsers.length || dossiers.length)}
                  </div>
                  <div className="mt-1 text-[11px] text-status-gray">مشاهده لیست کامل</div>
                </a>
                <a
                  href="/admin/verification"
                  onClick={(e) => {
                    e.preventDefault();
                    setAdminSection('verification');
                  }}
                  className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
                >
                  <div className="text-xs font-semibold text-status-gray">در انتظار احراز</div>
                  <div className="mt-2 text-2xl font-bold text-[#A16207] tabular-nums">
                    {toPersianDigits(statusCounts.pending)}
                  </div>
                  <div className="mt-1 text-[11px] text-status-gray">
                    از مجموع {toPersianDigits(statusCounts.total)} ردیف
                  </div>
                </a>
                <a
                  href="/admin/evaluation"
                  onClick={(e) => {
                    e.preventDefault();
                    setAdminSection('evaluation');
                  }}
                  className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
                >
                  <div className="text-xs font-semibold text-status-gray">در انتظار سطح‌بندی</div>
                  <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                    {toPersianDigits(pendingEvaluationCount)}
                  </div>
                  <div className="mt-1 text-[11px] text-status-gray">
                    {toPersianDigits(verifiedSkillsCount)} مهارت احرازشده
                  </div>
                </a>
                <a
                  href="/admin/feedback"
                  onClick={(e) => {
                    e.preventDefault();
                    setAdminSection('feedback');
                  }}
                  className="rounded-[14px] border border-ui-border bg-brand-surface p-4 hover:border-brand-primary/40 transition-colors"
                >
                  <div className="text-xs font-semibold text-status-gray">گزارش‌های جدید</div>
                  <div className="mt-2 text-2xl font-bold text-rose-600 tabular-nums">
                    {toPersianDigits(newFeedbackCount)}
                  </div>
                  <div className="mt-1 text-[11px] text-status-gray">نیازمند بررسی پشتیبانی</div>
                </a>
              </section>

              {/* Action Queues */}
              <section
                aria-label="صف‌های نیازمند اقدام"
                className="rounded-[16px] border border-ui-border bg-brand-surface p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-brand-primary">صف‌های نیازمند اقدام</h2>
                    <p className="text-xs text-status-gray">
                      دسترسی مستقیم به هر مرحله از فرآیند احراز با آدرس اختصاصی
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  {(
                    [
                      ['identity', 'verification-identity'],
                      ['ownership', 'verification-ownership'],
                      ['roles', 'verification-roles'],
                      ['skills', 'verification-skills'],
                    ] as const
                  ).map(([stageKey, secKey]) => {
                    const meta = ADMIN_SECTION_META[secKey];
                    const counts = stageCounts[stageKey];
                    const StageIcon = ADMIN_STAGE_CONFIG[stageKey].icon;
                    return (
                      <a
                        key={secKey}
                        href={meta.routePath}
                        onClick={(e) => {
                          e.preventDefault();
                          setAdminSection(secKey);
                        }}
                        className="flex flex-col justify-between rounded-[12px] border border-ui-border bg-ui-subtle/40 p-4 hover:border-brand-primary/40 hover:bg-ui-primary-soft/30 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-bold text-brand-primary">
                            <StageIcon className="h-4 w-4 text-brand-tertiary" />
                            <span>{meta.navLabel}</span>
                          </span>
                          {counts.pending > 0 && (
                            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                              {toPersianDigits(counts.pending)} در انتظار
                            </span>
                          )}
                        </div>
                        <div className="mt-2 text-xs text-status-gray leading-5">
                          {meta.subtitle}
                        </div>
                        <div className="mt-3 text-[11px] font-bold text-brand-primary tabular-nums">
                          مجموع {toPersianDigits(counts.total)} مورد ←
                        </div>
                      </a>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : adminSection === 'evaluation' ? (
            <EvaluationAdminWorkspace
              allSkillItems={allSkillItems}
              evaluations={evaluationStore}
              reviewerName={reviewerName}
              onEvaluationUpdated={handleEvaluationUpdated}
              onJumpToVerification={() => {
                setStageFilter('skills');
                setStatusFilter('all');
                setAdminSection('verification-skills');
              }}
              onNotify={onNotify}
            />
          ) : adminSection === 'users' ? (
            <UsersAdminWorkspace
              onNotify={onNotify}
              onUsersMutated={reloadDbDossiers}
              onJumpToVerification={(q) => {
                setSearchQuery(q);
                setAdminSection('dossiers');
              }}
            />
          ) : adminSection === 'activity-cards' ? (
            <ActivityCardsAdminWorkspace />
          ) : adminSection === 'hub-services' ? (
            <HubServicesAdminWorkspace onNotify={onNotify} />
          ) : adminSection === 'gamification' ? (
            <EvaluationPolicyAdminWorkspace
              reviewerName={reviewerName}
              initialInnerTab="gamification"
              onNotify={onNotify}
            />
          ) : adminSection === 'role-skills' ? (
            selectedRoleSkillEntryId ? (
              <RoleSkillIdentityPage
                entryId={selectedRoleSkillEntryId}
                onBack={() => setRoleSkillEntry(null)}
                onNotify={onNotify}
              />
            ) : (
              <RoleSkillsAdminWorkspace
                onNotify={onNotify}
                onOpenEntry={(entryId) => setRoleSkillEntry(entryId)}
              />
            )
          ) : adminSection === 'core-settings' ? (
            <EvaluationPolicyAdminWorkspace
              reviewerName={reviewerName}
              onNotify={onNotify}
            />
          ) : adminSection === 'permissions' ? (
            <EvaluationPolicyAdminWorkspace
              reviewerName={reviewerName}
              initialInnerTab="entity_roles"
              onNotify={onNotify}
            />
          ) : adminSection === 'services' || adminSection === 'ai-models' ? (
            <EvaluationPolicyAdminWorkspace
              reviewerName={reviewerName}
              initialInnerTab="ai_models"
              onNotify={onNotify}
            />
          ) : adminSection === 'tsms' ? (
            <EvaluationPolicyAdminWorkspace
              reviewerName={reviewerName}
              initialInnerTab="tsms"
              onNotify={onNotify}
            />
          ) : adminSection === 'bale' ? (
            <EvaluationPolicyAdminWorkspace
              reviewerName={reviewerName}
              initialInnerTab="bale"
              onNotify={onNotify}
            />
          ) : adminSection === 'feedback' ? (
            <FeedbackAdminWorkspace
              onNotify={onNotify}
              onUnreadCountChange={setNewFeedbackCount}
            />
          ) : adminSection === 'announcements' ? (
            <SystemAnnouncementsAdminWorkspace onNotify={onNotify} />
          ) : (
            <>
          {/* 4-Status Summary Strip (Interactive Filters with 4 Distinct Colored Icons) */}
          <section
            aria-label="آمار وضعیت‌های احراز"
            className="grid grid-cols-2 md:grid-cols-4 gap-3"
          >
            {(['verified', 'pending', 'unverified', 'rejected'] as AdminVerificationStatus[]).map(
              (statusKey) => {
                const cfg = ADMIN_STATUS_CONFIG[statusKey];
                const Icon = cfg.icon;
                const count = statusCounts[statusKey];
                const pct =
                  statusCounts.total > 0
                    ? Math.round((count / statusCounts.total) * 100)
                    : 0;
                const isSelected = statusFilter === statusKey;

                return (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() =>
                      setStatusFilter(isSelected ? 'all' : statusKey)
                    }
                    aria-pressed={isSelected}
                    className={`rounded-[12px] border p-3.5 text-start transition-all duration-150 ${
                      isSelected
                        ? `${cfg.activeSurfaceClass} ${cfg.activeBorderClass}`
                        : 'border-ui-border bg-brand-surface hover:border-ui-border-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-brand-primary truncate">
                        {cfg.label}
                      </span>
                      <Icon className={`h-5 w-5 shrink-0 ${cfg.iconColorClass}`} />
                    </div>
                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      <span className="text-2xl font-bold text-brand-primary tabular-nums">
                        {toPersianDigits(count)}
                      </span>
                      <span className="text-[11px] font-medium text-status-gray tabular-nums">
                        {toPersianDigits(pct)}٪ از {toPersianDigits(statusCounts.total)}
                      </span>
                    </div>
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-ui-subtle">
                      <div
                        className={`h-full rounded-full ${cfg.barColorClass} transition-all duration-300`}
                        style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                      />
                    </div>
                  </button>
                );
              }
            )}
          </section>

          {/* Search, Filter & View Controls Toolbar */}
          <section
            aria-label="فیلتر و جستجو"
            className="rounded-[12px] border border-ui-border bg-brand-surface p-3.5 space-y-3"
          >
            <div className="flex flex-col md:flex-row gap-2.5">
              {/* Search Box */}
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجوی نام کاربر، کد ملی، شماره همراه، لینک، نقش، مهارت یا یادداشت..."
                  className="h-11 w-full rounded-[10px] border border-ui-border-strong bg-ui-subtle/50 ps-9 pe-3 text-xs text-brand-text placeholder:text-status-gray/70 focus:bg-brand-surface"
                />
              </div>

              {/* Filter Controls */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="فیلتر استان"
                  value={provinceFilter}
                  onChange={(e) => setProvinceFilter(e.target.value)}
                  className="h-11 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-medium text-brand-text"
                >
                  <option value="all">همه استان‌ها</option>
                  {provinces.map((prov) => (
                    <option key={prov} value={prov}>
                      استان {prov}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="مرتب‌سازی صف احراز"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as 'newest' | 'oldest' | 'status' | 'name_asc' | 'stage'
                    )
                  }
                  className="h-11 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-medium text-brand-text"
                >
                  <option value="newest">مرتب‌سازی: جدیدترین</option>
                  <option value="oldest">قدیمی‌ترین</option>
                  <option value="status">بر اساس وضعیت</option>
                  <option value="name_asc">نام کاربر (الف تا ی)</option>
                  <option value="stage">مرحله احراز</option>
                </select>

                <button
                  type="button"
                  onClick={() => setOnlyWithNotes((prev) => !prev)}
                  aria-pressed={onlyWithNotes}
                  className={`inline-flex h-11 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                    onlyWithNotes
                      ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                      : 'border-ui-border-strong bg-brand-surface text-brand-text hover:bg-ui-subtle'
                  }`}
                >
                  <MessageSquareText className="h-4 w-4 text-brand-tertiary" />
                  <span>فقط دارای یادداشت</span>
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-ui-border bg-ui-subtle px-3 text-xs font-bold text-status-gray hover:text-brand-primary whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>پاک کردن فیلترها</span>
                  </button>
                )}
              </div>
            </div>

            {/* Mobile/Tablet Stage Tabs + View Mode Switch */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-ui-border pt-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(['all', ...ADMIN_STAGE_ORDER] as StageFilter[]).map((st) => {
                  const isActive = stageFilter === st;
                  const label =
                    st === 'all' ? 'همه مراحل' : ADMIN_STAGE_CONFIG[st].shortLabel;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStageFilter(st)}
                      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                        isActive
                          ? 'bg-brand-primary text-brand-surface'
                          : 'bg-ui-subtle text-brand-text hover:bg-ui-primary-soft'
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          isActive ? 'text-brand-surface/80' : 'text-status-gray'
                        }`}
                      >
                        ({toPersianDigits(stageCounts[st].total)})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2">
                <span className="text-xs text-status-gray tabular-nums whitespace-nowrap">
                  نمایش {toPersianDigits(filteredItems.length)} ردیف
                </span>

                {/* View Mode Switch for Mobile (< md) */}
                <div className="flex md:hidden items-center gap-1 rounded-[8px] border border-ui-border bg-ui-subtle p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('rows')}
                    className={`h-8 rounded-[6px] px-2.5 text-[11px] font-bold whitespace-nowrap ${
                      viewMode === 'rows'
                        ? 'bg-brand-surface text-brand-primary shadow-xs'
                        : 'text-status-gray'
                    }`}
                  >
                    ردیف‌ها
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('dossiers')}
                    className={`h-8 rounded-[6px] px-2.5 text-[11px] font-bold whitespace-nowrap ${
                      viewMode === 'dossiers'
                        ? 'bg-brand-surface text-brand-primary shadow-xs'
                        : 'text-status-gray'
                    }`}
                  >
                    پرونده‌ها
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Bulk Action Bar (Appears when 1+ rows are checked) */}
          {selectedRowIds.length > 0 && (
            <section
              aria-label="اقدام گروهی روی ردیف‌های انتخاب‌شده"
              className="rounded-[12px] border border-brand-primary/30 bg-ui-primary-soft/60 p-3.5 space-y-3 motion-enter"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-brand-primary">
                  <ShieldCheck className="h-4 w-4 text-brand-tertiary" />
                  <span className="tabular-nums">
                    {toPersianDigits(selectedRowIds.length)} ردیف برای تعیین وضعیت گروهی انتخاب شده است
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRowIds([])}
                  className="text-xs font-bold text-status-gray hover:text-brand-primary"
                >
                  لغو انتخاب
                </button>
              </div>

              <div className="flex flex-col xl:flex-row items-stretch xl:items-center gap-2.5">
                <input
                  type="text"
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder="یادداشت مشترک برای ردیف‌های انتخاب‌شده (اختیاری)..."
                  className="h-10 flex-1 rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                />

                <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
                  {(['verified', 'pending', 'unverified', 'rejected'] as AdminVerificationStatus[]).map(
                    (st) => {
                      const cfg = ADMIN_STATUS_CONFIG[st];
                      const Icon = cfg.icon;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleBulkStatusApply(st)}
                          className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] border px-3 text-xs font-bold whitespace-nowrap transition-colors ${cfg.activeSurfaceClass} ${cfg.activeBorderClass} ${cfg.textColorClass} hover:opacity-90`}
                        >
                          <Icon className={`h-4 w-4 shrink-0 ${cfg.iconColorClass}`} />
                          <span>{cfg.label}</span>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Loading / Empty State */}
          {loadingDossiers && dbUsers.length === 0 ? (
            <AdminTableSkeleton label="در حال بارگذاری لیست احراز هویت و نقش‌ها" rows={6} />
          ) : filteredItems.length === 0 ? (
            <section className="rounded-[12px] border border-ui-border bg-brand-surface p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[12px] bg-ui-subtle text-status-gray">
                <Filter className="h-5 w-5" />
              </div>
              <h2 className="text-sm font-bold text-brand-primary">
                هیچ ردیفی با این فیلترها یافت نشد
              </h2>
              <p className="mx-auto max-w-sm text-xs text-status-gray">
                عبارت جستجو یا فیلترهای مرحله و وضعیت را تغییر دهید تا پرونده‌های احراز نمایش داده شوند.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-4 text-xs font-bold text-brand-surface"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>نمایش همه ردیف‌ها</span>
              </button>
            </section>
          ) : viewMode === 'rows' ? (
            /* ===============================================================
               VIEW MODE 1: ROW QUEUE (Responsive Table on md+, Cards on Mobile)
               =============================================================== */
            <section
              aria-label="جدول ردیف‌های احراز"
              className="min-w-0 max-w-full rounded-[12px] border border-ui-border bg-brand-surface overflow-hidden"
            >
              {/* Mobile & Tablet Card Stack (< lg) */}
              <div className="divide-y divide-ui-border lg:hidden">
                {filteredItems.map((item) => {
                  const stageMeta = ADMIN_STAGE_CONFIG[item.stage];
                  const StageIcon = stageMeta.icon;
                  const isSelected = effectiveSelectedItem?.id === item.id;
                  const isChecked = selectedRowIds.includes(item.id);

                  return (
                    <article
                      key={item.id}
                      className={`p-4 space-y-3 transition-colors ${
                        isSelected ? 'bg-ui-primary-soft/45' : 'bg-brand-surface'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleSelectRow(item.id)}
                            aria-label={`انتخاب ${item.title}`}
                            className="mt-0.5 text-brand-primary shrink-0"
                          >
                            {isChecked ? (
                              <CheckSquare className="h-5 w-5 text-brand-primary" />
                            ) : (
                              <Square className="h-5 w-5 text-status-gray/70" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-status-gray">
                              <span className="font-bold text-brand-primary">
                                {item.userFullName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{item.userProvince}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-brand-text">
                                <StageIcon className="h-3 w-3 text-brand-tertiary" />
                                {stageMeta.shortLabel}
                              </span>
                            </div>
                            <h3 className="mt-1 text-sm font-bold text-brand-primary">
                              {item.title}
                            </h3>
                            <p className="text-xs text-status-gray truncate">
                              {item.subtitle}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <AdminStatusDisplay status={item.status} compact />
                        <AdminQuickStatusButtons
                          currentStatus={item.status}
                          onSelect={(nextStatus) => commitItemUpdate(item.id, nextStatus)}
                          ariaGroupLabel={`تغییر وضعیت ${item.title}`}
                        />
                      </div>

                      {item.latestNote && (
                        <p className="rounded-[8px] bg-ui-subtle/80 px-3 py-2 text-[11px] leading-5 text-brand-text">
                          <span className="font-bold text-brand-primary">یادداشت: </span>
                          {item.latestNote}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        {item.evidence.url ? (
                          <a
                            href={item.evidence.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-brand-tertiary hover:underline"
                          >
                            <span>مشاهده لینک</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-status-gray tabular-nums">
                            <bdi dir="ltr">{toPersianDigits(item.userNationalCode)}</bdi>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => handleInspectRow(item.id)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
                        >
                          <MessageSquareText className="h-3.5 w-3.5 text-brand-tertiary" />
                          <span>بررسی و ثبت یادداشت</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Controlled RTL Scroll Hint on Medium Desktop (lg only) */}
              <div className="hidden lg:flex xl:hidden items-center justify-between border-b border-ui-border bg-ui-subtle/50 px-4 py-2 text-[11px] font-medium text-status-gray">
                <span>برای مشاهده همه ستون‌ها و وضعیت سریع، جدول را به چپ پیمایش کنید.</span>
                <span aria-hidden="true">← پیمایش افقی</span>
              </div>

              {/* Laptop / Widescreen Semantic Table (lg+) with Controlled RTL Scroll Wrapper */}
              <div
                dir="rtl"
                role="region"
                tabIndex={0}
                aria-label="جدول احراز هویت، مالکیت و نقش‌ها"
                className="hidden lg:block w-full max-w-full overflow-x-auto admin-table-scroll"
              >
                <table className="w-full min-w-[960px] border-collapse text-start text-[13px] leading-6">
                  <thead>
                    <tr className="border-b border-ui-border bg-ui-subtle/75 text-xs font-bold text-status-gray">
                      <th className="w-11 px-3.5 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={toggleSelectAllFiltered}
                          aria-label="انتخاب همه ردیف‌های نمایش‌داده‌شده"
                          className="inline-flex items-center justify-center text-brand-primary"
                        >
                          {allFilteredSelected ? (
                            <CheckSquare className="h-4.5 w-4.5 text-brand-primary" />
                          ) : (
                            <Square className="h-4.5 w-4.5 text-status-gray/70" />
                          )}
                        </button>
                      </th>
                      <th className="sticky start-0 z-20 bg-ui-subtle px-3.5 py-3.5 text-start whitespace-nowrap border-e border-ui-border/70">کاربر فعال</th>
                      <th className="px-3.5 py-3.5 text-start whitespace-nowrap">مرحله</th>
                      <th className="px-3.5 py-3.5 text-start">مورد احراز و شواهد</th>
                      <th className="px-3.5 py-3.5 text-start whitespace-nowrap">وضعیت فعلی</th>
                      <th className="px-3.5 py-3.5 text-start whitespace-nowrap">تعیین وضعیت سریع</th>
                      <th className="sticky end-0 z-20 bg-ui-subtle px-3.5 py-3.5 text-start whitespace-nowrap border-s border-ui-border/70">یادداشت و بررسی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ui-border text-[13px] leading-6">
                    {filteredItems.map((item) => {
                      const stageMeta = ADMIN_STAGE_CONFIG[item.stage];
                      const StageIcon = stageMeta.icon;
                      const isSelected = effectiveSelectedItem?.id === item.id;
                      const isChecked = selectedRowIds.includes(item.id);

                      return (
                        <tr
                          key={item.id}
                          onClick={() => handleInspectRow(item.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-ui-primary-soft/55'
                              : 'hover:bg-ui-subtle/55'
                          }`}
                        >
                          <td
                            className="px-3.5 py-3.5 text-center align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => toggleSelectRow(item.id)}
                              aria-label={`انتخاب ${item.title}`}
                              className="inline-flex items-center justify-center"
                            >
                              {isChecked ? (
                                <CheckSquare className="h-4.5 w-4.5 text-brand-primary" />
                              ) : (
                                <Square className="h-4.5 w-4.5 text-status-gray/65" />
                              )}
                            </button>
                          </td>

                          <td
                            className={`sticky start-0 z-10 px-3.5 py-3.5 align-middle whitespace-nowrap border-e border-ui-border/60 ${
                              isSelected ? 'bg-ui-primary-soft' : 'bg-brand-surface'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-xs font-bold text-brand-primary">
                                {item.userInitials}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-brand-primary truncate max-w-[160px]">
                                  {item.userFullName}
                                </div>
                                <div className="text-xs text-status-gray tabular-nums">
                                  {item.userProvince} ·{' '}
                                  <bdi dir="ltr">{formatPhoneDisplay(item.userPhone)}</bdi>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-3.5 py-3.5 align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 font-medium text-brand-text">
                              <StageIcon className="h-4 w-4 text-brand-tertiary shrink-0" />
                              <span>{stageMeta.shortLabel}</span>
                            </span>
                          </td>

                          <td className="px-3.5 py-3.5 align-middle max-w-[300px]">
                            <div className="font-bold text-brand-primary truncate">
                              {item.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-status-gray truncate">
                              <span className="truncate">{item.subtitle}</span>
                              {item.evidence.url && (
                                <a
                                  href={item.evidence.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label="باز کردن لینک در پنجره جدید"
                                  className="inline-flex shrink-0 text-brand-tertiary hover:text-brand-primary"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                            {/* Linked Evidence & Document Summary Pills */}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] tabular-nums">
                              {item.evidence.relatedCard && (
                                <span className="inline-flex items-center rounded-[5px] bg-ui-primary-soft px-1.5 py-0.5 font-bold text-brand-primary">
                                  متصل به فعالیت
                                </span>
                              )}
                              {(item.evidence.relatedEnvironments?.length || 0) > 0 && (
                                <span className="inline-flex items-center rounded-[5px] bg-ui-subtle px-1.5 py-0.5 font-medium text-brand-text">
                                  {toPersianDigits(item.evidence.relatedEnvironments!.length)} لینک محیط
                                </span>
                              )}
                              {(item.evidence.relatedAttachments?.length || 0) > 0 ? (
                                <span className="inline-flex items-center rounded-[5px] bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">
                                  {toPersianDigits(item.evidence.relatedAttachments!.length)} مستند پیوست
                                </span>
                              ) : item.evidence.documentName ? (
                                <span className="inline-flex items-center rounded-[5px] bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">
                                  ۱ سند ثبت‌شده
                                </span>
                              ) : null}
                              {typeof item.evidence.aiConfidencePercent === 'number' && (
                                <span className="inline-flex items-center rounded-[5px] bg-ui-subtle px-1.5 py-0.5 font-medium text-status-gray">
                                  اطمینان {toPersianDigits(item.evidence.aiConfidencePercent)}٪
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-3.5 py-3.5 align-middle whitespace-nowrap">
                            <AdminStatusDisplay status={item.status} compact />
                          </td>

                          <td
                            className="px-3.5 py-3.5 align-middle whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <AdminQuickStatusButtons
                              currentStatus={item.status}
                              onSelect={(nextStatus) => commitItemUpdate(item.id, nextStatus)}
                              ariaGroupLabel={`تغییر وضعیت ${item.title}`}
                            />
                          </td>

                          <td
                            className={`sticky end-0 z-10 px-3.5 py-3.5 align-middle whitespace-nowrap border-s border-ui-border/60 ${
                              isSelected ? 'bg-ui-primary-soft' : 'bg-brand-surface'
                            }`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleInspectRow(item.id)}
                              aria-label={`مستندات و بررسی ${item.title}`}
                              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-brand-primary/25 bg-ui-primary-soft/50 px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
                            >
                              <MessageSquareText
                                className="h-3.5 w-3.5 shrink-0 text-brand-tertiary"
                              />
                              <span>مستندات و بررسی</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            /* ===============================================================
               VIEW MODE 2: USER DOSSIERS (Grouped by Active Registered User)
               =============================================================== */
            <section aria-label="پرونده کاربران فعال" className="space-y-4">
              {filteredDossiers.map((dossier: AdminUserDossier) => {
                const isExpanded = expandedDossierIds[dossier.userId] ?? true;

                return (
                  <article
                    key={dossier.userId}
                    className="rounded-[12px] border border-ui-border bg-brand-surface overflow-hidden"
                  >
                    {/* Dossier Header with 4-Stage Status Overview */}
                    <div
                      onClick={() => toggleDossierExpand(dossier.userId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleDossierExpand(dossier.userId);
                        }
                      }}
                      className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-ui-subtle/50 px-4 py-3.5 cursor-pointer hover:bg-ui-subtle transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-primary text-xs font-bold text-brand-surface">
                          {dossier.initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <h3 className="text-sm font-bold text-brand-primary truncate">
                              {dossier.fullName}
                            </h3>
                            {dossier.isLiveCurrentUser && (
                              <span className="text-[11px] font-bold text-brand-tertiary">
                                · ثبت زنده فعلی
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-status-gray">
                            <span>{dossier.province}</span>
                            <span aria-hidden="true">·</span>
                            <bdi dir="ltr" className="tabular-nums">
                              کد ملی: {toPersianDigits(dossier.nationalCode)}
                            </bdi>
                            <span aria-hidden="true">·</span>
                            <span>{dossier.groupName}</span>
                          </div>
                        </div>
                      </div>

                      {/* 4-Stage Summary Strip */}
                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
                        <div className="grid grid-cols-2 sm:flex items-center gap-2 text-[11px]">
                          {ADMIN_STAGE_ORDER.map((st) => {
                            const sum = summarizeStageStatus(dossier.items, st);
                            if (!sum.status) return null;
                            const stCfg = ADMIN_STATUS_CONFIG[sum.status];
                            const StIcon = stCfg.icon;
                            return (
                              <span
                                key={st}
                                className="inline-flex items-center gap-1.5 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1 whitespace-nowrap"
                              >
                                <StIcon className={`h-3.5 w-3.5 shrink-0 ${stCfg.iconColorClass}`} />
                                <span className="font-bold text-brand-primary">
                                  {ADMIN_STAGE_CONFIG[st].shortLabel}
                                </span>
                                <span className="text-status-gray tabular-nums">
                                  ({toPersianDigits(sum.verified)}/{toPersianDigits(sum.total)})
                                </span>
                              </span>
                            );
                          })}
                        </div>

                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-status-gray">
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Stage Rows */}
                    {isExpanded && (
                      <div className="divide-y divide-ui-border border-t border-ui-border">
                        {dossier.items.map((item) => {
                          const stageMeta = ADMIN_STAGE_CONFIG[item.stage];
                          const StageIcon = stageMeta.icon;
                          const isSelected = effectiveSelectedItem?.id === item.id;

                          return (
                            <div
                              key={item.id}
                              onClick={() => handleInspectRow(item.id)}
                              className={`flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-ui-primary-soft/45'
                                  : 'hover:bg-ui-subtle/45'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-subtle text-brand-primary">
                                  <StageIcon className="h-4 w-4 text-brand-tertiary" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                                    <span className="font-bold text-brand-primary">
                                      {item.title}
                                    </span>
                                    <span aria-hidden="true" className="text-status-gray">·</span>
                                    <span className="text-[11px] text-status-gray">
                                      {stageMeta.label}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-status-gray truncate">
                                    {item.subtitle}
                                  </div>
                                  {item.latestNote && (
                                    <div className="mt-1 text-[11px] text-brand-text truncate">
                                      <span className="font-bold text-brand-primary">یادداشت: </span>
                                      {item.latestNote}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div
                                className="flex flex-wrap items-center justify-between md:justify-end gap-2.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <AdminStatusDisplay status={item.status} compact />
                                <AdminQuickStatusButtons
                                  currentStatus={item.status}
                                  onSelect={(nextStatus) =>
                                    commitItemUpdate(item.id, nextStatus)
                                  }
                                  ariaGroupLabel={`تغییر وضعیت ${item.title}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleInspectRow(item.id)}
                                  className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
                                >
                                  <MessageSquareText className="h-3.5 w-3.5 text-brand-tertiary" />
                                  <span>یادداشت</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          )}
            </>
          )}
          </Suspense>
          )}
        </main>
      </div>

      {/* Widescreen Persistent Left Inspector Panel (2xl: >= 1536px) */}
      {(adminSection === 'verification' ||
        adminSection === 'verification-identity' ||
        adminSection === 'verification-ownership' ||
        adminSection === 'verification-roles' ||
        adminSection === 'verification-skills' ||
        adminSection === 'dossiers') && (
      <aside className="hidden 2xl:block 2xl:w-[490px] shrink-0 border-s border-ui-border sticky top-0 h-dvh">
        <AdminInspectorPanel
          item={effectiveSelectedItem}
          currentIndex={effectiveSelectedIndex}
          totalFiltered={filteredItems.length}
          onNavigateItem={handleNavigateInspector}
          onSaveDecision={(itemId, nextStatus, noteText) =>
            commitItemUpdate(itemId, nextStatus, noteText)
          }
        />
      </aside>
      )}

      {/* Slide-Over Inspector Drawer for Mobile, Tablet & Laptop (< 2xl) */}
      {(adminSection === 'verification' ||
        adminSection === 'verification-identity' ||
        adminSection === 'verification-ownership' ||
        adminSection === 'verification-roles' ||
        adminSection === 'verification-skills' ||
        adminSection === 'dossiers') &&
        mobileInspectorOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end 2xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="پنل بررسی و ثبت یادداشت"
        >
          <div
            className="fixed inset-0 bg-brand-primary/45 backdrop-blur-[1px]"
            onClick={() => setMobileInspectorOpen(false)}
          />
          <div className="relative z-10 h-full w-full sm:w-[540px] max-w-full border-s border-ui-border bg-brand-surface shadow-2xl">
            <AdminInspectorPanel
              item={effectiveSelectedItem}
              currentIndex={effectiveSelectedIndex}
              totalFiltered={filteredItems.length}
              onNavigateItem={handleNavigateInspector}
              onSaveDecision={(itemId, nextStatus, noteText) =>
                commitItemUpdate(itemId, nextStatus, noteText)
              }
              onCloseMobile={() => setMobileInspectorOpen(false)}
              isDrawerMode
            />
          </div>
        </div>
      )}
    </div>
  );
};
