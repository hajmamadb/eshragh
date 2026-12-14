import { SystemAnnouncement } from '../types/notifications';

export interface AnnouncementAudienceCriteria {
  mode: 'all' | 'filtered';
  roles: string[];
  specialties: string[];
  skills: string[];
  tendencies: string[];
  provinces: string[];
}

export interface AnnouncementAudienceOptions {
  totalUsers: number;
  roles: string[];
  specialties: string[];
  skills: string[];
  tendencies: string[];
  provinces: string[];
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & {
    message?: string;
  };
  if (!response.ok) {
    throw new Error(data.message || 'دریافت اعلان‌ها انجام نشد.');
  }
  return data;
}

export async function fetchSystemAnnouncements(
  userId: string
): Promise<SystemAnnouncement[]> {
  const query = new URLSearchParams({ userId });
  const response = await fetch(`/api/announcements?${query}`, {
    cache: 'no-store',
  });
  const data = await readJson<{ announcements?: SystemAnnouncement[] }>(response);
  return Array.isArray(data.announcements)
    ? data.announcements.map((announcement) => ({
        ...announcement,
        isRead: Boolean(announcement.isRead),
      }))
    : [];
}

export async function markSystemAnnouncementRead(
  announcementId: string,
  userId: string
): Promise<void> {
  const response = await fetch(
    `/api/announcements/${encodeURIComponent(announcementId)}/read`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    }
  );
  await readJson<{ ok?: boolean }>(response);
}

export async function dismissSystemAnnouncement(
  announcementId: string
): Promise<void> {
  const response = await fetch(
    `/api/announcements/${encodeURIComponent(announcementId)}/dismiss`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify({}),
    }
  );
  await readJson<{ ok?: boolean }>(response);
}

export async function fetchAdminSystemAnnouncements(): Promise<SystemAnnouncement[]> {
  const response = await fetch('/api/admin/announcements', {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  const data = await readJson<{ announcements?: SystemAnnouncement[] }>(response);
  return Array.isArray(data.announcements)
    ? data.announcements.map((announcement) => ({
        ...announcement,
        sendViaBale: Boolean(announcement.sendViaBale),
      }))
    : [];
}

export async function fetchAnnouncementAudienceOptions(): Promise<AnnouncementAudienceOptions> {
  const response = await fetch('/api/admin/announcements/audience-options', {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  const data = await readJson<{ options?: AnnouncementAudienceOptions }>(response);
  if (!data.options) throw new Error('فهرست مخاطبان در پاسخ سرور وجود ندارد.');
  return data.options;
}

export async function previewSystemAnnouncementAudience(
  audience: AnnouncementAudienceCriteria
): Promise<number> {
  const response = await fetch('/api/admin/announcements/audience-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ audience }),
  });
  const data = await readJson<{ recipientCount?: number }>(response);
  if (typeof data.recipientCount !== 'number') {
    throw new Error('تعداد مخاطبان در پاسخ سرور معتبر نیست.');
  }
  return data.recipientCount;
}

export async function publishSystemAnnouncement(input: {
  title: string;
  body: string;
  audience: AnnouncementAudienceCriteria;
  sendViaBale: boolean;
}): Promise<SystemAnnouncement> {
  const response = await fetch('/api/admin/announcements', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify(input),
  });
  const data = await readJson<{ announcement?: SystemAnnouncement }>(response);
  if (!data.announcement) {
    throw new Error('پاسخ انتشار پیام ناقص است.');
  }
  return data.announcement;
}
