import { useCallback, useEffect, useMemo, useState } from 'react';
import { STORAGE_KEYS, writeStorage } from '../../lib/storage';
import { buildAdminDossiers, loadAdminReviewStore } from '../../services/admin.service';
import { ActivityRecord } from '../../types/activity';
import {
  AdminReviewStore,
  AdminVerificationItem,
  AdminVerificationStage,
  AdminVerificationStatus,
} from '../../types/admin';
import { UserProfile } from '../../types/user';
import { D4StatusVariant } from '../../components/ui/StatusBadge';
import type { FieldAssessmentRecord, SmartSkillDossierCase } from '../../types/smart-dossier';

const REFRESH_INTERVAL_MS = 30_000;

function mergeStores(local: AdminReviewStore, remote: AdminReviewStore): AdminReviewStore {
  const merged: AdminReviewStore = { ...local };
  for (const [id, entry] of Object.entries(remote)) {
    const existing = merged[id];
    if (!existing || Date.parse(entry.updatedAt || '') >= Date.parse(existing.updatedAt || '')) {
      merged[id] = entry;
    }
  }
  return merged;
}

export interface SyncedVerification {
  reviewStore: AdminReviewStore;
  items: AdminVerificationItem[];
  dossierCases: SmartSkillDossierCase[];
  getCaseForCard: (cardId: string) => SmartSkillDossierCase | null;
  getFieldAssessmentsForCard: (cardId: string) => FieldAssessmentRecord[];
  getStatus: (
    stage: AdminVerificationStage,
    key: string,
    cardId?: string
  ) => AdminVerificationStatus | null;
  refresh: () => void;
}

/**
 * Reads the OFFICIAL Stage-1 verification decisions (made by experts in the admin
 * verification desk) straight from SQLite so every user-facing verification chip
 * stays 100% in sync with the admin dashboard.
 */
export function useSyncedVerification(
  user: UserProfile | null,
  activity: ActivityRecord
): SyncedVerification {
  const [reviewStore, setReviewStore] = useState<AdminReviewStore>(() => loadAdminReviewStore());
  const [dossierCases, setDossierCases] = useState<SmartSkillDossierCase[]>([]);

  const refresh = useCallback(() => {
    void fetch('/api/state/admin-reviews', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { adminReviews?: AdminReviewStore } | null) => {
        if (!data?.adminReviews) return;
        setReviewStore((prev) => {
          const merged = mergeStores(prev, data.adminReviews as AdminReviewStore);
          try {
            writeStorage(STORAGE_KEYS.ADMIN_REVIEWS, merged, { skipRemoteSync: true });
          } catch {
            // ignore storage errors
          }
          return merged;
        });
      })
      .catch(() => {});

    void fetch('/api/smart-dossier/cases', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; items?: SmartSkillDossierCase[] } | null) => {
        if (data?.ok && Array.isArray(data.items)) {
          setDossierCases(data.items);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  const items = useMemo<AdminVerificationItem[]>(() => {
    if (!user) return [];
    const dossiers = buildAdminDossiers(user, activity, reviewStore, []);
    return dossiers[0]?.items || [];
  }, [user, activity, reviewStore]);

  const byId = useMemo(() => {
    const map = new Map<string, AdminVerificationItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const getStatus = useCallback<SyncedVerification['getStatus']>(
    (stage, key, cardId) => {
      let id = '';
      if (stage === 'identity') id = `live-identity-${user?.id || ''}`;
      else if (stage === 'ownership') id = `live-env-${key}`;
      else if (stage === 'roles') id = `live-role-${cardId}-${key.trim()}`;
      else id = `live-skill-${cardId}-${key.trim()}`;
      if (stage === 'roles' || stage === 'skills') {
        const direct = byId.get(id);
        if (direct) return direct.status;
        // Same role/skill may be listed under the first card only (deduped) -> match by title
        const alt = items.find((i) => i.stage === stage && i.title === key.trim());
        return alt ? alt.status : null;
      }
      return byId.get(id)?.status ?? null;
    },
    [byId, items, user?.id]
  );

  const getCaseForCard = useCallback(
    (cardId: string): SmartSkillDossierCase | null =>
      dossierCases.find((c) => c.activityCardId === cardId) || null,
    [dossierCases]
  );

  const getFieldAssessmentsForCard = useCallback(
    (cardId: string): FieldAssessmentRecord[] => {
      const matched = dossierCases.find((c) => c.activityCardId === cardId);
      return matched?.fieldAssessments || [];
    },
    [dossierCases]
  );

  return {
    reviewStore,
    items,
    dossierCases,
    getCaseForCard,
    getFieldAssessmentsForCard,
    getStatus,
    refresh,
  };
}

export interface VerificationChipMeta {
  d4: D4StatusVariant;
  label: string;
}

export function getVerificationChipMeta(
  status: AdminVerificationStatus | null,
  kind: 'role' | 'skill' | 'env' | 'identity'
): VerificationChipMeta {
  const verifiedLabel =
    kind === 'role' ? 'نقش احرازشده' : kind === 'env' ? 'احراز کامل' : kind === 'skill' ? 'مهارت احرازشده' : 'تأیید شده';
  switch (status) {
    case 'verified':
      return { d4: kind === 'role' ? 'gold' : 'green', label: verifiedLabel };
    case 'rejected':
      return { d4: 'red', label: 'رد شده توسط کارشناس' };
    case 'unverified':
      return { d4: 'blue', label: 'نیازمند مستندات / عدم احراز' };
    case 'pending':
      return { d4: 'yellow', label: 'در انتظار بررسی کارشناس' };
    case null:
      return {
        d4: 'blue',
        label:
          kind === 'role'
            ? 'نیازمند احراز نقش'
            : kind === 'skill'
            ? 'نیازمند بررسی مهارت'
            : kind === 'env'
            ? 'نیازمند احراز مالکیت'
            : 'نیازمند احراز هویت',
      };
  }
}
