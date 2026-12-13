const TOKEN_KEY = 'eshragh_tsms_admin_token';

export const DEFAULT_OTP_MESSAGE_TEMPLATE =
  'کد ورود شما به اشراق:{otp}\nwww.masalname.ir';

export interface TsmsPublicSettings {
  configured: boolean;
  username: string;
  sender: string;
  hasPassword: boolean;
  otpMessageTemplate: string;
}

export interface BalePublicSettings {
  configured: boolean;
  botUsername: string;
  botUrl: string | null;
  hasBotToken: boolean;
  hasWebhookSecret: boolean;
  webhookPath: string | null;
  otpMessageTemplate: string;
}

function getToken(): string {
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

export function getTsmsAdminToken(): string {
  return getToken();
}

export function setTsmsAdminToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token.trim());
}

export function clearTsmsAdminToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

async function request<T>(
  path: string,
  method: 'GET' | 'PUT' | 'POST',
  body?: Record<string, string | boolean>
): Promise<T> {
  const token = getToken();
  const response = await fetch(path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) throw new Error(data.message || 'درخواست تنظیمات TSMS انجام نشد.');
  return data;
}

export function fetchTsmsSettings(): Promise<TsmsPublicSettings> {
  return request('/api/admin/tsms', 'GET');
}

export function saveTsmsSettings(patch: {
  username: string;
  password?: string;
  sender: string;
  otpMessageTemplate?: string;
}): Promise<TsmsPublicSettings> {
  return request('/api/admin/tsms', 'PUT', patch);
}

export function fetchBaleSettings(): Promise<BalePublicSettings> {
  return request('/api/admin/bale', 'GET');
}

export function saveBaleSettings(patch: {
  botUsername: string;
  botToken?: string;
  webhookSecret?: string;
  clearBotToken?: boolean;
  clearWebhookSecret?: boolean;
  otpMessageTemplate?: string;
}): Promise<BalePublicSettings> {
  return request('/api/admin/bale', 'PUT', patch);
}

export function rotateBaleWebhookSecret(): Promise<BalePublicSettings> {
  return request('/api/admin/bale/webhook-secret/rotate', 'POST');
}
