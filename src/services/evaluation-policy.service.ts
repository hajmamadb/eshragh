import type {
  AminPaymentRecord,
  DistributorEnvironmentEvaluationRecord,
  DistributorEvalConfig,
  DistributorEvaluationInput,
  EvaluationPolicyConfig,
  ExpiryNotificationSettings,
  MonthlyHourAllocation,
  PeerReviewSystemConfig,
  RenewalSubmissionRecord,
  RoleManagementMatrixConfig,
  UserEntityAssignmentRecord,
  UserEntityRole,
} from '../types/evaluation-policy';

export interface EvaluationPolicyBundle {
  aminPolicy: EvaluationPolicyConfig;
  distributorPolicy: DistributorEvalConfig;
}

export interface AminSummaryUserItem {
  userId: string;
  fullName: string;
  nationalCode: string;
  phone: string;
  seminaryStatus: string;
  approvedEvaluationsCount: number;
  totalStandardHours: number;
  monthlyAllocations: MonthlyHourAllocation[];
  rollingAverageHours: number;
  distributorAminDays: number;
  roles: Array<{
    roleTitle: string;
    skillName: string;
    grade: string;
    score: number;
    tierNumber: number;
    standardHours: number;
    validUntil: string;
    isCurrentlyActive: boolean;
    activityCardId: string;
    activityTitle: string;
    directReportUrl: string;
  }>;
  payments: AminPaymentRecord[];
}

export interface AminSummaryResponse {
  policyVersion: number;
  generatedAt: string;
  users: AminSummaryUserItem[];
}

export async function fetchEvaluationPolicies(): Promise<EvaluationPolicyBundle> {
  const res = await fetch('/api/evaluation-policy/config', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت تنظیمات ارزیابی');
  }
  return {
    aminPolicy: data.aminPolicy,
    distributorPolicy: data.distributorPolicy,
  };
}

export async function saveAminPolicyConfig(
  config: Partial<EvaluationPolicyConfig>,
  updatedBy: string
): Promise<EvaluationPolicyConfig> {
  const res = await fetch('/api/evaluation-policy/config/amin', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config, updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره قوانین سند امین ۱۴۰۵');
  }
  return data.aminPolicy;
}

export async function saveDistributorPolicyConfig(
  config: Partial<DistributorEvalConfig>,
  updatedBy: string
): Promise<DistributorEvalConfig> {
  const res = await fetch('/api/evaluation-policy/config/distributor', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config, updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره تنظیمات ارزیابی توزیع‌گری');
  }
  return data.distributorPolicy;
}

export async function resetEvaluationPolicies(
  updatedBy: string
): Promise<EvaluationPolicyBundle> {
  const res = await fetch('/api/evaluation-policy/config/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در بازنشانی تنظیمات ارزیابی');
  }
  return {
    aminPolicy: data.aminPolicy,
    distributorPolicy: data.distributorPolicy,
  };
}

export interface DistributorEvaluationFilterParams {
  userId?: string;
  userPhone?: string;
  userName?: string;
  nationalCode?: string;
  status?: 'all' | 'latest' | 'archived';
  envType?: string;
  topic?: string;
  envUrl?: string;
  minScore?: string | number;
  maxScore?: string | number;
  fromDate?: string;
  toDate?: string;
  userView?: boolean;
}

export async function fetchDistributorEvaluations(
  filters: DistributorEvaluationFilterParams = {}
): Promise<DistributorEnvironmentEvaluationRecord[]> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  const res = await fetch(
    `/api/evaluation-policy/distributor-evaluations${qs ? `?${qs}` : ''}`,
    { cache: 'no-store' }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت سوابق ارزیابی محیط');
  }
  return data.items || [];
}

export async function createDistributorEvaluation(
  input: DistributorEvaluationInput
): Promise<DistributorEnvironmentEvaluationRecord> {
  const res = await fetch('/api/evaluation-policy/distributor-evaluations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ثبت ارزیابی محیط توزیع‌گری');
  }
  return data.item;
}

export async function fetchAmin1405Summary(userId?: string): Promise<AminSummaryResponse> {
  const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const res = await fetch(`/api/evaluation-policy/amin-summary${qs}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت گزارش امین ۱۴۰۵');
  }
  return {
    policyVersion: data.policyVersion,
    generatedAt: data.generatedAt,
    users: data.users || [],
  };
}

export async function upsertAminPaymentStatus(
  record: Partial<AminPaymentRecord> & { userId: string }
): Promise<AminPaymentRecord> {
  const res = await fetch('/api/evaluation-policy/amin-payment', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره وضعیت پرداخت امین');
  }
  return data.item;
}

export async function fetchExpiryNotificationSettings(): Promise<ExpiryNotificationSettings> {
  const res = await fetch('/api/evaluation-policy/expiry-settings', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت تنظیمات اطلاع‌رسانی انقضا');
  }
  return data.settings;
}

export async function saveExpiryNotificationSettings(
  settings: Partial<ExpiryNotificationSettings>,
  updatedBy: string
): Promise<ExpiryNotificationSettings> {
  const res = await fetch('/api/evaluation-policy/expiry-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings, updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره تنظیمات اطلاع‌رسانی انقضا');
  }
  return data.settings;
}

export async function triggerExpiryReminderScanNow(forceItemId?: string): Promise<{
  scannedCount: number;
  dispatchedCount: number;
  channelsEnabled: string[];
}> {
  const res = await fetch('/api/evaluation-policy/expiry-reminders/run-now', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ forceItemId }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در اجرای ارسال یادآوری‌ها');
  }
  return {
    scannedCount: Number(data.scannedCount || 0),
    dispatchedCount: Number(data.dispatchedCount || 0),
    channelsEnabled: Array.isArray(data.channelsEnabled) ? data.channelsEnabled : [],
  };
}

export async function fetchRenewalSubmissions(
  reviewStatus?: string
): Promise<RenewalSubmissionRecord[]> {
  const qs = reviewStatus ? `?reviewStatus=${encodeURIComponent(reviewStatus)}` : '';
  const res = await fetch(`/api/evaluation-policy/renewal-submissions${qs}`, {
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت درخواست‌های تمدید');
  }
  return data.items || [];
}

export async function fetchPeerReviewSystemConfig(): Promise<PeerReviewSystemConfig> {
  const res = await fetch('/api/evaluation-policy/peer-review-config', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت تنظیمات ضرایب ارزیابان');
  }
  return data.config;
}

export async function savePeerReviewSystemConfig(
  config: Partial<PeerReviewSystemConfig>,
  updatedBy: string
): Promise<PeerReviewSystemConfig> {
  const res = await fetch('/api/evaluation-policy/peer-review-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config, updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره تنظیمات ضرایب ارزیابان');
  }
  return data.config;
}

export async function fetchUserEntityRoles(): Promise<UserEntityAssignmentRecord[]> {
  const res = await fetch('/api/evaluation-policy/entity-roles', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت موجودیت‌های کاربری');
  }
  return data.items || [];
}

export async function upsertUserEntityRole(payload: {
  phone: string;
  fullName?: string;
  entityRole: UserEntityRole;
  note?: string;
  updatedBy?: string;
}): Promise<UserEntityAssignmentRecord> {
  const res = await fetch('/api/evaluation-policy/entity-roles', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره موجودیت کاربری');
  }
  return data.item;
}

export async function deleteUserEntityRole(phone: string): Promise<boolean> {
  const res = await fetch(
    `/api/evaluation-policy/entity-roles/${encodeURIComponent(phone)}`,
    { method: 'DELETE' }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در حذف نقش موجودیت کاربری');
  }
  return true;
}

export async function fetchRoleManagementMatrix(): Promise<RoleManagementMatrixConfig> {
  const res = await fetch('/api/evaluation-policy/role-matrix', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در دریافت ماتریس مجوزهای نقش‌ها');
  }
  return data.matrix;
}

export async function saveRoleManagementMatrix(
  matrix: Partial<RoleManagementMatrixConfig>,
  updatedBy: string
): Promise<RoleManagementMatrixConfig> {
  const res = await fetch('/api/evaluation-policy/role-matrix', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matrix, updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ذخیره ماتریس مجوزهای نقش‌ها');
  }
  return data.matrix;
}

export async function reviewRenewalSubmission(
  id: string,
  payload: {
    decision: 'approved' | 'rejected';
    newValidityDays?: number;
    adminNote?: string;
    reviewerName?: string;
  }
): Promise<RenewalSubmissionRecord> {
  const res = await fetch(
    `/api/evaluation-policy/renewal-submissions/${encodeURIComponent(id)}/review`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'خطا در ثبت نتیجه بررسی درخواست تمدید');
  }
  return data.submission;
}
