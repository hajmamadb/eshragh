export function toEnglishDigitsServer(input: string): string {
  return String(input || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function parseCompactCountServer(raw: string): number | null {
  if (!raw) return null;
  const norm = toEnglishDigitsServer(raw)
    .replace(/[,٬\s\u200c]+/g, ' ')
    .trim()
    .toLowerCase();
  const match = norm.match(/(\d+(?:\.\d+)?)\s*(k|m|b|هزار|میلیون|ملیون)?/i);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base) || base <= 0) return null;
  const unit = (match[2] || '').toLowerCase();
  let mult = 1;
  if (unit === 'k' || unit === 'هزار') mult = 1_000;
  else if (unit === 'm' || unit === 'میلیون' || unit === 'ملیون') mult = 1_000_000;
  else if (unit === 'b') mult = 1_000_000_000;
  return Math.round(base * mult);
}

export function inferActivityPulseFromWeeklyServer(
  postsPerWeek: number
): 'very_active' | 'active' | 'moderate' | 'low' | 'unknown' {
  if (!Number.isFinite(postsPerWeek) || postsPerWeek <= 0) return 'unknown';
  if (postsPerWeek >= 10) return 'very_active';
  if (postsPerWeek >= 4) return 'active';
  if (postsPerWeek >= 1) return 'moderate';
  return 'low';
}

export function sanitizeNumericMetricServer(raw: unknown): string {
  const digits = toEnglishDigitsServer(String(raw || '')).replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.slice(0, 10);
}

export function computeEngagementRateServer(membersStr: string, avgViewsStr: string): string | undefined {
  const members = Number(membersStr);
  const views = Number(avgViewsStr);
  if (!Number.isFinite(members) || !Number.isFinite(views) || members <= 0 || views <= 0) {
    return undefined;
  }
  const ratio = (views / members) * 100;
  if (ratio > 500) return undefined;
  return `${ratio.toFixed(1)}%`;
}
