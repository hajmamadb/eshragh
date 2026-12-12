import officialRolesRaw from '../data/official-roles.json';
import { normalizePersianText } from '../lib/normalization';
import {
  readScopedStorage,
  readStorage,
  removeStorage,
  STORAGE_KEYS,
  writeScopedStorage,
  writeStorage,
} from '../lib/storage';
import {
  OfficialRole,
  RoleBankDataset,
  RoleDomain,
  RoleHierarchySelection,
  RoleSearchResult,
  RoleSpecialty,
  RoleTendency,
} from '../types/role';

const OFFICIAL_ROLE_BANK = officialRolesRaw as RoleBankDataset;
let databaseRoleBankCache: RoleBankDataset | null = null;

export function setDatabaseRoleBank(dataset: RoleBankDataset | null): void {
  databaseRoleBankCache = dataset;
}

export function getOfficialDefaultRoleBank(): RoleBankDataset {
  return databaseRoleBankCache || OFFICIAL_ROLE_BANK;
}

export function loadActiveRoleBank(): RoleBankDataset {
  if (databaseRoleBankCache && Array.isArray(databaseRoleBankCache.roles) && databaseRoleBankCache.roles.length > 0) {
    return databaseRoleBankCache;
  }
  const custom = readStorage<RoleBankDataset | null>(STORAGE_KEYS.CUSTOM_ROLE_BANK, null);
  if (custom && Array.isArray(custom.roles) && custom.roles.length > 0) {
    return custom;
  }
  return OFFICIAL_ROLE_BANK;
}

export function resetToOfficialRoleBank(): RoleBankDataset {
  removeStorage(STORAGE_KEYS.CUSTOM_ROLE_BANK);
  return OFFICIAL_ROLE_BANK;
}

export function validateAndImportRoleBankJson(
  jsonString: string
): { ok: true; dataset: RoleBankDataset } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.roles)) {
      return {
        ok: false,
        error: 'ساختار فایل JSON نامعتبر است؛ باید شامل آرایه «roles» باشد.',
      };
    }

    const sanitizedRoles: OfficialRole[] = [];
    for (let i = 0; i < parsed.roles.length; i++) {
      const r = parsed.roles[i];
      if (!r || typeof r.title !== 'string' || !r.title.trim()) continue;
      const roleId = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `role-${i + 1}`;
      const domains: RoleDomain[] = Array.isArray(r.domains)
        ? r.domains
            .filter((d: unknown) => d && typeof (d as RoleDomain).title === 'string')
            .map((d: RoleDomain, dIdx: number) => {
              const domainId = d.id || `${roleId}-d${dIdx + 1}`;
              const specialties: RoleSpecialty[] = Array.isArray(d.specialties)
                ? d.specialties
                    .filter((s: unknown) => s && typeof (s as RoleSpecialty).title === 'string')
                    .map((s: RoleSpecialty, sIdx: number) => {
                      const specId = s.id || `${domainId}-s${sIdx + 1}`;
                      const tendencies: RoleTendency[] = Array.isArray(s.tendencies)
                        ? s.tendencies
                            .filter(
                              (t: unknown) => t && typeof (t as RoleTendency).title === 'string'
                            )
                            .map((t: RoleTendency, tIdx: number) => ({
                              id: t.id || `${specId}-t${tIdx + 1}`,
                              code: t.code || `T${tIdx + 1}`,
                              title: t.title.trim(),
                              gradeCount: t.gradeCount ?? null,
                            }))
                        : [];
                      return {
                        id: specId,
                        code: s.code || `S${sIdx + 1}`,
                        title: s.title.trim(),
                        gradeCount: s.gradeCount ?? null,
                        tendencies,
                      };
                    })
                : [];
              return {
                id: domainId,
                code: d.code || `D${dIdx + 1}`,
                title: d.title.trim(),
                gradeCount: d.gradeCount ?? null,
                specialties,
              };
            })
        : [];

      sanitizedRoles.push({
        id: roleId,
        code: r.code || `R${i + 1}`,
        title: r.title.trim(),
        description:
          typeof r.description === 'string' && r.description.trim()
            ? r.description.trim()
            : 'نقش واردشده از فایل JSON بانک نقش‌ها.',
        domains,
      });
    }

    if (sanitizedRoles.length === 0) {
      return { ok: false, error: 'هیچ نقش معتبری در فایل JSON یافت نشد.' };
    }

    let totalRows = 0;
    for (const r of sanitizedRoles) {
      for (const d of r.domains) {
        if (d.specialties.length === 0) totalRows++;
        for (const s of d.specialties) {
          if (s.tendencies.length === 0) totalRows++;
          else totalRows += s.tendencies.length;
        }
      }
    }

    const dataset: RoleBankDataset = {
      version: typeof parsed.version === 'string' ? parsed.version : 'custom-import',
      sourceName:
        typeof parsed.sourceName === 'string'
          ? parsed.sourceName
          : 'نسخه بارگذاری‌شده بانک نقش‌ها (JSON)',
      sourceUrl: typeof parsed.sourceUrl === 'string' ? parsed.sourceUrl : 'local-json-import',
      isOfficialSource: Boolean(parsed.isOfficialSource),
      extractedAt: new Date().toISOString().slice(0, 10),
      totalRows: parsed.totalRows || totalRows,
      levels:
        Array.isArray(parsed.levels) && parsed.levels.length === 4
          ? parsed.levels
          : ['نقش', 'حوزه تخصصی', 'تخصص', 'گرایش'],
      roles: sanitizedRoles,
    };

    writeStorage(STORAGE_KEYS.CUSTOM_ROLE_BANK, dataset);
    return { ok: true, dataset };
  } catch {
    return {
      ok: false,
      error: 'فایل انتخاب‌شده قالب JSON معتبر ندارد. لطفاً ساختار آن را بررسی کنید.',
    };
  }
}

export interface RoleBankIndex {
  roleById: Map<string, OfficialRole>;
  domainById: Map<string, { role: OfficialRole; domain: RoleDomain }>;
  specialtyById: Map<
    string,
    { role: OfficialRole; domain: RoleDomain; specialty: RoleSpecialty }
  >;
  tendencyById: Map<
    string,
    {
      role: OfficialRole;
      domain: RoleDomain;
      specialty: RoleSpecialty;
      tendency: RoleTendency;
    }
  >;
  stats: {
    roles: number;
    domains: number;
    specialties: number;
    tendencies: number;
  };
}

export function buildRoleBankIndex(dataset: RoleBankDataset): RoleBankIndex {
  const roleById = new Map<string, OfficialRole>();
  const domainById = new Map<string, { role: OfficialRole; domain: RoleDomain }>();
  const specialtyById = new Map<
    string,
    { role: OfficialRole; domain: RoleDomain; specialty: RoleSpecialty }
  >();
  const tendencyById = new Map<
    string,
    {
      role: OfficialRole;
      domain: RoleDomain;
      specialty: RoleSpecialty;
      tendency: RoleTendency;
    }
  >();

  for (const role of dataset.roles) {
    roleById.set(role.id, role);
    for (const domain of role.domains) {
      domainById.set(domain.id, { role, domain });
      for (const specialty of domain.specialties) {
        specialtyById.set(specialty.id, { role, domain, specialty });
        for (const tendency of specialty.tendencies) {
          tendencyById.set(tendency.id, { role, domain, specialty, tendency });
        }
      }
    }
  }

  return {
    roleById,
    domainById,
    specialtyById,
    tendencyById,
    stats: {
      roles: roleById.size,
      domains: domainById.size,
      specialties: specialtyById.size,
      tendencies: tendencyById.size,
    },
  };
}

export function searchRoleBank(
  dataset: RoleBankDataset,
  query: string,
  limit = 32
): RoleSearchResult[] {
  const norm = normalizePersianText(query);
  if (!norm) return [];

  const tokens = norm.split(' ').filter(Boolean);
  const matchesAll = (text: string) => {
    const normalized = normalizePersianText(text);
    return tokens.every((tk) => normalized.includes(tk));
  };

  const results: RoleSearchResult[] = [];

  for (const role of dataset.roles) {
    if (matchesAll(`${role.title} ${role.description}`)) {
      results.push({
        roleId: role.id,
        roleTitle: role.title,
        level: 1,
        pathLabel: role.title,
      });
    }
    for (const domain of role.domains) {
      const domFull = `${role.title} ${domain.title}`;
      if (matchesAll(domFull)) {
        results.push({
          roleId: role.id,
          roleTitle: role.title,
          domainId: domain.id,
          domainTitle: domain.title,
          level: 2,
          pathLabel: `${role.title} / ${domain.title}`,
        });
      }
      for (const specialty of domain.specialties) {
        const specFull = `${domFull} ${specialty.title}`;
        if (matchesAll(specFull)) {
          results.push({
            roleId: role.id,
            roleTitle: role.title,
            domainId: domain.id,
            domainTitle: domain.title,
            specialtyId: specialty.id,
            specialtyTitle: specialty.title,
            level: 3,
            pathLabel: `${role.title} / ${domain.title} / ${specialty.title}`,
          });
        }
        for (const tendency of specialty.tendencies) {
          const tendFull = `${specFull} ${tendency.title}`;
          if (matchesAll(tendFull)) {
            results.push({
              roleId: role.id,
              roleTitle: role.title,
              domainId: domain.id,
              domainTitle: domain.title,
              specialtyId: specialty.id,
              specialtyTitle: specialty.title,
              tendencyId: tendency.id,
              tendencyTitle: tendency.title,
              level: 4,
              pathLabel: `${role.title} / ${domain.title} / ${specialty.title} / ${tendency.title}`,
            });
          }
          if (results.length >= limit) return results;
        }
      }
    }
  }

  return results.slice(0, limit);
}

export function createEmptyRoleSelection(): RoleHierarchySelection {
  return {
    roleIds: [],
    domainIds: [],
    specialtyIds: [],
    tendencyIds: [],
    requestMoreReview: false,
    reviewNote: '',
    state: 'ai_suggested',
    submittedAt: null,
  };
}

export function loadRoleSelection(scopeKey?: string): RoleHierarchySelection {
  return readScopedStorage<RoleHierarchySelection>(
    STORAGE_KEYS.ROLE_SELECTION,
    createEmptyRoleSelection(),
    scopeKey
  );
}

export function saveRoleSelection(
  selection: RoleHierarchySelection,
  scopeKey?: string
): void {
  writeScopedStorage(STORAGE_KEYS.ROLE_SELECTION, selection, scopeKey);
}
