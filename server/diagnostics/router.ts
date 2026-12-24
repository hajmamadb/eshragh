import express from 'express';
import {
  DiagnosticContext,
  createDiagnosticRecord,
  isDiagnosticsEnabled,
  makeTraceId,
  notifyDeveloperOfDiagnostic,
  recordDiagnostic,
} from './logger';
import { isDiagnosticEvent } from '../../src/types/diagnostics';
import { sendError, sendInternalError } from '../http/response';

type JsonRecord = Record<string, unknown>;

const requestCounts = new Map<string, { startedAt: number; count: number }>();
const MAX_EVENTS_PER_MINUTE_PER_IP = 20;
const MAX_TRACKED_IPS = 5000;

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function validString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function safePath(value: unknown): string | undefined {
  if (!validString(value, 120) || !value.startsWith('/') || value.includes('?')) {
    return undefined;
  }
  return value.replace(/[^A-Za-z0-9/_-]/g, '').slice(0, 120);
}

function safeContext(value: unknown): DiagnosticContext {
  const context = asRecord(value);
  if (!context) return {};
  const authMethod: DiagnosticContext['authMethod'] =
    context.authMethod === 'otp' ||
    context.authMethod === 'password' ||
    context.authMethod === 'passkey' ||
    context.authMethod === 'registration'
      ? context.authMethod
      : undefined;
  const appMode: DiagnosticContext['appMode'] =
    context.appMode === 'standalone' || context.appMode === 'browser'
      ? context.appMode
      : undefined;
  return {
    buildId: validString(context.buildId, 80)
      ? context.buildId.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 80)
      : undefined,
    route: safePath(context.route),
    browser: validString(context.browser, 80)
      ? context.browser.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, 80)
      : undefined,
    os: validString(context.os, 40)
      ? context.os.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, 40)
      : undefined,
    appMode,
    secureContext:
      typeof context.secureContext === 'boolean' ? context.secureContext : undefined,
    serviceWorkerControlled:
      typeof context.serviceWorkerControlled === 'boolean'
        ? context.serviceWorkerControlled
        : undefined,
    authMethod,
    otpChannel:
      context.otpChannel === 'both' ||
      context.otpChannel === 'sms' ||
      context.otpChannel === 'bale'
        ? context.otpChannel
        : undefined,
    smsResult:
      context.smsResult === 'sent' ||
      context.smsResult === 'simulated' ||
      context.smsResult === 'failed' ||
      context.smsResult === 'skipped'
        ? context.smsResult
        : undefined,
    baleResult:
      context.baleResult === 'sent' ||
      context.baleResult === 'failed' ||
      context.baleResult === 'not_linked' ||
      context.baleResult === 'skipped'
        ? context.baleResult
        : undefined,
  };
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  if (requestCounts.size >= MAX_TRACKED_IPS && !requestCounts.has(ip)) {
    for (const [trackedIp, state] of requestCounts) {
      if (now - state.startedAt >= 60_000) requestCounts.delete(trackedIp);
    }
    if (requestCounts.size >= MAX_TRACKED_IPS) return true;
  }
  const state = requestCounts.get(ip);
  if (!state || now - state.startedAt >= 60_000) {
    requestCounts.set(ip, { startedAt: now, count: 1 });
    return false;
  }
  state.count += 1;
  return state.count > MAX_EVENTS_PER_MINUTE_PER_IP;
}

function safeName(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9]{0,49}$/.test(value)
    ? value
    : undefined;
}

function safeCode(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(value)
    ? value
    : undefined;
}

function validStatus(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599;
}

export function createDiagnosticsRouter(): express.Router {
  const router = express.Router();
  router.post('/', (req, res) => {
    if (!isDiagnosticsEnabled()) {
      sendError(res, 404, 'NOT_FOUND', 'سرویس ثبت رخداد عیب‌یابی غیرفعال است.');
      return;
    }
    if (isRateLimited(req.ip || 'unknown')) {
      sendError(res, 429, 'RATE_LIMITED', 'تعداد درخواست‌های ثبت رخداد بیش از حد مجاز است.');
      return;
    }

    const body = asRecord(req.body);
    if (
      !body ||
      !isDiagnosticEvent(body.event) ||
      body.event.startsWith('server.')
    ) {
      sendError(res, 400, 'VALIDATION_ERROR', 'ساختار رخداد عیب‌یابی معتبر نیست.');
      return;
    }

    const errorName = safeName(body.errorName);
    const errorCode = safeCode(body.errorCode);
    const record = createDiagnosticRecord({
      traceId: makeTraceId(
        typeof body.traceId === 'string' ? body.traceId : undefined
      ),
      event: body.event,
      httpStatus: validStatus(body.httpStatus) ? body.httpStatus : undefined,
      errorName,
      errorCode,
      context: safeContext(body.context),
    });

    try {
      recordDiagnostic(record);
    } catch (error) {
      sendInternalError(res, error, 'خطا در ثبت رخداد عیب‌یابی.', 'DIAGNOSTICS');
      return;
    }

    res.status(202).json({ ok: true });
    void notifyDeveloperOfDiagnostic(record).catch((error: unknown) => {
      console.error(
        'Failed to send diagnostic notification to Bale:',
        error instanceof Error ? error.name : 'UnknownError'
      );
    });
  });
  return router;
}
