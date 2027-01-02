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

    const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
    const res = await fetch(`${getGatewayUrl()}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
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
  catalog: '/api/v1/catalog',
  roleDocuments: '/api/v1/role-documents',
  roleQa: '/api/v1/role-qa',
  evaluations: '/api/v1/evaluations',
  gamification: '/api/v1/gamification',
  communications: '/api/v1/communications',
  direct: '/api/v1/direct',
  notifications: '/api/v1/notifications',
  groups: '/api/v1/groups',
  hubServices: '/api/v1/hub-services',
  admin: '/api/v1/admin',
  aiModels: '/api/v1/ai-models',
  integrations: '/api/v1/integrations',
} as const;

export const eshraghApi = {
  health: {
    checkGateway: () => gatewayFetch<GatewayPolicyPayload>(API_ROUTES.health),
  },
  identity: {
    getSession: () =>
      gatewayFetch<{
        authenticated: boolean;
        userId?: string;
        phone?: string;
        fullName?: string;
        accessRole?: string;
        profileCompleted?: boolean;
        hasPassword?: boolean;
        needsSecuritySetup?: boolean;
        shahkarVerified?: boolean;
        baleLinked?: boolean;
        expiresAtUtc?: string;
      }>(`${API_ROUTES.identity}/session`),
    refreshSession: () =>
      gatewayFetch<{ refreshed: boolean; expiresAtUtc: string }>(
        `${API_ROUTES.identity}/session/refresh`,
        { method: 'POST' }
      ),
    getIntegrationsStatus: () =>
      gatewayFetch<{
        tsmsConfigured: boolean;
        smsOutboundEnabled: boolean;
        baleConfigured: boolean;
        baleOutboundEnabled: boolean;
        baleBotUsername: string;
        baleBotUrl?: string | null;
      }>(`${API_ROUTES.identity}/integrations/status`),
    sendOtp: (phone: string, channel: 'sms' | 'bale' | 'both' = 'both') =>
      gatewayFetch<{
        delivery: string;
        channel?: string;
        channels?: { sms: string; bale: string };
        expiresInSeconds: number;
        otpLength: number;
        retryAfterSeconds?: number;
        botUrl?: string | null;
        baleApprovalToken?: string | null;
      }>(`${API_ROUTES.identity}/otp/send`, {
        method: 'POST',
        body: JSON.stringify({ phone, channel }),
      }),
    verifyOtp: (phone: string, code: string, returnTo?: string) =>
      gatewayFetch<{
        authenticated: boolean;
        isNewUser?: boolean;
        userId?: string;
        phone: string;
        fullName: string;
        accessRole?: string;
        profileCompleted?: boolean;
        hasPassword?: boolean;
        needsSecuritySetup?: boolean;
        firstActivityEligible?: boolean;
        nextPath?: string;
      }>(`${API_ROUTES.identity}/otp/verify`, {
        method: 'POST',
        body: JSON.stringify({ phone, code, returnTo }),
      }),
    pollBaleApproval: (token: string) =>
      gatewayFetch<{
        status: 'pending' | 'approved' | 'expired';
        authenticated?: boolean;
        isNewUser?: boolean;
        phone?: string;
        fullName?: string;
        profileCompleted?: boolean;
        needsSecuritySetup?: boolean;
        nextPath?: string;
      }>(`${API_ROUTES.identity}/bale/approval-status`, {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    passwordSetup: (password: string, currentPassword?: string) =>
      gatewayFetch<{ configured: boolean }>(`${API_ROUTES.identity}/password/setup`, {
        method: 'POST',
        body: JSON.stringify({ password, currentPassword }),
      }),
    passwordChange: (currentPassword: string, newPassword: string, revokeOtherSessions = false) =>
      gatewayFetch<{ changed: boolean }>(`${API_ROUTES.identity}/password/change`, {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, revokeOtherSessions }),
      }),
    passwordReset: (phone: string, code: string, newPassword: string) =>
      gatewayFetch<{ reset: boolean }>(`${API_ROUTES.identity}/password/reset`, {
        method: 'POST',
        body: JSON.stringify({ phone, code, newPassword }),
      }),
    passwordLogin: (phone: string, password: string) =>
      gatewayFetch<{
        authenticated: boolean;
        userId: string;
        phone: string;
        fullName: string;
        accessRole: string;
        profileCompleted: boolean;
      }>(`${API_ROUTES.identity}/password/login`, {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      }),
    passwordLogout: () =>
      gatewayFetch<{ loggedOut: boolean }>(`${API_ROUTES.identity}/password/logout`, {
        method: 'POST',
      }),
    verifyShahkar: (nationalId: string, nationality: 'iranian' | 'foreign' = 'iranian') =>
      gatewayFetch<{
        status: string;
        nationality?: string;
        shahkarVerified: boolean;
        externalProviderConfigured: boolean;
        messageFa: string;
      }>(`${API_ROUTES.identity}/shahkar/verify`, {
        method: 'POST',
        body: JSON.stringify({ nationalId, nationality }),
      }),
    getProfile: () =>
      gatewayFetch<{
        userId: string;
        phone: string;
        fullName: string;
        username: string;
        province: string;
        roleLabel: string;
        bio: string;
        coverPreset: string;
        avatarUrl: string;
        accessRole: string;
        profileCompleted: boolean;
        shahkarVerified: boolean;
        baleLinked: boolean;
      }>(`${API_ROUTES.identity}/profile`),
    updateProfile: (patch: {
      fullName?: string;
      username?: string;
      province?: string;
      roleLabel?: string;
      bio?: string;
      coverPreset?: string;
      avatarUrl?: string;
    }) =>
      gatewayFetch<{ userId: string; fullName: string; province: string; roleLabel: string; bio: string; coverPreset: string }>(
        `${API_ROUTES.identity}/profile`,
        { method: 'PUT', body: JSON.stringify(patch) }
      ),
    completeProfile: (body: { fullName: string; province: string; roleLabel: string; bio?: string; username?: string }) =>
      gatewayFetch<{ profile: Record<string, unknown>; milestoneAwarded: boolean; pointsReward: number }>(
        `${API_ROUTES.identity}/profile/complete`,
        { method: 'POST', body: JSON.stringify(body) }
      ),
    getSecurityStatus: () =>
      gatewayFetch<{
        hasPassword: boolean;
        shahkarVerified: boolean;
        shahkarVerifiedAt?: string;
        baleLinked: boolean;
        passkeys: Array<{ credentialId: string; label: string; createdAtUtc: string }>;
        activeSessions: Array<{
          sessionId: string;
          userAgent: string;
          ipAddress: string;
          createdAt: string;
          expiresAt: string;
          isCurrent: boolean;
        }>;
      }>(`${API_ROUTES.identity}/security/status`),
    revokeAllSessions: (keepCurrent = true) =>
      gatewayFetch<{ revokedCount: number; keptCurrent: boolean }>(
        `${API_ROUTES.identity}/sessions/revoke-all`,
        { method: 'POST', body: JSON.stringify({ keepCurrent }) }
      ),
    registerPasskey: (credentialId: string, label?: string) =>
      gatewayFetch<{ passkeys: Array<{ credentialId: string; label: string; createdAtUtc: string }> }>(
        `${API_ROUTES.identity}/passkeys`,
        { method: 'POST', body: JSON.stringify({ credentialId, label }) }
      ),
    deletePasskey: (credentialId: string) =>
      gatewayFetch<{ passkeys: Array<{ credentialId: string; label: string; createdAtUtc: string }> }>(
        `${API_ROUTES.identity}/passkeys/${encodeURIComponent(credentialId)}`,
        { method: 'DELETE' }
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
  catalog: {
    list: (q?: string, role?: string) => {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (role) qs.set('role', role);
      const s = qs.toString() ? `?${qs.toString()}` : '';
      return gatewayFetch<{ items: Array<CatalogSkillEntry & { tendency?: string; description?: string; active?: boolean; sortOrder?: number; version?: number }>; totalCount: number; officialCatalogTarget: number }>(
        `${API_ROUTES.catalog}${s}`
      );
    },
    tree: () => gatewayFetch<{ roles: Array<{ role: string; count: number; domains: unknown[] }>; totalCount: number }>(`${API_ROUTES.catalog}/tree`),
    roles: () => gatewayFetch<{ items: Array<{ id: string; code: string; title: string; skillCount: number; domains: string[] }>; totalRoles: number }>(`${API_ROUTES.catalog}/roles`),
    create: (entry: CatalogSkillEntry & { tendency?: string; description?: string; active?: boolean }) =>
      gatewayFetch<CatalogSkillEntry>(`${API_ROUTES.catalog}`, { method: 'POST', body: JSON.stringify(entry) }),
    update: (id: string, patch: Partial<CatalogSkillEntry & { tendency?: string; description?: string; active?: boolean }>) =>
      gatewayFetch<CatalogSkillEntry>(`${API_ROUTES.catalog}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),
    remove: (id: string) =>
      gatewayFetch<{ deleted: boolean }>(`${API_ROUTES.catalog}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    importBatch: (items: Array<Partial<CatalogSkillEntry> & { id: string }>) =>
      gatewayFetch<{ inserted: number; updated: number; total: number }>(`${API_ROUTES.catalog}/import`, { method: 'POST', body: JSON.stringify({ items }) }),
    reset: () =>
      gatewayFetch<{ restored: number; totalCount: number }>(`${API_ROUTES.catalog}/reset`, { method: 'POST' }),
    exportAll: () =>
      gatewayFetch<{ exportedAtUtc: string; totalCount: number; items: CatalogSkillEntry[] }>(`${API_ROUTES.catalog}/export`),
  },
  roleDocuments: {
    upload: (formData: FormData) =>
      gatewayFetch<{ id: string; fileName: string; mimeType: string; byteSize: number; downloadUrl: string }>(
        `${API_ROUTES.roleDocuments}`,
        { method: 'POST', body: formData }
      ),
    list: (cardId?: string) =>
      gatewayFetch<{ items: Array<{ id: string; cardId: string; caseId: string; fieldKey: string; fileName: string; mimeType: string; byteSize: number; downloadUrl: string; createdAtUtc: string }> }>(
        `${API_ROUTES.roleDocuments}${cardId ? `?cardId=${encodeURIComponent(cardId)}` : ''}`
      ),
    remove: (id: string) =>
      gatewayFetch<{ deleted: boolean }>(`${API_ROUTES.roleDocuments}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },
  roleQa: {
    listSessions: () => gatewayFetch<{ items: Array<Record<string, unknown>> }>(`${API_ROUTES.roleQa}/sessions`),
    start: (description: string, activityCardId?: string) =>
      gatewayFetch<Record<string, unknown>>(`${API_ROUTES.roleQa}/sessions`, { method: 'POST', body: JSON.stringify({ description, activityCardId }) }),
    answer: (sessionId: string, questionId: string, optionId: string) =>
      gatewayFetch<Record<string, unknown>>(`${API_ROUTES.roleQa}/sessions/${encodeURIComponent(sessionId)}/answer`, { method: 'POST', body: JSON.stringify({ questionId, optionId }) }),
    save: (sessionId: string, skillId: string, activityCardId?: string) =>
      gatewayFetch<Record<string, unknown>>(`${API_ROUTES.roleQa}/sessions/${encodeURIComponent(sessionId)}/save`, { method: 'POST', body: JSON.stringify({ skillId, activityCardId }) }),
    restart: (sessionId: string) =>
      gatewayFetch<Record<string, unknown>>(`${API_ROUTES.roleQa}/sessions/${encodeURIComponent(sessionId)}/restart`, { method: 'POST' }),
  },
  direct: {
    listThreads: () =>
      gatewayFetch<{ items: Array<{ id: string; subject: string; participantPhone: string; unreadCount: number; archived: boolean; lastMessage: string; lastMessageAtUtc: string }> }>(`${API_ROUTES.direct}/threads`),
    createThread: (recipientPhone: string, subject?: string, initialMessage?: string) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.direct}/threads`, { method: 'POST', body: JSON.stringify({ recipientPhone, subject, initialMessage }) }),
    listMessages: (threadId: string) =>
      gatewayFetch<{ items: Array<{ id: string; threadId: string; senderPhone: string; recipientPhone: string; bodyText: string; sentAtUtc: string; readAtUtc?: string }> }>(`${API_ROUTES.direct}/threads/${encodeURIComponent(threadId)}/messages`),
    sendMessage: (threadId: string, text: string) =>
      gatewayFetch<{ id: string; bodyText: string; sentAtUtc: string }>(`${API_ROUTES.direct}/threads/${encodeURIComponent(threadId)}/messages`, { method: 'POST', body: JSON.stringify({ text }) }),
    markRead: (threadId: string) =>
      gatewayFetch<{ markedRead: number }>(`${API_ROUTES.direct}/threads/${encodeURIComponent(threadId)}/read`, { method: 'POST' }),
    archive: (threadId: string) =>
      gatewayFetch<{ archived: boolean }>(`${API_ROUTES.direct}/threads/${encodeURIComponent(threadId)}/archive`, { method: 'POST' }),
  },
  notifications: {
    list: (params?: { category?: string; priority?: string; unreadOnly?: boolean; page?: number; pageSize?: number }) => {
      const qs = new URLSearchParams();
      if (params?.category) qs.set('category', params.category);
      if (params?.priority) qs.set('priority', params.priority);
      if (params?.unreadOnly) qs.set('unreadOnly', 'true');
      if (params?.page) qs.set('page', String(params.page));
      if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return gatewayFetch<{
        items: Array<{
          id: string;
          category: string;
          priority?: string;
          source?: string;
          title: string;
          body: string;
          severity: string;
          actionUrl?: string;
          expiresAtUtc?: string;
          readAtUtc?: string;
          createdAtUtc: string;
        }>;
        unreadCount: number;
        total?: number;
        page?: number;
        pageSize?: number;
        hasMore?: boolean;
      }>(`${API_ROUTES.notifications}${suffix}`);
    },
    getUnreadCount: () =>
      gatewayFetch<{ unreadCount: number; byCategory: Record<string, number> }>(
        `${API_ROUTES.communications}/notifications/unread-count`
      ),
    markRead: (id: string) =>
      gatewayFetch<unknown>(`${API_ROUTES.notifications}/${encodeURIComponent(id)}/read`, { method: 'POST' }),
    readAll: () =>
      gatewayFetch<{ updated: number }>(`${API_ROUTES.notifications}/read-all`, { method: 'POST' }),
    dismiss: (id: string) =>
      gatewayFetch<{ dismissed: boolean }>(`${API_ROUTES.notifications}/${encodeURIComponent(id)}/dismiss`, { method: 'POST' }),
  },
  communicationsAdmin: {
    listTemplates: () =>
      gatewayFetch<{ items: Array<{ code: string; channel: string; title: string; body: string; variables: string[]; version: number; enabled: boolean }> }>(
        `${API_ROUTES.communications}/templates`
      ),
    listOutbox: (status?: string) =>
      gatewayFetch<{ items: Array<Record<string, unknown>>; counts: unknown }>(
        `${API_ROUTES.communications}/outbox${status ? `?status=${encodeURIComponent(status)}` : ''}`
      ),
    retryOutboxItem: (id: string) =>
      gatewayFetch<{ retried: boolean }>(`${API_ROUTES.communications}/outbox/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
  },
  groups: {
    list: (q?: string) =>
      gatewayFetch<{ items: Array<{ id: string; slug: string; name: string; description: string; category: string; province: string; membersCount: number }> }>(`${API_ROUTES.groups}${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    get: (idOrName: string) =>
      gatewayFetch<{
        group: { id: string; slug: string; name: string; description: string; category: string; province: string; coverPreset: string; ownerUserId: string; ownerPhone: string };
        members: Array<{ id: string; userId: string; userPhone: string; fullName: string; memberRole: string; joinedAtUtc: string }>;
        media: Array<{ id: string; title: string; mediaType: string; url: string; uploadedBy: string; createdAtUtc: string }>;
        activities: Array<{ id: string; title: string; summary: string; primaryRole: string; ownerPhone: string; createdAtUtc: string }>;
      }>(`${API_ROUTES.groups}/${encodeURIComponent(idOrName)}`),
    create: (body: { name: string; description?: string; category?: string; province?: string }) =>
      gatewayFetch<{ id: string; slug: string; name: string }>(`${API_ROUTES.groups}`, { method: 'POST', body: JSON.stringify(body) }),
    update: (id: string, body: { name?: string; description?: string; category?: string; province?: string }) =>
      gatewayFetch<unknown>(`${API_ROUTES.groups}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }),
    addMember: (id: string, body: { userId: string; userPhone?: string; fullName?: string; memberRole?: string }) =>
      gatewayFetch<unknown>(`${API_ROUTES.groups}/${encodeURIComponent(id)}/members`, { method: 'POST', body: JSON.stringify(body) }),
    removeMember: (id: string, userId: string) =>
      gatewayFetch<{ deleted: boolean }>(`${API_ROUTES.groups}/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
    addMedia: (id: string, body: { title: string; mediaType?: string; url: string }) =>
      gatewayFetch<unknown>(`${API_ROUTES.groups}/${encodeURIComponent(id)}/media`, { method: 'POST', body: JSON.stringify(body) }),
    removeMedia: (id: string, mediaId: string) =>
      gatewayFetch<{ deleted: boolean }>(`${API_ROUTES.groups}/${encodeURIComponent(id)}/media/${encodeURIComponent(mediaId)}`, { method: 'DELETE' }),
  },
  collaboration: {
    create: (body: { targetUserId?: string; targetPhone?: string; targetCardId?: string; message: string }) =>
      gatewayFetch<{ id: string }>(`${API_ROUTES.activities}/collaboration-requests`, { method: 'POST', body: JSON.stringify(body) }),
    list: () => gatewayFetch<{ items: Array<Record<string, unknown>> }>(`${API_ROUTES.activities}/collaboration-requests`),
  },
  aiModels: {
    list: () => gatewayFetch<{ items: Array<{ id: string; provider: string; modelName: string; displayName: string; endpointUrl: string; enabled: boolean; isDefault: boolean; apiKeyEnvName: string; secretConfigured: boolean }> }>(`${API_ROUTES.aiModels}`),
    create: (body: { provider: string; modelName: string; displayName?: string; endpointUrl?: string; apiKeyEnvName?: string; enabled?: boolean }) =>
      gatewayFetch<unknown>(`${API_ROUTES.aiModels}`, { method: 'POST', body: JSON.stringify(body) }),
    toggle: (id: string) => gatewayFetch<unknown>(`${API_ROUTES.aiModels}/${encodeURIComponent(id)}/toggle`, { method: 'PATCH' }),
    setDefault: (id: string) => gatewayFetch<unknown>(`${API_ROUTES.aiModels}/${encodeURIComponent(id)}/default`, { method: 'POST' }),
    test: (id: string) => gatewayFetch<{ ok: boolean; secretConfigured: boolean; summary: string }>(`${API_ROUTES.aiModels}/${encodeURIComponent(id)}/test`, { method: 'POST' }),
    remove: (id: string) => gatewayFetch<{ deleted: boolean }>(`${API_ROUTES.aiModels}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },
  integrations: {
    getTsms: () => gatewayFetch<{ provider: string; enabled: boolean; settings: Record<string, unknown>; secretConfigured: boolean }>(`${API_ROUTES.integrations}/tsms`),
    putTsms: (body: Record<string, unknown>) => gatewayFetch<unknown>(`${API_ROUTES.integrations}/tsms`, { method: 'PUT', body: JSON.stringify(body) }),
    testTsms: () => gatewayFetch<{ ok: boolean; secretConfigured: boolean }>(`${API_ROUTES.integrations}/tsms/test`, { method: 'POST' }),
    getBale: () => gatewayFetch<{ provider: string; enabled: boolean; settings: Record<string, unknown>; secretConfigured: boolean }>(`${API_ROUTES.integrations}/bale`),
    putBale: (body: Record<string, unknown>) => gatewayFetch<unknown>(`${API_ROUTES.integrations}/bale`, { method: 'PUT', body: JSON.stringify(body) }),
    testBale: () => gatewayFetch<{ ok: boolean; secretConfigured: boolean }>(`${API_ROUTES.integrations}/bale/test`, { method: 'POST' }),
    status: () => gatewayFetch<Record<string, unknown>>(`${API_ROUTES.integrations}/status`),
    deliveryLogs: () => gatewayFetch<{ items: Array<{ id: string; provider: string; operation: string; targetMasked: string; success: boolean; summary: string; createdAtUtc: string }> }>(`${API_ROUTES.integrations}/delivery-logs`),
  },
  dossierAdmin: {
    getPolicyVersions: () => gatewayFetch<{ items: Array<{ version: number; changedBy: string; reason: string; isActive: boolean; createdAtUtc: string }> }>(`${API_ROUTES.dossiers}/policy/versions`),
    rollbackPolicy: (version: number) => gatewayFetch<unknown>(`${API_ROUTES.dossiers}/policy/rollback`, { method: 'POST', body: JSON.stringify({ version }) }),
    reopenField: (caseId: string, fieldKey: string) => gatewayFetch<unknown>(`${API_ROUTES.dossiers}/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/reopen`, { method: 'POST' }),
    attachDocument: (caseId: string, fieldKey: string, body: { documentId?: string; note?: string }) =>
      gatewayFetch<unknown>(`${API_ROUTES.dossiers}/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/document`, { method: 'POST', body: JSON.stringify(body) }),
  },
  evaluationAdmin: {
    getPolicy: () => gatewayFetch<{ policyKey: string; version: number; payload: Record<string, unknown> }>(`${API_ROUTES.evaluations}/policy`),
    putPolicy: (payload: Record<string, unknown>) => gatewayFetch<unknown>(`${API_ROUTES.evaluations}/policy`, { method: 'PUT', body: JSON.stringify(payload) }),
    resetPolicy: () => gatewayFetch<unknown>(`${API_ROUTES.evaluations}/policy/reset`, { method: 'POST' }),
    listRenewals: () => gatewayFetch<{ items: Array<{ id: string; activityCardId: string; userId: string; evidenceNote: string; status: string; createdAtUtc: string }> }>(`${API_ROUTES.evaluations}/renewals`),
    reviewRenewal: (id: string, decision: string, note?: string) => gatewayFetch<unknown>(`${API_ROUTES.evaluations}/renewals/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify({ decision, note }) }),
    runExpiryReminders: () => gatewayFetch<{ scannedCount: number; remindersSent: number }>(`${API_ROUTES.evaluations}/expiry-reminders/run`, { method: 'POST' }),
    getAminSummary: (userId?: string) => gatewayFetch<{ humanVerifiedOnly: boolean; totalVerifiedMonths: number; verifiedRecords: Array<Record<string, unknown>>; payments: Array<Record<string, unknown>> }>(`${API_ROUTES.evaluations}/amin-summary${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`),
    getQueueStatus: () => gatewayFetch<{ evaluationsCount: number; pendingRenewals: number; verifiedAminCount: number; distributorCount: number }>(`${API_ROUTES.evaluations}/queue-status`),
  },
  gamificationAdmin: {
    getState: () => gatewayFetch<{ collections: Record<string, Array<{ id: string; active: boolean; payload: Record<string, unknown> }>>; userBadges: Array<Record<string, unknown>>; activePointsTotal: number }>(`${API_ROUTES.gamification}/state`),
    simulateRule: (eventType: string) => gatewayFetch<{ dryRun: boolean; persisted: boolean; matchedRules: Array<{ ruleId: string; title: string; amount: number }>; projectedPoints: number }>(`${API_ROUTES.gamification}/rules/simulate`, { method: 'POST', body: JSON.stringify({ eventType }) }),
    explainBadge: (userId: string, badgeId: string) => gatewayFetch<{ title: string; criteriaEventType: string; requiredCount: number; matchedCount: number; missingCount: number; earned: boolean }>(`${API_ROUTES.gamification}/explain/badge/${encodeURIComponent(userId)}/${encodeURIComponent(badgeId)}`),
    listFraudAlerts: () => gatewayFetch<{ items: Array<{ id: string; userId: string; severity: string; reason: string; status: string }> }>(`${API_ROUTES.gamification}/fraud-alerts`),
    resolveFraudAlert: (id: string, note?: string) => gatewayFetch<unknown>(`${API_ROUTES.gamification}/fraud-alerts/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: JSON.stringify({ note }) }),
    listApprovals: () => gatewayFetch<{ items: Array<{ id: string; approvalType: string; userId: string; targetId: string; pointsReward: number; status: string }> }>(`${API_ROUTES.gamification}/approvals`),
    decideApproval: (id: string, decision: 'approved' | 'rejected', note?: string) => gatewayFetch<unknown>(`${API_ROUTES.gamification}/approvals/${encodeURIComponent(id)}/decide`, { method: 'POST', body: JSON.stringify({ decision, note }) }),
  },
};
