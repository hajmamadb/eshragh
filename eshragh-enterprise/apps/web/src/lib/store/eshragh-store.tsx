'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { eshraghApi, getApiMode, type ApiMode } from '@/lib/api/client';
import {
  SEED_CARDS,
  SEED_CATALOG,
  SEED_HUB_SERVICES,
  SEED_NOTIFICATIONS,
  SEED_POINTS,
  SEED_POLICY,
  SEED_THREADS,
  SEED_TICKETS,
  SEED_USER,
  SEED_USERS,
} from '@/lib/mock-seed';
import type {
  ActivityCard,
  CatalogSkillEntry,
  DirectThread,
  FieldVerificationStatus,
  HubServiceItem,
  ManagedUser,
  NotificationItem,
  PointLedgerEntry,
  PolicySettings,
  SupportTicket,
  UserProfile,
} from '@/lib/types';

interface ToastItem {
  id: string;
  type: 'success' | 'info' | 'error';
  title: string;
  description?: string;
}

interface EshraghState {
  apiMode: ApiMode;
  gatewayStatus: 'mock' | 'checking' | 'connected' | 'offline';
  gatewayAuthRequired: boolean;
  isAuthenticated: boolean;
  user: UserProfile | null;
  users: ManagedUser[];
  cards: ActivityCard[];
  points: PointLedgerEntry[];
  notifications: NotificationItem[];
  tickets: SupportTicket[];
  hubServices: HubServiceItem[];
  threads: DirectThread[];
  catalog: CatalogSkillEntry[];
  policy: PolicySettings;
  toasts: ToastItem[];
}

interface EshraghContextValue extends EshraghState {
  notify: (type: ToastItem['type'], title: string, description?: string) => void;
  loginDemo: (phone: string, fullName?: string) => void;
  logout: () => void;
  publishActivityCard: (input: {
    title: string;
    summary: string;
    roleHint: string;
    domain: string;
    specialty: string;
    skill: string;
    link?: string;
  }) => ActivityCard;
  toggleArchiveCard: (cardId: string) => void;
  deleteCard: (cardId: string) => void;
  reviewField: (
    cardId: string,
    fieldKey: string,
    decision: FieldVerificationStatus,
    note: string
  ) => void;
  closeFieldByUser: (cardId: string, fieldKey: string, note?: string) => void;
  resubmitFieldEvidence: (cardId: string, fieldKey: string, note: string) => void;
  reopenField: (cardId: string, fieldKey: string) => void;
  refreshFromGateway: () => Promise<boolean>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  publishAnnouncement: (title: string, body: string, sendViaBale: boolean) => void;
  updateAnnouncement: (id: string, patch: { title: string; body: string }) => void;
  deleteAnnouncement: (id: string) => void;
  createSupportTicket: (subject: string, description: string) => void;
  replySupportTicket: (ticketId: string, adminNote: string, status: SupportTicket['status']) => void;
  sendDirectMessage: (threadId: string, text: string) => void;
  updatePolicy: (patch: Partial<PolicySettings>) => void;
  updateManagedUser: (userId: string, patch: Partial<ManagedUser>) => void;
  addHubService: (input: Omit<HubServiceItem, 'id'>) => void;
  deleteHubService: (serviceId: string) => void;
  addCatalogSkill: (entry: CatalogSkillEntry) => void;
  deleteCatalogSkill: (skillId: string) => void;
  awardManualPoints: (input: { title: string; amount: number; pointType: string }) => void;
  revokePointEntry: (entryId: string) => void;
  resetDemoState: () => void;
}

const STORAGE_KEY = 'eshragh_enterprise_phase1_state_v1';

const EMPTY_POLICY: PolicySettings = {
  requireHumanFinalApproval: true,
  otpDigits: 4,
  baleTwoStepEnabled: true,
  baleMagicLinkTtlSeconds: 60,
  contentWeight: 30,
  mediumWeight: 20,
  qualityWeight: 30,
  impactWeight: 20,
  firstActivityPoints: 20,
  profileCompletedPoints: 10,
  registrationPoints: 5,
};

const defaultState = (): EshraghState => {
  const mode = getApiMode();
  if (mode === 'gateway') {
    return {
      apiMode: mode,
      gatewayStatus: 'checking',
      gatewayAuthRequired: false,
      isAuthenticated: false,
      user: null,
      users: [],
      cards: [],
      points: [],
      notifications: [],
      tickets: [],
      hubServices: [],
      threads: [],
      catalog: [],
      policy: EMPTY_POLICY,
      toasts: [],
    };
  }
  return {
    apiMode: mode,
    gatewayStatus: 'mock',
    gatewayAuthRequired: false,
    isAuthenticated: true,
    user: SEED_USER,
    users: SEED_USERS,
    cards: SEED_CARDS,
    points: SEED_POINTS,
    notifications: SEED_NOTIFICATIONS,
    tickets: SEED_TICKETS,
    hubServices: SEED_HUB_SERVICES,
    threads: SEED_THREADS,
    catalog: SEED_CATALOG,
    policy: SEED_POLICY,
    toasts: [],
  };
};

const EshraghContext = createContext<EshraghContextValue | null>(null);

const normalizeHubCategory = (raw: string): HubServiceItem['category'] => {
  if (raw === 'spaces' || raw === 'فضاهای کاری') return 'فضاهای کاری';
  if (raw === 'hosting' || raw === 'هاست و میزبانی') return 'هاست و میزبانی';
  return 'سایر خدمات';
};

const normalizeTicketStatus = (raw?: string): SupportTicket['status'] => {
  if (
    raw === 'new' ||
    raw === 'in_review' ||
    raw === 'in_progress' ||
    raw === 'resolved' ||
    raw === 'rejected'
  ) {
    return raw;
  }
  return 'new';
};

const mapLedgerSource = (
  eventType: string
): { sourceLabel: string; sourceType: PointLedgerEntry['sourceType'] } => {
  const normalized = eventType.toLowerCase();
  if (normalized === 'badge') {
    return { sourceLabel: 'نشان تخصصی', sourceType: 'verification' };
  }
  if (normalized === 'mission' || normalized === 'manualbonusawarded') {
    return { sourceLabel: 'مأموریت و مسیر رشد', sourceType: 'mission' };
  }
  if (
    normalized === 'userregistered' ||
    normalized === 'profilecompleted' ||
    normalized === 'firstactivityregistered'
  ) {
    return { sourceLabel: 'قانون سامانه', sourceType: 'onboarding' };
  }
  if (normalized.includes('revers') || normalized.includes('revoke')) {
    return { sourceLabel: 'اصلاح / لغو', sourceType: 'reversal' };
  }
  if (normalized.includes('eval')) {
    return { sourceLabel: 'ارزیابی مهارت', sourceType: 'evaluation' };
  }
  return { sourceLabel: 'دفتر کل امتیازات', sourceType: 'verification' };
};

export function EshraghProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<EshraghState>(() => defaultState());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (getApiMode() !== 'mock') {
      setHydrated(true);
      return;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<EshraghState>;
        setState((prev) => ({
          ...prev,
          ...parsed,
          users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : SEED_USERS,
          hubServices:
            Array.isArray(parsed.hubServices) && parsed.hubServices.length > 0
              ? parsed.hubServices
              : SEED_HUB_SERVICES,
          catalog:
            Array.isArray(parsed.catalog) && parsed.catalog.length > 0
              ? parsed.catalog
              : SEED_CATALOG,
          policy: { ...SEED_POLICY, ...(parsed.policy || {}) },
          toasts: [],
        }));
      }
    } catch {
      // Ignore corrupt localStorage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || getApiMode() !== 'mock') return;
    try {
      const { toasts: _omit, apiMode: _m, gatewayStatus: _g, ...persistable } = state;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, state]);

  const syncFromGateway = useCallback(async (isCancelled?: () => boolean) => {
    if (getApiMode() !== 'gateway') return false;

    setState((prev) => ({ ...prev, gatewayStatus: 'checking' }));

    const [
      sessionRes,
      profileRes,
      policyRes,
      catalogRes,
      servicesRes,
      usersRes,
      annRes,
      ticketsRes,
      cardsRes,
      ledgerRes,
      notifRes,
      directRes,
    ] = await Promise.all([
      eshraghApi.identity.getSession(),
      eshraghApi.identity.getProfile(),
      eshraghApi.admin.getPolicy(),
      eshraghApi.catalog.list(),
      eshraghApi.hubServices.listServices(),
      eshraghApi.identity.listUsers(),
      eshraghApi.communications.listAnnouncements(),
      eshraghApi.communications.listTickets(),
      eshraghApi.activities.listCards(),
      eshraghApi.gamification.listLedger(),
      eshraghApi.notifications.list(),
      eshraghApi.direct.listThreads(),
    ]);

    if (isCancelled?.()) return false;

    const anyCoreOk =
      sessionRes.ok || policyRes.ok || catalogRes.ok || usersRes.ok || servicesRes.ok || annRes.ok;
    const authRequired =
      (sessionRes.ok && !sessionRes.data.authenticated) ||
      (!policyRes.ok && policyRes.status === 401) ||
      (!usersRes.ok && usersRes.status === 401);

    if (!anyCoreOk) {
      setState((prev) => ({
        ...prev,
        gatewayStatus: authRequired ? 'connected' : 'offline',
        gatewayAuthRequired: authRequired,
      }));
      return false;
    }

    setState((prev) => {
      const nextUsers =
        usersRes.ok && usersRes.data.items.length > 0 ? usersRes.data.items : prev.users;
      const usersByPhone = new Map(nextUsers.map((u) => [u.phone, u]));

      const nextServices: HubServiceItem[] =
        servicesRes.ok && servicesRes.data.items.length > 0
          ? servicesRes.data.items.map((s) => ({
              ...s,
              category: normalizeHubCategory(s.category),
              tags: Array.isArray(s.tags) ? s.tags : [],
            }))
          : prev.hubServices;

      const nextTickets: SupportTicket[] =
        ticketsRes.ok && ticketsRes.data.items.length > 0
          ? ticketsRes.data.items.map((t) => ({
              id: t.id,
              trackingCode: t.trackingCode || t.id,
              subject: t.subject,
              description: t.description,
              status: normalizeTicketStatus(t.status),
              adminNote: t.adminNote || undefined,
              reporterName: t.reporterName?.trim() || t.reporterPhone || 'کاربر سامانه',
              reporterPhone: t.reporterPhone,
              createdAt: t.createdAt,
            }))
          : prev.tickets;

      const nextCards: ActivityCard[] =
        cardsRes.ok && cardsRes.data.items.length > 0
          ? cardsRes.data.items.map((c) => {
              const owner = usersByPhone.get(c.ownerPhone);
              const fieldStatus: FieldVerificationStatus =
                c.publishStatus === 'verified_by_human'
                  ? 'verified_by_human'
                  : 'pending_human_review';
              const roleValue = c.roleHint || 'عمومی';
              return {
                id: c.id,
                ownerId: owner?.id || `usr-${c.ownerPhone}`,
                ownerFullName: owner?.fullName || c.ownerPhone,
                ownerUsername: owner?.username || c.ownerPhone,
                title: c.title,
                summary: c.summary || '',
                roleHint: c.roleHint || '',
                domain: 'فعالیت ثبت‌شده',
                specialty: roleValue,
                skills: Array.isArray(c.skills) ? c.skills : [],
                experienceLabel: 'در حال بررسی',
                environments: [],
                fields: [
                  {
                    fieldKey: 'title',
                    label: 'عنوان فعالیت',
                    value: c.title,
                    origin: 'user',
                    status: fieldStatus,
                    confidencePercent: fieldStatus === 'verified_by_human' ? 100 : 70,
                  },
                  {
                    fieldKey: 'roles',
                    label: 'نقش پیشنهادی',
                    value: roleValue,
                    origin: 'ai',
                    status: fieldStatus,
                    confidencePercent: fieldStatus === 'verified_by_human' ? 100 : 70,
                  },
                ],
                dossierCaseId: `case-${c.id}`,
                archivedAt: c.archivedAt || undefined,
                createdAt: c.createdAt,
                updatedAt: c.createdAt,
              };
            })
          : prev.cards;

      const nextPoints: PointLedgerEntry[] =
        ledgerRes.ok && ledgerRes.data.entries.length > 0
          ? ledgerRes.data.entries.map((row) => {
              const { sourceLabel, sourceType } = mapLedgerSource(row.eventType);
              return {
                id: row.id,
                title: row.reason || row.eventType,
                sourceLabel,
                sourceType,
                pointType: 'امتیاز پیشرفت (XP)',
                amount: row.amount,
                status:
                  row.status === 'revoked'
                    ? 'revoked'
                    : row.status === 'pending'
                      ? 'pending'
                      : 'active',
                cardId: row.sourceId || undefined,
                createdAt: row.createdAt,
              };
            })
          : prev.points;

      const nextUser: UserProfile | null = profileRes.ok
        ? {
            id: profileRes.data.userId,
            phone: profileRes.data.phone,
            firstName: profileRes.data.fullName.split(/\s+/)[0] || profileRes.data.fullName,
            lastName: profileRes.data.fullName.split(/\s+/).slice(1).join(' '),
            username: profileRes.data.username || profileRes.data.phone,
            province: profileRes.data.province || '',
            roleLabel: profileRes.data.roleLabel || '',
            bio: profileRes.data.bio || '',
            coverPreset: profileRes.data.coverPreset || 'classic-navy',
            avatarUrl: profileRes.data.avatarUrl || '',
            profileCompleted: profileRes.data.profileCompleted,
            accessRole: (profileRes.data.accessRole as UserProfile['accessRole']) || 'user',
            identityVerified: profileRes.data.shahkarVerified,
            baleLinked: profileRes.data.baleLinked,
            avatarInitials: (profileRes.data.fullName || 'ک ا').slice(0, 3),
          }
        : sessionRes.ok && sessionRes.data.authenticated && sessionRes.data.phone
          ? {
              id: `usr-${sessionRes.data.phone}`,
              phone: sessionRes.data.phone,
              firstName: (sessionRes.data.fullName || 'کاربر').split(/\s+/)[0],
              lastName: (sessionRes.data.fullName || '').split(/\s+/).slice(1).join(' '),
              username: sessionRes.data.phone,
              province: '',
              roleLabel: '',
              identityVerified: false,
              baleLinked: false,
              avatarInitials: (sessionRes.data.fullName || 'ک').slice(0, 2),
            }
          : null;

      const nextNotifications: NotificationItem[] = [
        ...(notifRes.ok
          ? notifRes.data.items.map((n) => ({
              id: n.id,
              category: (n.category === 'announcements' ? 'announcements' : 'verification') as NotificationItem['category'],
              sourceLabel: n.category === 'direct_message' ? 'پیام مستقیم' : n.category === 'evaluation' ? 'ارزیابی' : 'اعلان سامانه',
              title: n.title,
              body: n.body,
              tone: (n.severity === 'success' ? 'success' : n.severity === 'warning' || n.severity === 'error' ? 'warning' : 'info') as NotificationItem['tone'],
              read: Boolean(n.readAtUtc),
              actionUrl: n.actionUrl || undefined,
              actionLabel: n.actionUrl ? 'مشاهده' : undefined,
              createdAt: n.createdAtUtc,
            }))
          : []),
        ...(annRes.ok
          ? annRes.data.items.map((a) => ({
              id: a.id,
              category: 'announcements' as const,
              sourceLabel: a.sendViaBale ? 'اطلاعیه سامانه + بله' : 'اطلاعیه سامانه',
              title: a.title,
              body: a.body,
              tone: 'info' as const,
              read: false,
              createdAt: a.createdAt,
            }))
          : []),
      ];

      const nextThreads: DirectThread[] = directRes.ok
        ? directRes.data.items.map((t) => ({
            id: t.id,
            peerName: t.subject || t.participantPhone,
            peerUsername: t.participantPhone,
            peerRole: 'کنشگر اشراق',
            unreadCount: t.unreadCount,
            messages: t.lastMessage
              ? [{ id: `last-${t.id}`, sender: 'peer', text: t.lastMessage, sentAt: t.lastMessageAtUtc }]
              : [],
          }))
        : prev.threads;

      return {
        ...prev,
        gatewayStatus: 'connected',
        gatewayAuthRequired: authRequired,
        isAuthenticated: Boolean(nextUser),
        user: nextUser,
        policy: policyRes.ok
          ? {
              ...prev.policy,
              requireHumanFinalApproval: true,
              contentWeight: policyRes.data.weights.content,
              mediumWeight: policyRes.data.weights.medium,
              qualityWeight: policyRes.data.weights.quality,
              impactWeight: policyRes.data.weights.impact,
              otpDigits: policyRes.data.otpLength,
              baleTwoStepEnabled: policyRes.data.baleTwoStepEnabled,
              baleMagicLinkTtlSeconds: policyRes.data.baleMagicLinkTtlSeconds,
              ...(policyRes.data.onboardingPoints || {}),
            }
          : prev.policy,
        catalog:
          catalogRes.ok
            ? catalogRes.data.items.map((c) => ({
                id: c.id,
                role: c.role,
                domain: c.domain,
                specialty: c.specialty,
                skill: c.skill,
                requiredDocs: c.requiredDocs,
              }))
            : prev.catalog,
        hubServices: nextServices,
        users: nextUsers,
        tickets: nextTickets,
        cards: nextCards,
        points: nextPoints,
        notifications: nextNotifications.length > 0 ? nextNotifications : prev.notifications,
        threads: nextThreads,
      };
    });

    return true;
  }, []);

  useEffect(() => {
    if (getApiMode() !== 'gateway') return;
    let cancelled = false;
    void syncFromGateway(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [syncFromGateway]);

  const notify = useCallback(
    (type: ToastItem['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setState((prev) => {
        const deduped = prev.toasts.filter(
          (t) => !(t.title === title && t.description === description)
        );
        return {
          ...prev,
          toasts: [...deduped.slice(-2), { id, type, title, description }],
        };
      });
      window.setTimeout(() => {
        setState((prev) => ({
          ...prev,
          toasts: prev.toasts.filter((t) => t.id !== id),
        }));
      }, 4200);
    },
    []
  );

  const loginDemo = useCallback(
    (phone: string, fullName?: string) => {
      const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
      const user: UserProfile = {
        ...SEED_USER,
        id: `usr-${phone}`,
        phone,
        firstName: parts[0] || SEED_USER.firstName,
        lastName: parts.slice(1).join(' ') || SEED_USER.lastName,
        avatarInitials: `${(parts[0] || SEED_USER.firstName)[0] ?? 'م'} ${(parts[1] || SEED_USER.lastName)[0] ?? 'ب'}`,
      };
      setState((prev) => ({ ...prev, isAuthenticated: true, user }));
      notify('success', 'ورود موفق به سامانه اشراق', 'نسخه مستقل Next.js 15 (حالت بدون دیتابیس)');
    },
    [notify]
  );

  const logout = useCallback(() => {
    setState((prev) => ({ ...prev, isAuthenticated: false }));
    notify('info', 'از حساب کاربری خارج شدید');
  }, [notify]);

  const publishActivityCard = useCallback(
    (input: {
      title: string;
      summary: string;
      roleHint: string;
      domain: string;
      specialty: string;
      skill: string;
      link?: string;
    }): ActivityCard => {
      const now = new Date().toISOString();
      const id = `card-${Date.now().toString(36)}`;
      const caseId = `case-${Date.now().toString(36)}`;
      const currentUser = state.user || SEED_USER;
      const newCard: ActivityCard = {
        id,
        ownerId: currentUser.id,
        ownerFullName: `${currentUser.firstName} ${currentUser.lastName}`,
        ownerUsername: currentUser.username,
        title: input.title,
        summary: input.summary,
        roleHint: input.roleHint,
        domain: input.domain,
        specialty: input.specialty,
        skills: [input.skill],
        experienceLabel: 'نیازمند بررسی شواهد',
        environments: input.link
          ? [
              {
                id: `env-${Date.now()}`,
                platform: input.link.includes('eitaa')
                  ? 'eitaa'
                  : input.link.includes('ble.ir')
                    ? 'bale'
                    : 'website',
                platformLabel: input.link.includes('eitaa')
                  ? 'ایتا'
                  : input.link.includes('ble.ir')
                    ? 'بله'
                    : 'وب‌سایت',
                title: input.title,
                url: input.link,
                handle: input.link.replace(/^https?:\/\//, ''),
                membersCount: 'در حال استخراج',
                verified: false,
              },
            ]
          : [],
        fields: [
          {
            fieldKey: 'title',
            label: 'عنوان فعالیت',
            value: input.title,
            origin: 'user',
            status: 'pending_human_review',
            confidencePercent: 70,
          },
          {
            fieldKey: 'roles',
            label: 'نقش پیشنهادی AI',
            value: input.roleHint,
            origin: 'ai',
            status: 'ai_inferred',
            confidencePercent: 82,
          },
          {
            fieldKey: 'skills',
            label: 'مهارت تخصصی',
            value: input.skill,
            origin: 'ai',
            status: 'needs_document',
            confidencePercent: 68,
            requiredDocuments: 'بارگذاری حداقل یک نمونه اثر مستقل برای تأیید انسانی',
          },
        ],
        dossierCaseId: caseId,
        createdAt: now,
        updatedAt: now,
      };

      if (getApiMode() === 'gateway') {
        void eshraghApi.activities
          .createCard({
            ownerPhone: currentUser.phone,
            title: input.title,
            summary: input.summary,
            roleHint: input.roleHint,
            skills: [input.skill],
          })
          .then((res) => {
            if (!res.ok) {
              notify('error', 'ثبت کارت در سرور انجام نشد', res.messageFa);
              return;
            }
            const createdCard: ActivityCard = { ...newCard, id: res.data.id };
            setState((prev) => ({
              ...prev,
              cards: [createdCard, ...prev.cards],
            }));
            void eshraghApi.dossiers.createCase({
              activityCardId: res.data.id,
              userPhone: currentUser.phone,
              activityTitle: input.title,
            });
            notify(
              'success',
              'کارت فعالیت منتشر شد',
              'پرونده احراز هوشمند ایجاد و در صف کارشناس انسانی قرار گرفت.'
            );
          });
        return newCard;
      }

      setState((prev) => {
        const hasActiveFirstAward = prev.points.some(
          (p) => p.sourceType === 'onboarding' && p.title.includes('اولین کارت') && p.status === 'active'
        );
        const nextPoints = hasActiveFirstAward
          ? prev.points
          : [
              {
                id: `led-${Date.now()}`,
                title: 'ثبت اولین کارت فعالیت',
                sourceLabel: 'قانون سامانه',
                sourceType: 'onboarding' as const,
                pointType: 'امتیاز پیشرفت (XP)',
                amount: prev.policy.firstActivityPoints,
                status: 'active' as const,
                cardId: id,
                createdAt: now,
              },
              ...prev.points,
            ];

        return {
          ...prev,
          cards: [newCard, ...prev.cards],
          points: nextPoints,
          notifications: [
            {
              id: `ntf-${Date.now()}`,
              category: 'verification',
              sourceLabel: 'پرونده احراز هوشمند',
              title: `کارت «${input.title}» منتشر و وارد صف کارشناس شد`,
              body: 'کارت شما بلافاصله منتشر شده است؛ تأیید نهایی مؤلفه‌ها صرفاً پس از بررسی کارشناس انسانی انجام می‌شود.',
              tone: 'info',
              read: false,
              actionUrl: '/my-page',
              actionLabel: 'مشاهده کارت',
              createdAt: now,
            },
            ...prev.notifications,
          ],
        };
      });

      notify(
        'success',
        'کارت فعالیت منتشر شد',
        'پرونده احراز هوشمند ایجاد و در صف کارشناس انسانی قرار گرفت.'
      );
      return newCard;
    },
    [notify, state.user]
  );

  const toggleArchiveCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
      const existing = state.cards.find((c) => c.id === cardId);
      if (!existing) return;
      const willArchive = !existing.archivedAt;
      if (getApiMode() === 'gateway') {
        const req = willArchive
          ? eshraghApi.activities.archiveCard(cardId)
          : eshraghApi.activities.unarchiveCard(cardId);
        void req.then((res) => {
          if (!res.ok) {
            notify('error', 'تغییر وضعیت آرشیو انجام نشد', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            cards: prev.cards.map((c) =>
              c.id === cardId ? { ...c, archivedAt: willArchive ? now : undefined, updatedAt: now } : c
            ),
          }));
          notify(
            willArchive ? 'info' : 'success',
            willArchive ? 'کارت فعالیت آرشیو شد' : 'کارت از آرشیو خارج شد'
          );
        });
        return;
      }
      setState((prev) => {
        const target = prev.cards.find((c) => c.id === cardId);
        if (!target) return prev;
        return {
          ...prev,
          cards: prev.cards.map((c) =>
            c.id === cardId
              ? { ...c, archivedAt: !target.archivedAt ? now : undefined, updatedAt: now }
              : c
          ),
        };
      });
      notify(
        willArchive ? 'info' : 'success',
        willArchive ? 'کارت فعالیت آرشیو شد' : 'کارت از آرشیو خارج شد'
      );
    },
    [notify, state.cards]
  );

  const deleteCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
      if (getApiMode() === 'gateway') {
        void eshraghApi.activities.deleteCard(cardId).then((res) => {
          if (!res.ok) {
            notify('error', 'حذف کارت در سرور انجام نشد', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            cards: prev.cards.filter((c) => c.id !== cardId),
          }));
          void eshraghApi.dossiers.deleteCardArtifacts(cardId);
          notify('success', 'کارت فعالیت حذف شد', 'امتیازات مرتبط با کارت نیز غیرفعال شدند.');
        });
        return;
      }
      setState((prev) => {
        const target = prev.cards.find((c) => c.id === cardId);
        if (!target) return prev;
        const remainingOwnActive = prev.cards.filter(
          (c) => c.id !== cardId && c.ownerId === prev.user?.id && !c.archivedAt
        ).length;
        const nextPoints = prev.points.map((p) => {
          if (p.status !== 'active') return p;
          if (p.cardId === cardId) return { ...p, status: 'revoked' as const };
          if (remainingOwnActive === 0 && p.title.includes('اولین کارت')) {
            return { ...p, status: 'revoked' as const };
          }
          return p;
        });

        return {
          ...prev,
          cards: prev.cards.filter((c) => c.id !== cardId),
          points: nextPoints,
          notifications: [
            {
              id: `ntf-del-${Date.now()}`,
              category: 'verification',
              sourceLabel: 'حذف فعالیت',
              title: `کارت «${target.title}» حذف شد`,
              body: 'کلیه آثار، سوابق احراز و امتیازات مرتبط با این کارت حذف یا غیرفعال گردید.',
              tone: 'warning',
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ],
        };
      });
      notify('success', 'کارت فعالیت حذف شد', 'امتیازات مرتبط با کارت نیز غیرفعال شدند.');
    },
    [notify]
  );

  const reviewField = useCallback(
    (cardId: string, fieldKey: string, decision: FieldVerificationStatus, note: string) => {
      const now = new Date().toISOString();
      if (getApiMode() === 'gateway') {
        const targetCard = state.cards.find((c) => c.id === cardId);
        if (!targetCard) return;
        void eshraghApi.dossiers
          .reviewQueueField(`${targetCard.dossierCaseId}:${fieldKey}`, { decision, reviewerNote: note })
          .then((res) => {
            if (!res.ok) {
              notify('error', 'خطا در ثبت تصمیم در درگاه', res.messageFa);
              return;
            }
            setState((prev) => ({
              ...prev,
              cards: prev.cards.map((c) =>
                c.id !== cardId
                  ? c
                  : {
                      ...c,
                      updatedAt: now,
                      fields: c.fields.map((f) =>
                        f.fieldKey !== fieldKey
                          ? f
                          : { ...f, status: decision, reviewerName: 'کارشناس رسمی', reviewerNote: note, reviewedAt: now }
                      ),
                    }
              ),
            }));
            notify('success', 'تصمیم کارشناس انسانی ثبت شد', 'کارت کاربر و اعلان‌ها همگام شدند.');
          });
        return;
      }
      setState((prev) => {
        const card = prev.cards.find((c) => c.id === cardId);
        if (!card) return prev;
        const awarded = decision === 'verified_by_human' ? 15 : 0;
        const field = card.fields.find((f) => f.fieldKey === fieldKey);
        const alreadyAwarded = prev.points.some(
          (p) => p.cardId === cardId && p.title.includes(field?.label || fieldKey) && p.status === 'active'
        );

        return {
          ...prev,
          cards: prev.cards.map((c) =>
            c.id !== cardId
              ? c
              : {
                  ...c,
                  updatedAt: now,
                  fields: c.fields.map((f) =>
                    f.fieldKey !== fieldKey
                      ? f
                      : {
                          ...f,
                          status: decision,
                          reviewerName: 'کارشناس رسمی (نشست)',
                          reviewerNote: note,
                          reviewedAt: now,
                          pointsAwarded: awarded > 0 ? awarded : f.pointsAwarded,
                        }
                  ),
                }
          ),
          points:
            awarded > 0 && !alreadyAwarded
              ? [
                  {
                    id: `led-v-${Date.now()}`,
                    title: `تأیید «${field?.label || fieldKey}» توسط کارشناس`,
                    sourceLabel: 'احراز هوشمند',
                    sourceType: 'verification',
                    pointType: 'امتیاز اعتبار',
                    amount: awarded,
                    status: 'active',
                    cardId,
                    createdAt: now,
                  },
                  ...prev.points,
                ]
              : prev.points,
          notifications: [
            {
              id: `ntf-r-${Date.now()}`,
              category: 'verification',
              sourceLabel: 'تصمیم کارشناس',
              title:
                decision === 'verified_by_human'
                  ? `تأیید نهایی «${field?.label || fieldKey}»`
                  : decision === 'needs_document'
                    ? `نیاز به مدرک برای «${field?.label || fieldKey}»`
                    : `به‌روزرسانی وضعیت «${field?.label || fieldKey}»`,
              body: note || `وضعیت فیلد در کارت «${card.title}» تغییر یافت.`,
              tone: decision === 'verified_by_human' ? 'success' : 'warning',
              read: false,
              actionUrl: '/my-page',
              actionLabel: 'مشاهده کارت',
              createdAt: now,
            },
            ...prev.notifications,
          ],
        };
      });
      notify('success', 'تصمیم کارشناس انسانی ثبت شد', 'کارت کاربر و اعلان‌ها همگام شدند.');
      if (getApiMode() === 'gateway') {
        const card = state.cards.find((c) => c.id === cardId);
        if (card) {
          void eshraghApi.dossiers
            .reviewQueueField(`${card.dossierCaseId}:${fieldKey}`, { decision, reviewerNote: note })
            .then((res) => {
              if (!res.ok) notify('error', 'خطا در ثبت تصمیم در درگاه', res.messageFa);
            });
        }
      }
    },
    [notify]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.notifications.markRead(id).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در به‌روزرسانی اعلان', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
          }));
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
    },
    [notify]
  );

  const markAllNotificationsRead = useCallback(() => {
    if (getApiMode() === 'gateway') {
      void eshraghApi.notifications.readAll().then((res) => {
        if (!res.ok) {
          notify('error', 'خطا در علامت‌گذاری اعلان‌ها', res.messageFa);
          return;
        }
        setState((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) => ({ ...n, read: true })),
        }));
        notify('success', 'همه اطلاعیه‌ها خوانده شدند');
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    notify('success', 'همه اطلاعیه‌ها خوانده شدند');
  }, [notify]);

  const dismissNotification = useCallback(
    (id: string) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.notifications.dismiss(id).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در بستن اعلان', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.filter((n) => n.id !== id),
          }));
          notify('info', 'اعلان بسته شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.filter((n) => n.id !== id),
      }));
      notify('info', 'اعلان بسته شد');
    },
    [notify]
  );

  const publishAnnouncement = useCallback(
    (title: string, body: string, sendViaBale: boolean) => {
      const now = new Date().toISOString();
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.publishAnnouncement({ title, body, sendViaBale }).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در انتشار اطلاعیه', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            notifications: [
              {
                id: res.data.id,
                category: 'announcements',
                sourceLabel: sendViaBale ? 'اطلاعیه سامانه + بله' : 'اطلاعیه سامانه',
                title,
                body,
                tone: 'info',
                read: false,
                createdAt: now,
              },
              ...prev.notifications,
            ],
          }));
          notify('success', 'اطلاعیه منتشر شد', 'در پایگاه داده ثبت و برای کاربران نمایش داده می‌شود.');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        notifications: [
          {
            id: `ann-${Date.now()}`,
            category: 'announcements',
            sourceLabel: sendViaBale ? 'اطلاعیه سامانه + بله (دکمه شیشه‌ای)' : 'اطلاعیه سامانه',
            title,
            body,
            tone: 'info',
            read: false,
            createdAt: now,
          },
          ...prev.notifications,
        ],
      }));
      notify('success', 'اطلاعیه منتشر شد', 'بلافاصله در مرکز اطلاعیه‌های کاربران قابل مشاهده است.');
    },
    [notify]
  );

  const createSupportTicket = useCallback(
    (subject: string, description: string) => {
      const now = new Date().toISOString();
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications
          .createTicket({
            reporterPhone: state.user?.phone || '',
            subject: subject || 'پیام پشتیبانی',
            description,
          })
          .then((res) => {
            if (!res.ok) {
              notify('error', 'خطا در ثبت تیکت پشتیبانی', res.messageFa);
              return;
            }
            setState((prev) => ({
              ...prev,
              tickets: [res.data, ...prev.tickets],
            }));
            notify('success', 'تیکت پشتیبانی ثبت شد', `کد پیگیری: ${res.data.trackingCode}`);
          });
        return;
      }
      const trackingCode = `ESH-${Math.floor(10000 + Math.random() * 89999)}`;
      setState((prev) => ({
        ...prev,
        tickets: [
          {
            id: `tkt-${Date.now()}`,
            trackingCode,
            subject: subject || 'پیام پشتیبانی',
            description,
            status: 'new',
            reporterName: prev.user ? `${prev.user.firstName} ${prev.user.lastName}` : 'کاربر',
            reporterPhone: prev.user?.phone || '',
            createdAt: now,
          },
          ...prev.tickets,
        ],
      }));
      notify('success', 'تیکت پشتیبانی ثبت شد', `کد پیگیری: ${trackingCode}`);
    },
    [notify, state.user?.phone]
  );

  const replySupportTicket = useCallback(
    (ticketId: string, adminNote: string, status: SupportTicket['status']) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.replyTicket(ticketId, { adminNote, status }).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در ثبت پاسخ تیکت', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            tickets: prev.tickets.map((t) =>
              t.id === ticketId ? { ...t, adminNote, status } : t
            ),
          }));
          notify('success', 'پاسخ پشتیبانی ثبت شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId ? { ...t, adminNote, status } : t
        ),
      }));
      notify('success', 'پاسخ پشتیبانی ثبت شد');
    },
    [notify]
  );

  const sendDirectMessage = useCallback(
    (threadId: string, text: string) => {
      const now = new Date().toISOString();
      if (getApiMode() === 'gateway') {
        void eshraghApi.direct.sendMessage(threadId, text).then((res) => {
          if (!res.ok) {
            notify('error', 'ارسال پیام انجام نشد', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            threads: prev.threads.map((th) =>
              th.id !== threadId
                ? th
                : {
                    ...th,
                    unreadCount: 0,
                    messages: [
                      ...th.messages,
                      { id: res.data.id, sender: 'me', text: res.data.bodyText, sentAt: res.data.sentAtUtc },
                    ],
                  }
            ),
          }));
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((th) =>
          th.id !== threadId
            ? th
            : {
                ...th,
                unreadCount: 0,
                messages: [...th.messages, { id: `m-${Date.now()}`, sender: 'me', text, sentAt: now }],
              }
        ),
      }));
    },
    [notify]
  );

  const updatePolicy = useCallback(
    (patch: Partial<PolicySettings>) => {
      if (getApiMode() === 'gateway') {
        const nextPolicy = { ...state.policy, ...patch };
        void eshraghApi.admin.updatePolicy(nextPolicy).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در ذخیره سیاست در درگاه', res.messageFa);
            return;
          }
          setState((prev) => ({ ...prev, policy: nextPolicy }));
          notify('success', 'سیاست‌ها و تنظیمات در پایگاه داده ذخیره شدند');
        });
        return;
      }
      setState((prev) => ({ ...prev, policy: { ...prev.policy, ...patch } }));
      notify('success', 'سیاست‌ها و تنظیمات ذخیره شدند');
    },
    [notify, state.policy]
  );

  const updateAnnouncement = useCallback(
    (id: string, patch: { title: string; body: string }) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.updateAnnouncement(id, patch).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در ویرایش اطلاعیه', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.map((n) =>
              n.id === id ? { ...n, title: patch.title, body: patch.body } : n
            ),
          }));
          notify('success', 'اطلاعیه به‌روزرسانی شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === id ? { ...n, title: patch.title, body: patch.body } : n
        ),
      }));
      notify('success', 'اطلاعیه به‌روزرسانی شد');
    },
    [notify]
  );

  const deleteAnnouncement = useCallback(
    (id: string) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.deleteAnnouncement(id).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در حذف اطلاعیه', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.filter((n) => n.id !== id),
          }));
          notify('info', 'اطلاعیه حذف شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.filter((n) => n.id !== id),
      }));
      notify('info', 'اطلاعیه حذف شد');
    },
    [notify]
  );

  const updateManagedUser = useCallback(
    (userId: string, patch: Partial<ManagedUser>) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.identity
          .updateUser(userId, {
            accessRole: patch.accessRole,
            identityVerified: patch.identityVerified,
          })
          .then((res) => {
            if (!res.ok) {
              notify('error', 'خطا در ویرایش کاربر', res.messageFa);
              return;
            }
            setState((prev) => ({
              ...prev,
              users: prev.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
            }));
            notify('success', 'اطلاعات کاربر به‌روزرسانی شد');
          });
        return;
      }
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
        user:
          prev.user && prev.user.id === userId && typeof patch.identityVerified === 'boolean'
            ? { ...prev.user, identityVerified: patch.identityVerified }
            : prev.user,
      }));
      notify('success', 'اطلاعات کاربر به‌روزرسانی شد');
    },
    [notify]
  );

  const addHubService = useCallback(
    (input: Omit<HubServiceItem, 'id'>) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.hubServices.addService(input).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در افزودن خدمت', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            hubServices: [{ ...res.data, category: normalizeHubCategory(res.data.category) }, ...prev.hubServices],
          }));
          notify('success', 'خدمت جدید به اشراق هاب اضافه شد', input.title);
        });
        return;
      }
      const id = `srv-${Date.now().toString(36)}`;
      setState((prev) => ({
        ...prev,
        hubServices: [{ id, ...input }, ...prev.hubServices],
      }));
      notify('success', 'خدمت جدید به اشراق هاب اضافه شد', input.title);
    },
    [notify]
  );

  const deleteHubService = useCallback(
    (serviceId: string) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.hubServices.deleteService(serviceId).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در حذف خدمت', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            hubServices: prev.hubServices.filter((s) => s.id !== serviceId),
          }));
          notify('info', 'خدمت از فهرست اشراق هاب حذف شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        hubServices: prev.hubServices.filter((s) => s.id !== serviceId),
      }));
      notify('info', 'خدمت از فهرست اشراق هاب حذف شد');
    },
    [notify]
  );

  const addCatalogSkill = useCallback(
    (entry: CatalogSkillEntry) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.catalog.create(entry).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در ثبت مهارت در درگاه', res.messageFa);
            return;
          }
          setState((prev) => ({ ...prev, catalog: [res.data, ...prev.catalog] }));
          notify('success', 'مهارت جدید در کاتالوگ رسمی ثبت شد', entry.id);
        });
        return;
      }
      setState((prev) => ({ ...prev, catalog: [entry, ...prev.catalog] }));
      notify('success', 'مهارت جدید به کاتالوگ افزوده شد', entry.id);
    },
    [notify]
  );

  const deleteCatalogSkill = useCallback(
    (skillId: string) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.catalog.remove(skillId).then((res) => {
          if (!res.ok) {
            notify('error', 'خطا در حذف مهارت', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            catalog: prev.catalog.filter((c) => c.id !== skillId),
          }));
          notify('info', 'ردیف از کاتالوگ مهارت‌ها حذف شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        catalog: prev.catalog.filter((c) => c.id !== skillId),
      }));
      notify('info', 'ردیف از کاتالوگ مهارت‌ها حذف شد');
    },
    [notify]
  );

  const awardManualPoints = useCallback(
    (input: { title: string; amount: number; pointType: string }) => {
      const now = new Date().toISOString();
      const id = `led-m-${Date.now().toString(36)}`;
      if (getApiMode() === 'gateway') {
        if (!state.user) {
          notify('error', 'ابتدا وارد حساب کاربری شوید');
          return;
        }
        void eshraghApi.gamification
          .recordEvent({
            userId: state.user.id,
            eventType: 'ManualBonusAwarded',
            amount: input.amount,
            reason: input.title,
            idempotencyKey: `Manual::${id}`,
          })
          .then((res) => {
            if (!res.ok) {
              notify('error', 'ثبت امتیاز در سرور انجام نشد', res.messageFa);
              return;
            }
            setState((prev) => ({
              ...prev,
              points: [
                {
                  id,
                  title: input.title,
                  sourceLabel: 'ثبت دستی مدیریت',
                  sourceType: 'mission',
                  pointType: input.pointType,
                  amount: input.amount,
                  status: 'active',
                  createdAt: now,
                },
                ...prev.points,
              ],
            }));
            notify('success', 'امتیاز جدید ثبت شد', input.title);
          });
        return;
      }
      setState((prev) => ({
        ...prev,
        points: [
          {
            id,
            title: input.title,
            sourceLabel: 'ثبت دستی مدیریت',
            sourceType: 'mission',
            pointType: input.pointType,
            amount: input.amount,
            status: 'active',
            createdAt: now,
          },
          ...prev.points,
        ],
        notifications: [
          {
            id: `ntf-pt-${Date.now().toString(36)}`,
            category: 'verification',
            sourceLabel: 'امتیازات و گیمیفیکیشن',
            title: `ثبت امتیاز جدید: ${input.title}`,
            body: `مقدار ${input.amount} امتیاز (${input.pointType}) توسط مدیریت به کارنامه شما افزوده شد.`,
            tone: 'success',
            read: false,
            actionUrl: '/points',
            actionLabel: 'مشاهده امتیازات',
            createdAt: now,
          },
          ...prev.notifications,
        ],
      }));
      notify('success', 'امتیاز جدید ثبت شد', input.title);
    },
    [notify, state.user]
  );

  const revokePointEntry = useCallback(
    (entryId: string) => {
      if (getApiMode() === 'gateway') {
        void eshraghApi.gamification.revokeEntry(entryId).then((res) => {
          if (!res.ok) {
            notify('error', 'لغو امتیاز در سرور انجام نشد', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            points: prev.points.map((p) => (p.id === entryId ? { ...p, status: 'revoked' as const } : p)),
          }));
          notify('info', 'رکورد امتیاز لغو شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        points: prev.points.map((p) => (p.id === entryId ? { ...p, status: 'revoked' as const } : p)),
      }));
      notify('info', 'رکورد امتیاز لغو شد');
    },
    [notify]
  );

  const closeFieldByUser = useCallback(
    (cardId: string, fieldKey: string, note?: string) => {
      const targetCard = state.cards.find((c) => c.id === cardId);
      const finalNote = note?.trim() || 'مختومه به درخواست کاربر';
      if (getApiMode() === 'gateway' && targetCard) {
        void eshraghApi.dossiers
          .closeFieldByUser(targetCard.dossierCaseId, fieldKey, finalNote)
          .then((res) => {
            if (!res.ok) {
              notify('error', 'خطا در مختومه‌سازی مؤلفه', res.messageFa);
              return;
            }
            setState((prev) => ({
              ...prev,
              cards: prev.cards.map((c) =>
                c.id !== cardId
                  ? c
                  : {
                      ...c,
                      fields: c.fields.map((f) =>
                        f.fieldKey === fieldKey
                          ? { ...f, status: 'closed_by_user' as const, reviewerNote: finalNote }
                          : f
                      ),
                    }
              ),
            }));
            notify('info', 'این مؤلفه به درخواست شما مختومه شد', 'کارت فعالیت همچنان منتشر می‌ماند.');
          });
        return;
      }
      setState((prev) => ({
        ...prev,
        cards: prev.cards.map((c) =>
          c.id !== cardId
            ? c
            : {
                ...c,
                fields: c.fields.map((f) =>
                  f.fieldKey === fieldKey
                    ? { ...f, status: 'closed_by_user' as const, reviewerNote: finalNote }
                    : f
                ),
              }
        ),
      }));
      notify('info', 'این مؤلفه به درخواست شما مختومه شد', 'کارت فعالیت همچنان منتشر می‌ماند.');
    },
    [notify, state.cards]
  );

  const resubmitFieldEvidence = useCallback(
    (cardId: string, fieldKey: string, note: string) => {
      const targetCard = state.cards.find((c) => c.id === cardId);
      const cleanNote = note.trim() || 'ارسال مجدد اطلاعات و مدرک توسط کاربر';
      if (getApiMode() === 'gateway' && targetCard) {
        void eshraghApi.dossiers
          .resubmitFieldEvidence(targetCard.dossierCaseId, fieldKey, cleanNote)
          .then((res) => {
            if (!res.ok) {
              notify('error', 'ارسال مجدد مدرک انجام نشد', res.messageFa);
              return;
            }
            setState((prev) => ({
              ...prev,
              cards: prev.cards.map((c) =>
                c.id !== cardId
                  ? c
                  : {
                      ...c,
                      fields: c.fields.map((f) =>
                        f.fieldKey === fieldKey
                          ? { ...f, status: 'pending_human_review' as const, reviewerNote: cleanNote }
                          : f
                      ),
                    }
              ),
            }));
            notify('success', 'اطلاعات جدید برای بررسی کارشناس ثبت شد');
          });
        return;
      }
      setState((prev) => ({
        ...prev,
        cards: prev.cards.map((c) =>
          c.id !== cardId
            ? c
            : {
                ...c,
                fields: c.fields.map((f) =>
                  f.fieldKey === fieldKey
                    ? { ...f, status: 'pending_human_review' as const, reviewerNote: cleanNote }
                    : f
                ),
              }
        ),
      }));
      notify('success', 'اطلاعات جدید برای بررسی کارشناس ثبت شد');
    },
    [notify, state.cards]
  );

  const reopenField = useCallback(
    (cardId: string, fieldKey: string) => {
      const targetCard = state.cards.find((c) => c.id === cardId);
      if (getApiMode() === 'gateway' && targetCard) {
        void eshraghApi.dossierAdmin.reopenField(targetCard.dossierCaseId, fieldKey).then((res) => {
          if (!res.ok) {
            notify('error', 'بازگشایی مؤلفه انجام نشد', res.messageFa);
            return;
          }
          setState((prev) => ({
            ...prev,
            cards: prev.cards.map((c) =>
              c.id !== cardId
                ? c
                : {
                    ...c,
                    fields: c.fields.map((f) =>
                      f.fieldKey === fieldKey ? { ...f, status: 'pending_human_review' as const } : f
                    ),
                  }
            ),
          }));
          notify('success', 'مؤلفه مجدداً به صف بررسی کارشناس بازگردانده شد');
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        cards: prev.cards.map((c) =>
          c.id !== cardId
            ? c
            : {
                ...c,
                fields: c.fields.map((f) =>
                  f.fieldKey === fieldKey ? { ...f, status: 'pending_human_review' as const } : f
                ),
              }
        ),
      }));
      notify('success', 'مؤلفه مجدداً به صف بررسی کارشناس بازگردانده شد');
    },
    [notify, state.cards]
  );

  const resetDemoState = useCallback(() => {
    if (getApiMode() === 'gateway') {
      void syncFromGateway().then((ok) => {
        notify(
          ok ? 'success' : 'error',
          ok ? 'اطلاعات از سرور همگام‌سازی شد' : 'خطا در ارتباط با درگاه API'
        );
      });
      return;
    }
    window.localStorage.removeItem(STORAGE_KEY);
    setState(defaultState());
    notify('info', 'داده‌های نمونه بازنشانی شدند');
  }, [notify, syncFromGateway]);

  return (
    <EshraghContext.Provider
      value={{
        ...state,
        notify,
        loginDemo,
        logout,
        publishActivityCard,
        toggleArchiveCard,
        deleteCard,
        reviewField,
        closeFieldByUser,
        resubmitFieldEvidence,
        reopenField,
        refreshFromGateway: syncFromGateway,
        markNotificationRead,
        markAllNotificationsRead,
        dismissNotification,
        publishAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        createSupportTicket,
        replySupportTicket,
        sendDirectMessage,
        updatePolicy,
        updateManagedUser,
        addHubService,
        deleteHubService,
        addCatalogSkill,
        deleteCatalogSkill,
        awardManualPoints,
        revokePointEntry,
        resetDemoState,
      }}
    >
      {children}
      {state.toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-20 end-4 z-[200] flex w-[min(calc(100vw-2rem),360px)] flex-col gap-2 pointer-events-none"
        >
          {state.toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-xs ${
                t.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50/95 text-emerald-950'
                  : t.type === 'error'
                    ? 'border-rose-200 bg-rose-50/95 text-rose-950'
                    : 'border-ui-border bg-white/95 text-brand-primary'
              }`}
            >
              <div className="font-bold">{t.title}</div>
              {t.description && <div className="mt-0.5 text-[11px] opacity-85">{t.description}</div>}
            </div>
          ))}
        </div>
      )}
    </EshraghContext.Provider>
  );
}

export function useEshragh() {
  const ctx = useContext(EshraghContext);
  if (!ctx) throw new Error('useEshragh must be used within EshraghProvider');
  return ctx;
}
