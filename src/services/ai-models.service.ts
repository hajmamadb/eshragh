import {
  AiDiscoveredModel,
  AiModelCreateInput,
  AiModelPublicConfig,
  AiModelsListResponse,
  AiModelTestResult,
  AiModelUpdateInput,
} from '../types/ai-model';

const API_BASE = '/api/ai-models';

async function parseJsonOrThrow<T>(response: Response, fallbackError: string): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!response.ok) {
    throw new Error(data.error || data.message || fallbackError);
  }
  return data as T;
}

export async function fetchAiModels(): Promise<AiModelsListResponse> {
  const res = await fetch(API_BASE);
  return parseJsonOrThrow<AiModelsListResponse>(
    res,
    'خطا در دریافت لیست مدل‌های هوش مصنوعی.'
  );
}

export async function createAiModel(
  input: AiModelCreateInput
): Promise<AiModelsListResponse & { model: AiModelPublicConfig }> {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<AiModelsListResponse & { model: AiModelPublicConfig }>(
    res,
    'خطا در افزودن مدل جدید.'
  );
}

export async function updateAiModel(
  id: string,
  patch: AiModelUpdateInput
): Promise<AiModelsListResponse & { model: AiModelPublicConfig }> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow<AiModelsListResponse & { model: AiModelPublicConfig }>(
    res,
    'خطا در ویرایش تنظیمات مدل.'
  );
}

export async function toggleAiModel(
  id: string,
  enabled: boolean
): Promise<AiModelsListResponse & { model: AiModelPublicConfig }> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  return parseJsonOrThrow<AiModelsListResponse & { model: AiModelPublicConfig }>(
    res,
    'خطا در تغییر وضعیت فعال/غیرفعال مدل.'
  );
}

export async function setDefaultAiModel(
  id: string
): Promise<AiModelsListResponse & { model: AiModelPublicConfig }> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}/default`, {
    method: 'POST',
  });
  return parseJsonOrThrow<AiModelsListResponse & { model: AiModelPublicConfig }>(
    res,
    'خطا در تنظیم مدل پیش‌فرض.'
  );
}

export async function deleteAiModel(
  id: string
): Promise<AiModelsListResponse & { deleted: boolean }> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow<AiModelsListResponse & { deleted: boolean }>(
    res,
    'خطا در حذف مدل.'
  );
}

export async function testAiModel(
  id: string
): Promise<AiModelsListResponse & { result: AiModelTestResult }> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}/test`, {
    method: 'POST',
  });
  return parseJsonOrThrow<AiModelsListResponse & { result: AiModelTestResult }>(
    res,
    'خطا در تست اتصال مدل.'
  );
}

export async function discoverAiModels(payload: {
  baseUrl?: string;
  apiKey?: string;
  modelRecordId?: string;
}): Promise<{ baseUrl: string; count: number; models: AiDiscoveredModel[] }> {
  const res = await fetch(`${API_BASE}/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ baseUrl: string; count: number; models: AiDiscoveredModel[] }>(
    res,
    'خطا در دریافت فهرست مدل‌ها از درگاه.'
  );
}
