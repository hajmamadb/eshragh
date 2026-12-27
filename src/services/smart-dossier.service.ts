import type {
  ActivityCardFieldKey,
  AiClassificationFeedbackRecord,
  AiSmartSkillOutput,
  DossierNotificationRecord,
  GeneralEvidenceRule,
  HumanReviewDecisionRecord,
  HumanReviewFieldDecision,
  InitialVerificationStatus,
  RoleReportTemplate,
  SmartDossierAuditLogEntry,
  SmartDossierPolicyConfig,
  SmartDossierPolicyVersionSnapshot,
  SmartSkillCatalogEntry,
  SmartSkillDossierCase,
  SmartWeightedIndicatorScores,
  VerificationFieldDecision,
  VerificationQueueItem,
} from '../types/smart-dossier';
import type { ProfileActivityCard } from '../types/activity';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `خطا در ارتباط با سرور (${res.status})`);
  }
  return data;
}

export const smartDossierService = {
  async getPolicy(): Promise<SmartDossierPolicyConfig> {
    const res = await apiJson<{ ok: boolean; policy: SmartDossierPolicyConfig }>(
      '/api/smart-dossier/policy'
    );
    return res.policy;
  },

  async getAdminPolicy(): Promise<{
    policy: SmartDossierPolicyConfig;
    versions: SmartDossierPolicyVersionSnapshot[];
  }> {
    const res = await apiJson<{
      ok: boolean;
      policy: SmartDossierPolicyConfig;
      versions: SmartDossierPolicyVersionSnapshot[];
    }>('/api/smart-dossier/policy/admin');
    return { policy: res.policy, versions: res.versions || [] };
  },

  async listPolicyVersions(): Promise<SmartDossierPolicyVersionSnapshot[]> {
    const res = await apiJson<{ ok: boolean; versions: SmartDossierPolicyVersionSnapshot[] }>(
      '/api/smart-dossier/policy/versions'
    );
    return res.versions || [];
  },

  async rollbackPolicy(
    targetVersion: number,
    updatedBy: string,
    reason?: string
  ): Promise<{
    policy: SmartDossierPolicyConfig;
    versions: SmartDossierPolicyVersionSnapshot[];
  }> {
    const res = await apiJson<{
      ok: boolean;
      policy: SmartDossierPolicyConfig;
      versions: SmartDossierPolicyVersionSnapshot[];
    }>('/api/smart-dossier/policy/rollback', {
      method: 'POST',
      body: JSON.stringify({ targetVersion, updatedBy, reason }),
    });
    return { policy: res.policy, versions: res.versions || [] };
  },

  async listAuditLogs(caseId?: string): Promise<SmartDossierAuditLogEntry[]> {
    const qs = caseId ? `?caseId=${encodeURIComponent(caseId)}` : '';
    const res = await apiJson<{ ok: boolean; items: SmartDossierAuditLogEntry[] }>(
      `/api/smart-dossier/audit-log${qs}`
    );
    return res.items || [];
  },

  async submitHumanReview(
    caseId: string,
    input: {
      reviewerId?: string;
      reviewerName: string;
      decision: HumanReviewDecisionRecord['decision'];
      reviewedFields?: HumanReviewFieldDecision[];
      reviewerNote: string;
      scores?: SmartWeightedIndicatorScores;
    }
  ): Promise<SmartSkillDossierCase> {
    const res = await apiJson<{ ok: boolean; item: SmartSkillDossierCase }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/human-review`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return res.item;
  },

  async savePolicy(
    policy: Partial<SmartDossierPolicyConfig>,
    updatedBy: string,
    changeReason?: string
  ): Promise<SmartDossierPolicyConfig> {
    const res = await apiJson<{ ok: boolean; policy: SmartDossierPolicyConfig }>(
      '/api/smart-dossier/policy',
      {
        method: 'PUT',
        body: JSON.stringify({ policy, updatedBy, changeReason }),
      }
    );
    return res.policy;
  },

  async resetPolicy(updatedBy: string): Promise<SmartDossierPolicyConfig> {
    const res = await apiJson<{ ok: boolean; policy: SmartDossierPolicyConfig }>(
      '/api/smart-dossier/policy/reset',
      {
        method: 'POST',
        body: JSON.stringify({ updatedBy }),
      }
    );
    return res.policy;
  },

  async listCatalog(params?: { role?: string; q?: string }): Promise<SmartSkillCatalogEntry[]> {
    const qs = new URLSearchParams();
    if (params?.role) qs.set('role', params.role);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiJson<{ ok: boolean; entries: SmartSkillCatalogEntry[] }>(
      `/api/smart-dossier/catalog${suffix}`
    );
    return res.entries;
  },

  async createCatalogEntry(
    input: Partial<SmartSkillCatalogEntry>
  ): Promise<SmartSkillCatalogEntry> {
    const res = await apiJson<{ ok: boolean; entry: SmartSkillCatalogEntry }>(
      '/api/smart-dossier/catalog',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.entry;
  },

  async updateCatalogEntry(
    id: string,
    patch: Partial<SmartSkillCatalogEntry>
  ): Promise<SmartSkillCatalogEntry> {
    const res = await apiJson<{ ok: boolean; entry: SmartSkillCatalogEntry }>(
      `/api/smart-dossier/catalog/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    return res.entry;
  },

  async deleteCatalogEntry(id: string): Promise<boolean> {
    const res = await apiJson<{ ok: boolean; deleted: boolean }>(
      `/api/smart-dossier/catalog/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    return res.deleted;
  },

  async resetCatalog(): Promise<SmartSkillCatalogEntry[]> {
    const res = await apiJson<{ ok: boolean; entries: SmartSkillCatalogEntry[] }>(
      '/api/smart-dossier/catalog/reset',
      { method: 'POST' }
    );
    return res.entries;
  },

  async classifyActivity(
    text: string,
    useAi = true
  ): Promise<{
    engineUsed: 'ai_constrained' | 'catalog_weighted';
    result: AiSmartSkillOutput | null;
    roleTemplate: RoleReportTemplate;
    privacyNoticeText: string;
    generalEvidenceRules: GeneralEvidenceRule[];
  }> {
    return apiJson('/api/smart-dossier/classify', {
      method: 'POST',
      body: JSON.stringify({ text, useAi }),
    });
  },

  async listCases(params?: {
    userPhone?: string;
    activityCardId?: string;
    status?: string;
    role?: string;
  }): Promise<SmartSkillDossierCase[]> {
    const qs = new URLSearchParams();
    if (params?.userPhone) qs.set('userPhone', params.userPhone);
    if (params?.activityCardId) qs.set('activityCardId', params.activityCardId);
    if (params?.status) qs.set('status', params.status);
    if (params?.role) qs.set('role', params.role);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiJson<{ ok: boolean; items: SmartSkillDossierCase[] }>(
      `/api/smart-dossier/cases${suffix}`
    );
    return res.items;
  },

  async createCase(input: {
    activityCardId?: string;
    activityTitle?: string;
    summary?: string;
    description?: string;
    userId?: string;
    userPhone?: string;
    userFullName?: string;
    skillId: string;
    role: string;
    domain?: string;
    specialty?: string;
    tendency?: string;
    userLabel?: string;
    contentTopics?: string[];
    activityCategory?: string;
    audience?: string;
    participationType?: string;
    outputs?: string[];
    startDate?: string;
    endDate?: string;
    experience?: string;
    environments?: Array<Record<string, unknown>>;
    attachments?: Array<Record<string, unknown>>;
    aiConfidence?: number;
    aiEvidence?: string[];
    userConfirmed?: boolean;
    userConfirmationNote?: string;
    isPeriodicRenewal?: boolean;
  }): Promise<SmartSkillDossierCase> {
    const res = await apiJson<{ ok: boolean; item: SmartSkillDossierCase }>(
      '/api/smart-dossier/cases',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.item;
  },

  async createCaseForPublishedCard(
    card: ProfileActivityCard,
    userFullName?: string
  ): Promise<SmartSkillDossierCase> {
    const catalog = await this.listCatalog();
    const skillNeedle = (card.detectedSkills?.[0] || card.detectedTendency || card.detectedSpecialty || '')
      .trim()
      .toLowerCase();
    const matched =
      catalog.find(
        (c) =>
          c.userLabel.trim().toLowerCase() === skillNeedle ||
          c.officialTitle.trim().toLowerCase() === skillNeedle ||
          c.tendency.trim().toLowerCase() === skillNeedle ||
          c.specialty.trim().toLowerCase() === skillNeedle
      ) ||
      catalog.find((c) => c.role === card.detectedRole) ||
      catalog[0];

    return this.createCase({
      activityCardId: card.id,
      activityTitle: card.title,
      summary: card.summary,
      description: card.summary,
      userFullName: userFullName || '',
      skillId: matched.id,
      role: matched.role,
      domain: matched.domain,
      specialty: matched.specialty,
      tendency: matched.tendency,
      userLabel: matched.userLabel || matched.officialTitle,
      contentTopics: card.contentTopics || [],
      activityCategory: card.categories?.[0] || 'media_content',
      audience: card.audiences?.[0] || 'general_public',
      participationType: card.participationTypes?.[0] || 'individual',
      outputs: card.outputs || [],
      startDate: card.startDate || '',
      endDate: card.endDate || 'ادامه‌دار',
      experience: card.experience || '',
      environments: (card.environments || []).map((e) => ({
        url: e.url,
        platform: e.platform,
        title: e.title,
        membersCount: e.metrics?.membersCount,
        avgViews: e.metrics?.avgViewsLast30Posts,
        avgPostsLastWeek: e.metrics?.avgPostsLastWeek,
        engagementRate: e.metrics?.engagementRate,
      })),
      attachments: (card.mediaAttachments || []).map((a) => ({
        id: a.id,
        name: a.name,
        category: a.category,
        mimeType: a.mimeType,
        textExcerpt: a.textExcerpt,
      })),
      aiConfidence: (card.aiConfidencePercent || 70) / 100,
      userConfirmed: true,
      userConfirmationNote: card.source === 'ai_edited' ? 'تأیید پس از اصلاح کاربر' : 'تأیید مستقیم پیش‌نمایش',
    });
  },

  async listQueue(params?: {
    caseId?: string;
    status?: string;
    role?: string;
    fieldKey?: string;
    queuePriority?: string;
    hasContradiction?: boolean;
  }): Promise<VerificationQueueItem[]> {
    const qs = new URLSearchParams();
    if (params?.caseId) qs.set('caseId', params.caseId);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.role && params.role !== 'all') qs.set('role', params.role);
    if (params?.fieldKey && params.fieldKey !== 'all') qs.set('fieldKey', params.fieldKey);
    if (params?.queuePriority && params.queuePriority !== 'all') qs.set('queuePriority', params.queuePriority);
    if (params?.hasContradiction) qs.set('hasContradiction', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiJson<{ ok: boolean; items: VerificationQueueItem[] }>(
      `/api/smart-dossier/queue${suffix}`
    );
    return res.items || [];
  },

  async reviewFieldItem(
    fieldItemId: string,
    input: {
      reviewerName: string;
      decision: VerificationFieldDecision;
      reviewerNote?: string;
      requiredDocuments?: string[];
      specialistType?: string;
      referralReason?: string;
    }
  ): Promise<{ item: VerificationQueueItem; case: SmartSkillDossierCase; pointsAwardedNow: number }> {
    return apiJson(`/api/smart-dossier/queue/${encodeURIComponent(fieldItemId)}/review`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async submitFieldDocument(
    caseId: string,
    fieldKey: ActivityCardFieldKey,
    attachmentRef: string,
    note?: string
  ): Promise<VerificationQueueItem> {
    const res = await apiJson<{ ok: boolean; item: VerificationQueueItem }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/document`,
      { method: 'POST', body: JSON.stringify({ attachmentRef, note }) }
    );
    return res.item;
  },

  async submitFieldRevision(
    caseId: string,
    fieldKey: ActivityCardFieldKey,
    newValue: string,
    note?: string
  ): Promise<VerificationQueueItem> {
    const res = await apiJson<{ ok: boolean; item: VerificationQueueItem }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/revision`,
      { method: 'POST', body: JSON.stringify({ newValue, note }) }
    );
    return res.item;
  },

  async closeFieldByUser(
    caseId: string,
    fieldKey: ActivityCardFieldKey,
    reason?: string
  ): Promise<VerificationQueueItem> {
    const res = await apiJson<{ ok: boolean; item: VerificationQueueItem }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/close-by-user`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    );
    return res.item;
  },

  async reopenFieldByUser(
    caseId: string,
    fieldKey: ActivityCardFieldKey
  ): Promise<VerificationQueueItem> {
    const res = await apiJson<{ ok: boolean; item: VerificationQueueItem }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/fields/${encodeURIComponent(fieldKey)}/reopen`,
      { method: 'POST' }
    );
    return res.item;
  },

  async listNotifications(): Promise<DossierNotificationRecord[]> {
    const res = await apiJson<{ ok: boolean; items: DossierNotificationRecord[] }>(
      '/api/smart-dossier/notifications'
    );
    return res.items || [];
  },

  async markNotificationRead(id: string): Promise<boolean> {
    const res = await apiJson<{ ok: boolean }>(
      `/api/smart-dossier/notifications/${encodeURIComponent(id)}/read`,
      { method: 'POST' }
    );
    return res.ok;
  },

  async updateInitialVerification(
    caseId: string,
    input: {
      status: InitialVerificationStatus;
      missingDocumentsNote?: string;
      verifierName: string;
      correctedSkillId?: string;
      correctionNote?: string;
      inputText?: string;
    }
  ): Promise<SmartSkillDossierCase> {
    const res = await apiJson<{ ok: boolean; item: SmartSkillDossierCase }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/initial-verify`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return res.item;
  },

  async evaluateCase(
    caseId: string,
    input: {
      scores: SmartWeightedIndicatorScores;
      evaluatorName: string;
      evaluatorNote?: string;
    }
  ): Promise<SmartSkillDossierCase> {
    const res = await apiJson<{ ok: boolean; item: SmartSkillDossierCase }>(
      `/api/smart-dossier/cases/${encodeURIComponent(caseId)}/evaluate`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return res.item;
  },

  async listAiFeedback(): Promise<AiClassificationFeedbackRecord[]> {
    const res = await apiJson<{ ok: boolean; items: AiClassificationFeedbackRecord[] }>(
      '/api/smart-dossier/feedback'
    );
    return res.items;
  },

  async deleteCardArtifacts(params: {
    cardId: string;
    caseId?: string;
    cardTitle?: string;
    remainingActiveCardsCount: number;
  }): Promise<{
    dossierDeletedCases: number;
    revokedFieldPointsTotal: number;
    revokedGamificationPointsTotal: number;
  }> {
    let dossierDeletedCases = 0;
    let revokedFieldPointsTotal = 0;
    let revokedGamificationPointsTotal = 0;

    try {
      const dossierRes = await apiJson<{
        ok: boolean;
        deletedCasesCount?: number;
        revokedFieldPointsTotal?: number;
      }>(`/api/smart-dossier/cards/${encodeURIComponent(params.cardId)}`, {
        method: 'DELETE',
      });
      dossierDeletedCases = Number(dossierRes.deletedCasesCount || 0);
      revokedFieldPointsTotal = Number(dossierRes.revokedFieldPointsTotal || 0);
    } catch {
      // Non-blocking if offline or card had no dossier case yet
    }

    try {
      const gamRes = await apiJson<{
        ok: boolean;
        reversedPointsTotal?: number;
      }>('/api/gamification/activity-card-deleted', {
        method: 'POST',
        body: JSON.stringify({
          cardId: params.cardId,
          caseId: params.caseId,
          cardTitle: params.cardTitle,
          remainingActiveCardsCount: params.remainingActiveCardsCount,
        }),
      });
      revokedGamificationPointsTotal = Number(gamRes.reversedPointsTotal || 0);
    } catch {
      // Non-blocking if gamification service is temporarily unreachable
    }

    return {
      dossierDeletedCases,
      revokedFieldPointsTotal,
      revokedGamificationPointsTotal,
    };
  },
};
