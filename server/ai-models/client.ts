import {
  AiApiMode,
  AiDiscoveredModel,
  AiModelProvider,
  AiModelTestResult,
} from '../../src/types/ai-model';
import { AiModelRecord, getAiModelsRepository, normalizeBaseUrl } from './database';

export interface ActiveAiJsonCallResult {
  parsed: Record<string, unknown>;
  modelId: string;
  modelName: string;
  provider: AiModelProvider;
  apiModeUsed: AiApiMode;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export class NoActiveAiModelError extends Error {
  public readonly code = 'NO_ACTIVE_AI_MODEL';
  constructor(message?: string) {
    super(
      message ||
        'هیچ مدل هوش مصنوعی فعال با کلید API معتبر تنظیم نشده است (مدل qwen38 غیرفعال شده است). لطفاً از داشبورد مدیریت ← تنظیمات مدل‌های هوش مصنوعی، یک مدل گپ‌جی‌پی‌تی اضافه و فعال کنید.'
    );
    this.name = 'NoActiveAiModelError';
  }
}

export class AiRateLimitError extends Error {
  public readonly code = 'AI_RATE_LIMIT';
  constructor(message?: string) {
    super(
      message ||
        'سقف موقت درخواست یا توکن سرویس هوش مصنوعی پر شده است. لطفاً چند ثانیه صبر کنید و مجدداً تلاش نمایید.'
    );
    this.name = 'AiRateLimitError';
  }
}

export function isNoActiveAiModelError(err: unknown): boolean {
  return (
    err instanceof NoActiveAiModelError ||
    (err instanceof Error && err.message.includes('NO_ACTIVE_AI_MODEL'))
  );
}

export function isAiRateLimitError(err: unknown): boolean {
  if (err instanceof AiRateLimitError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('AI_RATE_LIMIT') ||
    msg.includes('ISMC_RATE_LIMIT') ||
    msg.includes('throttling_error') ||
    msg.includes('Rate limit exceeded') ||
    msg.includes('کد وضعیت 429')
  );
}

export function extractJsonObjectFromModelText(raw: string): Record<string, unknown> | null {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const cleaned = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const val = JSON.parse(cleaned);
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return val as Record<string, unknown>;
    }
  } catch {
    // Fall through to bracket slicing
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const val = JSON.parse(cleaned.slice(start, end + 1));
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        return val as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

const modelRateLimitResetMap = new Map<string, number>();

function parseRateLimitWaitMs(textBody: string, headers: Headers): number {
  const retryAfterRaw = headers.get('retry-after')?.trim();
  if (retryAfterRaw && /^\d+(?:\.\d+)?$/.test(retryAfterRaw)) {
    const sec = Number(retryAfterRaw);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(45000, Math.max(2000, Math.ceil(sec * 1000) + 500));
    }
  }
  const resetMatch = textBody.match(
    /Limit resets at:\s*(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*UTC/i
  );
  if (resetMatch) {
    const resetMs = Date.parse(`${resetMatch[1]}T${resetMatch[2]}Z`);
    if (Number.isFinite(resetMs)) {
      const diff = resetMs - Date.now() + 1200;
      return Math.min(45000, Math.max(2000, diff));
    }
  }
  return 5000;
}

function buildEndpointCandidates(baseUrl: string, suffix: string): string[] {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanSuffix = suffix.replace(/^\/+/, '');
  if (cleanBase.endsWith('/v1')) {
    return [`${cleanBase}/${cleanSuffix}`];
  }
  return [`${cleanBase}/${cleanSuffix}`, `${cleanBase}/v1/${cleanSuffix}`];
}

function extractTextFromResponsesApi(jsonBody: Record<string, unknown>): string {
  if (typeof jsonBody.output_text === 'string' && jsonBody.output_text.trim()) {
    return jsonBody.output_text;
  }
  if (Array.isArray(jsonBody.output)) {
    const chunks: string[] = [];
    for (const item of jsonBody.output) {
      if (!item || typeof item !== 'object') continue;
      const content = (item as { content?: unknown }).content;
      if (Array.isArray(content)) {
        for (const part of content) {
          if (!part || typeof part !== 'object') continue;
          const text = (part as { text?: unknown }).text;
          if (typeof text === 'string' && text.trim()) {
            chunks.push(text);
          }
        }
      }
    }
    if (chunks.length > 0) {
      return chunks.join('\n');
    }
  }
  // Fallback if gateway returned chat completions structure
  const choices = jsonBody.choices as
    | Array<{ message?: { content?: string } }>
    | undefined;
  return choices?.[0]?.message?.content || '';
}

function extractUsage(
  jsonBody: Record<string, unknown>
): ActiveAiJsonCallResult['usage'] {
  const usage = jsonBody.usage as Record<string, unknown> | undefined;
  if (!usage || typeof usage !== 'object') return undefined;
  const promptTokens =
    typeof usage.prompt_tokens === 'number'
      ? usage.prompt_tokens
      : typeof usage.input_tokens === 'number'
      ? usage.input_tokens
      : undefined;
  const completionTokens =
    typeof usage.completion_tokens === 'number'
      ? usage.completion_tokens
      : typeof usage.output_tokens === 'number'
      ? usage.output_tokens
      : undefined;
  const totalTokens =
    typeof usage.total_tokens === 'number'
      ? usage.total_tokens
      : promptTokens !== undefined && completionTokens !== undefined
      ? promptTokens + completionTokens
      : undefined;
  return { promptTokens, completionTokens, totalTokens };
}

async function callSingleModelChatCompletions(
  model: AiModelRecord,
  systemInstruction: string,
  userPrompt: string,
  screenshot?: { mimeType: string; data: string } | null,
  options?: { maxTokens?: number; timeoutMs?: number }
): Promise<ActiveAiJsonCallResult> {
  const candidateUrls = buildEndpointCandidates(model.baseUrl, 'chat/completions');
  const maxTokens = options?.maxTokens
    ? Math.min(options.maxTokens, model.maxTokens)
    : model.maxTokens;
  const timeoutMs = options?.timeoutMs ?? 55000;

  let activePrompt = userPrompt;
  let activeScreenshot = model.supportsVision ? screenshot ?? null : null;
  let useJsonResponseFormat = model.supportsJsonMode;
  let useMaxCompletionTokensParam = false;
  let endpointIndex = 0;
  let lastError = `پاسخی از مدل ${model.modelId} دریافت نشد.`;

  for (let attempt = 0; attempt < 4; attempt++) {
    const resetAt = modelRateLimitResetMap.get(model.id) || 0;
    const waitForWindow = resetAt - Date.now();
    if (waitForWindow > 0) {
      await new Promise((r) => setTimeout(r, Math.min(waitForWindow, 45000)));
    }

    const endpoint = candidateUrls[Math.min(endpointIndex, candidateUrls.length - 1)];
    const userContent:
      | string
      | Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        > = activeScreenshot
      ? [
          { type: 'text', text: activePrompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${activeScreenshot.mimeType};base64,${activeScreenshot.data}`,
            },
          },
        ]
      : activePrompt;

    const payload: Record<string, unknown> = {
      model: model.modelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userContent },
      ],
      stream: false,
    };

    if (useMaxCompletionTokensParam) {
      payload.max_completion_tokens = maxTokens;
    } else {
      payload.max_tokens = maxTokens;
      payload.temperature = model.temperature;
    }

    if (useJsonResponseFormat) {
      payload.response_format = { type: 'json_object' };
    }
    if (model.disableThinking) {
      payload.chat_template_kwargs = { enable_thinking: false };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${model.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 404 && endpointIndex < candidateUrls.length - 1) {
        endpointIndex += 1;
        continue;
      }

      const textBody = await response.text();
      if (response.status === 429) {
        const waitMs = parseRateLimitWaitMs(textBody, response.headers);
        modelRateLimitResetMap.set(model.id, Date.now() + waitMs);
        if (activeScreenshot) {
          activeScreenshot = null;
          activePrompt = `${activePrompt}\n[توجه: تصویر برای مدیریت محدودیت نرخ حذف شد؛ تحلیل را بر اساس متن انجام بده.]`;
        }
        if (attempt < 2) {
          console.warn(
            `[AI ${model.provider}/${model.modelId}] 429 rate-limited; waiting ${waitMs}ms before retry #${attempt + 1}`
          );
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        throw new AiRateLimitError(
          `سقف موقت درخواست یا توکن مدل ${model.modelId} (${model.provider}) پر شده است. لطفاً چند ثانیه بعد مجدداً تلاش کنید.`
        );
      }

      if (!response.ok) {
        // Handle gateways/models that reject response_format, max_tokens, temperature, or image_url
        if (response.status === 400 || response.status === 422) {
          if (useJsonResponseFormat && /response_format|json_object/i.test(textBody)) {
            useJsonResponseFormat = false;
            continue;
          }
          if (
            !useMaxCompletionTokensParam &&
            /max_completion_tokens|unsupported_parameter|temperature/i.test(textBody)
          ) {
            useMaxCompletionTokensParam = true;
            continue;
          }
          if (activeScreenshot) {
            activeScreenshot = null;
            activePrompt = `${activePrompt}\n\n[توجه: این مدل یا درگاه پردازش مستقیم تصویر را نپذیرفت؛ تحلیل را صرفاً بر اساس متن و لینک‌ها انجام بده.]`;
            continue;
          }
        }
        lastError = `کد وضعیت ${response.status} از ${model.modelId}: ${textBody.slice(0, 260)}`;
        throw new Error(lastError);
      }

      const jsonBody = JSON.parse(textBody) as Record<string, unknown>;
      const choices = jsonBody.choices as
        | Array<{ finish_reason?: string; message?: { content?: string } }>
        | undefined;
      const usage = extractUsage(jsonBody);
      console.log(
        `[AI ${model.provider}/${model.modelId}] mode=chat_completions finish=${choices?.[0]?.finish_reason ?? '?'} prompt=${usage?.promptTokens ?? '?'} completion=${usage?.completionTokens ?? '?'} total=${usage?.totalTokens ?? '?'}`
      );
      const content = choices?.[0]?.message?.content || '';
      const parsed = extractJsonObjectFromModelText(content);
      if (!parsed) {
        throw new Error(`خروجی مدل ${model.modelId} در قالب JSON معتبر نبود.`);
      }
      return {
        parsed,
        modelId: model.modelId,
        modelName: model.name,
        provider: model.provider,
        apiModeUsed: 'chat_completions',
        usage,
      };
    } catch (err) {
      if (err instanceof AiRateLimitError) {
        throw err;
      }
      lastError = err instanceof Error ? err.message : String(err);
      throw new Error(lastError);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

async function callSingleModelResponsesApi(
  model: AiModelRecord,
  systemInstruction: string,
  userPrompt: string,
  screenshot?: { mimeType: string; data: string } | null,
  options?: { maxTokens?: number; timeoutMs?: number }
): Promise<ActiveAiJsonCallResult> {
  const candidateUrls = buildEndpointCandidates(model.baseUrl, 'responses');
  const maxTokens = options?.maxTokens
    ? Math.min(options.maxTokens, model.maxTokens)
    : model.maxTokens;
  const timeoutMs = options?.timeoutMs ?? 55000;

  let activePrompt = userPrompt;
  let activeScreenshot = model.supportsVision ? screenshot ?? null : null;
  let endpointIndex = 0;

  for (let attempt = 0; attempt < 3; attempt++) {
    const endpoint = candidateUrls[Math.min(endpointIndex, candidateUrls.length - 1)];
    const inputPayload = activeScreenshot
      ? [
          {
            role: 'user',
            content: [
              { type: 'input_text', text: activePrompt },
              {
                type: 'input_image',
                image_url: `data:${activeScreenshot.mimeType};base64,${activeScreenshot.data}`,
              },
            ],
          },
        ]
      : activePrompt;

    const payload: Record<string, unknown> = {
      model: model.modelId,
      instructions: systemInstruction,
      input: inputPayload,
      max_output_tokens: maxTokens,
      temperature: model.temperature,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${model.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 404 && endpointIndex < candidateUrls.length - 1) {
        endpointIndex += 1;
        continue;
      }

      // If the gateway doesn't support /responses yet, fall back transparently to /chat/completions
      if (response.status === 404 || response.status === 405 || response.status === 501) {
        console.warn(
          `[AI ${model.provider}/${model.modelId}] /responses unavailable (${response.status}); falling back to /chat/completions`
        );
        return await callSingleModelChatCompletions(
          model,
          systemInstruction,
          userPrompt,
          screenshot,
          options
        );
      }

      const textBody = await response.text();
      if (response.status === 429) {
        const waitMs = parseRateLimitWaitMs(textBody, response.headers);
        modelRateLimitResetMap.set(model.id, Date.now() + waitMs);
        if (attempt < 1) {
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        throw new AiRateLimitError(
          `سقف موقت درخواست یا توکن مدل ${model.modelId} پر شده است. لطفاً چند ثانیه بعد مجدداً تلاش کنید.`
        );
      }

      if (!response.ok) {
        if (activeScreenshot && (response.status === 400 || response.status === 422)) {
          activeScreenshot = null;
          activePrompt = `${activePrompt}\n[توجه: تصویر توسط این مدل پشتیبانی نشد؛ تحلیل را بر اساس متن انجام بده.]`;
          continue;
        }
        throw new Error(
          `کد وضعیت ${response.status} از ${model.modelId} (Responses API): ${textBody.slice(0, 260)}`
        );
      }

      const jsonBody = JSON.parse(textBody) as Record<string, unknown>;
      const usage = extractUsage(jsonBody);
      console.log(
        `[AI ${model.provider}/${model.modelId}] mode=responses prompt=${usage?.promptTokens ?? '?'} completion=${usage?.completionTokens ?? '?'} total=${usage?.totalTokens ?? '?'}`
      );
      const rawText = extractTextFromResponsesApi(jsonBody);
      const parsed = extractJsonObjectFromModelText(rawText);
      if (!parsed) {
        throw new Error(`خروجی مدل ${model.modelId} در قالب JSON معتبر نبود.`);
      }
      return {
        parsed,
        modelId: model.modelId,
        modelName: model.name,
        provider: model.provider,
        apiModeUsed: 'responses',
        usage,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(`پاسخی از مدل ${model.modelId} (Responses API) دریافت نشد.`);
}

export async function callSingleAiModelJson(
  model: AiModelRecord,
  systemInstruction: string,
  userPrompt: string,
  screenshot?: { mimeType: string; data: string } | null,
  options?: { maxTokens?: number; timeoutMs?: number }
): Promise<ActiveAiJsonCallResult> {
  if (!model.apiKey.trim()) {
    throw new Error(`کلید API برای مدل «${model.name}» ثبت نشده است.`);
  }
  if (model.apiMode === 'responses') {
    return await callSingleModelResponsesApi(
      model,
      systemInstruction,
      userPrompt,
      screenshot,
      options
    );
  }
  return await callSingleModelChatCompletions(
    model,
    systemInstruction,
    userPrompt,
    screenshot,
    options
  );
}

export async function callActiveAiChatJson(params: {
  systemInstruction: string;
  userPrompt: string;
  compactSystemInstruction?: string;
  compactUserPrompt?: string;
  screenshot?: { mimeType: string; data: string } | null;
  preferredModelId?: string;
  maxTokens?: number;
  compactMaxTokens?: number;
  timeoutMs?: number;
}): Promise<ActiveAiJsonCallResult> {
  const repo = getAiModelsRepository();
  const candidates = repo.getActiveModels(params.preferredModelId);
  if (candidates.length === 0) {
    throw new NoActiveAiModelError();
  }

  let lastErr: unknown = null;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const useCompact = model.provider === 'ismc' || model.disableThinking;
    const sys =
      useCompact && params.compactSystemInstruction
        ? params.compactSystemInstruction
        : params.systemInstruction;
    const usr =
      useCompact && params.compactUserPrompt
        ? params.compactUserPrompt
        : params.userPrompt;
    const shot = useCompact ? null : params.screenshot ?? null;
    const maxTok = useCompact
      ? params.compactMaxTokens ?? Math.min(model.maxTokens, 1500)
      : params.maxTokens ?? model.maxTokens;

    try {
      return await callSingleAiModelJson(model, sys, usr, shot, {
        maxTokens: maxTok,
        timeoutMs: params.timeoutMs,
      });
    } catch (err) {
      lastErr = err;
      console.warn(
        `[AI Router] Model ${model.name} (${model.modelId}) failed: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      if (i < candidates.length - 1) {
        console.log(
          `[AI Router] Falling back to next enabled model: ${candidates[i + 1].name}`
        );
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function testAiModelConnection(
  model: AiModelRecord
): Promise<AiModelTestResult> {
  const startedAt = Date.now();
  if (!model.apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      modelId: model.modelId,
      provider: model.provider,
      apiModeUsed: model.apiMode,
      message: 'کلید API برای این مدل ثبت نشده است. ابتدا کلید را وارد و ذخیره کنید.',
    };
  }

  try {
    const result = await callSingleAiModelJson(
      model,
      'You are a connectivity check endpoint. Return ONLY valid JSON: {"status":"ok"}',
      'Respond with {"status":"ok"}',
      null,
      { maxTokens: 64, timeoutMs: 25000 }
    );
    const latencyMs = Date.now() - startedAt;
    return {
      ok: true,
      latencyMs,
      modelId: result.modelId,
      provider: result.provider,
      apiModeUsed: result.apiModeUsed,
      message: `اتصال موفق در ${latencyMs} میلی‌ثانیه (${result.apiModeUsed === 'responses' ? 'Responses API' : 'Chat Completions'}).`,
      usage: result.usage,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return {
      ok: false,
      latencyMs,
      modelId: model.modelId,
      provider: model.provider,
      apiModeUsed: model.apiMode,
      message: err instanceof Error ? err.message : 'خطای نامشخص در تست اتصال مدل.',
    };
  }
}

export async function discoverRemoteModels(
  rawBaseUrl: string,
  apiKey: string
): Promise<AiDiscoveredModel[]> {
  const baseUrl = normalizeBaseUrl(rawBaseUrl);
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('برای دریافت لیست مدل‌ها از درگاه، وارد کردن کلید API الزامی است.');
  }

  const candidateUrls = buildEndpointCandidates(baseUrl, 'models');
  let lastError = 'لیست مدل‌ها از سرور دریافت نشد.';

  for (let i = 0; i < candidateUrls.length; i++) {
    const endpoint = candidateUrls[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (response.status === 404 && i < candidateUrls.length - 1) {
        continue;
      }

      const textBody = await response.text();
      if (!response.ok) {
        lastError = `کد وضعیت ${response.status}: ${textBody.slice(0, 220)}`;
        throw new Error(lastError);
      }

      const parsed = JSON.parse(textBody) as {
        data?: Array<{ id?: string; owned_by?: string }>;
        models?: Array<{ id?: string; owned_by?: string }>;
      };
      const list = Array.isArray(parsed.data)
        ? parsed.data
        : Array.isArray(parsed.models)
        ? parsed.models
        : [];
      const seen = new Set<string>();
      const out: AiDiscoveredModel[] = [];
      for (const item of list) {
        const id = typeof item?.id === 'string' ? item.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({
          id,
          ownedBy: typeof item?.owned_by === 'string' ? item.owned_by : undefined,
        });
      }
      return out.sort((a, b) => a.id.localeCompare(b.id));
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (i === candidateUrls.length - 1) {
        throw new Error(lastError);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}
