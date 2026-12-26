import { readScopedStorage, STORAGE_KEYS, writeScopedStorage } from '../lib/storage';
import {
  ActivityMediaAttachmentPayload,
  ActivityRecord,
  ChannelMetrics,
  ClarificationAnswer,
  InteractiveQaResponse,
  InteractiveQaTurnMessage,
  LinkAnalysisPreview,
  SampleReviewStatus,
  VerificationMethod,
} from '../types/activity';

export function createEmptyActivityRecord(): ActivityRecord {
  return {
    profileCards: [],
    categories: [],
    description: '',
    experience: '',
    participationTypes: [],
    environments: [],
    audiences: [],
    samples: [],
    selectedOutputs: [],
    customOutputs: '',
    capacities: '',
    needs: '',
    updatedAt: new Date().toISOString(),
  };
}

export function loadActivityRecord(scopeKey?: string): ActivityRecord {
  const raw = readScopedStorage<Partial<ActivityRecord>>(
    STORAGE_KEYS.ACTIVITY_RECORD,
    createEmptyActivityRecord(),
    scopeKey
  );
  return {
    ...createEmptyActivityRecord(),
    ...raw,
    profileCards: Array.isArray(raw.profileCards) ? raw.profileCards : [],
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    participationTypes: Array.isArray(raw.participationTypes) ? raw.participationTypes : [],
    environments: Array.isArray(raw.environments) ? raw.environments : [],
    audiences: Array.isArray(raw.audiences) ? raw.audiences : [],
    samples: Array.isArray(raw.samples) ? raw.samples : [],
    selectedOutputs: Array.isArray(raw.selectedOutputs) ? raw.selectedOutputs : [],
  };
}

export function saveActivityRecord(record: ActivityRecord, scopeKey?: string): ActivityRecord {
  const stamped: ActivityRecord = {
    ...record,
    updatedAt: new Date().toISOString(),
  };
  writeScopedStorage(STORAGE_KEYS.ACTIVITY_RECORD, stamped, scopeKey);
  return stamped;
}

export function generateVerificationCode(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `ESH-${num}`;
}

export async function analyzeLinksWithAi(payload: {
  links: string[];
  description: string;
  attachments?: ActivityMediaAttachmentPayload[];
  clarificationAnswers?: ClarificationAnswer[];
  qaSessionId?: string;
  provider?: 'auto' | 'ismc_qwen38' | 'gemini' | 'gapgpt';
  modelId?: string;
}): Promise<
  | { ok: true; preview: LinkAnalysisPreview }
  | { ok: false; error: string; code?: string }
> {
  try {
    const response = await fetch('/api/activity/analyze-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, provider: payload.provider || 'auto' }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      preview?: LinkAnalysisPreview;
      message?: string;
      code?: string;
    };

    if (!response.ok || !data.preview) {
      return {
        ok: false,
        code: data.code || 'ANALYZE_FAILED',
        error:
          data.message ||
          'تحلیل هوشمند لینک‌ها با خطا مواجه شد. لطفاً دوباره تلاش کنید.',
      };
    }

    return { ok: true, preview: data.preview };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'ارتباط با سرور برای تحلیل هوشمند لینک‌ها برقرار نشد.',
    };
  }
}

export async function runInteractiveRoleQa(payload: {
  cardContext?: {
    title?: string;
    summary?: string;
    detectedRoles?: string[];
    detectedSpecialty?: string;
    detectedTendency?: string;
    detectedSkills?: string[];
    contentTopics?: string[];
    links?: string[];
    currentConfidencePercent?: number;
    existingVerdicts?: Array<{
      itemType?: string;
      name?: string;
      status?: string;
      confidencePercent?: number;
    }>;
  };
  targetRole?: string;
  targetSpecialty?: string;
  userGoalNote?: string;
  history: InteractiveQaTurnMessage[];
  turnNumber: number;
}): Promise<
  | { ok: true; data: InteractiveQaResponse }
  | { ok: false; error: string; code?: string }
> {
  try {
    const response = await fetch('/api/activity/interactive-qa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<InteractiveQaResponse> & {
      message?: string;
      code?: string;
    };

    if (!response.ok || !data.sessionStatus) {
      return {
        ok: false,
        code: data.code || 'INTERACTIVE_QA_FAILED',
        error:
          data.message ||
          'برقراری جلسه پرسش و پاسخ هوشمند با خطا مواجه شد. لطفاً دوباره تلاش کنید.',
      };
    }

    return { ok: true, data: data as InteractiveQaResponse };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'ارتباط با سرور برای پرسش و پاسخ تعاملی هوش مصنوعی برقرار نشد.',
    };
  }
}

export async function detectChannelMetricsWithAi(payload: {
  links: string[];
  description?: string;
  screenshot?: { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; data: string };
  provider?: 'auto' | 'ismc_qwen38' | 'gemini' | 'gapgpt';
  modelId?: string;
}): Promise<
  | { ok: true; metrics: ChannelMetrics; model: string }
  | { ok: false; error: string; code?: string }
> {
  try {
    const response = await fetch('/api/activity/detect-metrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, provider: payload.provider || 'auto' }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      metrics?: ChannelMetrics;
      model?: string;
      message?: string;
      code?: string;
    };

    if (!response.ok || !data.metrics) {
      return {
        ok: false,
        code: data.code || 'METRICS_DETECTION_FAILED',
        error:
          data.message ||
          'تشخیص هوشمند آمار کانال با خطا مواجه شد. لطفاً دوباره تلاش کنید.',
      };
    }

    return {
      ok: true,
      metrics: data.metrics,
      model: data.model || 'active-ai',
    };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'ارتباط با سرور برای ابزار تشخیص هوشمند آمار برقرار نشد.',
    };
  }
}

export async function issueEnvironmentChallengeBackend(payload: {
  url: string;
  platform: string;
  method: VerificationMethod | string;
}): Promise<
  | { ok: true; challengeId: string; verificationCode: string; expiresAt: string; providerType: string }
  | { ok: false; message: string }
> {
  try {
    const response = await fetch('/api/activity/verify-environment/challenge', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      challengeId?: string;
      verificationCode?: string;
      expiresAt?: string;
      providerType?: string;
      message?: string;
    };
    if (!response.ok || !data.ok || !data.verificationCode) {
      return {
        ok: false,
        message: data.message || 'صدور کد احراز مالکیت از سرور ناموفق بود.',
      };
    }
    return {
      ok: true,
      challengeId: data.challengeId || '',
      verificationCode: data.verificationCode,
      expiresAt: data.expiresAt || '',
      providerType: data.providerType || '',
    };
  } catch {
    return {
      ok: false,
      message: 'ارتباط با سرور برای دریافت کد احراز مالکیت برقرار نشد.',
    };
  }
}

export async function verifyEnvironmentBackend(payload: {
  url: string;
  platform: string;
  verificationCode: string;
  method: VerificationMethod | string;
}): Promise<{
  verified: boolean;
  status?: string;
  observedEvidence?: string;
  verifiedAt?: string;
  message: string;
}> {
  try {
    const response = await fetch('/api/activity/verify-environment', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as {
      verified?: boolean;
      status?: string;
      observedEvidence?: string;
      verifiedAt?: string;
      message?: string;
    };

    if (!response.ok || !data.verified) {
      return {
        verified: false,
        status: data.status || 'pending',
        observedEvidence: data.observedEvidence,
        message:
          data.message ||
          'احراز مالکیت این محیط فعالیت تأیید نشد. لطفاً مراحل را بررسی کنید.',
      };
    }

    return {
      verified: true,
      status: data.status || 'verified',
      observedEvidence: data.observedEvidence,
      verifiedAt: data.verifiedAt || new Date().toISOString(),
      message: data.message || 'مالکیت محیط فعالیت با موفقیت احراز شد.',
    };
  } catch {
    return {
      verified: false,
      status: 'pending',
      message: 'ارتباط با سرور برای تأیید احراز مالکیت برقرار نشد.',
    };
  }
}

export function calculateActivityCompleteness(record: ActivityRecord): {
  percent: number;
  completedSections: number;
  totalSections: number;
  canProceedToDiagnosis: boolean;
  missingCoreItems: string[];
} {
  let score = 0;
  const missingCoreItems: string[] = [];

  const hasCards = Array.isArray(record.profileCards) && record.profileCards.length > 0;

  // 1. Category or Link-introduced card (20%)
  if (record.categories.length > 0 || hasCards) {
    score += 20;
  } else {
    missingCoreItems.push('معرفی فعالیت با لینک یا انتخاب حداقل یک نوع فعالیت');
  }

  // 2. Description (30%)
  const descLen = record.description.trim().length;
  if (descLen >= 40 || (hasCards && record.profileCards[0].summary.trim().length >= 25)) {
    score += 30;
  } else if (descLen >= 15 || hasCards) {
    score += 18;
  } else {
    missingCoreItems.push('نوشتن شرح کوتاه درباره فعالیت خود (حداقل ۲۰ کاراکتر)');
  }

  // 3. Supplementary details (25%)
  let suppCount = 0;
  if (record.experience) suppCount++;
  if (record.participationTypes.length > 0) suppCount++;
  if (record.environments.length > 0 || hasCards) suppCount++;
  if (record.audiences.length > 0) suppCount++;
  score += Math.round((suppCount / 4) * 25);

  // 4. Samples or linked environments (10%)
  if (record.samples.length > 0 || hasCards) {
    score += 10;
  }

  // 5. Outputs & Capacities/Needs (15%)
  const hasOutputs =
    record.selectedOutputs.length > 0 || record.customOutputs.trim().length > 0;
  const hasCapNeeds =
    record.capacities.trim().length > 0 || record.needs.trim().length > 0;
  if (hasOutputs) score += 8;
  if (hasCapNeeds) score += 7;

  const completedSections = [
    record.categories.length > 0 || hasCards,
    descLen >= 20 || hasCards,
    suppCount >= 2,
    record.samples.length > 0 || hasCards,
    hasOutputs || hasCapNeeds,
  ].filter(Boolean).length;

  const canProceedToDiagnosis =
    hasCards || record.categories.length > 0 || record.description.trim().length >= 20;

  return {
    percent: Math.min(100, score),
    completedSections,
    totalSections: 5,
    canProceedToDiagnosis,
    missingCoreItems,
  };
}

export function getOverallSamplesStatus(record: ActivityRecord): SampleReviewStatus {
  if (record.samples.length === 0) return 'not_submitted';
  if (record.samples.some((s) => s.status === 'ready_for_review')) {
    return 'ready_for_review';
  }
  return 'submitted';
}
