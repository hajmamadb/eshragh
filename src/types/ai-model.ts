export type AiModelProvider = 'gapgpt' | 'openai' | 'ismc' | 'custom';

export type AiApiMode = 'chat_completions' | 'responses';

export interface AiModelPublicConfig {
  id: string;
  name: string;
  provider: AiModelProvider;
  modelId: string;
  baseUrl: string;
  apiMode: AiApiMode;
  hasApiKey: boolean;
  apiKeyMasked: string;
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

export interface AiModelCreateInput {
  name: string;
  provider: AiModelProvider;
  modelId: string;
  baseUrl: string;
  apiMode?: AiApiMode;
  apiKey?: string;
  enabled?: boolean;
  isDefault?: boolean;
  priority?: number;
  temperature?: number;
  maxTokens?: number;
  supportsVision?: boolean;
  supportsJsonMode?: boolean;
  disableThinking?: boolean;
  notes?: string;
}

export interface AiModelUpdateInput {
  name?: string;
  provider?: AiModelProvider;
  modelId?: string;
  baseUrl?: string;
  apiMode?: AiApiMode;
  apiKey?: string;
  clearApiKey?: boolean;
  enabled?: boolean;
  isDefault?: boolean;
  priority?: number;
  temperature?: number;
  maxTokens?: number;
  supportsVision?: boolean;
  supportsJsonMode?: boolean;
  disableThinking?: boolean;
  notes?: string;
}

export interface AiModelsSummary {
  totalCount: number;
  enabledCount: number;
  readyCount: number;
  defaultModelId: string | null;
  defaultModelName: string | null;
  defaultProvider: AiModelProvider | null;
  qwen38Enabled: boolean;
}

export interface AiModelsListResponse {
  models: AiModelPublicConfig[];
  summary: AiModelsSummary;
}

export interface AiModelTestResult {
  ok: boolean;
  latencyMs: number;
  modelId: string;
  provider: AiModelProvider;
  apiModeUsed: AiApiMode;
  message: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AiDiscoveredModel {
  id: string;
  ownedBy?: string;
}

export const GAPGPT_DEFAULT_BASE_URL = 'https://api.gapgpt.ir/v1';
export const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
export const ISMC_DEFAULT_BASE_URL = 'https://ai.ismc.ir/api';

export interface AiModelPreset {
  key: string;
  name: string;
  provider: AiModelProvider;
  modelId: string;
  baseUrl: string;
  apiMode: AiApiMode;
  maxTokens: number;
  temperature: number;
  supportsVision: boolean;
  supportsJsonMode: boolean;
  disableThinking: boolean;
  notes: string;
}

export const GAPGPT_MODEL_PRESETS: AiModelPreset[] = [
  {
    key: 'gapgpt-gpt-4o-mini',
    name: 'گپ‌جی‌پی‌تی — GPT-4o Mini (سریع و اقتصادی)',
    provider: 'gapgpt',
    modelId: 'gpt-4o-mini',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'chat_completions',
    maxTokens: 2048,
    temperature: 0.2,
    supportsVision: true,
    supportsJsonMode: true,
    disableThinking: false,
    notes: 'مدل سریع و دقیق برای تحلیل فعالیت، استخراج آمار کانال و پرسش و پاسخ تعاملی از طریق GapGPT v2.',
  },
  {
    key: 'gapgpt-gpt-4o',
    name: 'گپ‌جی‌پی‌تی — GPT-4o (تحلیل پیشرفته)',
    provider: 'gapgpt',
    modelId: 'gpt-4o',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'chat_completions',
    maxTokens: 3000,
    temperature: 0.2,
    supportsVision: true,
    supportsJsonMode: true,
    disableThinking: false,
    notes: 'مدل چندوجهی پرچمدار برای تحلیل عمیق متن، لینک و اسکرین‌شات از طریق GapGPT v2.',
  },
  {
    key: 'gapgpt-gpt-5-mini',
    name: 'گپ‌جی‌پی‌تی — GPT-5 Mini (نسل جدید)',
    provider: 'gapgpt',
    modelId: 'gpt-5-mini',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'responses',
    maxTokens: 2500,
    temperature: 0.2,
    supportsVision: true,
    supportsJsonMode: true,
    disableThinking: false,
    notes: 'پشتیبانی از OpenAI Responses API و Chat Completions از طریق درگاه GapGPT v2.',
  },
  {
    key: 'gapgpt-claude-sonnet',
    name: 'گپ‌جی‌پی‌تی — Claude Sonnet 4.6',
    provider: 'gapgpt',
    modelId: 'claude-sonnet-4-6',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'chat_completions',
    maxTokens: 3000,
    temperature: 0.2,
    supportsVision: true,
    supportsJsonMode: false,
    disableThinking: false,
    notes: 'کیفیت عالی در نگارش فارسی روان و تحلیل متون تخصصی از طریق درگاه GapGPT v2.',
  },
  {
    key: 'gapgpt-gemini-flash',
    name: 'گپ‌جی‌پی‌تی — Gemini 2.5 Flash',
    provider: 'gapgpt',
    modelId: 'gemini-2.5-flash',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'chat_completions',
    maxTokens: 2500,
    temperature: 0.2,
    supportsVision: true,
    supportsJsonMode: true,
    disableThinking: false,
    notes: 'سرعت بالا و پنجره متنی گسترده برای تحلیل لینک‌ها و تصاویر از طریق GapGPT v2.',
  },
  {
    key: 'gapgpt-deepseek-chat',
    name: 'گپ‌جی‌پی‌تی — DeepSeek Chat',
    provider: 'gapgpt',
    modelId: 'deepseek-chat',
    baseUrl: GAPGPT_DEFAULT_BASE_URL,
    apiMode: 'chat_completions',
    maxTokens: 2500,
    temperature: 0.2,
    supportsVision: false,
    supportsJsonMode: true,
    disableThinking: false,
    notes: 'گزینه مقرون‌به‌صرفه برای تحلیل متنی و تشخیص نقش و مهارت از طریق GapGPT v2.',
  },
];
