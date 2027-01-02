const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function toEnglishDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function formatRelativeFa(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'همین حالا';
  if (diffSec < 3600) return `${toPersianDigits(Math.floor(diffSec / 60))} دقیقه پیش`;
  if (diffSec < 86_400) return `${toPersianDigits(Math.floor(diffSec / 3600))} ساعت پیش`;
  if (diffSec < 604_800) return `${toPersianDigits(Math.floor(diffSec / 86_400))} روز پیش`;
  return new Date(ts).toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function calculateWeightedScore(
  scores: { content: number; medium: number; quality: number; impact: number },
  weights: { content: number; medium: number; quality: number; impact: number }
): { finalScore: number; grade: 'A' | 'B' | 'C' | 'D' } {
  const raw =
    scores.content * weights.content +
    scores.medium * weights.medium +
    scores.quality * weights.quality +
    scores.impact * weights.impact;
  const finalScore = Math.round((raw / 100) * 100) / 100;
  const grade: 'A' | 'B' | 'C' | 'D' =
    finalScore >= 85 ? 'A' : finalScore >= 70 ? 'B' : finalScore >= 50 ? 'C' : 'D';
  return { finalScore, grade };
}
