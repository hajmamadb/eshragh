import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  AiApiMode,
  AiModelCreateInput,
  AiModelProvider,
  AiModelPublicConfig,
  AiModelsSummary,
  AiModelUpdateInput,
  GAPGPT_DEFAULT_BASE_URL,
  ISMC_DEFAULT_BASE_URL,
} from '../../src/types/ai-model';

export interface AiModelRecord {
  id: string;
  name: string;
  provider: AiModelProvider;
  modelId: string;
  baseUrl: string;
  apiMode: AiApiMode;
  apiKey: string;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  temperature: number;
  maxTokens: number;
  supportsVision: boolean;
  supportsJsonMode: boolean;
  disableThinking: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string | null;
}

const VALID_PROVIDERS = new Set<AiModelProvider>(['gapgpt', 'openai', 'ismc', 'custom']);
const VALID_API_MODES = new Set<AiApiMode>(['chat_completions', 'responses']);

export function maskApiKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key) return '';
  if (key.length <= 8) return `${key.slice(0, 2)}••••`;
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('آدرس پایه (Base URL) باید با https:// یا http:// شروع شود.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('فرمت آدرس پایه (Base URL) معتبر نیست.');
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw new Error('پروتکل آدرس پایه باید http یا https باشد.');
  }
  return trimmed;
}

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function toPublicConfig(record: AiModelRecord): AiModelPublicConfig {
  return {
    id: record.id,
    name: record.name,
    provider: record.provider,
    modelId: record.modelId,
    baseUrl: record.baseUrl,
    apiMode: record.apiMode,
    hasApiKey: record.apiKey.trim().length > 0,
    apiKeyMasked: maskApiKey(record.apiKey),
    enabled: record.enabled,
    isDefault: record.isDefault,
    priority: record.priority,
    temperature: record.temperature,
    maxTokens: record.maxTokens,
    supportsVision: record.supportsVision,
    supportsJsonMode: record.supportsJsonMode,
    disableThinking: record.disableThinking,
    notes: record.notes,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastTestedAt: record.lastTestedAt,
    lastTestStatus: record.lastTestStatus,
    lastTestMessage: record.lastTestMessage,
  };
}

function rowToRecord(row: Record<string, unknown>): AiModelRecord {
  const rawProvider = String(row.provider || 'custom') as AiModelProvider;
  const rawApiMode = String(row.api_mode || 'chat_completions') as AiApiMode;
  const rawTestStatus = row.last_test_status ? String(row.last_test_status) : null;

  return {
    id: String(row.id),
    name: String(row.name || ''),
    provider: VALID_PROVIDERS.has(rawProvider) ? rawProvider : 'custom',
    modelId: String(row.model_id || ''),
    baseUrl: String(row.base_url || ''),
    apiMode: VALID_API_MODES.has(rawApiMode) ? rawApiMode : 'chat_completions',
    apiKey: String(row.api_key || ''),
    enabled: Number(row.enabled) === 1,
    isDefault: Number(row.is_default) === 1,
    priority: Number(row.priority ?? 100),
    temperature: Number(row.temperature ?? 0.2),
    maxTokens: Number(row.max_tokens ?? 2048),
    supportsVision: Number(row.supports_vision) === 1,
    supportsJsonMode: Number(row.supports_json_mode) === 1,
    disableThinking: Number(row.disable_thinking) === 1,
    notes: String(row.notes || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    lastTestStatus:
      rawTestStatus === 'ok' || rawTestStatus === 'error' ? rawTestStatus : null,
    lastTestMessage: row.last_test_message ? String(row.last_test_message) : null,
  };
}

export class AiModelsRepository {
  private readonly db: DatabaseSync;

  constructor(dbFilePath?: string) {
    const targetPath =
      dbFilePath || path.resolve(process.cwd(), 'data', 'ai-models.sqlite');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    this.db = new DatabaseSync(targetPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.initSchema();
    this.ensureSeeded();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ai_models_meta (
        meta_key TEXT PRIMARY KEY,
        meta_value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_models (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'gapgpt',
        model_id TEXT NOT NULL,
        base_url TEXT NOT NULL,
        api_mode TEXT NOT NULL DEFAULT 'chat_completions',
        api_key TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        is_default INTEGER NOT NULL DEFAULT 0,
        priority INTEGER NOT NULL DEFAULT 100,
        temperature REAL NOT NULL DEFAULT 0.2,
        max_tokens INTEGER NOT NULL DEFAULT 2048,
        supports_vision INTEGER NOT NULL DEFAULT 1,
        supports_json_mode INTEGER NOT NULL DEFAULT 1,
        disable_thinking INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_tested_at TEXT,
        last_test_status TEXT,
        last_test_message TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_ai_models_order
        ON ai_models (is_default DESC, enabled DESC, priority ASC, created_at ASC);
    `);
  }

  private ensureSeeded(): void {
    const seeded = this.db
      .prepare('SELECT meta_value FROM ai_models_meta WHERE meta_key = ?')
      .get('seeded_v1') as { meta_value?: string } | undefined;

    if (seeded) return;

    const now = new Date().toISOString();
    const envGapgptKey = (
      process.env.GAPGPT_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim() ||
      ''
    );
    const envGapgptBase = (
      process.env.GAPGPT_BASE_URL?.trim() || GAPGPT_DEFAULT_BASE_URL
    ).replace(/\/+$/, '');
    const envGapgptModel = process.env.GAPGPT_DEFAULT_MODEL?.trim() || 'gpt-4o-mini';

    const envIsmcKey = process.env.ISMC_AI_API_KEY?.trim();
    const ismcKey = envIsmcKey && envIsmcKey !== 'MY_ISMC_AI_API_KEY' ? envIsmcKey : '';
    const ismcBase = (
      process.env.ISMC_AI_BASE_URL?.trim() || ISMC_DEFAULT_BASE_URL
    ).replace(/\/+$/, '');

    const hasGapgptKey = envGapgptKey.length > 0 && envGapgptKey !== 'MY_GAPGPT_API_KEY';

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const insert = this.db.prepare(`
        INSERT OR IGNORE INTO ai_models (
          id, name, provider, model_id, base_url, api_mode, api_key,
          enabled, is_default, priority, temperature, max_tokens,
          supports_vision, supports_json_mode, disable_thinking, notes,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      // Primary GapGPT v2 model (OpenAI-compatible)
      insert.run(
        'gapgpt-primary',
        `گپ‌جی‌پی‌تی — ${envGapgptModel}`,
        'gapgpt',
        envGapgptModel,
        envGapgptBase,
        'chat_completions',
        hasGapgptKey ? envGapgptKey : '',
        1,
        1,
        10,
        0.2,
        2048,
        1,
        1,
        0,
        'مدل اصلی پلتفرم گپ‌جی‌پی‌تی (نسخه ۲ — سازگار با استاندارد OpenAI API). کلید API را از پنل gapgpt.ir/platform-v2 دریافت و در همین بخش ثبت کنید.',
        now,
        now
      );

      // Legacy ISMC qwen38 — explicitly DISABLED by default
      insert.run(
        'ismc-qwen38',
        'ISMC — qwen38 (غیرفعال)',
        'ismc',
        process.env.ISMC_AI_MODEL?.trim() || 'qwen38',
        ismcBase,
        'chat_completions',
        ismcKey,
        0,
        0,
        90,
        0.2,
        1400,
        0,
        0,
        1,
        'مدل پیشین ISMC (دارای محدودیت ۳۰۰۰ توکن در دقیقه) — به‌صورت پیش‌فرض غیرفعال شده است.',
        now,
        now
      );

      this.db
        .prepare(
          'INSERT OR REPLACE INTO ai_models_meta (meta_key, meta_value) VALUES (?, ?)'
        )
        .run('seeded_v1', now);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public listRecords(): AiModelRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM ai_models
         ORDER BY is_default DESC, enabled DESC, priority ASC, created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(rowToRecord);
  }

  public listPublicModels(): AiModelPublicConfig[] {
    return this.listRecords().map(toPublicConfig);
  }

  public getSummary(records?: AiModelRecord[]): AiModelsSummary {
    const list = records ?? this.listRecords();
    const enabled = list.filter((m) => m.enabled);
    const ready = enabled.filter((m) => m.apiKey.trim().length > 0);
    const defaultActive =
      ready.find((m) => m.isDefault) ||
      ready[0] ||
      enabled.find((m) => m.isDefault) ||
      null;
    const qwen38Enabled = list.some(
      (m) => m.enabled && m.modelId.trim().toLowerCase() === 'qwen38'
    );

    return {
      totalCount: list.length,
      enabledCount: enabled.length,
      readyCount: ready.length,
      defaultModelId: defaultActive ? defaultActive.modelId : null,
      defaultModelName: defaultActive ? defaultActive.name : null,
      defaultProvider: defaultActive ? defaultActive.provider : null,
      qwen38Enabled,
    };
  }

  public getRecordById(id: string): AiModelRecord | null {
    const row = this.db
      .prepare('SELECT * FROM ai_models WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? rowToRecord(row) : null;
  }

  public getActiveModels(preferredIdOrModel?: string): AiModelRecord[] {
    const ready = this.listRecords().filter(
      (m) => m.enabled && m.apiKey.trim().length > 0
    );
    if (!preferredIdOrModel || preferredIdOrModel === 'auto') {
      return ready;
    }
    const target = preferredIdOrModel.trim().toLowerCase();
    const exactIndex = ready.findIndex(
      (m) =>
        m.id.toLowerCase() === target ||
        m.modelId.toLowerCase() === target
    );
    if (exactIndex > 0) {
      const copy = [...ready];
      const [picked] = copy.splice(exactIndex, 1);
      copy.unshift(picked);
      return copy;
    }
    return ready;
  }

  public createModel(input: AiModelCreateInput): AiModelPublicConfig {
    const name = String(input.name || '').trim().slice(0, 120);
    const modelId = String(input.modelId || '').trim().slice(0, 120);
    if (!name) {
      throw new Error('عنوان نمایشی مدل الزامی است.');
    }
    if (!modelId) {
      throw new Error('شناسه مدل (Model ID) الزامی است.');
    }
    const provider: AiModelProvider = VALID_PROVIDERS.has(input.provider)
      ? input.provider
      : 'gapgpt';
    const baseUrl = normalizeBaseUrl(
      input.baseUrl || (provider === 'gapgpt' ? GAPGPT_DEFAULT_BASE_URL : '')
    );
    const apiMode: AiApiMode =
      input.apiMode && VALID_API_MODES.has(input.apiMode)
        ? input.apiMode
        : 'chat_completions';
    const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    const enabled = input.enabled !== undefined ? Boolean(input.enabled) : true;
    const isDefault = enabled && Boolean(input.isDefault);
    const priority = Math.round(clampNumber(input.priority, 50, 1, 999));
    const temperature = Number(clampNumber(input.temperature, 0.2, 0, 2).toFixed(2));
    const maxTokens = Math.round(clampNumber(input.maxTokens, 2048, 128, 32768));
    const supportsVision =
      input.supportsVision !== undefined ? Boolean(input.supportsVision) : true;
    const supportsJsonMode =
      input.supportsJsonMode !== undefined ? Boolean(input.supportsJsonMode) : true;
    const disableThinking = Boolean(input.disableThinking);
    const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';

    const id = `ai-${provider}-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (isDefault) {
        this.db.exec('UPDATE ai_models SET is_default = 0');
      }
      this.db
        .prepare(
          `INSERT INTO ai_models (
            id, name, provider, model_id, base_url, api_mode, api_key,
            enabled, is_default, priority, temperature, max_tokens,
            supports_vision, supports_json_mode, disable_thinking, notes,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          name,
          provider,
          modelId,
          baseUrl,
          apiMode,
          apiKey,
          enabled ? 1 : 0,
          isDefault ? 1 : 0,
          priority,
          temperature,
          maxTokens,
          supportsVision ? 1 : 0,
          supportsJsonMode ? 1 : 0,
          disableThinking ? 1 : 0,
          notes,
          now,
          now
        );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const created = this.getRecordById(id);
    if (!created) {
      throw new Error('خطا در ذخیره مدل جدید در دیتابیس.');
    }
    return toPublicConfig(created);
  }

  public updateModel(id: string, patch: AiModelUpdateInput): AiModelPublicConfig | null {
    const existing = this.getRecordById(id);
    if (!existing) return null;

    const name =
      patch.name !== undefined ? String(patch.name).trim().slice(0, 120) : existing.name;
    if (!name) {
      throw new Error('عنوان نمایشی مدل نمی‌تواند خالی باشد.');
    }
    const modelId =
      patch.modelId !== undefined
        ? String(patch.modelId).trim().slice(0, 120)
        : existing.modelId;
    if (!modelId) {
      throw new Error('شناسه مدل (Model ID) نمی‌تواند خالی باشد.');
    }
    const provider: AiModelProvider =
      patch.provider && VALID_PROVIDERS.has(patch.provider)
        ? patch.provider
        : existing.provider;
    const baseUrl =
      patch.baseUrl !== undefined ? normalizeBaseUrl(patch.baseUrl) : existing.baseUrl;
    const apiMode: AiApiMode =
      patch.apiMode && VALID_API_MODES.has(patch.apiMode)
        ? patch.apiMode
        : existing.apiMode;

    let apiKey = existing.apiKey;
    if (patch.clearApiKey) {
      apiKey = '';
    } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim().length > 0) {
      apiKey = patch.apiKey.trim();
    }

    const enabled = patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled;
    let isDefault =
      patch.isDefault !== undefined ? Boolean(patch.isDefault) : existing.isDefault;
    if (!enabled) {
      isDefault = false;
    }

    const priority =
      patch.priority !== undefined
        ? Math.round(clampNumber(patch.priority, existing.priority, 1, 999))
        : existing.priority;
    const temperature =
      patch.temperature !== undefined
        ? Number(clampNumber(patch.temperature, existing.temperature, 0, 2).toFixed(2))
        : existing.temperature;
    const maxTokens =
      patch.maxTokens !== undefined
        ? Math.round(clampNumber(patch.maxTokens, existing.maxTokens, 128, 32768))
        : existing.maxTokens;
    const supportsVision =
      patch.supportsVision !== undefined
        ? Boolean(patch.supportsVision)
        : existing.supportsVision;
    const supportsJsonMode =
      patch.supportsJsonMode !== undefined
        ? Boolean(patch.supportsJsonMode)
        : existing.supportsJsonMode;
    const disableThinking =
      patch.disableThinking !== undefined
        ? Boolean(patch.disableThinking)
        : existing.disableThinking;
    const notes =
      patch.notes !== undefined
        ? String(patch.notes).trim().slice(0, 500)
        : existing.notes;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (isDefault) {
        this.db.exec('UPDATE ai_models SET is_default = 0');
      }
      this.db
        .prepare(
          `UPDATE ai_models SET
            name = ?, provider = ?, model_id = ?, base_url = ?, api_mode = ?, api_key = ?,
            enabled = ?, is_default = ?, priority = ?, temperature = ?, max_tokens = ?,
            supports_vision = ?, supports_json_mode = ?, disable_thinking = ?, notes = ?,
            updated_at = ?
          WHERE id = ?`
        )
        .run(
          name,
          provider,
          modelId,
          baseUrl,
          apiMode,
          apiKey,
          enabled ? 1 : 0,
          isDefault ? 1 : 0,
          priority,
          temperature,
          maxTokens,
          supportsVision ? 1 : 0,
          supportsJsonMode ? 1 : 0,
          disableThinking ? 1 : 0,
          notes,
          now,
          id
        );

      // If previous default was disabled, promote next enabled model with key (if any)
      if (existing.isDefault && !isDefault) {
        this.promoteFallbackDefault(id);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updated = this.getRecordById(id);
    return updated ? toPublicConfig(updated) : null;
  }

  public setDefaultModel(id: string): AiModelPublicConfig | null {
    const existing = this.getRecordById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('UPDATE ai_models SET is_default = 0');
      this.db
        .prepare(
          'UPDATE ai_models SET is_default = 1, enabled = 1, updated_at = ? WHERE id = ?'
        )
        .run(now, id);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    const updated = this.getRecordById(id);
    return updated ? toPublicConfig(updated) : null;
  }

  public deleteModel(id: string): boolean {
    const existing = this.getRecordById(id);
    if (!existing) return false;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM ai_models WHERE id = ?').run(id);
      if (existing.isDefault) {
        this.promoteFallbackDefault(id);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return true;
  }

  public recordTestResult(
    id: string,
    status: 'ok' | 'error',
    message: string
  ): AiModelPublicConfig | null {
    const existing = this.getRecordById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE ai_models
         SET last_tested_at = ?, last_test_status = ?, last_test_message = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(now, status, message.slice(0, 320), now, id);
    const updated = this.getRecordById(id);
    return updated ? toPublicConfig(updated) : null;
  }

  private promoteFallbackDefault(excludeId: string): void {
    const candidate = this.db
      .prepare(
        `SELECT id FROM ai_models
         WHERE id != ? AND enabled = 1
         ORDER BY CASE WHEN TRIM(api_key) != '' THEN 0 ELSE 1 END, priority ASC, created_at ASC
         LIMIT 1`
      )
      .get(excludeId) as { id?: string } | undefined;
    if (candidate?.id) {
      this.db
        .prepare('UPDATE ai_models SET is_default = 1 WHERE id = ?')
        .run(candidate.id);
    }
  }
}

let singletonRepo: AiModelsRepository | null = null;

export function getAiModelsRepository(): AiModelsRepository {
  if (!singletonRepo) {
    singletonRepo = new AiModelsRepository();
  }
  return singletonRepo;
}
