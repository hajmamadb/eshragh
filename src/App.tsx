/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import './lib/firebase';
import { useCallback, useEffect, useState } from 'react';
import {
  MobileAppShell,
  MobileNavTab,
} from './components/navigation/MobileAppShell';
import { ActivityRegistrationPage } from './features/activity-registration/ActivityRegistrationPage';
import { InteractiveQaFocusRequest } from './features/activity-registration/InteractiveRoleQaSection';
import { RoleQaPage } from './features/activity-registration/RoleQaPage';
import { AdminDashboardPage } from './features/admin/AdminDashboardPage';
import { AuthPage } from './features/authentication/AuthPage';
import { UserDashboardPage } from './features/dashboard/UserDashboardPage';
import { DirectMessagesPage } from './features/direct/DirectMessagesPage';
import { ExplorePage } from './features/explore/ExplorePage';
import { GroupProfilePage } from './features/groups/GroupProfilePage';
import { MyPage } from './features/my-page/MyPage';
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
  getAuthSession,
  setRegisteredUserProfile,
  updateUserLifecycleStatus,
} from './services/auth.service';
import {
  pullPhoneAccountFromCloud,
  scheduleCloudSync,
} from './services/cloud-sync.service';
import {
  getUnreadDirectCount,
  openOrCreateDirectThread,
  PeerDescriptor,
} from './services/direct.service';
import {
  emitGamificationEvent,
  fetchGamificationState,
  getGamificationUserId,
  syncLiveUserToGamification,
} from './services/gamification.service';
import { fetchRoleSkillsCatalog } from './services/role-skills.service';
import { ActivityRecord, QuickActivityDraft } from './types/activity';
import { AuthSession, UserProfile } from './types/user';

type AppPage =
  | 'auth'
  | 'my-page'
  | 'explore'
  | 'direct'
  | 'dashboard'
  | 'activity'
  | 'role-qa'
  | 'group-profile'
  | 'admin';

function isAdminUrlRequested(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#admin' ||
    window.location.pathname === '/admin' ||
    window.location.pathname.startsWith('/admin/')
  );
}

export default function App() {
  const [session, setSession] = useState<AuthSession>(() => getAuthSession());
  const accountScopeKey = getAccountScopeKey(session.user);

  const [activity, setActivity] = useState<ActivityRecord>(() => {
    const initialAuth = getAuthSession();
    if (!initialAuth.isAuthenticated || !initialAuth.user) {
      return createEmptyActivityRecord();
    }
    return loadActivityRecord(getAccountScopeKey(initialAuth.user));
  });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(() => {
    const initialAuth = getAuthSession();
    if (!initialAuth.isAuthenticated || !initialAuth.user) return null;
    const rec = loadActivityRecord(getAccountScopeKey(initialAuth.user));
    return rec.profileCards.length > 0 || rec.description ? rec.updatedAt || null : null;
  });
  const [unreadDirectCount, setUnreadDirectCount] = useState<number>(() => {
    const initialAuth = getAuthSession();
    if (!initialAuth.isAuthenticated || !initialAuth.user) return 0;
    return getUnreadDirectCount(getAccountScopeKey(initialAuth.user));
  });
  const [directTargetThreadId, setDirectTargetThreadId] = useState<string | null>(null);
  const [isInsideDirectChat, setIsInsideDirectChat] = useState(false);
  const [exploreTargetUsername, setExploreTargetUsername] = useState<string | null>(null);
  const [pendingActivityDraft, setPendingActivityDraft] = useState<QuickActivityDraft | null>(
    null
  );
  const [qaFocusRequest, setQaFocusRequest] = useState<InteractiveQaFocusRequest | null>(null);
  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(null);
  const [groupReturnPage, setGroupReturnPage] = useState<'my-page' | 'explore'>('my-page');
  const [groupMembershipVersion, setGroupMembershipVersion] = useState(0);

  const [currentPage, setCurrentPage] = useState<AppPage>(() => {
    if (isAdminUrlRequested()) return 'admin';
    const savedPage = readStorage<string>(STORAGE_KEYS.CURRENT_PAGE, 'dashboard');
    if (savedPage === 'admin') return 'admin';
    const savedAuth = getAuthSession();
    if (!savedAuth.isAuthenticated) return 'auth';
    if (savedPage === 'my-page') return 'my-page';
    if (savedPage === 'explore') return 'explore';
    if (savedPage === 'direct') return 'direct';
    if (savedPage === 'activity') return 'activity';
    if (savedPage === 'role-qa') return 'role-qa';
    return 'dashboard';
  });

  const pushToast = useCallback(
    (_type: 'success' | 'info' | 'error', _title: string, _description?: string) => {},
    []
  );

  useEffect(() => {
    if (currentPage !== 'group-profile') {
      writeStorage(STORAGE_KEYS.CURRENT_PAGE, currentPage);
    }
  }, [currentPage]);

  useEffect(() => {
    const onHashChange = () => {
      if (isAdminUrlRequested()) {
        setCurrentPage('admin');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    void fetchRoleSkillsCatalog();
  }, []);

  useEffect(() => {
    void fetchGamificationState().then(() => {
      if (session.isAuthenticated && session.user) {
        void syncLiveUserToGamification(session.user, activity);
      }
    });
  }, [session.isAuthenticated, session.user, activity]);

  const hydrateFromCloudIfPresent = useCallback(async (user: UserProfile, scopeKey: string) => {
    try {
      const remote = await pullPhoneAccountFromCloud(user);
      if (!remote) return;

      const localActivity = loadActivityRecord(scopeKey);
      const remoteActivity = remote.activity as Partial<ActivityRecord> | undefined;

      if (
        remoteActivity &&
        Array.isArray(remoteActivity.profileCards) &&
        localActivity.profileCards.length === 0 &&
        remoteActivity.profileCards.length > 0
      ) {
        const mergedActivity: ActivityRecord = {
          ...createEmptyActivityRecord(),
          ...remoteActivity,
        };
        const saved = saveActivityRecord(mergedActivity, scopeKey);
        setActivity(saved);
        setLastSavedAt(saved.updatedAt);
      }

      if (remote.socialProfile && typeof remote.socialProfile === 'object') {
        writeScopedStorage(STORAGE_KEYS.SOCIAL_PROFILE, remote.socialProfile, scopeKey);
      }
      if (remote.directState && typeof remote.directState === 'object') {
        writeScopedStorage(STORAGE_KEYS.DIRECT_MESSAGES, remote.directState, scopeKey);
        setUnreadDirectCount(getUnreadDirectCount(scopeKey));
      }
      if (remote.exploreInteractions && typeof remote.exploreInteractions === 'object') {
        writeScopedStorage(
          STORAGE_KEYS.EXPLORE_INTERACTIONS,
          remote.exploreInteractions,
          scopeKey
        );
      }
      if (remote.profile && typeof remote.profile === 'object') {
        setRegisteredUserProfile(user);
      }
    } catch {
      // Cloud sync is additive and never blocks phone-scoped local persistence
    }
  }, []);

  const handleAuthSuccess = (nextSession: AuthSession, message: string) => {
    const nextScopeKey = getAccountScopeKey(nextSession.user);
    const nextActivity = loadActivityRecord(nextScopeKey);
    const nextUnread = getUnreadDirectCount(nextScopeKey);

    setSession(nextSession);
    setActivity(nextActivity);
    setLastSavedAt(
      nextActivity.profileCards.length > 0 || nextActivity.description
        ? nextActivity.updatedAt || null
        : null
    );
    setUnreadDirectCount(nextUnread);
    setDirectTargetThreadId(null);
    setIsInsideDirectChat(false);
    setExploreTargetUsername(null);
    setPendingActivityDraft(null);
    setQaFocusRequest(null);
    setCurrentPage('dashboard');
    pushToast('success', message);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (nextSession.user) {
      void hydrateFromCloudIfPresent(nextSession.user, nextScopeKey);
      void syncLiveUserToGamification(nextSession.user, nextActivity).then(() => {
        if (nextSession.user) {
          void emitGamificationEvent({
            userId: getGamificationUserId(nextSession.user),
            eventType: 'UserRegistered',
            trustTier: nextSession.user.shahkarVerified ? 'verified' : 'self_declared',
            payload: { phone: nextSession.user.phone, province: nextSession.user.province },
            idempotencyKey: `UserRegistered::${getGamificationUserId(nextSession.user)}`,
          });
        }
      });
    }
  };

  const handleLogout = () => {
    clearAuthSession();
    setSession({
      isAuthenticated: false,
      authMethod: 'password',
      user: null,
      lastLoginAt: null,
    });
    setActivity(createEmptyActivityRecord());
    setLastSavedAt(null);
    setUnreadDirectCount(0);
    setDirectTargetThreadId(null);
    setIsInsideDirectChat(false);
    setExploreTargetUsername(null);
    setPendingActivityDraft(null);
    setQaFocusRequest(null);
    setCurrentPage('auth');
    pushToast('info', 'از حساب کاربری خارج شدید', 'اطلاعات این شماره به‌صورت مجزا ذخیره شد.');
  };

  const handleChangeActivity = (next: ActivityRecord) => {
    const saved = saveActivityRecord(next, accountScopeKey);
    setActivity(saved);
    setLastSavedAt(saved.updatedAt);
    scheduleCloudSync(session.user, saved);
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

  const handleOpenRoleQa = (focus?: {
    cardId?: string;
    roleName?: string;
    specialty?: string;
  }) => {
    setIsInsideDirectChat(false);
    if (focus) {
      setQaFocusRequest({
        ...focus,
        triggerKey: Date.now(),
      });
    } else {
      setQaFocusRequest(null);
    }
    setCurrentPage('role-qa');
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
      ? 'اکسپلور فعالیت‌ها'
      : currentPage === 'direct'
      ? 'پیام‌های دایرکت'
      : currentPage === 'dashboard'
      ? 'داشبورد کاربری'
      : currentPage === 'role-qa'
      ? 'پرسش و پاسخ نقش و تخصص'
      : currentPage === 'group-profile'
      ? 'پروفایل گروه و تشکل'
      : 'ثبت فعالیت';

  return (
    <>
      {currentPage === 'admin' ? (
        <AdminDashboardPage
          currentUser={session.user}
          currentUserActivity={activity}
          onExitAdmin={handleExitAdmin}
          onNotify={pushToast}
        />
      ) : currentPage === 'auth' ? (
        <AuthPage onAuthSuccess={handleAuthSuccess} />
      ) : (
        <MobileAppShell
          activeTab={
            currentPage === 'role-qa'
              ? 'dashboard'
              : currentPage === 'group-profile'
              ? groupReturnPage
              : currentPage
          }
          pageTitle={pageTitle}
          lastSavedAt={lastSavedAt}
          user={session.user}
          unreadDirectCount={unreadDirectCount}
          hideBottomNav={currentPage === 'direct' && isInsideDirectChat}
          fullBleed={currentPage === 'direct' && isInsideDirectChat}
          onSelectTab={handleSelectMobileTab}
          onOpenAdmin={handleOpenAdmin}
          onLogout={handleLogout}
        >
          {currentPage === 'my-page' && (
            <MyPage
              key={accountScopeKey}
              user={session.user}
              activity={activity}
              onChangeActivity={handleChangeActivity}
              onNavigateToAddActivity={() => handleSelectMobileTab('activity')}
              onOpenGroupProfile={(groupName) => handleOpenGroupProfile(groupName, 'my-page')}
              onOpenDirect={() => handleOpenDirect()}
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

          {currentPage === 'dashboard' && (
            <UserDashboardPage
              key={accountScopeKey}
              user={session.user}
              activity={activity}
              onChangeActivity={handleChangeActivity}
              onNavigateToAddActivity={() => handleSelectMobileTab('activity')}
              onStartActivityFromDraft={handleStartActivityFromDraft}
              onOpenRoleQa={handleOpenRoleQa}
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
                scheduleCloudSync(updatedSession.user, activity);
                setCurrentPage('my-page');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNotify={pushToast}
            />
          )}

          {currentPage === 'role-qa' && (
            <RoleQaPage
              key={accountScopeKey}
              activity={activity}
              focusedRequest={qaFocusRequest}
              onChangeActivity={handleChangeActivity}
              onBackToDashboard={() => handleSelectMobileTab('dashboard')}
              onNotify={pushToast}
            />
          )}
        </MobileAppShell>
      )}
    </>
  );
}
