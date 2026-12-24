import { randomUUID } from 'crypto';
import type { Response } from 'express';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_REQUIRED'
  | 'ADMIN_REQUIRED'
  | 'ROOT_ADMIN_REQUIRED'
  | 'SERVICE_AUTH_REQUIRED'
  | 'ACCOUNT_OWNERSHIP_REQUIRED'
  | 'AI_QUOTA_EXCEEDED'
  | 'AI_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'AI_PROVIDER_ERROR'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'ACCOUNT_VERSION_CONFLICT'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface ApiErrorEnvelope {
  ok: false;
  code: ApiErrorCode | string;
  message: string;
  /** Kept in sync with `message` for backward compatibility with existing clients. */
  error: string;
  details?: unknown;
  traceId?: string;
}

export function createTraceId(): string {
  return randomUUID().slice(0, 12);
}

export function sendSuccess<T extends Record<string, unknown>>(
  res: Response,
  payload: T,
  status = 200
): Response {
  return res.status(status).json({
    ok: true,
    ...payload,
  });
}

export function sendError(
  res: Response,
  status: number,
  code: ApiErrorCode | string,
  message: string,
  options?: { details?: unknown; traceId?: string }
): Response {
  const body: ApiErrorEnvelope = {
    ok: false,
    code,
    message,
    error: message,
  };
  if (options?.details !== undefined) {
    body.details = options.details;
  }
  if (options?.traceId) {
    body.traceId = options.traceId;
  }
  return res.status(status).json(body);
}

export function sanitizeForLog(input: string): string {
  let out = String(input || '');
  // Mask Authorization / Bearer tokens
  out = out.replace(/(authorization\s*[:=]\s*bearer\s+)[^\s'",;]+/gi, '$1[REDACTED]');
  out = out.replace(/\b(bearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]');
  // Mask Cookie headers
  out = out.replace(/((?:set-)?cookie\s*[:=]\s*)[^\r\n]+/gi, '$1[REDACTED]');
  // Mask key-value credentials (api_key, apikey, token, secret, password, credential, session)
  out = out.replace(
    /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|session[_-]?token|session[_-]?id|token|secret|password|passwd|credential)(\s*[:=]\s*['"]?)[^\s'",;&}]+/gi,
    '$1$2[REDACTED]'
  );
  // Mask JWTs (eyJ...)
  out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[JWT_REDACTED]');
  // Mask OpenAI / provider sk-* and common prefixed keys (AIza*, ghp_*, xox*)
  out = out.replace(/\b(?:sk-[A-Za-z0-9_-]{6,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g, '[KEY_REDACTED]');
  // Mask separator-less secret-like tokens/identifiers containing secret/token/apikey/password/credential/cookie/session
  out = out.replace(
    /\b[A-Za-z0-9_-]*(?:secret|token|apikey|api_key|password|passwd|credential|cookie|session_?key)[A-Za-z0-9_-]*\b/gi,
    '[SECRET_REDACTED]'
  );
  // Mask long API-key-like alphanumeric strings (>= 24 chars with both letters and digits)
  out = out.replace(/\b(?=[A-Za-z0-9_-]{24,}\b)(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9_-]{24,}\b/g, '[LONG_KEY_REDACTED]');
  // Mask localhost, private IPs, and internal hostnames in URLs
  out = out.replace(
    /https?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-z0-9-]+(?:\.(?:internal|local|lan|corp|intranet|provider|svc|cluster))+(?::\d+)?|[a-z0-9-]+:\d+)(?:\/[^\s'",;)]*)?/gi,
    '[INTERNAL_URL_REDACTED]'
  );
  // Mask bare private IPs or localhost:port
  out = out.replace(
    /\b(?:localhost:\d+|127(?:\.\d{1,3}){3}(?::\d+)?|10(?:\.\d{1,3}){3}(?::\d+)?|192\.168(?:\.\d{1,3}){2}(?::\d+)?|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}(?::\d+)?)\b/gi,
    '[INTERNAL_HOST_REDACTED]'
  );
  return out;
}

export function sendInternalError(
  res: Response,
  err: unknown,
  safePublicMessage: string,
  contextTag = 'API'
): Response {
  const traceId = createTraceId();
  const errorType = err instanceof Error ? err.name || 'Error' : typeof err;
  const rawErrCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? sanitizeForLog(String((err as { code: string }).code)).slice(0, 40)
      : 'UNKNOWN';
  // Log ONLY structured safe metadata — never raw exception text in production logs
  console.error(
    `[${contextTag}] traceId=${traceId} status=500 code=INTERNAL_ERROR errorType=${errorType} errCode=${rawErrCode}`
  );
  return sendError(res, 500, 'INTERNAL_ERROR', safePublicMessage, { traceId });
}

export function sendAiUpstreamError(
  res: Response,
  err: unknown,
  contextTag: string,
  flags?: {
    isNoActiveModel?: boolean;
    isRateLimit?: boolean;
    isQuota?: boolean;
    provider?: string;
    upstreamStatus?: number;
  }
): Response {
  const traceId = createTraceId();
  const rawMessage = err instanceof Error ? err.message : String(err);
  const rawName = err instanceof Error ? err.name : 'Error';
  const lower = `${rawName} ${rawMessage}`.toLowerCase();

  let code: ApiErrorCode = 'AI_PROVIDER_ERROR';
  let status = 502;
  let publicMessage =
    'ارتباط با سرویس هوش مصنوعی با خطا مواجه شد. لطفاً لحظاتی دیگر دوباره تلاش کنید.';

  if (flags?.isNoActiveModel) {
    code = 'AI_UNAVAILABLE';
    status = 503;
    publicMessage =
      'سرویس هوش مصنوعی در حال حاضر در دسترس نیست. لطفاً کمی بعد دوباره تلاش کنید.';
  } else if (flags?.isRateLimit || flags?.isQuota) {
    code = 'AI_QUOTA_EXCEEDED';
    status = 429;
    publicMessage =
      'سقف موقت درخواست سرویس هوش مصنوعی تکمیل شده است. لطفاً چند لحظه صبر کنید و دوباره تلاش نمایید.';
  } else if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('abort')
  ) {
    code = 'AI_TIMEOUT';
    status = 503;
    publicMessage =
      'پاسخ‌دهی سرویس هوش مصنوعی بیش از حد معمول طول کشید. لطفاً دوباره تلاش کنید.';
  }

  const provider = flags?.provider ? sanitizeForLog(flags.provider) : 'unknown';
  const upstreamStatus =
    typeof flags?.upstreamStatus === 'number'
      ? flags.upstreamStatus
      : /\b(400|401|403|404|408|429|500|502|503|504)\b/.exec(rawMessage)?.[1] || 'unknown';

  // Log ONLY structured safe metadata (never raw upstream error text with secrets/URLs)
  console.error(
    `[${contextTag}] traceId=${traceId} code=${code} status=${status} provider=${provider} upstreamStatus=${upstreamStatus} errorType=${rawName || 'Error'}`
  );

  return sendError(res, status, code, publicMessage, { traceId });
}
