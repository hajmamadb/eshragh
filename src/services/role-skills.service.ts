import { useEffect, useState } from 'react';
import { normalizePersianText, toPersianDigits } from '../lib/normalization';
import { ProfileActivityCard } from '../types/activity';
import { AdminReviewStore } from '../types/admin';
import {
  ResolvedUserRoleSkill,
  RoleBankDataset,
  RoleSkillCatalogStats,
  RoleSkillEntry,
  RoleSkillProficiencyLevel,
  RoleSkillRelatedActivity,
  RoleSkillVerificationStatus,
} from '../types/role';
import { setDatabaseRoleBank } from './role.service';

export interface RoleSkillsCatalogState {
  entries: RoleSkillEntry[];
  stats: RoleSkillCatalogStats;
  roleBank: RoleBankDataset | null;
  loading: boolean;
  loaded: boolean;
  error: string | null;
}

const EMPTY_STATS: RoleSkillCatalogStats = {
  total: 0,
  filledColumnE: 0,
  emptyColumnE: 0,
  rolesCount: 0,
};

let catalogState: RoleSkillsCatalogState = {
  entries: [],
  stats: EMPTY_STATS,
  roleBank: null,
  loading: false,
  loaded: false,
  error: null,
};

let inflightFetch: Promise<RoleSkillsCatalogState> | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => fn());
}

function applyServerPayload(payload: {
  entries?: RoleSkillEntry[];
  stats?: RoleSkillCatalogStats;
  roleBank?: RoleBankDataset;
}): RoleSkillsCatalogState {
  const entries = Array.isArray(payload.entries) ? payload.entries : catalogState.entries;
  const stats = payload.stats || catalogState.stats;
  const roleBank = payload.roleBank || catalogState.roleBank;
  if (roleBank) {
    setDatabaseRoleBank(roleBank);
  }
  catalogState = {
    entries,
    stats,
    roleBank,
    loading: false,
    loaded: true,
    error: null,
  };
  notifyListeners();
  return catalogState;
}

export function getRoleSkillsCatalogSnapshot(): RoleSkillsCatalogState {
  return catalogState;
}

export async function fetchRoleSkillsCatalog(force = false): Promise<RoleSkillsCatalogState> {
  if (catalogState.loaded && !force) {
    return catalogState;
  }
  if (inflightFetch && !force) {
    return inflightFetch;
  }

  catalogState = { ...catalogState, loading: true, error: null };
  notifyListeners();

  inflightFetch = fetch('/api/role-skills')
    .then(async (res) => {
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'خطا در دریافت جدول نقش-مهارت از پایگاه داده.');
      }
      const data = await res.json();
      return applyServerPayload(data);
    })
    .catch((err) => {
      catalogState = {
        ...catalogState,
        loading: false,
        error: err instanceof Error ? err.message : 'خطای ارتباط با پایگاه داده',
      };
      notifyListeners();
      return catalogState;
    })
    .finally(() => {
      inflightFetch = null;
    });

  return inflightFetch;
}

export async function createRoleSkillEntry(input: {
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  roleSkillTitle: string;
}): Promise<{ ok: true; entry: RoleSkillEntry } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/role-skills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || 'خطا در ثبت ردیف جدید.' };
    }
    applyServerPayload(data);
    return { ok: true, entry: data.entry as RoleSkillEntry };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'خطای ارتباط با سرور' };
  }
}

export async function updateRoleSkillEntry(
  id: string,
  patch: Partial<
    Pick<RoleSkillEntry, 'rowIndex' | 'role' | 'domain' | 'specialty' | 'tendency' | 'roleSkillTitle'>
  >
): Promise<{ ok: true; entry: RoleSkillEntry } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/role-skills/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || 'خطا در ذخیره تغییرات.' };
    }
    applyServerPayload(data);
    return { ok: true, entry: data.entry as RoleSkillEntry };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'خطای ارتباط با سرور' };
  }
}

export async function deleteRoleSkillEntry(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/role-skills/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || 'خطا در حذف ردیف.' };
    }
    applyServerPayload(data);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'خطای ارتباط با سرور' };
  }
}

export async function importRoleSkillsCsv(
  csvText: string,
  replaceAll = true
): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/role-skills/import-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText, replaceAll }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || 'خطا در بارگذاری فایل CSV.' };
    }
    const next = applyServerPayload(data);
    return { ok: true, total: next.entries.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'خطای ارتباط با سرور' };
  }
}

export async function resetRoleSkillsCatalog(): Promise<
  { ok: true; total: number } | { ok: false; error: string }
> {
  try {
    const res = await fetch('/api/role-skills/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data.error || 'خطا در بازنشانی جدول.' };
    }
    const next = applyServerPayload(data);
    return { ok: true, total: next.entries.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'خطای ارتباط با سرور' };
  }
}

export function useRoleSkillsCatalog(): RoleSkillsCatalogState & {
  refresh: () => Promise<RoleSkillsCatalogState>;
} {
  const [state, setState] = useState<RoleSkillsCatalogState>(() => catalogState);

  useEffect(() => {
    const onUpdate = () => setState({ ...catalogState });
    listeners.add(onUpdate);
    if (!catalogState.loaded && !catalogState.loading) {
      void fetchRoleSkillsCatalog();
    }
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return {
    ...state,
    refresh: () => fetchRoleSkillsCatalog(true),
  };
}

// ============================================================================
// Role-Skill Verification Labels & User Activity Card -> DB Catalog Matching
// ============================================================================

export const ROLE_SKILL_VERIFICATION_LABELS: Record<RoleSkillVerificationStatus, string> = {
  verified: 'تأیید شده',
  rejected: 'رد شده',
  pending: 'در انتظار بررسی',
  unverified: 'عدم احراز',
};

const STOP_WORDS = new Set([
  'و',
  'در',
  'به',
  'از',
  'با',
  'برای',
  'های',
  'یا',
  'بر',
  'تولید',
  'محتوا',
  'محتوای',
  'رسانه',
  'رسانه‌ای',
  'فضای',
  'مجازی',
]);

function tokenizePersian(text: string): string[] {
  return normalizePersianText(text)
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function isMeaningfulCell(val: string): boolean {
  const t = val.trim();
  return Boolean(t && t !== 'ندارد' && t !== 'فیلد متنی' && t !== 'سایر');
}

function deriveEntryFallbackLabel(entry: RoleSkillEntry, originalSkillLabel?: string): string {
  if (entry.roleSkillTitle.trim()) return entry.roleSkillTitle.trim();
  if (originalSkillLabel && originalSkillLabel.trim()) return originalSkillLabel.trim();
  if (isMeaningfulCell(entry.tendency)) return entry.tendency.trim();
  if (isMeaningfulCell(entry.specialty)) return entry.specialty.trim();
  if (isMeaningfulCell(entry.domain)) return entry.domain.trim();
  return entry.role.trim();
}

function matchSkillToCatalogEntry(
  skillText: string,
  card: ProfileActivityCard,
  entries: RoleSkillEntry[]
): RoleSkillEntry | null {
  if (entries.length === 0) return null;

  const normSkill = normalizePersianText(skillText);
  const normCardRole = normalizePersianText(card.detectedRole || '');
  const normCardSpec = normalizePersianText(card.detectedSpecialty || '');
  const normCardTend = normalizePersianText(card.detectedTendency || '');

  // 1) Exact match against Column E (roleSkillTitle), tendency, or specialty
  for (const e of entries) {
    if (e.roleSkillTitle && normalizePersianText(e.roleSkillTitle) === normSkill) {
      return e;
    }
  }
  for (const e of entries) {
    if (isMeaningfulCell(e.tendency) && normalizePersianText(e.tendency) === normSkill) {
      return e;
    }
  }
  for (const e of entries) {
    if (isMeaningfulCell(e.specialty) && normalizePersianText(e.specialty) === normSkill) {
      return e;
    }
  }

  // 2) Scored token / substring match against DB rows
  const skillTokens = tokenizePersian(skillText);
  const contextTokens = new Set([
    ...tokenizePersian(card.detectedRole || ''),
    ...tokenizePersian(card.detectedSpecialty || ''),
    ...tokenizePersian(card.detectedTendency || ''),
    ...tokenizePersian(card.title || ''),
  ]);

  let bestEntry: RoleSkillEntry | null = null;
  let bestScore = 0;

  for (const e of entries) {
    const nRole = normalizePersianText(e.role);
    const nDomain = normalizePersianText(e.domain);
    const nSpec = normalizePersianText(e.specialty);
    const nTend = normalizePersianText(e.tendency);
    const nColE = normalizePersianText(e.roleSkillTitle);

    let score = 0;

    if (nColE && normSkill && (nColE.includes(normSkill) || normSkill.includes(nColE))) {
      score += 12;
    }
    if (isMeaningfulCell(e.tendency) && normSkill && (nTend.includes(normSkill) || normSkill.includes(nTend))) {
      score += 10;
    }
    if (isMeaningfulCell(e.specialty) && normSkill && (nSpec.includes(normSkill) || normSkill.includes(nSpec))) {
      score += 7;
    }
    if (isMeaningfulCell(e.domain) && normSkill && (nDomain.includes(normSkill) || normSkill.includes(nDomain))) {
      score += 4;
    }

    const rowTokens = new Set(tokenizePersian(`${e.roleSkillTitle} ${e.tendency} ${e.specialty} ${e.domain} ${e.role}`));
    for (const tk of skillTokens) {
      if (rowTokens.has(tk)) score += 3.5;
      else if (nTend.includes(tk) || nSpec.includes(tk) || nColE.includes(tk)) score += 2.2;
    }

    // Light bonus for matching card context (role / specialty / tendency)
    if (normCardRole && nRole && (normCardRole.includes(nRole) || nRole.includes(normCardRole))) {
      score += 2;
    }
    if (normCardSpec && nSpec && (normCardSpec.includes(nSpec) || nSpec.includes(normCardSpec))) {
      score += 1.5;
    }
    if (normCardTend && nTend && (normCardTend.includes(nTend) || nTend.includes(normCardTend))) {
      score += 1.5;
    }
    for (const tk of contextTokens) {
      if (rowTokens.has(tk)) score += 0.4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestEntry = e;
    }
  }

  return bestScore >= 3.5 ? bestEntry : null;
}

function resolveCardVerificationStatus(
  card: ProfileActivityCard,
  skillLabel: string,
  adminReviewStore?: AdminReviewStore | null
): RoleSkillVerificationStatus {
  // 1) Explicit admin review override takes priority if present
  if (adminReviewStore) {
    const candidateKeys = [
      `live-skill-${card.id}`,
      `live-role-${card.id}`,
      `skill-${card.id}`,
      `role-${card.id}`,
    ];
    for (const k of candidateKeys) {
      const ov = adminReviewStore[k];
      if (ov?.status) return ov.status;
    }
    for (const [key, ov] of Object.entries(adminReviewStore)) {
      if (key.includes(card.id) && (key.includes('skill') || key.includes('role')) && ov?.status) {
        return ov.status;
      }
    }
  }

  // 2) Card-level role/skill verdicts (from interactive Q&A / verification)
  if (Array.isArray(card.roleSkillVerdicts) && card.roleSkillVerdicts.length > 0) {
    const normLabel = normalizePersianText(skillLabel);
    const matchedVerdict = card.roleSkillVerdicts.find((v) => {
      const nTitle = normalizePersianText(v.name);
      return nTitle === normLabel || nTitle.includes(normLabel) || normLabel.includes(nTitle);
    });
    if (matchedVerdict) {
      if (matchedVerdict.status === 'confirmed_ai') return 'verified';
      if (matchedVerdict.status === 'rejected_ai') return 'rejected';
      if (matchedVerdict.status === 'user_claimed_needs_docs') return 'pending';
    }
  }

  // 3) Environment ownership verification status on the card
  const hasVerifiedEnv = card.environments.some((e) => e.verificationStatus === 'verified');
  if (hasVerifiedEnv) return 'verified';
  if (card.environments.length > 0) return 'pending';
  return 'unverified';
}

const STATUS_RANK: Record<RoleSkillVerificationStatus, number> = {
  verified: 4,
  pending: 3,
  unverified: 2,
  rejected: 1,
};

function computeDefaultProficiencyLevel(
  status: RoleSkillVerificationStatus,
  relatedCount: number
): RoleSkillProficiencyLevel {
  if (status === 'verified' && relatedCount >= 2) {
    return { tier: 'very_good', levelNumber: 4, label: 'خیلی خوب', isDefaultEstimate: true };
  }
  if (status === 'verified') {
    return { tier: 'good', levelNumber: 3, label: 'خوب', isDefaultEstimate: true };
  }
  if (status === 'pending') {
    return { tier: 'average', levelNumber: 2, label: 'متوسط', isDefaultEstimate: true };
  }
  return { tier: 'weak', levelNumber: 1, label: 'ضعیف', isDefaultEstimate: true };
}

export function resolveUserRoleSkills(
  cardsWithIds: Array<{ card: ProfileActivityCard; itemId?: string }>,
  catalogEntries: RoleSkillEntry[],
  adminReviewStore?: AdminReviewStore | null
): ResolvedUserRoleSkill[] {
  interface Accumulator {
    id: string;
    displayName: string;
    isFromColumnE: boolean;
    catalogEntry: ResolvedUserRoleSkill['catalogEntry'];
    verificationStatus: RoleSkillVerificationStatus;
    relatedActivities: Map<string, RoleSkillRelatedActivity>;
  }

  const accMap = new Map<string, Accumulator>();

  for (const { card, itemId } of cardsWithIds) {
    const rawSkills =
      card.detectedSkills && card.detectedSkills.length > 0
        ? card.detectedSkills
        : [card.detectedTendency || card.detectedSpecialty || card.detectedRole].filter(Boolean);

    for (const rawSkill of rawSkills) {
      const cleanSkill = rawSkill.trim();
      if (!cleanSkill) continue;

      const matched = matchSkillToCatalogEntry(cleanSkill, card, catalogEntries);
      const isFromColumnE = Boolean(matched?.roleSkillTitle?.trim());
      const displayName = matched
        ? deriveEntryFallbackLabel(matched, cleanSkill)
        : cleanSkill;

      const groupKey = matched
        ? `db:${matched.id}`
        : `raw:${normalizePersianText(displayName)}`;

      const status = resolveCardVerificationStatus(card, cleanSkill, adminReviewStore);
      const activityRef: RoleSkillRelatedActivity = {
        cardId: card.id,
        itemId,
        title: card.title,
        summary: card.summary,
        detectedRole: card.detectedRole,
      };

      const existing = accMap.get(groupKey);
      if (existing) {
        existing.relatedActivities.set(card.id, activityRef);
        if (STATUS_RANK[status] > STATUS_RANK[existing.verificationStatus]) {
          existing.verificationStatus = status;
        }
      } else {
        const relatedActivities = new Map<string, RoleSkillRelatedActivity>();
        relatedActivities.set(card.id, activityRef);

        accMap.set(groupKey, {
          id: groupKey,
          displayName,
          isFromColumnE,
          catalogEntry: matched
            ? {
                id: matched.id,
                role: matched.role,
                domain: matched.domain,
                specialty: matched.specialty,
                tendency: matched.tendency,
                roleSkillTitle: matched.roleSkillTitle,
              }
            : {
                role: card.detectedRole || 'ثبت نشده در کاتالوگ',
                domain: 'سایر',
                specialty: card.detectedSpecialty || '—',
                tendency: cleanSkill,
                roleSkillTitle: '',
              },
          verificationStatus: status,
          relatedActivities,
        });
      }
    }
  }

  return Array.from(accMap.values()).map((acc) => {
    const relatedList = Array.from(acc.relatedActivities.values());
    const verificationLabel = ROLE_SKILL_VERIFICATION_LABELS[acc.verificationStatus];
    const proficiencyLevel = computeDefaultProficiencyLevel(
      acc.verificationStatus,
      relatedList.length
    );
    const reasonText = `در ${toPersianDigits(relatedList.length)} کارت فعالیت ثبت‌شده توسط کاربر، نقش یا مهارت «${acc.displayName}» مطرح شده و این نقش-مهارت توسط سامانه اشراق در وضعیت «${verificationLabel}» تشخیص داده شده است.`;

    return {
      id: acc.id,
      displayName: acc.displayName,
      isFromColumnE: acc.isFromColumnE,
      catalogEntry: acc.catalogEntry,
      verificationStatus: acc.verificationStatus,
      verificationLabel,
      proficiencyLevel,
      reasonText,
      relatedActivities: relatedList,
    };
  });
}

export function exportRoleSkillsToCsv(entries: RoleSkillEntry[]): string {
  const esc = (v: string) => {
    if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
    return v;
  };
  const header = ['نقش', 'حوزه تخصصی', 'تخصص', 'گرایش / مهارت', 'نقش-مهارت (ستون E)'].join(',');
  const lines = entries.map((e) =>
    [e.role, e.domain, e.specialty, e.tendency, e.roleSkillTitle].map(esc).join(',')
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}
