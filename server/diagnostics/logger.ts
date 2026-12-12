import { randomUUID } from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { sendBaleMessage } from '../bale/client';
import {
  DiagnosticEvent,
  DiagnosticErrorEvent,
} from '../../src/types/diagnostics';

export interface DiagnosticContext {
  buildId?: string;
  route?: string;
  browser?: string;
  os?: string;
  appMode?: 'standalone' | 'browser';
  secureContext?: boolean;
  serviceWorkerControlled?: boolean;
  authMethod?: 'otp' | 'password' | 'passkey' | 'registration';
  otpChannel?: 'both' | 'sms' | 'bale';
  smsResult?: 'sent' | 'simulated' | 'failed' | 'skipped';
  baleResult?: 'sent' | 'failed' | 'not_linked' | 'skipped';
}

export interface DiagnosticRecord {
  traceId: string;
  event: DiagnosticEvent;
  timestamp: string;
  httpStatus?: number;
  errorName?: string;
  errorCode?: string;
  context: DiagnosticContext;
}

export class DiagnosticsRepository {
  private readonly db: DatabaseSync;

  constructor(
    filePath =
      process.env.DIAGNOSTICS_DB_PATH?.trim() ||
      path.resolve(process.cwd(), 'data', 'diagnostics.sqlite')
  ) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS diagnostic_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        trace_id TEXT NOT NULL,
        event TEXT NOT NULL,
        severity TEXT NOT NULL,
        http_status INTEGER,
        error_name TEXT NOT NULL DEFAULT '',
        error_code TEXT NOT NULL DEFAULT '',
        context_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_diagnostic_events_created_at
        ON diagnostic_events(created_at);
      CREATE INDEX IF NOT EXISTS idx_diagnostic_events_trace_id
        ON diagnostic_events(trace_id);
    `);
  }

  save(record: DiagnosticRecord): void {
    const isError = isDiagnosticErrorEvent(record.event);
    this.db
      .prepare(
        `INSERT INTO diagnostic_events
          (created_at, trace_id, event, severity, http_status, error_name, error_code, context_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.timestamp,
        record.traceId,
        record.event,
        isError ? 'error' : 'info',
        record.httpStatus ?? null,
        record.errorName || '',
        record.errorCode || '',
        JSON.stringify(record.context)
      );
    this.db.exec(`
      DELETE FROM diagnostic_events
      WHERE julianday(created_at) < julianday('now', '-30 days');
      DELETE FROM diagnostic_events
      WHERE id NOT IN (
        SELECT id FROM diagnostic_events ORDER BY id DESC LIMIT 5000
      );
    `);
  }

  close(): void {
    this.db.close();
  }
}

function isDiagnosticErrorEvent(event: DiagnosticEvent): event is DiagnosticErrorEvent {
  return (
    event.endsWith('.failed') ||
    event.endsWith('.error') ||
    event === 'client.unhandled_rejection' ||
    event === 'server.otp.send.partial_failure'
  );
}

function getRepository(): DiagnosticsRepository {
  if (!repository) repository = new DiagnosticsRepository();
  return repository;
}

let repository: DiagnosticsRepository | null = null;
let notificationWindowStartedAt = 0;
let notificationsSent = 0;

export function getDiagnosticsRepository(): DiagnosticsRepository {
  return getRepository();
}

export function closeDiagnosticsRepository(): void {
  repository?.close();
  repository = null;
}

export function isDiagnosticsEnabled(): boolean {
  return process.env.DIAGNOSTICS_ENABLED?.trim().toLowerCase() === 'true';
}

export function createDiagnosticRecord(
  input: Omit<DiagnosticRecord, 'timestamp'> & { timestamp?: string }
): DiagnosticRecord {
  return {
    ...input,
    timestamp: input.timestamp || new Date().toISOString(),
  };
}

export function recordDiagnostic(record: DiagnosticRecord): void {
  if (!isDiagnosticsEnabled()) return;
  const isError = isDiagnosticErrorEvent(record.event);
  getRepository().save(record);
  const log = JSON.stringify({
    ...record,
    severity: isError ? 'error' : 'info',
  });
  if (isError) console.error(log);
  else console.info(log);
}

export function reportServerDiagnostic(
  input: Omit<DiagnosticRecord, 'timestamp'>
): void {
  if (!isDiagnosticsEnabled()) return;
  const record = createDiagnosticRecord(input);
  try {
    recordDiagnostic(record);
  } catch (error) {
    console.error(
      'Failed to persist server diagnostic event:',
      error instanceof Error ? error.name : 'UnknownError'
    );
    return;
  }
  void notifyDeveloperOfDiagnostic(record).catch((error: unknown) => {
    console.error(
      'Failed to send server diagnostic notification to Bale:',
      error instanceof Error ? error.name : 'UnknownError'
    );
  });
}

export async function notifyDeveloperOfDiagnostic(
  record: DiagnosticRecord
): Promise<void> {
  if (!isDiagnosticsEnabled() || !isDiagnosticErrorEvent(record.event)) return;
  const now = Date.now();
  if (now - notificationWindowStartedAt >= 60_000) {
    notificationWindowStartedAt = now;
    notificationsSent = 0;
  }
  if (notificationsSent >= 10) {
    console.warn('Diagnostics notification skipped: per-minute Bale limit reached.');
    return;
  }
  const chatId = process.env.BALE_DIAGNOSTICS_CHAT_ID?.trim() || '';
  if (!/^\d{1,32}$/.test(chatId)) {
    console.warn('Diagnostics notification skipped: Bale developer chat ID is not configured.');
    return;
  }

  const context = record.context;
  const lines = [
    'خطای تشخیصی سامانه اشراق',
    `رویداد: ${record.event}`,
    `زمان: ${record.timestamp}`,
    `شناسه پیگیری: ${record.traceId}`,
    context.buildId ? `نسخه: ${context.buildId}` : '',
    context.route ? `صفحه: ${context.route}` : '',
    context.browser ? `مرورگر: ${context.browser}` : '',
    context.os ? `سیستم‌عامل: ${context.os}` : '',
    context.appMode ? `حالت برنامه: ${context.appMode}` : '',
    context.otpChannel ? `کانال درخواست: ${context.otpChannel}` : '',
    context.smsResult ? `نتیجه پیامک: ${context.smsResult}` : '',
    context.baleResult ? `نتیجه بله: ${context.baleResult}` : '',
    record.errorName ? `نوع خطا: ${record.errorName}` : '',
    record.errorCode ? `کد خطا: ${record.errorCode}` : '',
    record.httpStatus ? `وضعیت HTTP: ${record.httpStatus}` : '',
  ].filter(Boolean);

  notificationsSent += 1;
  await sendBaleMessage(chatId, lines.join('\n'));
}

export function makeTraceId(candidate?: string): string {
  return candidate &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate)
    ? candidate
    : randomUUID();
}
