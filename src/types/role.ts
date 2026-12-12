export interface RoleTendency {
  id: string;
  code: string;
  title: string;
  roleSkillTitle?: string;
  gradeCount?: number | null;
}

export interface RoleSkillEntry {
  id: string;
  rowIndex: number;
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  roleSkillTitle: string; // Column E: combined Role-Skill title (e.g. "فیلمنامه نویس")
  updatedAt: string;
}

export interface RoleSkillCatalogStats {
  total: number;
  filledColumnE: number;
  emptyColumnE: number;
  rolesCount: number;
}

export type RoleSkillVerificationStatus = 'verified' | 'rejected' | 'pending' | 'unverified';

export type RoleSkillProficiencyTier = 'weak' | 'average' | 'good' | 'very_good';

export interface RoleSkillProficiencyLevel {
  tier: RoleSkillProficiencyTier;
  levelNumber: 1 | 2 | 3 | 4;
  label: 'ضعیف' | 'متوسط' | 'خوب' | 'خیلی خوب';
  isDefaultEstimate: boolean;
}

export interface RoleSkillRelatedActivity {
  cardId: string;
  itemId?: string;
  title: string;
  summary: string;
  detectedRole: string;
}

export interface ResolvedUserRoleSkill {
  id: string;
  displayName: string;
  isFromColumnE: boolean;
  catalogEntry: {
    id?: string;
    role: string;
    domain: string;
    specialty: string;
    tendency: string;
    roleSkillTitle: string;
  };
  verificationStatus: RoleSkillVerificationStatus;
  verificationLabel: string;
  proficiencyLevel: RoleSkillProficiencyLevel;
  reasonText: string;
  relatedActivities: RoleSkillRelatedActivity[];
}

export interface RoleSpecialty {
  id: string;
  code: string;
  title: string;
  gradeCount?: number | null;
  tendencies: RoleTendency[];
}

export interface RoleDomain {
  id: string;
  code: string;
  title: string;
  gradeCount?: number | null;
  specialties: RoleSpecialty[];
}

export interface OfficialRole {
  id: string;
  code: string;
  title: string;
  description: string;
  domains: RoleDomain[];
}

export interface RoleBankDataset {
  version: string;
  sourceName: string;
  sourceUrl: string;
  isOfficialSource: boolean;
  extractedAt: string;
  totalRows: number;
  levels: [string, string, string, string];
  roles: OfficialRole[];
}

export type RoleAssignmentState =
  | 'ai_suggested'
  | 'user_selected'
  | 'requested_for_review'
  | 'expert_verified';

export interface RoleHierarchySelection {
  roleIds: string[];
  domainIds: string[];
  specialtyIds: string[];
  tendencyIds: string[];
  requestMoreReview: boolean;
  reviewNote: string;
  state: RoleAssignmentState;
  submittedAt: string | null;
}

export interface RoleSearchResult {
  roleId: string;
  roleTitle: string;
  domainId?: string;
  domainTitle?: string;
  specialtyId?: string;
  specialtyTitle?: string;
  tendencyId?: string;
  tendencyTitle?: string;
  level: 1 | 2 | 3 | 4;
  pathLabel: string;
}
