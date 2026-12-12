import {
  ACTIVITY_CATEGORIES,
  AUDIENCE_OPTIONS,
  ENVIRONMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  IRAN_PROVINCES,
  NON_SEMINARY_EDUCATION,
  OUTPUT_PRESETS,
  PARTICIPATION_OPTIONS,
  SEMINARY_DEGREE_STATUSES,
  SEMINARY_LEVELS,
  WRITING_PROMPTS,
} from '../data/activity-catalog';
import { EXPLORE_FILTERS } from '../data/explore-activities';
import { GroupProfile, setDatabaseGroupsCatalog } from '../data/groups-catalog';
import { setSkillValidityFormulaConfig } from '../lib/skill-evaluation';

const dynamicCatalogStore = new Map<string, unknown>();
const catalogListeners = new Set<() => void>();

function notifyCatalogListeners(): void {
  for (const fn of catalogListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeCatalogUpdates(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

function replaceArrayInPlace<T>(target: T[], incoming: unknown): void {
  if (!Array.isArray(incoming) || incoming.length === 0) return;
  target.splice(0, target.length, ...(incoming as T[]));
}

export function getReferenceCatalogList<T>(key: string, fallback: T[] = []): T[] {
  const val = dynamicCatalogStore.get(key);
  if (Array.isArray(val) && val.length > 0) {
    return val as T[];
  }
  return fallback;
}

export function getReferenceCatalogValue<T>(key: string, fallback: T): T {
  const val = dynamicCatalogStore.get(key);
  if (val !== undefined && val !== null) {
    return val as T;
  }
  return fallback;
}

export async function hydrateReferenceCatalogsFromDb(): Promise<boolean> {
  try {
    const response = await fetch('/api/catalog/bootstrap', { cache: 'no-store' });
    if (!response.ok) return false;
    const data = (await response.json()) as {
      catalogs?: Record<string, unknown>;
      groups?: GroupProfile[];
    };

    const cats = data.catalogs || {};
    for (const [key, val] of Object.entries(cats)) {
      dynamicCatalogStore.set(key, val);
    }

    replaceArrayInPlace(IRAN_PROVINCES, cats.iran_provinces);
    replaceArrayInPlace(SEMINARY_LEVELS, cats.seminary_levels);
    replaceArrayInPlace(SEMINARY_DEGREE_STATUSES, cats.seminary_degree_statuses);
    replaceArrayInPlace(NON_SEMINARY_EDUCATION, cats.non_seminary_education);
    replaceArrayInPlace(ACTIVITY_CATEGORIES, cats.activity_categories);
    replaceArrayInPlace(EXPERIENCE_OPTIONS, cats.experience_options);
    replaceArrayInPlace(PARTICIPATION_OPTIONS, cats.participation_options);
    replaceArrayInPlace(ENVIRONMENT_OPTIONS, cats.environment_options);
    replaceArrayInPlace(AUDIENCE_OPTIONS, cats.audience_options);
    replaceArrayInPlace(OUTPUT_PRESETS, cats.output_presets);
    replaceArrayInPlace(WRITING_PROMPTS, cats.writing_prompts);
    replaceArrayInPlace(EXPLORE_FILTERS, cats.explore_filters);
    if (cats.skill_validity_formula_config) {
      setSkillValidityFormulaConfig(cats.skill_validity_formula_config);
    }

    if (Array.isArray(data.groups)) {
      setDatabaseGroupsCatalog(data.groups);
    }

    notifyCatalogListeners();
    return true;
  } catch {
    return false;
  }
}

export async function fetchGroupProfileFromDb(
  groupName: string
): Promise<(GroupProfile & { headerDataUrl?: string | null; avatarDataUrl?: string | null }) | null> {
  try {
    const response = await fetch(
      `/api/catalog/groups/${encodeURIComponent(groupName.trim())}`,
      { cache: 'no-store' }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      group?: GroupProfile & { headerDataUrl?: string | null; avatarDataUrl?: string | null };
    };
    return data.group || null;
  } catch {
    return null;
  }
}

export async function saveGroupMediaToDb(
  groupId: string,
  media: { headerDataUrl?: string | null; avatarDataUrl?: string | null }
): Promise<boolean> {
  try {
    const response = await fetch(`/api/catalog/groups/${encodeURIComponent(groupId)}/media`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(media),
    });
    return response.ok;
  } catch {
    return false;
  }
}
