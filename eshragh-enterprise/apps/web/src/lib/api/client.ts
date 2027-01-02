import type {
  CatalogSkillEntry,
  FieldVerificationStatus,
  HubServiceItem,
  ManagedUser,
  PolicySettings,
  SupportTicket,
} from '../types';

export type ApiMode = 'mock' | 'gateway';

export function getApiMode(): ApiMode {
  const configured = (process.env.NEXT_PUBLIC_API_MODE || '').trim().toLowerCase();
  if (process.env.NODE_ENV === 'production') {
    if (configured === 'mock') {
      throw new Error(
        'حالت mock در محیط production مجاز نیست (NEXT_PUBLIC_API_MODE=mock).'
      );
    }
    return 'gateway';
  }
  return configured === 'gateway' ? 'gateway' : 'mock';
}

export function getGatewayUrl(): string {
  const raw = process.env.NEXT_PUBLIC_GATEWAY_URL;
  if (raw === undefined) {
    // Production defaults to same-origin `/api/v1/*`.
    return process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5000';
  }
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'same-origin') return '';
  return trimmed.replace(/\/+$/, '');
}

export type GatewayResult<T> =
  | { ok: true; data: T }
  | { ok: false; messageFa: string; status: number; code?: string };

/**
 * Dual-mode API client for Phase 1 (Zero-DB Frontend First) -> Phase 2 (.NET 9 YARP Gateway).
 * In mock mode, state mutations are handled in EshraghProvider (localStorage).
 * In gateway mode, calls route to /api/v1/* on Eshragh.ApiGateway with HttpOnly credentials.
 */
export async function gatewayFetch<T>(
  path: string,
  init?: RequestInit
): Promise<GatewayResult<T>> {
  if (getApiMode() === 'mock') {
    return {
      ok: false,
      messageFa: 'حالت فعلی برنامه mock (بدون دیتابیس) است.',
      status: 0,
    };
  }

  try {
    const correlationId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `req-${Date.now()}`;

    const res = await fetch(`${getGatewayUrl()}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-Id': correlationId,
        ...(init?.headers || {}),
      },
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      data?: T;
      code?: string;
      messageFa?: string;
    };
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        code: json.code,
        messageFa: json.messageFa || `خطا در ارتباط با درگاه (${res.status})`,
        status: res.status,
      };
    }
    return { ok: true, data: (json.data ?? json) as T };
  } catch {
    return {
      ok: false,
      messageFa: 'ارتباط با YARP API Gateway برقرار نشد.',
      status: 503,
    };
  }
}

export interface GatewayPolicyPayload {
  version: number;
  requireHumanFinalApproval: boolean;
  officialCatalogTarget: number;
  weights: { content: number; medium: number; quality: number; impact: number };
  otpLength: number;
  baleTwoStepEnabled: boolean;
  baleMagicLinkTtlSeconds: number;
  baleMagicLinkSingleUse: boolean;
  onboardingPoints?: {
    registrationPoints: number;
    profileCompletedPoints: number;
    firstActivityPoints: number;
  };
}

export interface GatewayActivityCardDto {
  id: string;
  ownerPhone: string;
  title: string;
  summary?: string | null;
  roleHint?: string | null;
  skills?: string[] | null;
  publishStatus?: string | null;
  archivedAt?: string | null;
  createdAt: string;
}

export interface GatewayPointLedgerDto {
  id: string;
  userId: string;
  eventType: string;
  amount: number;
  status: string;
  reason?: string | null;
  sourceId?: string | null;
  createdAt: string;
}

export type GatewaySupportTicketDto = Omit<SupportTicket, 'reporterName' | 'status'> & {
  reporterName?: string;
  status?: string;
};

export const API_ROUTES = {
  health: '/api/v1/admin/policy',
  identity: '/api/v1/identity',
  activities: '/api/v1/activities',
  dossiers: '/api/v1/dossiers',
  evaluations: '/api/v1/evaluations',
  gamification: '/api/v1/gamification',
  communications: '/api/v1/communications',
  hubServices: '/api/v1/hub-services',
  admin: '/api/v1/admin',
} as const;

export const eshraghApi = {
  health: {
    checkGateway: () => gatewayFetch<GatewayPolicyPayload>(API_ROUTES.health),
  },
  identity: {
    getSession: () =>
      gatewayFetch<{ authenticated: boolean; phone?: string; fullName?: string }>(
        `${API_ROUTES.identity}/session`
      ),
    getIntegrationsStatus: () =>
      gatewayFetch<{
        tsmsConfigured: boolean;
        smsOutboundEnabled: boolean;
        baleConfigured: boolean;
        baleOutboundEnabled: boolean;
        baleBotUsername: string;
      }>(`${API_ROUTES.identity}/integrations/status`),
    sendOtp: (phone: string, channel: 'sms' | 'bale' | 'both' = 'both') =>
      gatewayFetch<{ delivery: string; expiresInSeconds: number; otpLength: number }>(
        `${API_ROUTES.identity}/otp/send`,
        { method: 'POST', body: JSON.stringify({ phone, channel }) }
      ),
    verifyOtp: (phone: string, code: string) =>
      gatewayFetch<{ authenticated: boolean; phone: string; fullName: string }>(
        `${API_ROUTES.identity}/otp/verify`,
        { method: 'POST', body: JSON.stringify({ phone, code }) }
      ),
    logout: () =>
      gatewayFetch<{ loggedOut: boolean }>(`${API_ROUTES.identity}/logout`, { method: 'POST' }),
    listUsers: (q?: string, filter?: string) => {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (filter) qs.set('filter', filter);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return gatewayFetch<{ items: ManagedUser[] }>(`${API_ROUTES.identity}/users${suffix}`);
    },
    updateUser: (userId: string, patch: Partial<Pick<ManagedUser, 'accessRole' | 'identityVerified'>>) =>
      gatewayFetch<ManagedUser>(`${API_ROUTES.identity}/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
  },
  activities: {
    listCards: (ownerPhone?: string) =>
      gatewayFetch<{ items: GatewayActivityCardDto[] }>(
        `${API_ROUTES.activities}/cards${ownerPhone ? `?ownerPhone=${encodeURIComponent(ownerPhone)}` : ''}`
      ),
    createCard: (body: {
      ownerPhone: string;
      title: string;
      summary: string;
      roleHint: string;
      skills?: string[];
    }) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.activities}/cards`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    archiveCard: (id: string) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.activities}/cards/${encodeURIComponent(id)}/archive`, {
        method: 'POST',
      }),
    unarchiveCard: (id: string) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.activities}/cards/${encodeURIComponent(id)}/unarchive`, {
        method: 'POST',
      }),
    deleteCard: (id: string) =>
      gatewayFetch<{ deleted: boolean }>(`${API_ROUTES.activities}/cards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  },
  dossiers: {
    getAiStatus: () =>
      gatewayFetch<{
        aiConfigured: boolean;
        aiEnabled: boolean;
        model: string;
        piiMaskingEnabled: boolean;
        humanOnlyFinalApproval: boolean;
        maxUnverifiedConfidence: number;
      }>(`${API_ROUTES.dossiers}/ai/status`),
    listCatalog: (q?: string, role?: string) => {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (role) qs.set('role', role);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return gatewayFetch<{ entries: CatalogSkillEntry[]; officialCatalogTarget: number }>(
        `${API_ROUTES.dossiers}/catalog${suffix}`
      );
    },
    addCatalogSkill: (entry: CatalogSkillEntry) =>
      gatewayFetch<CatalogSkillEntry>(`${API_ROUTES.dossiers}/catalog`, {
        method: 'POST',
        body: JSON.stringify(entry),
      }),
    deleteCatalogSkill: (skillId: string) =>
      gatewayFetch<{ deleted: boolean }>(
        `${API_ROUTES.dossiers}/catalog/${encodeURIComponent(skillId)}`,
        { method: 'DELETE' }
      ),
    createCase: (body: { activityCardId: string; userPhone: string; activityTitle: string }) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.dossiers}/cases`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    reviewQueueField: (
      fieldItemId: string,
      body: { decision: FieldVerificationStatus; reviewerNote: string }
    ) =>
      gatewayFetch<{ fieldItemId: string; status: string }>(
        `${API_ROUTES.dossiers}/queue/${encodeURIComponent(fieldItemId)}/review`,
        { method: 'PATCH', body: JSON.stringify(body) }
      ),
    closeFieldByUser: (caseId: string, fieldKey: string, note?: string) =>
      gatewayFetch<{ fieldItemId: string; status: string }>(
        `${API_ROUTES.dossiers}/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/close-by-user`,
        { method: 'POST', body: JSON.stringify({ note }) }
      ),
    resubmitFieldEvidence: (caseId: string, fieldKey: string, note: string) =>
      gatewayFetch<{ fieldItemId: string; status: string }>(
        `${API_ROUTES.dossiers}/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/resubmit`,
        { method: 'POST', body: JSON.stringify({ note }) }
      ),
    deleteCardArtifacts: (cardId: string) =>
      gatewayFetch<{ deletedCasesCount: number; deletedQueueItemsCount: number }>(
        `${API_ROUTES.dossiers}/cards/${encodeURIComponent(cardId)}`,
        { method: 'DELETE' }
      ),
  },
  evaluations: {
    calculateScore: (body: {
      contentScore: number;
      mediumScore: number;
      qualityScore: number;
      impactScore: number;
      contentWeight?: number;
      mediumWeight?: number;
      qualityWeight?: number;
      impactWeight?: number;
    }) =>
      gatewayFetch<{ finalScore: number; grade: 'A' | 'B' | 'C' | 'D' }>(
        `${API_ROUTES.evaluations}/score`,
        { method: 'POST', body: JSON.stringify(body) }
      ),
    calculateAminHistory: (body: {
      startDateVerifiedByHuman: boolean;
      declaredMonths: number;
      verifiedMonths: number;
      policyVersion?: number;
    }) =>
      gatewayFetch<{
        verifiedMonths: number;
        calculatedFromVerifiedOnly: boolean;
        policyVersion: number;
        summaryFa: string;
      }>(`${API_ROUTES.evaluations}/amin-history`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  },
  gamification: {
    listLedger: (status?: string) =>
      gatewayFetch<{ entries: GatewayPointLedgerDto[] }>(
        `${API_ROUTES.gamification}/ledger${status ? `?status=${encodeURIComponent(status)}` : ''}`
      ),
    recordEvent: (body: {
      userId: string;
      eventType: string;
      amount: number;
      reason: string;
      sourceId?: string;
      idempotencyKey: string;
    }) =>
      gatewayFetch<{ awarded: boolean }>(`${API_ROUTES.gamification}/events`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    revokeEntry: (entryId: string) =>
      gatewayFetch<{ id: string; status: string }>(
        `${API_ROUTES.gamification}/ledger/${encodeURIComponent(entryId)}/revoke`,
        { method: 'POST' }
      ),
    revokeForDeletedCard: (body: {
      userId: string;
      cardId: string;
      remainingActiveCardsCount: number;
    }) =>
      gatewayFetch<{ reversedCount: number; reversedPointsTotal: number }>(
        `${API_ROUTES.gamification}/activity-card-deleted`,
        { method: 'POST', body: JSON.stringify(body) }
      ),
  },
  communications: {
    listAnnouncements: () =>
      gatewayFetch<{ items: Array<{ id: string; title: string; body: string; sendViaBale: boolean; createdAt: string }> }>(
        `${API_ROUTES.communications}/announcements`
      ),
    publishAnnouncement: (body: { title: string; body: string; sendViaBale: boolean }) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.communications}/announcements`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    updateAnnouncement: (id: string, body: { title: string; body: string }) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.communications}/announcements/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    deleteAnnouncement: (id: string) =>
      gatewayFetch<{ deleted: boolean }>(
        `${API_ROUTES.communications}/announcements/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      ),
    listTickets: (status?: string) =>
      gatewayFetch<{ items: GatewaySupportTicketDto[] }>(
        `${API_ROUTES.communications}/support${status ? `?status=${encodeURIComponent(status)}` : ''}`
      ),
    createTicket: (body: { reporterPhone: string; subject: string; description: string }) =>
      gatewayFetch<SupportTicket>(`${API_ROUTES.communications}/support`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    replyTicket: (id: string, body: { adminNote: string; status: SupportTicket['status'] }) =>
      gatewayFetch<SupportTicket>(`${API_ROUTES.communications}/support/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
  },
  hubServices: {
    listServices: (category?: string) =>
      gatewayFetch<{ items: Array<Omit<HubServiceItem, 'category'> & { category: string }> }>(
        `${API_ROUTES.hubServices}/services${category ? `?category=${encodeURIComponent(category)}` : ''}`
      ),
    addService: (body: Omit<HubServiceItem, 'id'>) =>
      gatewayFetch<HubServiceItem>(`${API_ROUTES.hubServices}/services`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    deleteService: (id: string) =>
      gatewayFetch<{ deleted: boolean }>(
        `${API_ROUTES.hubServices}/services/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      ),
    requestService: (id: string, body: { userPhone: string; note?: string }) =>
      gatewayFetch<{ id: string }>(
        `${API_ROUTES.hubServices}/services/${encodeURIComponent(id)}/requests`,
        { method: 'POST', body: JSON.stringify(body) }
      ),
  },
  admin: {
    getPolicy: () => gatewayFetch<GatewayPolicyPayload>(`${API_ROUTES.admin}/policy`),
    updatePolicy: (policy: PolicySettings, reason?: string) =>
      gatewayFetch<GatewayPolicyPayload>(`${API_ROUTES.admin}/policy`, {
        method: 'PUT',
        body: JSON.stringify({
          contentWeight: policy.contentWeight,
          mediumWeight: policy.mediumWeight,
          qualityWeight: policy.qualityWeight,
          impactWeight: policy.impactWeight,
          otpLength: policy.otpDigits,
          baleTwoStepEnabled: policy.baleTwoStepEnabled,
          baleMagicLinkTtlSeconds: policy.baleMagicLinkTtlSeconds,
          registrationPoints: policy.registrationPoints,
          profileCompletedPoints: policy.profileCompletedPoints,
          firstActivityPoints: policy.firstActivityPoints,
          reason,
        }),
      }),
    getAuditLogs: () =>
      gatewayFetch<{ items: Array<{ id: string; eventType: string; actor: string; summary: string; createdAt: string }> }>(
        `${API_ROUTES.admin}/audit-logs`
      ),
  },
};
