import type {
  HubServiceItem,
  HubServiceRequest,
  HubServiceRequestStatus,
} from '../types/hub-services';

export async function fetchHubServices(includeInactive = false): Promise<HubServiceItem[]> {
  const qs = includeInactive ? '?includeInactive=1' : '';
  const res = await fetch(`/api/hub-services${qs}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('خطا در دریافت فهرست خدمات اشراق');
  }
  const data = (await res.json()) as { ok: boolean; services?: HubServiceItem[] };
  return Array.isArray(data.services) ? data.services : [];
}

export async function saveHubService(
  item: Omit<HubServiceItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<HubServiceItem> {
  const res = await fetch('/api/hub-services', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    service?: HubServiceItem;
    message?: string;
  };
  if (!res.ok || !data.ok || !data.service) {
    throw new Error(data.message || 'ذخیره خدمت با خطا مواجه شد.');
  }
  return data.service;
}

export async function deleteHubService(id: string): Promise<void> {
  const res = await fetch(`/api/hub-services/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message || 'حذف خدمت با خطا مواجه شد.');
  }
}

export async function fetchHubServiceRequests(userId?: string): Promise<HubServiceRequest[]> {
  const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
  const res = await fetch(`/api/hub-services/requests${qs}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('خطا در دریافت درخواست‌های خدمت');
  }
  const data = (await res.json()) as { ok: boolean; requests?: HubServiceRequest[] };
  return Array.isArray(data.requests) ? data.requests : [];
}

export async function submitHubServiceRequest(payload: {
  serviceId: string;
  userId: string;
  userFullName: string;
  userPhone?: string;
  selectedOptions?: string[];
  preferredSchedule?: string;
  notes?: string;
}): Promise<HubServiceRequest> {
  const res = await fetch('/api/hub-services/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    request?: HubServiceRequest;
    message?: string;
  };
  if (!res.ok || !data.ok || !data.request) {
    throw new Error(data.message || 'ثبت درخواست خدمت با خطا مواجه شد.');
  }
  return data.request;
}

export async function updateHubServiceRequestStatus(
  id: string,
  status: HubServiceRequestStatus,
  adminNote = ''
): Promise<HubServiceRequest> {
  const res = await fetch(`/api/hub-services/requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, adminNote }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    request?: HubServiceRequest;
    message?: string;
  };
  if (!res.ok || !data.ok || !data.request) {
    throw new Error(data.message || 'به‌روزرسانی وضعیت درخواست ناموفق بود.');
  }
  return data.request;
}
