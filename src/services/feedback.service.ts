import { AppPageDefinition } from '../lib/routes';
import { ActivityRecord } from '../types/activity';
import {
  FeedbackCreatePayload,
  FeedbackReportDetail,
  FeedbackReportItem,
  FeedbackReportPriority,
  FeedbackReportStatus,
  FeedbackSummaryStats,
  UnifiedDatabaseOverview,
} from '../types/feedback';
import { UserProfile } from '../types/user';

const API_BASE = '/api/feedback';

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) {
    throw new Error(data.error || data.message || fallback);
  }
  return data as T;
}

export async function submitFeedbackReport(
  payload: FeedbackCreatePayload
): Promise<FeedbackReportDetail> {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ report: FeedbackReportDetail }>(
    res,
    'خطا در ثبت گزارش در سرور.'
  );
  return data.report;
}

export async function fetchFeedbackReports(filters?: {
  type?: string;
  status?: string;
  pageKey?: string;
  q?: string;
}): Promise<{
  reports: FeedbackReportItem[];
  stats: FeedbackSummaryStats;
  pagesRegistry: AppPageDefinition[];
}> {
  const params = new URLSearchParams();
  if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.pageKey && filters.pageKey !== 'all') params.set('pageKey', filters.pageKey);
  if (filters?.q?.trim()) params.set('q', filters.q.trim());

  const qs = params.toString();
  const res = await fetch(qs ? `${API_BASE}?${qs}` : API_BASE);
  return parseJsonOrThrow<{
    reports: FeedbackReportItem[];
    stats: FeedbackSummaryStats;
    pagesRegistry: AppPageDefinition[];
  }>(res, 'خطا در دریافت لیست گزارش‌ها.');
}

export async function fetchFeedbackDetail(id: string): Promise<FeedbackReportDetail> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}`);
  const data = await parseJsonOrThrow<{ report: FeedbackReportDetail }>(
    res,
    'خطا در دریافت جزئیات گزارش.'
  );
  return data.report;
}

export async function updateFeedbackReport(
  id: string,
  patch: {
    status?: FeedbackReportStatus;
    priority?: FeedbackReportPriority;
    adminNote?: string;
    changedBy?: string;
  }
): Promise<FeedbackReportDetail> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{ report: FeedbackReportDetail }>(
    res,
    'خطا در بروزرسانی وضعیت گزارش.'
  );
  return data.report;
}

export async function deleteFeedbackReport(id: string): Promise<boolean> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const data = await parseJsonOrThrow<{ deleted: boolean }>(
    res,
    'خطا در حذف گزارش.'
  );
  return Boolean(data.deleted);
}

export async function fetchDatabaseOverview(): Promise<{
  overview: UnifiedDatabaseOverview;
  pagesRegistry: AppPageDefinition[];
}> {
  const res = await fetch(`${API_BASE}/overview`);
  return parseJsonOrThrow<{
    overview: UnifiedDatabaseOverview;
    pagesRegistry: AppPageDefinition[];
  }>(res, 'خطا در خواندن وضعیت یکپارچه دیتابیس.');
}

export async function syncUserProfileToCoreDb(
  user: UserProfile | null,
  activity?: ActivityRecord | null
): Promise<void> {
  if (!user) return;
  const userId = user.id || user.phone || user.identifierValue || '';
  if (!userId) return;
  const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
  try {
    await fetch(`${API_BASE}/sync-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        phone: user.phone,
        fullName,
        role: user.status || '',
        province: user.province || '',
        shahkarVerified: Boolean(user.shahkarVerified),
        profile: user as unknown as Record<string, unknown>,
        activity: activity ? (activity as unknown as Record<string, unknown>) : undefined,
      }),
    });
  } catch {
    // Non-blocking background DB sync
  }
}
