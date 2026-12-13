import { getTsmsAdminToken } from './tsms-admin.service';
import { SystemAnnouncement } from '../types/notifications';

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

export async function fetchAdminSystemAnnouncements(): Promise<SystemAnnouncement[]> {
  const response = await fetch('/api/admin/announcements', {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${getTsmsAdminToken()}` },
  });
  const data = await readJson<{ announcements?: SystemAnnouncement[] }>(response);
  return Array.isArray(data.announcements) ? data.announcements : [];
}

export async function publishSystemAnnouncement(input: {
  title: string;
  body: string;
}): Promise<SystemAnnouncement> {
  const response = await fetch('/api/admin/announcements', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getTsmsAdminToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
  });
  const data = await readJson<{ announcement?: SystemAnnouncement }>(response);
  if (!data.announcement) {
    throw new Error('پاسخ انتشار پیام ناقص است.');
  }
  return data.announcement;
}
