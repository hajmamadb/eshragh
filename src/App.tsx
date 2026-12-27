/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { lazyWithRetry } from './components/feedback/AppErrorBoundary';
import { GlobalFeedbackOverlay } from './components/feedback/GlobalFeedbackOverlay';
import { AppRouteSkeleton } from './components/feedback/PageSkeletons';
import { PwaInstallPrompt } from './components/pwa/PwaInstallPrompt';
import { DeveloperInlineTextEditor } from './components/developer/DeveloperInlineTextEditor';
import { PostActivityWelcomeModal } from './components/feedback/PostActivityWelcomeModal';
import {
  getPwaState,
  subscribePwaState,
} from './lib/pwa';
import {
  MobileAppShell,
  MobileNavTab,
} from './components/navigation/MobileAppShell';
import { AuthPage } from './features/authentication/AuthPage';
import { InitialProfileCompletionPage } from './features/authentication/InitialProfileCompletionPage';
import { PasswordSetupPage } from './features/authentication/PasswordSetupPage';
import {
  AdminSectionKey,
  AppPageKey,
  buildAppRouteUrl,
  getPageMetaForContext,
  parseAppLocation,
} from './lib/routes';
import {
  getAccountScopeKey,
  readScopedStorage,
  readStorage,
  STORAGE_KEYS,
  writeScopedStorage,
  writeStorage,
} from './lib/storage';
import {
  createEmptyActivityRecord,
  loadActivityRecord,
  saveActivityRecord,
} from './services/activity.service';
import {
  clearAuthSession,
  fetchServerAuthSession,
  getAuthSession,
  hasConfiguredPassword,
  loginWithOtpMock,
  saveAuthSession,
  setRegisteredUserProfile,
  setUserPassword,
  updateUserLifecycleStatus,
  verifyShahkarBackend,
} from './services/auth.service';
import {
  getUnreadDirectCount,
  openOrCreateDirectThread,
  PeerDescriptor,
} from './services/direct.service';
import { logoutRoleDocumentSession } from './services/role-documents.service';
import {
  fetchGamificationState,
  syncLiveUserToGamification,
  syncOnboardingMilestonePoints,
} from './services/gamification.service';
import { fetchRoleSkillsCatalog } from './services/role-skills.service';
import { hydrateReferenceCatalogsFromDb } from './services/catalog.service';
import { reportDiagnosticEvent } from './lib/diagnostics';
import {
  DatabaseSyncStatusEventDetail,
  DatabaseSyncUiState,
  hydrateAccountStateFromDb,
  hydrateGlobalStateFromDb,
  hasPendingDatabaseSync,
  initDatabaseStateSync,
  retryPendingDatabaseSync,
} from './services/state-sync.service';
import { ActivityRecord, QuickActivityDraft } from './types/activity';
import { AuthSession, UserProfile } from './types/user';

const AdminDashboardPage = lazyWithRetry(() => import('./features/admin/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const ActivityRegistrationPage = lazyWithRetry(() => import('./features/activity-registration/ActivityRegistrationPage').then(m => ({ default: m.ActivityRegistrationPage })));
const RoleQaPage = lazyWithRetry(() => import('./features/activity-registration/RoleQaPage').then(m => ({ default: m.RoleQaPage })));
const UserDashboardPage = lazyWithRetry(() => import('./features/dashboard/UserDashboardPage').then(m => ({ default: m.UserDashboardPage })));
const DirectMessagesPage = lazyWithRetry(() => import('./features/direct/DirectMessagesPage').then(m => ({ default: m.DirectMessagesPage })));
const ExplorePage = lazyWithRetry(() => import('./features/explore/ExplorePage').then(m => ({ default: m.ExplorePage })));
const GroupProfilePage = lazyWithRetry(() => import('./features/groups/GroupProfilePage').then(m => ({ default: m.GroupProfilePage })));
const MyPage = lazyWithRetry(() => import('./features/my-page/MyPage').then(m => ({ default: m.MyPage })));
const UserPointsPage = lazyWithRetry(() => import('./features/points/UserPointsPage').then(m => ({ default: m.UserPointsPage })));
const ServicesHubPage = lazyWithRetry(() => import('./features/services/ServicesHubPage').then(m => ({ default: m.ServicesHubPage })));
const NotificationsHubPage = lazyWithRetry(() => import('./features/notifications/NotificationsHubPage').then(m => ({ default: m.NotificationsHubPage })));

// Initialize automatic write-through persistence to server SQLite immediately
initDatabaseStateSync();

type AppPage = AppPageKey;
const POST_SETUP_PAGES: AppPage[] = [
  'dashboard',
  'my-page',
  'explore',
  'activity',
  'direct',
  'role-qa',
  'group-profile',
  'points',
  'services',
  'notifications',
];

interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'error';
  title: string;
  description?: string;
}

function diagnosticAuthMethod(
  method: AuthSession['authMethod']
): 'otp' | 'password' | 'passkey' | 'registration' | undefined {
  if (
    method === 'otp' ||
    method === 'password' ||
    method === 'passkey' ||
    method === 'registration'
  ) {
    return method;
  }
  return undefined;
}

function isExternallyCompletedProfile(session: AuthSession): boolean {
  const authMethod = String(session.authMethod);
  return (
    authMethod === 'howzeh_sso' ||
    authMethod === 'gov_sso' ||
    Boolean(
      session.user?.shahkarVerified &&
        (authMethod === 'howzeh_sso' || authMethod === 'gov_sso')
    )
  );
}

function hasCompleteInitialProfile(session: AuthSession): boolean {
  if (isExternallyCompletedProfile(session)) return true;
  const user = session.user;
  if (!user) return false;
  if (!user.identifierValue?.trim()) return false;
  if (!user.firstName?.trim() || !user.lastName?.trim()) return false;
  if (
    user.firstName.trim() === 'کاربر' ||
    /^کاربر/.test(user.firstName.trim()) ||
    /^کاربر/.test(user.lastName.trim())
  ) {
    return false;
  }
  return true;
}

function hasRegisteredActivity(activity: ActivityRecord): boolean {
  return (
    activity.profileCards.length > 0 ||
    activity.categories.length > 0 ||
    activity.description.trim().length >= 20
  );
}

export default function App() {
  const [syncUiState, setSyncUiState] = useState<DatabaseSyncUiState>(() =>
    hasPendingDatabaseSync() ? 'syncing' : 'idle'
  );
  const [syncErrorMessage, setSyncErrorMessage] = useState<string>('');
  useEffect(() => {
    let hideSuccessTimer: number | null = null;
    const clearHideTimer = () => {
      if (hideSuccessTimer !== null) {
        window.clearTimeout(hideSuccessTimer);
        hideSuccessTimer = null;
      }
    };
    const onSyncState = (event: Event) => {
      const detail = (event as CustomEvent<DatabaseSyncStatusEventDetail>).detail;
      if (!detail) return;
      clearHideTimer();
      setSyncUiState(detail.state);
      if (detail.state === 'error') {
        setSyncErrorMessage(detail.errorMessage || 'خطا در همگام‌سازی با سرور');
      } else {
        setSyncErrorMessage('');
      }
      if (detail.state === 'synced') {
        hideSuccessTimer = window.setTimeout(() => {
          setSyncUiState((prev) => (prev === 'synced' ? 'idle' : prev));
        }, 2400);
      }
    };
    const onLegacySyncStatus = () => {
      if (hasPendingDatabaseSync()) {
        clearHideTimer();
        setSyncUiState((prev) => (prev === 'error' ? 'error' : 'syncing'));
      }
    };
    window.addEventListener('eshragh:sync-state', onSyncState);
    window.addEventListener('eshragh:sync-status', onLegacySyncStatus);
    return () => {
      clearHideTimer();
      window.removeEventListener('eshragh:sync-state', onSyncState);
      window.removeEventListener('eshragh:sync-status', onLegacySyncStatus);
    };
  }, []);
  const [session, setSession] = useState<AuthSession>(() => getAuthSession());
  const [isHydratingServerSession, setIsHydratingServerSession] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = getAuthSession();
    const params = new URLSearchParams(window.location.search);
    return !saved.isAuthenticated || params.get('bale_auto') === '1';
  });
  const accountScopeKey = getAccountScopeKey(session.user);

  const initialRoute =
    typeof window !== 'undefined'
      ? parseAppLocation(window.location)
      : { page: null };
  const [postSetupRoute] = useState(() => {
    const savedPage = readStorage<string>(STORAGE_KEYS.CURRENT_PAGE, 'dashboard');
    const page =
      initialRoute.page && POST_SETUP_PAGES.includes(initialRoute.page)
        ? initialRoute.page
        : POST_SETUP_PAGES.includes(savedPage as AppPage)
        ? (savedPage as AppPage)
        : 'dashboard';
    return {
      page,
      directThreadId:
        page === 'direct' && initialRoute.page === 'direct'
          ? initialRoute.directThreadId
          : undefined,
      exploreUsername:
        page === 'explore' && initialRoute.page === 'explore'
          ? initialRoute.exploreUsername
          : undefined,
      groupName:
        page === 'group-profile' && initialRoute.page === 'group-profile'
          ? initialRoute.groupName
          : undefined,
    };
  });
  const postSetupPage = postSetupRoute.page;

  const [adminSection, setAdminSection] = useState<AdminSectionKey>(
    initialRoute.adminSection || 'overview'
  );
  const [adminRoleSkillEntryId, setAdminRoleSkillEntryId] = useState<string | null>(
    initialRoute.roleSkillEntryId || null
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isVerifyingIdentity, setIsVerifyingIdentity] = useState(false);

  const [activity, setActivity] = useState<ActivityRecord>(() => {
    const initialAuth = getAuthSession();
    if (!initialAuth.isAuthenticated || !initialAuth.user) {
      return createEmptyActivityRecord();
    }
    return loadActivityRecord(getAccountScopeKey(initialAuth.user));
  });
  const [unreadDirectCount, setUnreadDirectCount] = useState<number>(() => {
    const initialAuth = getAuthSession();
    if (!initialAuth.isAuthenticated || !initialAuth.user) return 0;
    return getUnreadDirectCount(getAccountScopeKey(initialAuth.user));
  });
  const [directTargetThreadId, setDirectTargetThreadId] = useState<string | null>(
    initialRoute.directThreadId || null
  );
  const [isInsideDirectChat, setIsInsideDirectChat] = useState(
    Boolean(initialRoute.directThreadId)
  );
  const [exploreTargetUsername, setExploreTargetUsername] = useState<string | null>(
    initialRoute.exploreUsername || null
  );
  const [pendingActivityDraft, setPendingActivityDraft] = useState<QuickActivityDraft | null>(
    null
  );
  const [postActivityModalOpen, setPostActivityModalOpen] = useState(false);
  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(
    initialRoute.groupName || null
  );
  const [groupReturnPage, setGroupReturnPage] = useState<'my-page' | 'explore'>('my-page');
  const [groupMembershipVersion, setGroupMembershipVersion] = useState(0);

  const [currentPage, setCurrentPage] = useState<AppPage>(() => {
    if (initialRoute.page === 'admin') return 'admin';
    const savedAuth = getAuthSession();
    if (!savedAuth.isAuthenticated || !savedAuth.user) return 'auth';
    if (!hasCompleteInitialProfile(savedAuth)) return 'profile-completion';
    if (!hasConfiguredPassword(savedAuth.user)) return 'security-setup';
    if (initialRoute.page === 'auth') return 'auth';
    if (initialRoute.page === 'security-setup') return postSetupPage;
    if (initialRoute.page) {
      return initialRoute.page;
    }
    const savedPage = readStorage<string>(STORAGE_KEYS.CURRENT_PAGE, 'dashboard');
    if (savedPage === 'admin') return 'admin';
    if (savedPage === 'my-page') return 'my-page';
    if (savedPage === 'explore') return 'explore';
    if (savedPage === 'direct') return 'direct';
    if (savedPage === 'activity') return 'activity';
    if (savedPage === 'role-qa') return 'role-qa';
    return 'dashboard';
  });

  const pushToast = useCallback(
    (type: 'success' | 'info' | 'error', title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4600);
    },
    []
  );

  useEffect(() => {
    if (!isHydratingServerSession) return;
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const isBaleAuto = params.get('bale_auto') === '1';
    void fetchServerAuthSession()
      .then((res) => {
        if (cancelled) return;
        if (res.authenticated && res.phone) {
          const hydratedSession = loginWithOtpMock(res.phone, true, res.profile);
          setSession(hydratedSession);
          const scopeKey = getAccountScopeKey(hydratedSession.user);
          setActivity(loadActivityRecord(scopeKey));
          setUnreadDirectCount(getUnreadDirectCount(scopeKey));
          const parsed = parseAppLocation(window.location);
          if (parsed.directThreadId) {
            setDirectTargetThreadId(parsed.directThreadId);
            setIsInsideDirectChat(true);
          }
          if (parsed.exploreUsername) {
            setExploreTargetUsername(parsed.exploreUsername);
          }
          if (parsed.groupName) {
            setSelectedGroupName(parsed.groupName);
          }
          const targetPage: AppPage = !hasCompleteInitialProfile(hydratedSession)
            ? 'profile-completion'
            : parsed.page && parsed.page !== 'auth'
              ? parsed.page
              : 'dashboard';
          setCurrentPage(targetPage);
          if (isBaleAuto) {
            params.delete('bale_auto');
            const nextSearch = params.toString();
            window.history.replaceState(
              {},
              '',
              `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
            );
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsHydratingServerSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isHydratingServerSession]);

  useEffect(() => {
    const onError = (event: Event) => pushToast('error', 'خطای ذخیره‌سازی', (event as CustomEvent<string>).detail);
    window.addEventListener('db-error', onError);
    return () => window.removeEventListener('db-error', onError);
  }, [pushToast]);

  useEffect(() => {
    const noticeStorageKey = 'eshragh_pwa_update_notice_target';
    let lastNotifiedTarget: string | null = null;
    const readPendingTarget = (): string | null => {
      try {
        return window.sessionStorage.getItem(noticeStorageKey);
      } catch (error) {
        reportDiagnosticEvent('pwa.update.notice.storage.failed', {
          errorName: error instanceof Error ? error.name : 'StorageError',
        });
        return null;
      }
    };
    const setPendingTarget = (buildId: string | null): void => {
      try {
        if (buildId) window.sessionStorage.setItem(noticeStorageKey, buildId);
        else window.sessionStorage.removeItem(noticeStorageKey);
      } catch (error) {
        reportDiagnosticEvent('pwa.update.notice.storage.failed', {
          errorName: error instanceof Error ? error.name : 'StorageError',
        });
      }
    };
    const checkForUpdateNotice = () => {
      const state = getPwaState();
      const pendingTarget = readPendingTarget();
      const isStandalonePwa = state.isStandalone || state.isInstalled;
      if (state.versionStatus === 'update-available' && state.serverVersion) {
        if (
          pendingTarget === state.serverVersion ||
          lastNotifiedTarget === state.serverVersion
        ) {
          return;
        }
        lastNotifiedTarget = state.serverVersion;
        setPendingTarget(state.serverVersion);
        pushToast(
          'info',
          isStandalonePwa
            ? 'نسخه جدید اشراق در دسترس است'
            : `نسخه ${state.serverVersion} آماده نصب است`,
          isStandalonePwa
            ? `نسخه نصب‌شده ${state.currentVersion} است؛ نسخه ${state.serverVersion} دریافت می‌شود.`
            : 'این نسخه از برنامه روی سرور آماده است؛ برای نصب نسخه PWA از گزینه نصب استفاده کنید.'
        );
        return;
      }
      if (state.versionStatus === 'current' && pendingTarget) {
        setPendingTarget(null);
        if (pendingTarget === state.currentVersion) {
          pushToast(
            'success',
            isStandalonePwa
              ? 'اپلیکیشن اشراق به‌روزرسانی شد'
              : `نسخه ${state.currentVersion} آماده نصب است`,
            isStandalonePwa
              ? `نسخه ${state.currentVersion} فعال است.`
              : 'نسخه فعلی مرورگر به‌روز است؛ می‌توانید همین نسخه را به‌صورت PWA نصب کنید.'
          );
        }
      }
    };

    checkForUpdateNotice();
    return subscribePwaState(checkForUpdateNotice);
  }, [pushToast]);

  const hasSyncedInitialUrlRef = useRef(false);

  // Sync canonical exact URL for every page and admin section
  useEffect(() => {
    if (currentPage !== 'group-profile' && currentPage !== 'security-setup') {
      writeStorage(STORAGE_KEYS.CURRENT_PAGE, currentPage);
    }
    if (typeof window === 'undefined') return;
    const targetUrl = buildAppRouteUrl({
      page: currentPage,
      adminSection,
      roleSkillEntryId: adminRoleSkillEntryId,
      groupName: selectedGroupName,
      exploreUsername: exploreTargetUsername,
      directThreadId: directTargetThreadId,
    });
    const currentUrl = window.location.pathname + window.location.search;
    if (currentUrl !== targetUrl) {
      if (!hasSyncedInitialUrlRef.current) {
        window.history.replaceState({ page: currentPage, adminSection }, '', targetUrl);
      } else {
        window.history.pushState({ page: currentPage, adminSection }, '', targetUrl);
      }
    }
    hasSyncedInitialUrlRef.current = true;
    const meta = getPageMetaForContext(currentPage, adminSection);
    document.title = `${meta.titleFa} — سامانه اشراق`;
  }, [
    currentPage,
    adminSection,
    adminRoleSkillEntryId,
    selectedGroupName,
    exploreTargetUsername,
    directTargetThreadId,
  ]);

  // Listen to browser Back/Forward (popstate) and hashchange
  useEffect(() => {
    const syncFromBrowserLocation = () => {
      const parsed = parseAppLocation(window.location);
      if (!parsed.page) return;
      if (parsed.page === 'admin') {
        setAdminSection(parsed.adminSection || 'overview');
        setAdminRoleSkillEntryId(parsed.roleSkillEntryId || null);
        setCurrentPage('admin');
        return;
      }
      if (
        session.isAuthenticated &&
        session.user &&
        !hasCompleteInitialProfile(session) &&
        parsed.page !== 'profile-completion'
      ) {
        setCurrentPage('profile-completion');
        return;
      }
      if (
        session.isAuthenticated &&
        session.user &&
        !hasConfiguredPassword(session.user) &&
        parsed.page !== 'security-setup' &&
        parsed.page !== 'profile-completion'
      ) {
        setCurrentPage('security-setup');
        return;
      }
      if (parsed.page === 'auth') {
        setCurrentPage('auth');
        return;
      }
      if (!session.isAuthenticated) {
        setCurrentPage('auth');
        return;
      }
      if (parsed.page === 'security-setup') {
        setCurrentPage(
          session.user && hasConfiguredPassword(session.user)
            ? postSetupPage
            : 'security-setup'
        );
        return;
      }
      if (parsed.groupName) setSelectedGroupName(parsed.groupName);
      setExploreTargetUsername(parsed.exploreUsername || null);
      setDirectTargetThreadId(parsed.directThreadId || null);
      setCurrentPage(parsed.page);
    };

    window.addEventListener('popstate', syncFromBrowserLocation);
    window.addEventListener('hashchange', syncFromBrowserLocation);
    return () => {
      window.removeEventListener('popstate', syncFromBrowserLocation);
      window.removeEventListener('hashchange', syncFromBrowserLocation);
    };
  }, [session.isAuthenticated, session.user, postSetupPage]);

  const hydrateAccountFromServerDb = useCallback(
    async (user: UserProfile, scopeKey: string) => {
      const result = await hydrateAccountStateFromDb(user, scopeKey);
      if (getAccountScopeKey(getAuthSession().user) !== scopeKey) return;
      if (result.profile) {
        setSession((prev) => {
          if (!prev.isAuthenticated || getAccountScopeKey(prev.user) !== scopeKey) return prev;
          const nextSession: AuthSession = { ...prev, user: result.profile };
          saveAuthSession(nextSession);
          return nextSession;
        });
        setRegisteredUserProfile(result.profile);
      }
      if (result.activity) {
        const mergedActivity: ActivityRecord = {
          ...createEmptyActivityRecord(),
          ...result.activity,
        };
        setActivity(mergedActivity);
      }
      setUnreadDirectCount(getUnreadDirectCount(scopeKey));
    },
    []
  );

  useEffect(() => {
    void fetchRoleSkillsCatalog();
    void hydrateReferenceCatalogsFromDb();
    void hydrateGlobalStateFromDb();
    const initialAuth = getAuthSession();
    if (initialAuth.isAuthenticated && initialAuth.user) {
      void hydrateAccountFromServerDb(
        initialAuth.user,
        getAccountScopeKey(initialAuth.user)
      );
    }
  }, [hydrateAccountFromServerDb]);

  useEffect(() => {
    void fetchGamificationState().then(() => {
      if (session.isAuthenticated && session.user) {
        void syncLiveUserToGamification(session.user, activity);
      }
    });
  }, [session.isAuthenticated, session.user, activity]);


  const handleAuthSuccess = (nextSession: AuthSession, message: string) => {
    const nextScopeKey = getAccountScopeKey(nextSession.user);
    const nextActivity = loadActivityRecord(nextScopeKey);
    const nextUnread = getUnreadDirectCount(nextScopeKey);

    setSession(nextSession);
    setActivity(nextActivity);
    setUnreadDirectCount(nextUnread);
    setDirectTargetThreadId(
      postSetupPage === 'direct' ? postSetupRoute.directThreadId || null : null
    );
    setIsInsideDirectChat(
      postSetupPage === 'direct' && Boolean(postSetupRoute.directThreadId)
    );
    setExploreTargetUsername(
      postSetupPage === 'explore' ? postSetupRoute.exploreUsername || null : null
    );
    setSelectedGroupName(
      postSetupPage === 'group-profile' ? postSetupRoute.groupName || null : null
    );
    setPendingActivityDraft(null);
    const needsPasswordSetup =
      nextSession.user && !hasConfiguredPassword(nextSession.user);
    if (needsPasswordSetup) {
      reportDiagnosticEvent('auth.password_setup.required', {
        authMethod: diagnosticAuthMethod(nextSession.authMethod),
        route: '/security-setup',
      });
    } else {
      reportDiagnosticEvent('auth.password_setup.not_required', {
        authMethod: diagnosticAuthMethod(nextSession.authMethod),
      });
    }
    const needsProfileCompletion = !hasCompleteInitialProfile(nextSession);
    if (needsProfileCompletion) {
      setCurrentPage('profile-completion');
    } else if (needsPasswordSetup) {
      setCurrentPage('security-setup');
    } else if (!hasRegisteredActivity(nextActivity)) {
      setCurrentPage('activity');
    } else {
      setCurrentPage(postSetupPage);
    }
    pushToast('success', message);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (nextSession.user) {
      void hydrateGlobalStateFromDb();
      void hydrateAccountFromServerDb(nextSession.user, nextScopeKey);
      void syncOnboardingMilestonePoints(nextSession.user, nextActivity, {
        profileCompleted: !needsProfileCompletion,
        hasActivity: hasRegisteredActivity(nextActivity),
      });
    }
  };

  const handleSetUserPassword = async (password: string) => {
    if (!session.user) return;
    try {
      const user = await setUserPassword(session.user, password);
      const nextSession: AuthSession = { ...session, user };
      setSession(nextSession);
      saveAuthSession(nextSession);
      setRegisteredUserProfile(user);
      reportDiagnosticEvent('auth.password_setup.succeeded', {
        authMethod: diagnosticAuthMethod(session.authMethod),
        route: '/security-setup',
      });
    } catch (error) {
      reportDiagnosticEvent('auth.password_setup.failed', {
        authMethod: diagnosticAuthMethod(session.authMethod),
        errorName: error instanceof Error ? error.name : 'PasswordSetupError',
        route: '/security-setup',
      });
      throw error;
    }
  };

  const handleCompleteInitialProfile = (
    patch: Pick<UserProfile, 'identifierValue' | 'firstName' | 'lastName'>
  ) => {
    if (!session.user) return;
    const updatedUser: UserProfile = {
      ...session.user,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextSession: AuthSession = {
      ...session,
      user: updatedUser,
    };
    setSession(nextSession);
    saveAuthSession(nextSession);
    setRegisteredUserProfile(updatedUser);

    void syncOnboardingMilestonePoints(updatedUser, activity, {
      profileCompleted: true,
      hasActivity: hasRegisteredActivity(activity),
    });

    if (!hasConfiguredPassword(updatedUser)) {
      setCurrentPage('security-setup');
    } else if (!hasRegisteredActivity(activity)) {
      setCurrentPage('activity');
    } else {
      setCurrentPage(postSetupPage);
    }
    pushToast('success', 'اطلاعات اولیه تکمیل شد');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    let sessionLogoutError = '';
    try {
      await logoutRoleDocumentSession();
    } catch (error) {
      sessionLogoutError =
        error instanceof Error ? error.message : 'ابطال نشست امن مستندات ناموفق بود.';
    }
    clearAuthSession();
    setSession({
      isAuthenticated: false,
      authMethod: 'password',
      user: null,
      lastLoginAt: null,
    });
    setActivity(createEmptyActivityRecord());
    setUnreadDirectCount(0);
    setDirectTargetThreadId(null);
    setIsInsideDirectChat(false);
    setExploreTargetUsername(null);
    setPendingActivityDraft(null);
    setCurrentPage('auth');
    pushToast(
      sessionLogoutError ? 'error' : 'info',
      'از حساب کاربری خارج شدید',
      sessionLogoutError ||
        'اطلاعات این شماره به‌صورت مجزا ذخیره شد و نشست امن مستندات نیز بسته شد.'
    );
  };

  const handleChangeActivity = (next: ActivityRecord) => {
    const hadActivityBefore = hasRegisteredActivity(activity);
    const saved = saveActivityRecord(next, accountScopeKey);
    setActivity(saved);
    if (session.user && !hadActivityBefore && hasRegisteredActivity(saved)) {
      void syncOnboardingMilestonePoints(session.user, saved, {
        profileCompleted: hasCompleteInitialProfile(session),
        hasActivity: true,
      });
    }
  };

  const handleUpdateUserProfile = (
    patch: Partial<
      Pick<
        UserProfile,
        | 'firstName'
        | 'lastName'
        | 'province'
        | 'shahkarVerified'
        | 'shahkarTrackingId'
        | 'shahkarMode'
      >
    >
  ) => {
    if (!session.user) return;
    const updatedUser: UserProfile = {
      ...session.user,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextSession: AuthSession = {
      ...session,
      user: updatedUser,
    };
    setSession(nextSession);
    saveAuthSession(nextSession);
    setRegisteredUserProfile(updatedUser);
  };

  const handleVerifyIdentity = async () => {
    const user = session.user;
    if (!user || isVerifyingIdentity) return;

    setIsVerifyingIdentity(true);
    try {
      const result = await verifyShahkarBackend({
        nationality: user.nationality,
        identifier: user.identifierValue,
        phone: user.phone,
      });

      const currentSession = getAuthSession();
      if (
        !currentSession.isAuthenticated ||
        !currentSession.user ||
        getAccountScopeKey(currentSession.user) !== getAccountScopeKey(user)
      ) {
        return;
      }

      if (!result.matched) {
        pushToast('error', 'احراز هویت انجام نشد', result.message);
        return;
      }

      handleUpdateUserProfile({
        shahkarVerified: true,
        shahkarTrackingId: result.trackingId,
        shahkarMode: result.mode,
      });
      pushToast('success', 'احراز هویت تأیید شد', 'تطبیق شاهکار با موفقیت انجام شد.');
    } finally {
      setIsVerifyingIdentity(false);
    }
  };

  const handleSelectMobileTab = (tab: MobileNavTab) => {
    if (tab !== 'direct') {
      setIsInsideDirectChat(false);
      setDirectTargetThreadId(null);
    }
    if (tab !== 'explore') {
      setExploreTargetUsername(null);
    }
    setCurrentPage(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenDirect = (peer?: PeerDescriptor) => {
    if (peer) {
      const res = openOrCreateDirectThread(peer, accountScopeKey);
      setDirectTargetThreadId(res.threadId);
      setIsInsideDirectChat(true);
    } else {
      setDirectTargetThreadId(null);
      setIsInsideDirectChat(false);
    }
    setCurrentPage('direct');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenExploreProfile = (username: string) => {
    setIsInsideDirectChat(false);
    setExploreTargetUsername(username);
    setCurrentPage('explore');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenGroupProfile = (groupName: string, from: 'my-page' | 'explore') => {
    setIsInsideDirectChat(false);
    setSelectedGroupName(groupName);
    setGroupReturnPage(from);
    setCurrentPage('group-profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isMemberOfSelectedGroup = (() => {
    void groupMembershipVersion;
    if (!selectedGroupName) return false;
    const saved = readScopedStorage<{ groups?: string[] }>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      {},
      accountScopeKey
    );
    return Array.isArray(saved.groups) && saved.groups.includes(selectedGroupName);
  })();

  const handleToggleGroupMembership = (groupName: string) => {
    const saved = readScopedStorage<Record<string, unknown>>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      {},
      accountScopeKey
    );
    const currentGroups = Array.isArray(saved.groups)
      ? saved.groups.filter((g): g is string => typeof g === 'string')
      : [];
    const exists = currentGroups.includes(groupName);
    const nextGroups = exists
      ? currentGroups.filter((g) => g !== groupName)
      : [...currentGroups, groupName];
    writeScopedStorage(
      STORAGE_KEYS.SOCIAL_PROFILE,
      {
        ...saved,
        groups: nextGroups,
      },
      accountScopeKey
    );
    setGroupMembershipVersion((v) => v + 1);
    pushToast(
      exists ? 'info' : 'success',
      exists ? `عضویت در «${groupName}» لغو شد` : `عضویت شما در «${groupName}» ثبت شد`
    );
  };

  const handleStartActivityFromDraft = (draft: QuickActivityDraft) => {
    setIsInsideDirectChat(false);
    setPendingActivityDraft(draft);
    setCurrentPage('activity');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdmin = () => {
    setIsInsideDirectChat(false);
    setCurrentPage('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitAdmin = () => {
    if (window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setCurrentPage(session.isAuthenticated ? 'dashboard' : 'auth');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pageTitle =
    currentPage === 'my-page'
      ? 'صفحه من'
      : currentPage === 'explore'
      ? exploreTargetUsername
        ? 'پروفایل کنشگر'
        : 'اکسپلور فعالیت‌ها'
      : currentPage === 'direct'
      ? 'پیام‌های دایرکت'
      : currentPage === 'workspace'
      ? 'میزکار'
      : currentPage === 'dashboard'
      ? 'داشبورد کاربری'
      : currentPage === 'role-qa'
      ? 'پرسش و پاسخ نقش و تخصص'
      : currentPage === 'points'
      ? 'امتیازات من'
      : currentPage === 'services'
      ? 'خدمات اشراق'
      : currentPage === 'group-profile'
      ? 'پروفایل گروه و تشکل'
      : 'ثبت فعالیت';

  const currentPageMeta = getPageMetaForContext(currentPage, adminSection);

  return (
    <Suspense fallback={<AppRouteSkeleton />}>
    <div data-eshragh-page={currentPageMeta.pageKey}>
      {syncUiState !== 'idle' && (
        <div
          dir="rtl"
          role="status"
          aria-live={syncUiState === 'error' ? 'assertive' : 'polite'}
          data-feedback-ignore="true"
          className="pointer-events-none fixed bottom-20 sm:bottom-5 end-4 z-[210] max-w-[calc(100vw-2rem)]"
        >
          <div
            className={`pointer-events-auto inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-md backdrop-blur-md transition-opacity ${
              syncUiState === 'error'
                ? 'border-rose-300 bg-rose-50/95 text-rose-900'
                : syncUiState === 'synced'
                ? 'border-emerald-300 bg-emerald-50/95 text-emerald-900'
                : 'border-ui-border-strong bg-brand-surface/95 text-brand-primary'
            }`}
          >
            {syncUiState === 'syncing' && (
              <>
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-brand-primary/30 border-t-brand-primary"
                />
                <span>در حال همگام‌سازی…</span>
              </>
            )}
            {syncUiState === 'synced' && (
              <>
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-600" />
                <span>همگام‌سازی موفق</span>
              </>
            )}
            {syncUiState === 'error' && (
              <>
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-rose-600" />
                <span className="truncate max-w-[200px]" title={syncErrorMessage}>
                  خطا در همگام‌سازی
                </span>
                <button
                  type="button"
                  onClick={() => retryPendingDatabaseSync()}
                  aria-label="تلاش مجدد همگام‌سازی"
                  className="rounded-full bg-rose-700 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  تلاش مجدد
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {currentPage === 'admin' ? (
        <AdminDashboardPage
          currentUser={session.user}
          currentUserActivity={activity}
          initialSection={adminSection}
          initialRoleSkillEntryId={adminRoleSkillEntryId}
          onSectionChange={setAdminSection}
          onRoleSkillEntryChange={setAdminRoleSkillEntryId}
          onExitAdmin={handleExitAdmin}
          onNotify={pushToast}
        />
      ) : currentPage === 'security-setup' && session.user ? (
        <PasswordSetupPage
          user={session.user}
          onPasswordSet={handleSetUserPassword}
          onComplete={() => {
            setCurrentPage(
              hasRegisteredActivity(activity) ? postSetupPage : 'activity'
            );
            pushToast('success', 'تنظیمات امنیتی تکمیل شد');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : currentPage === 'profile-completion' && session.user ? (
        <InitialProfileCompletionPage
          user={session.user}
          onComplete={handleCompleteInitialProfile}
        />
      ) : isHydratingServerSession ? (
        <AppRouteSkeleton />
      ) : currentPage === 'auth' || !session.isAuthenticated || !session.user ? (
        <div data-eshragh-module="AuthPage">
          <AuthPage onAuthSuccess={handleAuthSuccess} />
        </div>
      ) : (
        <MobileAppShell
          activeTab={
            currentPage === 'security-setup' ||
            currentPage === 'profile-completion' ||
            currentPage === 'role-qa' ||
            currentPage === 'points' ||
            currentPage === 'notifications' ||
            currentPage === 'activity'
              ? 'dashboard'
              : currentPage === 'group-profile'
              ? groupReturnPage
              : currentPage
          }
          pageTitle={pageTitle}
          user={session.user}
          unreadDirectCount={unreadDirectCount}
          hideBottomNav={currentPage === 'direct' && isInsideDirectChat}
          fullBleed={currentPage === 'direct' && isInsideDirectChat}
          onSelectTab={handleSelectMobileTab}
          onOpenPoints={() => {
            setCurrentPage('points');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenNotifications={() => {
            setCurrentPage('notifications');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenAdmin={handleOpenAdmin}
          onLogout={handleLogout}
        >
          {currentPage === 'my-page' && (
            <MyPage
              key={accountScopeKey}
              user={session.user}
              authMethod={session.authMethod}
              activity={activity}
              onChangeActivity={handleChangeActivity}
              onUpdateProfile={handleUpdateUserProfile}
              onVerifyIdentity={handleVerifyIdentity}
              isVerifyingIdentity={isVerifyingIdentity}
              onNavigateToAddActivity={() => handleSelectMobileTab('activity')}
              onOpenGroupProfile={(groupName) => handleOpenGroupProfile(groupName, 'my-page')}
              onOpenDirect={() => handleOpenDirect()}
              onLogout={handleLogout}
              unreadDirectCount={unreadDirectCount}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'explore' && (
            <ExplorePage
              key={accountScopeKey}
              user={session.user}
              activity={activity}
              initialProfileUsername={exploreTargetUsername}
              onSelectedProfileChange={setExploreTargetUsername}
              onChangeActivity={handleChangeActivity}
              onOpenMyPage={() => handleSelectMobileTab('my-page')}
              onOpenGroupProfile={(groupName) => handleOpenGroupProfile(groupName, 'explore')}
              onOpenDirectWithUser={(peer) => handleOpenDirect(peer)}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'group-profile' && selectedGroupName && (
            <GroupProfilePage
              groupName={selectedGroupName}
              backLabel={groupReturnPage === 'my-page' ? 'بازگشت به صفحه من' : 'بازگشت به اکسپلور'}
              isMember={isMemberOfSelectedGroup}
              onToggleMembership={handleToggleGroupMembership}
              onBack={() => {
                setCurrentPage(groupReturnPage);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenMemberProfile={(username) => handleOpenExploreProfile(username)}
              onOpenDirectWithCoordinator={(peer) => handleOpenDirect(peer)}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'direct' && (
            <DirectMessagesPage
              key={accountScopeKey}
              user={session.user}
              activity={activity}
              initialThreadId={directTargetThreadId}
              onActiveThreadChange={setIsInsideDirectChat}
              onUnreadCountChange={setUnreadDirectCount}
              onOpenExploreProfile={handleOpenExploreProfile}
              onNotify={pushToast}
            />
          )}

          {(currentPage === 'dashboard' || currentPage === 'workspace') && (
            <UserDashboardPage
              key={`${accountScopeKey}-${currentPage}`}
              mode={currentPage === 'workspace' ? 'workspace' : 'dashboard'}
              user={session.user}
              activity={activity}
              onChangeActivity={handleChangeActivity}
              onNavigateToAddActivity={() => handleSelectMobileTab('activity')}
              onStartActivityFromDraft={handleStartActivityFromDraft}
              onVerifyIdentity={handleVerifyIdentity}
              isVerifyingIdentity={isVerifyingIdentity}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'activity' && (
            <ActivityRegistrationPage
              key={accountScopeKey}
              activity={activity}
              initialDraft={pendingActivityDraft}
              onConsumeInitialDraft={() => setPendingActivityDraft(null)}
              onChangeActivity={handleChangeActivity}
              onPublishedProfileCard={() => {
                const updatedSession = updateUserLifecycleStatus('activity_registered');
                setSession(updatedSession);
                setCurrentPage('my-page');
                setPostActivityModalOpen(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'role-qa' && (
            <RoleQaPage
              key={accountScopeKey}
              activity={activity}
              showManualSelector={false}
              onChangeActivity={handleChangeActivity}
              onBackToDashboard={() => handleSelectMobileTab('dashboard')}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'points' && (
            <UserPointsPage
              key={accountScopeKey}
              user={session.user}
              activity={activity}
              onNavigateToAddActivity={() => handleSelectMobileTab('activity')}
            />
          )}

          {currentPage === 'services' && (
            <ServicesHubPage
              key={accountScopeKey}
              user={session.user}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'notifications' && (
            <NotificationsHubPage
              key={accountScopeKey}
              user={session.user}
              unreadDirectCount={unreadDirectCount}
              onOpenDirect={() => handleSelectMobileTab('direct')}
              onNavigatePath={(targetPath) => {
                if (typeof window !== 'undefined') {
                  window.history.pushState({}, '', targetPath);
                  const parsed = parseAppLocation(window.location);
                  if (parsed.directThreadId) {
                    setDirectTargetThreadId(parsed.directThreadId);
                    setIsInsideDirectChat(true);
                  }
                  if (parsed.page && parsed.page !== 'auth') {
                    setCurrentPage(parsed.page);
                  }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              onNotify={pushToast}
            />
          )}
        </MobileAppShell>
      )}

      {/* Post-Activity Registration Welcome Modal (10s auto-close + click outside / button) */}
      <PostActivityWelcomeModal
        open={postActivityModalOpen}
        onClose={() => setPostActivityModalOpen(false)}
      />

      {/* Global PWA Install Banner & iOS Guide */}
      <PwaInstallPrompt onNotify={pushToast} />

      {/* Global Right-Click & 7-Second Touch-Hold Feedback / Bug Report System */}
      <GlobalFeedbackOverlay
        pageMeta={currentPageMeta}
        currentUser={session.user}
        onNotify={pushToast}
      />

      {/* Developer-Only Live Inline Text Editor + Global DB Text Overrides Applier */}
      <DeveloperInlineTextEditor
        pageMeta={currentPageMeta}
        currentUser={session.user}
        onNotify={pushToast}
      />

      {/* Global Toast Notifications */}
      {toasts.length > 0 && (
        <div
          data-feedback-ignore="true"
          role="region"
          aria-label="اعلان‌های سامانه"
          className="fixed bottom-4 start-4 z-[220] flex flex-col gap-2 max-w-sm pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              aria-live={t.type === 'error' ? 'assertive' : 'polite'}
              className={`pointer-events-auto flex items-start justify-between gap-2.5 rounded-[12px] border px-3.5 py-2.5 shadow-lg text-xs backdrop-blur-sm ${
                t.type === 'error'
                  ? 'border-red-300 bg-red-50/95 text-red-900'
                  : t.type === 'success'
                  ? 'border-emerald-300 bg-emerald-50/95 text-emerald-950'
                  : 'border-ui-border-strong bg-brand-surface/95 text-brand-primary'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="font-extrabold">{t.title}</div>
                {t.description && (
                  <div className="mt-0.5 text-[11px] opacity-85 leading-5">{t.description}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="بستن اعلان"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] opacity-70 hover:opacity-100 hover:bg-black/5"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
    </Suspense>
  );
}
