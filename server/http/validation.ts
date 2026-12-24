export class ValidationError extends Error {
  public readonly code = 'VALIDATION_ERROR';
  public readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function requireJsonObject(
  value: unknown,
  label = 'بدنه درخواست'
): Record<string, unknown> {
  if (!isJsonObject(value)) {
    throw new ValidationError(`${label} باید یک شیء JSON معتبر باشد.`);
  }
  return value;
}

export function readRequiredString(
  obj: Record<string, unknown>,
  key: string,
  opts?: { minLen?: number; maxLen?: number; label?: string }
): string {
  const raw = obj[key];
  const label = opts?.label || key;
  if (typeof raw !== 'string') {
    throw new ValidationError(`فیلد «${label}» باید از نوع رشته باشد.`, { field: key });
  }
  const trimmed = raw.trim();
  const minLen = opts?.minLen ?? 1;
  const maxLen = opts?.maxLen ?? 2000;
  if (trimmed.length < minLen) {
    throw new ValidationError(`فیلد «${label}» الزامی است.`, { field: key });
  }
  if (trimmed.length > maxLen) {
    throw new ValidationError(`طول فیلد «${label}» بیش از حد مجاز (${maxLen} نویسه) است.`, {
      field: key,
    });
  }
  return trimmed;
}

export function readOptionalString(
  obj: Record<string, unknown>,
  key: string,
  opts?: { maxLen?: number; label?: string }
): string | undefined {
  const raw = obj[key];
  if (raw === undefined || raw === null) return undefined;
  const label = opts?.label || key;
  if (typeof raw !== 'string') {
    throw new ValidationError(`فیلد «${label}» باید از نوع رشته باشد.`, { field: key });
  }
  const trimmed = raw.trim();
  const maxLen = opts?.maxLen ?? 4000;
  if (trimmed.length > maxLen) {
    throw new ValidationError(`طول فیلد «${label}» بیش از حد مجاز (${maxLen} نویسه) است.`, {
      field: key,
    });
  }
  return trimmed;
}

export function readNumberInRange(
  obj: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  opts?: { required?: boolean; fallback?: number; label?: string }
): number | undefined {
  const raw = obj[key];
  const label = opts?.label || key;
  if (raw === undefined || raw === null || raw === '') {
    if (opts?.required) {
      throw new ValidationError(`فیلد عددی «${label}» الزامی است.`, { field: key });
    }
    return opts?.fallback;
  }
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ValidationError(`مقدار «${label}» باید عددی بین ${min} تا ${max} باشد.`, {
      field: key,
      min,
      max,
    });
  }
  return num;
}

export function readBoolean(
  obj: Record<string, unknown>,
  key: string,
  fallback?: boolean
): boolean | undefined {
  const raw = obj[key];
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== 'boolean') {
    throw new ValidationError(`فیلد «${key}» باید بولین (true/false) باشد.`, { field: key });
  }
  return raw;
}

export function readEnum<T extends string>(
  obj: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  opts?: { required?: boolean; fallback?: T; label?: string }
): T | undefined {
  const raw = obj[key];
  const label = opts?.label || key;
  if (raw === undefined || raw === null || raw === '') {
    if (opts?.required) {
      throw new ValidationError(`فیلد «${label}» الزامی است.`, { field: key, allowed });
    }
    return opts?.fallback;
  }
  if (typeof raw !== 'string' || !allowed.includes(raw as T)) {
    throw new ValidationError(`مقدار فیلد «${label}» معتبر نیست.`, { field: key, allowed });
  }
  return raw as T;
}

export function readStringArray(
  obj: Record<string, unknown>,
  key: string,
  opts?: { maxItems?: number; maxItemLen?: number; label?: string }
): string[] {
  const raw = obj[key];
  if (raw === undefined || raw === null) return [];
  const label = opts?.label || key;
  if (!Array.isArray(raw)) {
    throw new ValidationError(`فیلد «${label}» باید آرایه‌ای از رشته‌ها باشد.`, { field: key });
  }
  const maxItems = opts?.maxItems ?? 100;
  const maxItemLen = opts?.maxItemLen ?? 500;
  if (raw.length > maxItems) {
    throw new ValidationError(`تعداد آیتم‌های «${label}» بیش از حد مجاز است.`, { field: key });
  }
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw new ValidationError(`تمام اعضای «${label}» باید رشته باشند.`, { field: key });
    }
    const t = item.trim();
    if (t.length > maxItemLen) {
      throw new ValidationError(`طول یکی از اعضای «${label}» بیش از حد مجاز است.`, { field: key });
    }
    if (t) out.push(t);
  }
  return out;
}
