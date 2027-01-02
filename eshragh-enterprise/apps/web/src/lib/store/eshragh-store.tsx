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

const defaultState = (): EshraghState => {
  const mode = getApiMode();
  return {
    apiMode: mode,
    gatewayStatus: mode === 'gateway' ? 'checking' : 'mock',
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
      policyRes,
      catalogRes,
      servicesRes,
      usersRes,
      annRes,
      ticketsRes,
      cardsRes,
      ledgerRes,
    ] = await Promise.all([
      eshraghApi.admin.getPolicy(),
      eshraghApi.dossiers.listCatalog(),
      eshraghApi.hubServices.listServices(),
      eshraghApi.identity.listUsers(),
      eshraghApi.communications.listAnnouncements(),
      eshraghApi.communications.listTickets(),
      eshraghApi.activities.listCards(),
      eshraghApi.gamification.listLedger(),
    ]);

    if (isCancelled?.()) return false;

    const anyCoreOk =
      policyRes.ok || catalogRes.ok || usersRes.ok || servicesRes.ok || annRes.ok;
    const authRequired =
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

      return {
        ...prev,
        gatewayStatus: 'connected',
        gatewayAuthRequired: authRequired,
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
          catalogRes.ok && catalogRes.data.entries.length > 0
            ? catalogRes.data.entries
            : prev.catalog,
        hubServices: nextServices,
        users: nextUsers,
        tickets: nextTickets,
        cards: nextCards,
        points: nextPoints,
        notifications:
          annRes.ok && annRes.data.items.length > 0
            ? [
                ...annRes.data.items.map((a) => ({
                  id: a.id,
                  category: 'announcements' as const,
                  sourceLabel: a.sendViaBale ? 'اطلاعیه سامانه + بله (دکمه شیشه‌ای)' : 'اطلاعیه سامانه',
                  title: a.title,
                  body: a.body,
                  tone: 'info' as const,
                  read: false,
                  createdAt: a.createdAt,
                })),
                ...prev.notifications.filter((n) => n.category !== 'announcements'),
              ]
            : prev.notifications,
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
            if (!res.ok) notify('error', 'همگام‌سازی کارت با درگاه انجام نشد', res.messageFa);
            else {
              void eshraghApi.dossiers.createCase({
                activityCardId: res.data.id,
                userPhone: currentUser.phone,
                activityTitle: input.title,
              });
            }
          });
      }
      return newCard;
    },
    [notify, state.user]
  );

  const toggleArchiveCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.cards.find((c) => c.id === cardId);
        if (!target) return prev;
        const willArchive = !target.archivedAt;
        return {
          ...prev,
          cards: prev.cards.map((c) =>
            c.id === cardId
              ? { ...c, archivedAt: willArchive ? now : undefined, updatedAt: now }
              : c
          ),
        };
      });
      const existing = state.cards.find((c) => c.id === cardId);
      if (existing?.archivedAt) {
        notify('success', 'کارت از آرشیو خارج شد', 'دوباره در اکسپلور و دید سایر کاربران فعال است.');
        if (getApiMode() === 'gateway') void eshraghApi.activities.unarchiveCard(cardId);
      } else {
        notify('info', 'کارت فعالیت آرشیو شد', 'از دید سایر کاربران پنهان است و فقط برای خود شما نمایش داده می‌شود.');
        if (getApiMode() === 'gateway') void eshraghApi.activities.archiveCard(cardId);
      }
    },
    [notify, state.cards]
  );

  const deleteCard = useCallback(
    (cardId: string) => {
      const now = new Date().toISOString();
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
      if (getApiMode() === 'gateway') {
        void eshraghApi.activities.deleteCard(cardId);
        void eshraghApi.dossiers.deleteCardArtifacts(cardId);
        if (state.user) {
          void eshraghApi.gamification.revokeForDeletedCard({
            userId: state.user.id,
            cardId,
            remainingActiveCardsCount: Math.max(
              0,
              state.cards.filter((c) => c.id !== cardId && c.ownerId === state.user?.id && !c.archivedAt).length
            ),
          });
        }
      }
    },
    [notify]
  );

  const reviewField = useCallback(
    (cardId: string, fieldKey: string, decision: FieldVerificationStatus, note: string) => {
      const now = new Date().toISOString();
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

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    notify('success', 'همه اطلاعیه‌ها خوانده شدند');
  }, [notify]);

  const dismissNotification = useCallback(
    (id: string) => {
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
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.publishAnnouncement({ title, body, sendViaBale });
      }
    },
    [notify]
  );

  const createSupportTicket = useCallback(
    (subject: string, description: string) => {
      const now = new Date().toISOString();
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
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.createTicket({
          reporterPhone: state.user?.phone || '',
          subject: subject || 'پیام پشتیبانی',
          description,
        });
      }
    },
    [notify, state.user?.phone]
  );

  const replySupportTicket = useCallback(
    (ticketId: string, adminNote: string, status: SupportTicket['status']) => {
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId ? { ...t, adminNote, status } : t
        ),
      }));
      notify('success', 'پاسخ پشتیبانی ثبت شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.replyTicket(ticketId, { adminNote, status });
      }
    },
    [notify]
  );

  const sendDirectMessage = useCallback((threadId: string, text: string) => {
    const now = new Date().toISOString();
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
  }, []);

  const updatePolicy = useCallback(
    (patch: Partial<PolicySettings>) => {
      setState((prev) => {
        const nextPolicy = { ...prev.policy, ...patch };
        if (getApiMode() === 'gateway') {
          void eshraghApi.admin.updatePolicy(nextPolicy).then((res) => {
            if (!res.ok) notify('error', 'خطا در ذخیره سیاست در درگاه', res.messageFa);
          });
        }
        return { ...prev, policy: nextPolicy };
      });
      notify('success', 'سیاست‌ها و تنظیمات ذخیره شدند');
    },
    [notify]
  );

  const updateAnnouncement = useCallback(
    (id: string, patch: { title: string; body: string }) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === id ? { ...n, title: patch.title, body: patch.body } : n
        ),
      }));
      notify('success', 'اطلاعیه به‌روزرسانی شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.updateAnnouncement(id, patch);
      }
    },
    [notify]
  );

  const deleteAnnouncement = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.filter((n) => n.id !== id),
      }));
      notify('info', 'اطلاعیه حذف شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.communications.deleteAnnouncement(id);
      }
    },
    [notify]
  );

  const updateManagedUser = useCallback(
    (userId: string, patch: Partial<ManagedUser>) => {
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
        user:
          prev.user && prev.user.id === userId && typeof patch.identityVerified === 'boolean'
            ? { ...prev.user, identityVerified: patch.identityVerified }
            : prev.user,
      }));
      notify('success', 'اطلاعات کاربر به‌روزرسانی شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.identity.updateUser(userId, {
          accessRole: patch.accessRole,
          identityVerified: patch.identityVerified,
        });
      }
    },
    [notify]
  );

  const addHubService = useCallback(
    (input: Omit<HubServiceItem, 'id'>) => {
      const id = `srv-${Date.now().toString(36)}`;
      setState((prev) => ({
        ...prev,
        hubServices: [{ id, ...input }, ...prev.hubServices],
      }));
      notify('success', 'خدمت جدید به اشراق هاب اضافه شد', input.title);
      if (getApiMode() === 'gateway') {
        void eshraghApi.hubServices.addService(input);
      }
    },
    [notify]
  );

  const deleteHubService = useCallback(
    (serviceId: string) => {
      setState((prev) => ({
        ...prev,
        hubServices: prev.hubServices.filter((s) => s.id !== serviceId),
      }));
      notify('info', 'خدمت از فهرست اشراق هاب حذف شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.hubServices.deleteService(serviceId);
      }
    },
    [notify]
  );

  const addCatalogSkill = useCallback(
    (entry: CatalogSkillEntry) => {
      setState((prev) => ({
        ...prev,
        catalog: [entry, ...prev.catalog],
      }));
      notify('success', 'مهارت جدید به کاتالوگ افزوده شد', entry.id);
      if (getApiMode() === 'gateway') {
        void eshraghApi.dossiers.addCatalogSkill(entry).then((res) => {
          if (!res.ok) notify('error', 'خطا در ثبت مهارت در درگاه', res.messageFa);
        });
      }
    },
    [notify]
  );

  const deleteCatalogSkill = useCallback(
    (skillId: string) => {
      setState((prev) => ({
        ...prev,
        catalog: prev.catalog.filter((c) => c.id !== skillId),
      }));
      notify('info', 'ردیف از کاتالوگ مهارت‌ها حذف شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.dossiers.deleteCatalogSkill(skillId);
      }
    },
    [notify]
  );

  const awardManualPoints = useCallback(
    (input: { title: string; amount: number; pointType: string }) => {
      const now = new Date().toISOString();
      const id = `led-m-${Date.now().toString(36)}`;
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
      if (getApiMode() === 'gateway' && state.user) {
        void eshraghApi.gamification.recordEvent({
          userId: state.user.id,
          eventType: 'ManualBonusAwarded',
          amount: input.amount,
          reason: input.title,
          idempotencyKey: `Manual::${id}`,
        });
      }
    },
    [notify, state.user]
  );

  const revokePointEntry = useCallback(
    (entryId: string) => {
      setState((prev) => ({
        ...prev,
        points: prev.points.map((p) =>
          p.id === entryId ? { ...p, status: 'revoked' as const } : p
        ),
      }));
      notify('info', 'رکورد امتیاز لغو شد');
      if (getApiMode() === 'gateway') {
        void eshraghApi.gamification.revokeEntry(entryId);
      }
    },
    [notify]
  );

  const closeFieldByUser = useCallback(
    (cardId: string, fieldKey: string, note?: string) => {
      const targetCard = state.cards.find((c) => c.id === cardId);
      const finalNote = note?.trim() || 'مختومه به درخواست کاربر';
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
      if (getApiMode() === 'gateway' && targetCard) {
        void eshraghApi.dossiers.closeFieldByUser(targetCard.dossierCaseId, fieldKey, finalNote);
      }
    },
    [notify, state.cards]
  );

  const resubmitFieldEvidence = useCallback(
    (cardId: string, fieldKey: string, note: string) => {
      const targetCard = state.cards.find((c) => c.id === cardId);
      const cleanNote = note.trim() || 'ارسال مجدد اطلاعات و مدرک توسط کاربر';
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
      if (getApiMode() === 'gateway' && targetCard) {
        void eshraghApi.dossiers.resubmitFieldEvidence(
          targetCard.dossierCaseId,
          fieldKey,
          cleanNote
        );
      }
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
