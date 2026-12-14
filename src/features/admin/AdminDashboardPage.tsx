import React, { useEffect, useMemo, useState } from 'react';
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
  Layers,
  LayoutList,
  Menu,
  Megaphone,
  MessageSquareText,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Table2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { EshraghLogo } from '../../components/brand/EshraghLogo';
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
  fetchAdminDossiersFromDb,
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
import { AdminSectionKey } from '../../lib/routes';
import { fetchFeedbackReports } from '../../services/feedback.service';
import { AdminInspectorPanel } from './AdminInspectorPanel';
import { BaleAdminWorkspace } from './BaleAdminWorkspace';
import { AiModelsAdminWorkspace } from './AiModelsAdminWorkspace';
import { TsmsAdminWorkspace } from './TsmsAdminWorkspace';
import { EvaluationAdminWorkspace } from './EvaluationAdminWorkspace';
import { FeedbackAdminWorkspace } from './FeedbackAdminWorkspace';
import { SystemAnnouncementsAdminWorkspace } from './SystemAnnouncementsAdminWorkspace';
import { GamificationAdminWorkspace } from './gamification/GamificationAdminWorkspace';
import { RoleSkillsAdminWorkspace } from './RoleSkillsAdminWorkspace';
import { ActivityCardsAdminWorkspace } from './ActivityCardsAdminWorkspace';
import {
  RoleSkillIdentityPage,
  RoleSkillsIdentitySubmenu,
} from './RoleSkillIdentityPage';
import { UsersAdminWorkspace } from './UsersAdminWorkspace';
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
    initialSection || 'verification'
  );
  const [selectedRoleSkillEntryId, setSelectedRoleSkillEntryId] = useState<string | null>(
    initialRoleSkillEntryId || null
  );
  const [newFeedbackCount, setNewFeedbackCount] = useState<number>(0);

  const reloadDbDossiers = () => {
    void fetchAdminDossiersFromDb().then((res) => {
      if (!res) return;
      setDbUsers(res.users || []);
      if (res.adminReviews && Object.keys(res.adminReviews).length > 0) {
        setReviewStore((prev) => {
          const merged: AdminReviewStore = { ...res.adminReviews };
          for (const [k, v] of Object.entries(prev)) {
            if (!merged[k] || Date.parse(v.updatedAt || '') > Date.parse(merged[k].updatedAt || '')) {
              merged[k] = v;
            }
          }
          return merged;
        });
      }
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
    if (next !== 'role-skills') {
      setSelectedRoleSkillEntryId(null);
      onRoleSkillEntryChange?.(null);
    }
  };

  const setRoleSkillEntry = (entryId: string | null) => {
    setSelectedRoleSkillEntryId(entryId);
    onRoleSkillEntryChange?.(entryId);
  };

  const openRoleSkillsTable = () => {
    setRoleSkillEntry(null);
    setAdminSection('role-skills');
  };

  useEffect(() => {
    if (initialSection && initialSection !== adminSection) {
      setAdminSectionState(initialSection);
    }
  }, [initialSection, adminSection]);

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
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('rows');

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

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
    });
  }, [allItems, stageFilter, statusFilter, provinceFilter, onlyWithNotes, searchQuery]);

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

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-brand-surface">
      {/* Sidebar Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-ui-border px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <EshraghLogo size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-brand-primary truncate">مدیریت اشراق</div>
            <div className="text-[11px] text-status-gray truncate">میز احراز و ارزیابی</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="بستن منو"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-subtle lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Stage Queues Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Top-Level Admin Section Switcher */}
        <div className="space-y-1.5 border-b border-ui-border pb-4">
          <div className="px-2 pb-1 text-[11px] font-bold text-status-gray">
            ماژول‌های پنل مدیریت
          </div>
          <button
            type="button"
            onClick={() => {
              setAdminSection('verification');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'verification'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>میز احراز (مرحله ۱)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('evaluation');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'evaluation'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Award
                className={`h-4 w-4 shrink-0 ${
                  adminSection === 'evaluation' ? 'text-brand-gold-light' : 'text-emerald-600'
                }`}
              />
              <span className="truncate">میز ارزیابی و سطح‌بندی (مرحله ۲)</span>
            </span>
            {(pendingEvaluationCount > 0 || verifiedSkillsCount > 0) && (
              <span
                title={
                  pendingEvaluationCount > 0
                    ? 'مهارت احرازشده در انتظار سطح‌بندی'
                    : 'تعداد مهارت‌های احرازشده'
                }
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                  adminSection === 'evaluation'
                    ? 'bg-white/20 text-white'
                    : pendingEvaluationCount > 0
                    ? 'bg-amber-500 text-white'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {toPersianDigits(
                  pendingEvaluationCount > 0 ? pendingEvaluationCount : verifiedSkillsCount
                )}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('users');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'users'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Users className="h-4 w-4 shrink-0 text-brand-tertiary" />
              <span className="truncate">لیست کاربران (دیتابیس)</span>
            </span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                adminSection === 'users'
                  ? 'bg-white/20 text-white'
                  : 'bg-ui-primary-soft text-brand-primary'
              }`}
            >
              {toPersianDigits(dbUsers.length || dossiers.length)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('activity-cards');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'activity-cards'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <Activity className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span>کارت‌های فعالیت کاربران</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('gamification');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'gamification'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <Trophy className="h-4 w-4 shrink-0 text-brand-gold-light" />
            <span>مدیریت گیمیفیکیشن</span>
          </button>
          <button
            type="button"
            onClick={() => {
              openRoleSkillsTable();
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'role-skills'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <Table2 className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span>جدول نقش-مهارت</span>
          </button>
          {adminSection === 'role-skills' && (
            <RoleSkillsIdentitySubmenu
              selectedEntryId={selectedRoleSkillEntryId}
              onSelect={(entryId) => {
                setRoleSkillEntry(entryId);
                setMobileSidebarOpen(false);
              }}
            />
          )}
          <button
            type="button"
            onClick={() => {
              setAdminSection('ai-models');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'ai-models'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span>مدل‌های هوش مصنوعی</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('tsms');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'tsms'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <MessageSquareText className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span>تنظیمات پیامک TSMS</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('bale');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'bale'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span>تنظیمات ربات بله</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('feedback');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'feedback'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Bug className="h-4 w-4 shrink-0 text-rose-500" />
              <span className="truncate">گزارش اشکال و پیشنهادها</span>
            </span>
            {newFeedbackCount > 0 && (
              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                {toPersianDigits(newFeedbackCount)}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminSection('announcements');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              adminSection === 'announcements'
                ? 'bg-brand-primary text-brand-surface'
                : 'text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <Megaphone className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <span>پیام‌های عمومی</span>
          </button>
        </div>

        {adminSection === 'verification' && (
        <nav aria-label="مراحل احراز" className="space-y-1">
          <div className="px-2 pb-1 text-[11px] font-bold text-status-gray">
            صف‌های احراز کاربران فعال
          </div>

          <button
            type="button"
            onClick={() => {
              setStageFilter('all');
              setMobileSidebarOpen(false);
            }}
            className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] px-3 text-xs transition-colors ${
              stageFilter === 'all'
                ? 'bg-ui-primary-soft font-bold text-brand-primary'
                : 'font-medium text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Layers className="h-4 w-4 shrink-0 text-brand-tertiary" />
              <span className="truncate">همه مراحل احراز</span>
            </span>
            <span className="text-[11px] tabular-nums text-status-gray">
              {toPersianDigits(stageCounts.all.total)}
            </span>
          </button>

          {ADMIN_STAGE_ORDER.map((stageKey) => {
            const meta = ADMIN_STAGE_CONFIG[stageKey];
            const Icon = meta.icon;
            const counts = stageCounts[stageKey];
            const isActive = stageFilter === stageKey;

            return (
              <button
                key={stageKey}
                type="button"
                onClick={() => {
                  setStageFilter(stageKey);
                  setMobileSidebarOpen(false);
                }}
                className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] px-3 text-xs transition-colors ${
                  isActive
                    ? 'bg-ui-primary-soft font-bold text-brand-primary'
                    : 'font-medium text-brand-text hover:bg-ui-subtle'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-brand-primary' : 'text-status-gray'
                    }`}
                  />
                  <span className="truncate">{meta.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0 text-[11px] tabular-nums">
                  {counts.pending > 0 && (
                    <span
                      title="در انتظار احراز"
                      className="font-bold text-[#A16207]"
                    >
                      {toPersianDigits(counts.pending)}
                    </span>
                  )}
                  <span className="text-status-gray">/ {toPersianDigits(counts.total)}</span>
                </span>
              </button>
            );
          })}
        </nav>
        )}

        {adminSection === 'verification' && (
        /* Status Quick Filters & Icon Legend */
        <div className="space-y-1 border-t border-ui-border pt-4">
          <div className="px-2 pb-1 text-[11px] font-bold text-status-gray">
            راهنمای آیکن‌ها و فیلتر وضعیت
          </div>

          {ADMIN_STATUS_ORDER.map((statusKey) => {
            const cfg = ADMIN_STATUS_CONFIG[statusKey];
            const Icon = cfg.icon;
            const isActive = statusFilter === statusKey;
            const count = statusCounts[statusKey];

            return (
              <button
                key={statusKey}
                type="button"
                onClick={() => {
                  setStatusFilter(isActive ? 'all' : statusKey);
                  setMobileSidebarOpen(false);
                }}
                className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[10px] px-3 text-xs transition-colors ${
                  isActive
                    ? `${cfg.activeSurfaceClass} font-bold ${cfg.textColorClass}`
                    : 'font-medium text-brand-text hover:bg-ui-subtle'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className={`h-4 w-4 shrink-0 ${cfg.iconColorClass}`} />
                  <span className="truncate">{cfg.label}</span>
                </span>
                <span className="text-[11px] font-bold tabular-nums text-status-gray">
                  {toPersianDigits(count)}
                </span>
              </button>
            );
          })}
        </div>
        )}

        {/* Active Users Summary */}
        <div className="rounded-[12px] border border-ui-border bg-ui-subtle/70 p-3 text-xs space-y-1">
          <div className="flex items-center justify-between font-bold text-brand-primary">
            <span>کاربران دارای فعالیت ثبت‌شده</span>
            <span className="tabular-nums">{toPersianDigits(dossiers.length)} نفر</span>
          </div>
          <p className="text-[11px] text-status-gray leading-5">
            تغییرات وضعیت و یادداشت‌های هر ردیف بلافاصله در پرونده ثبت می‌شوند.
          </p>
        </div>
      </div>

      {/* Sidebar Footer: Return to User Portal */}
      <div className="border-t border-ui-border p-3">
        <button
          type="button"
          onClick={onExitAdmin}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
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
      className="min-h-dvh w-full bg-brand-bg text-brand-text flex flex-col lg:flex-row"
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
        {/* Sticky Top Command Bar */}
        <header
          data-eshragh-section="admin-header"
          className="sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between gap-3 border-b border-ui-border bg-brand-surface/95 px-4 sm:px-6 backdrop-blur-md"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="باز کردن منوی مدیریت"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-ui-border bg-brand-surface text-brand-primary hover:bg-ui-subtle lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-status-gray">
                <span className="hidden sm:inline whitespace-nowrap">داشبورد مدیریت</span>
                <span aria-hidden="true" className="hidden sm:inline">/</span>
                <h1 className="text-sm sm:text-base font-bold text-brand-primary truncate">
                  {adminSection === 'evaluation'
                    ? 'میز ارزیابی و سطح‌بندی مهارت‌ها (الف · ب · ج · د)'
                    : adminSection === 'users'
                    ? 'لیست کاربران ثبت‌شده در دیتابیس'
                    : adminSection === 'activity-cards'
                    ? 'کارت‌های فعالیت کاربران'
                    : adminSection === 'gamification'
                    ? 'مدیریت جامع گیمیفیکیشن و موتور قوانین'
                    : adminSection === 'role-skills'
                    ? selectedRoleSkillEntryId
                      ? 'شناسنامه نقش‌ـ‌مهارت'
                      : 'جدول مرجع نقش-مهارت (دیتابیس)'
                    : adminSection === 'ai-models'
                    ? 'تنظیمات مدل‌های هوش مصنوعی (گپ‌جی‌پی‌تی و OpenAI)'
                    : adminSection === 'tsms'
                    ? 'تنظیمات سرویس پیامکی TSMS'
                    : adminSection === 'bale'
                    ? 'تنظیمات ربات بله برای کد ورود'
                    : adminSection === 'feedback'
                    ? 'گزارش اشکال، پیشنهادها و دیتابیس یکپارچه'
                    : adminSection === 'announcements'
                    ? 'پیام‌های عمومی سامانه برای کاربران'
                    : stageFilter === 'all'
                    ? 'احراز هویت، مالکیت، نقش‌ها و مهارت‌ها'
                    : getAdminStageLabel(stageFilter)}
                </h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Quick Stage 2 Evaluation Desk Toggle */}
            <button
              type="button"
              onClick={() =>
                setAdminSection(adminSection === 'evaluation' ? 'verification' : 'evaluation')
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <Award className="h-4 w-4 shrink-0 text-emerald-700" />
              <span className="hidden sm:inline">
                {adminSection === 'evaluation' ? 'میز احراز (مرحله ۱)' : 'میز ارزیابی (مرحله ۲)'}
              </span>
              {pendingEvaluationCount > 0 && adminSection !== 'evaluation' && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] text-white tabular-nums">
                  {toPersianDigits(pendingEvaluationCount)}
                </span>
              )}
            </button>

            {/* Quick Section Toggle */}
            <button
              type="button"
              onClick={() =>
                setAdminSection(adminSection === 'users' ? 'verification' : 'users')
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-brand-primary/25 bg-ui-primary-soft px-3 text-xs font-bold text-brand-primary hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Users className="h-4 w-4 shrink-0 text-brand-primary" />
              <span className="hidden sm:inline">
                {adminSection === 'users' ? 'صف‌های احراز' : 'لیست کاربران'}
              </span>
              <span className="rounded-full bg-brand-primary px-1.5 py-0.5 text-[10px] text-white tabular-nums">
                {toPersianDigits(dbUsers.length || dossiers.length)}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setAdminSection(adminSection === 'feedback' ? 'verification' : 'feedback')
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50/80 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors whitespace-nowrap"
            >
              <Bug className="h-4 w-4 shrink-0 text-rose-600" />
              <span className="hidden sm:inline">
                {adminSection === 'feedback' ? 'صف‌های احراز' : 'گزارش اشکال'}
              </span>
              {newFeedbackCount > 0 && (
                <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] text-white tabular-nums">
                  {toPersianDigits(newFeedbackCount)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setAdminSection(adminSection === 'ai-models' ? 'verification' : 'ai-models')
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-brand-tertiary/40 bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
            >
              <Bot className="h-4 w-4 shrink-0 text-brand-tertiary" />
              <span className="hidden sm:inline">
                {adminSection === 'ai-models' ? 'صف‌های احراز' : 'مدل‌های هوش مصنوعی'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setAdminSection(adminSection === 'role-skills' ? 'verification' : 'role-skills')
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-ui-primary-soft px-3 text-xs font-bold text-brand-primary hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Table2 className="h-4 w-4 shrink-0 text-brand-tertiary" />
              <span className="hidden sm:inline">
                {adminSection === 'role-skills' ? 'صف‌های احراز' : 'جدول نقش-مهارت'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setAdminSection(adminSection === 'gamification' ? 'verification' : 'gamification')
              }
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-brand-gold-light bg-ui-gold-soft px-3 text-xs font-bold text-brand-primary hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Trophy className="h-4 w-4 shrink-0 text-brand-gold" />
              <span>
                {adminSection === 'gamification' ? 'صف‌های احراز' : 'مدیریت گیمیفیکیشن'}
              </span>
            </button>

            {adminSection === 'verification' && (
            /* View Mode Segmented Switcher (md+) */
            <div className="hidden md:flex items-center gap-1 rounded-[10px] border border-ui-border bg-ui-subtle p-1">
              <button
                type="button"
                onClick={() => setViewMode('rows')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewMode === 'rows'
                    ? 'bg-brand-surface text-brand-primary shadow-xs'
                    : 'text-status-gray hover:text-brand-primary'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>صف ردیف‌ها</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('dossiers')}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewMode === 'dossiers'
                    ? 'bg-brand-surface text-brand-primary shadow-xs'
                    : 'text-status-gray hover:text-brand-primary'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>پرونده کاربران</span>
              </button>
            </div>
            )}

            {adminSection === 'verification' && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0 text-brand-tertiary" />
              <span className="hidden sm:inline">خروجی CSV</span>
            </button>
            )}

            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface hover:opacity-95 transition-opacity whitespace-nowrap lg:hidden"
            >
              <ArrowRight className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">نمای کاربر</span>
            </button>
          </div>
        </header>

        {/* Main Scrollable Content Area */}
        <main
          data-eshragh-section={`admin-section-${adminSection}`}
          className="flex-1 p-4 sm:p-5 lg:p-6 space-y-5"
        >
          {adminSection === 'evaluation' ? (
            <EvaluationAdminWorkspace
              allSkillItems={allSkillItems}
              evaluations={evaluationStore}
              reviewerName={reviewerName}
              onEvaluationUpdated={handleEvaluationUpdated}
              onJumpToVerification={() => {
                setStageFilter('skills');
                setStatusFilter('all');
                setAdminSection('verification');
              }}
              onNotify={onNotify}
            />
          ) : adminSection === 'users' ? (
            <UsersAdminWorkspace
              onNotify={onNotify}
              onUsersMutated={reloadDbDossiers}
              onJumpToVerification={(q) => {
                setSearchQuery(q);
                setViewMode('dossiers');
                setAdminSection('verification');
              }}
            />
          ) : adminSection === 'activity-cards' ? (
            <ActivityCardsAdminWorkspace />
          ) : adminSection === 'gamification' ? (
            <GamificationAdminWorkspace onNotify={onNotify} />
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
          ) : adminSection === 'ai-models' ? (
            <AiModelsAdminWorkspace onNotify={onNotify} />
          ) : adminSection === 'tsms' ? (
            <TsmsAdminWorkspace onNotify={onNotify} />
          ) : adminSection === 'bale' ? (
            <BaleAdminWorkspace onNotify={onNotify} />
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

          {/* Empty State */}
          {filteredItems.length === 0 ? (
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
              className="rounded-[12px] border border-ui-border bg-brand-surface overflow-hidden"
            >
              {/* Mobile Card Stack (< md) */}
              <div className="divide-y divide-ui-border md:hidden">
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

              {/* Tablet / Laptop / Widescreen High-Density Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-start">
                  <thead>
                    <tr className="border-b border-ui-border bg-ui-subtle/70 text-[11px] font-bold text-status-gray">
                      <th className="w-11 px-3 py-3 text-center">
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
                      <th className="px-3 py-3 text-start whitespace-nowrap">کاربر فعال</th>
                      <th className="px-3 py-3 text-start whitespace-nowrap">مرحله</th>
                      <th className="px-3 py-3 text-start">مورد احراز و شواهد</th>
                      <th className="px-3 py-3 text-start whitespace-nowrap">وضعیت فعلی</th>
                      <th className="px-3 py-3 text-start whitespace-nowrap">تعیین وضعیت سریع</th>
                      <th className="px-3 py-3 text-start whitespace-nowrap">یادداشت و بررسی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ui-border text-xs">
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
                            className="px-3 py-3 text-center align-middle"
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

                          <td className="px-3 py-3 align-middle whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-[11px] font-bold text-brand-primary">
                                {item.userInitials}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-brand-primary truncate max-w-[155px]">
                                  {item.userFullName}
                                </div>
                                <div className="text-[11px] text-status-gray tabular-nums">
                                  {item.userProvince} ·{' '}
                                  <bdi dir="ltr">{formatPhoneDisplay(item.userPhone)}</bdi>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3 align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 font-medium text-brand-text">
                              <StageIcon className="h-3.5 w-3.5 text-brand-tertiary shrink-0" />
                              <span>{stageMeta.shortLabel}</span>
                            </span>
                          </td>

                          <td className="px-3 py-3 align-middle max-w-[320px]">
                            <div className="font-bold text-brand-primary truncate">
                              {item.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-status-gray truncate">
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
                            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] tabular-nums">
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

                          <td className="px-3 py-3 align-middle whitespace-nowrap">
                            <AdminStatusDisplay status={item.status} compact />
                          </td>

                          <td
                            className="px-3 py-3 align-middle whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <AdminQuickStatusButtons
                              currentStatus={item.status}
                              onSelect={(nextStatus) => commitItemUpdate(item.id, nextStatus)}
                              ariaGroupLabel={`تغییر وضعیت ${item.title}`}
                            />
                          </td>

                          <td
                            className="px-3 py-3 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleInspectRow(item.id)}
                              className="inline-flex h-9 max-w-[215px] items-center gap-1.5 rounded-[8px] border border-brand-primary/25 bg-ui-primary-soft/50 px-2.5 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
                            >
                              <MessageSquareText
                                className="h-3.5 w-3.5 shrink-0 text-brand-tertiary"
                              />
                              <span className="truncate">
                                مستندات و بررسی
                              </span>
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
        </main>
      </div>

      {/* Widescreen Persistent Left Inspector Panel (2xl: >= 1536px) */}
      {adminSection === 'verification' && (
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
      {adminSection === 'verification' && mobileInspectorOpen && (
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
