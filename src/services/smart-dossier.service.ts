import type {
  AiClassificationFeedbackRecord,
  AiSmartSkillOutput,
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
} from '../types/smart-dossier';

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
    userId?: string;
    userPhone?: string;
    userFullName?: string;
    skillId: string;
    role: string;
    domain?: string;
    specialty?: string;
    tendency?: string;
    userLabel?: string;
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
};
