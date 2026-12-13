import {
  DiagnosticEvent,
} from '../types/diagnostics';

export interface DiagnosticOptions {
  traceId?: string;
  httpStatus?: number;
  errorName?: string;
  errorCode?: string;
  authMethod?: 'otp' | 'password' | 'passkey' | 'registration';
  otpChannel?: 'both' | 'sms' | 'bale';
  route?: string;
}

const isEnabled = Boolean(
  import.meta.env?.DEV || import.meta.env?.VITE_DIAGNOSTICS_ENABLED === 'true'
);
let traceId: string | null = null;
let globalHandlersInstalled = false;

function getTraceId(): string {
  if (traceId) return traceId;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    traceId = crypto.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined') {
      crypto.getRandomValues(bytes);
    } else {
      bytes.forEach((_value, index) => {
        bytes[index] = Math.floor(Math.random() * 256);
      });
    }
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    traceId = [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
  }
  return traceId;
}

function getBrowser(): string {
  const ua = navigator.userAgent;
  const match =
    ua.match(/Edg\/(\d+)/) ||
    ua.match(/SamsungBrowser\/(\d+)/) ||
    ua.match(/CriOS\/(\d+)/) ||
    ua.match(/Chrome\/(\d+)/) ||
    ua.match(/Firefox\/(\d+)/) ||
    ua.match(/Version\/(\d+).*Safari/);
  const name = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('SamsungBrowser/')
      ? 'Samsung Internet'
      : ua.includes('CriOS/')
        ? 'Chrome iOS'
        : ua.includes('Chrome/')
          ? 'Chrome'
          : ua.includes('Firefox/')
            ? 'Firefox'
            : ua.includes('Safari/')
              ? 'Safari'
              : 'Other';
  return `${name}${match?.[1] ? ` ${match[1]}` : ''}`;
}

function getOperatingSystem(): string {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Other';
}

function getRoute(): string {
  const knownRoutes = new Set([
    '/',
    '/login',
    '/auth',
    '/my-page',
    '/security-setup',
  ]);
  return knownRoutes.has(window.location.pathname)
    ? window.location.pathname
    : '/other';
}

export function getDiagnosticRequestHeaders(): Record<string, string> {
  return isEnabled ? { 'X-Diagnostic-Id': getTraceId() } : {};
}

export function reportDiagnosticEvent(
  event: DiagnosticEvent,
  options: DiagnosticOptions = {}
): void {
  if (!isEnabled || typeof window === 'undefined') return;

  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean(
      (navigator as Navigator & { standalone?: boolean }).standalone
    );
  const context = {
    buildId:
      typeof __APP_BUILD_ID__ === 'undefined'
        ? 'development'
        : __APP_BUILD_ID__,
    route: options.route || getRoute(),
    browser: getBrowser(),
    os: getOperatingSystem(),
    appMode: standalone ? 'standalone' : 'browser',
    secureContext: window.isSecureContext,
    serviceWorkerControlled:
      'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller),
    ...(options.authMethod ? { authMethod: options.authMethod } : {}),
    ...(options.otpChannel ? { otpChannel: options.otpChannel } : {}),
  };
  const payload = {
    event,
    traceId: options.traceId || getTraceId(),
    ...(options.httpStatus ? { httpStatus: options.httpStatus } : {}),
    ...(options.errorName ? { errorName: options.errorName } : {}),
    ...(options.errorCode ? { errorCode: options.errorCode } : {}),
    context,
  };

  void fetch('/api/diagnostics', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Diagnostic-Id': payload.traceId,
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
    keepalive: true,
  }).catch((error: unknown) => {
    if (import.meta.env.DEV) {
      console.warn('Sending diagnostics to the server failed.', error);
    }
  });
}

export function installGlobalDiagnosticHandlers(): void {
  if (!isEnabled || globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;
  window.addEventListener('error', (event) => {
    reportDiagnosticEvent('client.error', {
      errorName:
        event.error instanceof Error ? event.error.name : 'WindowError',
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportDiagnosticEvent('client.unhandled_rejection', {
      errorName:
        event.reason instanceof Error
          ? event.reason.name
          : 'UnhandledRejection',
    });
  });
}
