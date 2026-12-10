export interface RoleTendency {
  id: string;
  code: string;
  title: string;
  gradeCount?: number | null;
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
