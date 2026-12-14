import roleSkillLevelRows from './role-skill-levels.json';
import { normalizePersianText } from '../lib/normalization';
import { RoleSkillEntry } from '../types/role';

export interface RoleSkillLevelData {
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  reviewRank: number | null;
  previousRank: number | null;
  timeRank: number | null;
  hoursAlpha: number | null;
  hoursBeta: number | null;
  hoursGamma: number | null;
}

const rowKey = (entry: Pick<RoleSkillEntry, 'role' | 'domain' | 'specialty' | 'tendency'>) =>
  [entry.role, entry.domain, entry.specialty, entry.tendency]
    .map(normalizePersianText)
    .join('|');

const levelsByEntry = new Map<string, RoleSkillLevelData>();
for (const row of roleSkillLevelRows as RoleSkillLevelData[]) {
  const key = rowKey(row);
  if (levelsByEntry.has(key)) {
    throw new Error(`ردیف تکراری در مرجع رده‌بندی نقش‌ـ‌مهارت: ${key}`);
  }
  levelsByEntry.set(key, row);
}

export function getRoleSkillLevelData(
  entry: Pick<RoleSkillEntry, 'role' | 'domain' | 'specialty' | 'tendency'>
): RoleSkillLevelData | null {
  return levelsByEntry.get(rowKey(entry)) || null;
}
