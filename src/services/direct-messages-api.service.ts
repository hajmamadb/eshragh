import type { DirectMessageAttachment, DirectThread } from '../types/direct';

export class DirectMessagingApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'DirectMessagingApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDirectThread(value: unknown): value is DirectThread {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.peerUsername === 'string' &&
    typeof value.peerFullName === 'string' &&
    typeof value.peerInitials === 'string' &&
    Array.isArray(value.messages) &&
    typeof value.unreadCount === 'number'
  );
}

async function request(
  path: string,
  method = 'GET',
  body?: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const response = await fetch(`/api/direct-messages${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new DirectMessagingApiError('پاسخ سرویس پیام‌رسان قابل پردازش نیست.', undefined, response.status);
  }
  const data = isRecord(payload) ? payload : {};
  if (!response.ok || data.ok !== true) {
    throw new DirectMessagingApiError(
      typeof data.message === 'string'
        ? data.message
        : 'درخواست پیام‌رسان انجام نشد.',
      typeof data.code === 'string' ? data.code : undefined,
      response.status
    );
  }
  return data;
}

export async function fetchDirectThreads(): Promise<DirectThread[]> {
  const data = await request('/');
  if (!Array.isArray(data.threads) || !data.threads.every(isDirectThread)) {
    throw new DirectMessagingApiError('ساختار فهرست گفتگوها معتبر نیست.');
  }
  return data.threads;
}

export async function openDirectConversation(
  peerUsername: string
): Promise<DirectThread> {
  const data = await request('/conversations', 'POST', { peerUsername });
  if (!isDirectThread(data.thread)) {
    throw new DirectMessagingApiError('ساختار گفت‌وگوی ایجادشده معتبر نیست.');
  }
  return data.thread;
}

export async function sendDirectMessage(
  threadId: string,
  text: string,
  attachment?: DirectMessageAttachment
): Promise<DirectThread> {
  const data = await request(`/${encodeURIComponent(threadId)}/messages`, 'POST', {
    text,
    ...(attachment ? { attachment } : {}),
  });
  if (!isDirectThread(data.thread)) {
    throw new DirectMessagingApiError('پاسخ ارسال پیام معتبر نیست.');
  }
  return data.thread;
}

export async function markDirectConversationRead(threadId: string): Promise<void> {
  await request(`/${encodeURIComponent(threadId)}/read`, 'POST', {});
}

export async function hideDirectConversation(threadId: string): Promise<void> {
  await request(`/${encodeURIComponent(threadId)}`, 'DELETE');
}
