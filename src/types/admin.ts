import { AdminSectionKey } from '../lib/routes';
import { ActivityRecord, ChannelMetricsSnapshot, PlatformChannelType } from './activity';
import { UserProfile } from './user';

export type AdminVerificationStatus =
  | 'verified'
  | 'pending'
  | 'unverified'
  | 'rejected';

export type AdminVerificationStage =
  | 'identity'
  | 'ownership'
  | 'roles'
  | 'skills';

export interface AdminAuditNote {
  id: string;
  author: string;
  note: string;
  fromStatus?: AdminVerificationStatus;
  toStatus: AdminVerificationStatus;
  createdAt: string;
}

export interface AdminVerificationEvidence {
  nationalCode?: string;
  phone?: string;
  province?: string;
  education?: string;
  shahkarMatched?: boolean;
  shahkarTrackingId?: string;
  platform?: PlatformChannelType;
  platformLabel?: string;
  url?: string;
  handleOrDomain?: string;
  verificationCode?: string;
  verificationMethodLabel?: string;
  membersCount?: string;
  avgViews?: string;
  weeklyPosts?: string;
  metricsHistory?: ChannelMetricsSnapshot[];
  roleHierarchy?: string;
  aiConfidencePercent?: number;
  aiReasoning?: string;
  documentName?: string;
  documentUrl?: string;
  activityTitle?: string;
}

export interface AdminVerificationItem {
  id: string;
  userId: string;
  userFullName: string;
  userUsername: string;
  userInitials: string;
  userProvince: string;
  userPhone: string;
  userNationalCode: string;
  activityTitle: string;
  stage: AdminVerificationStage;
  title: string;
  subtitle: string;
  status: AdminVerificationStatus;
  latestNote: string;
  notesHistory: AdminAuditNote[];
  submittedAt: string;
  updatedAt: string;
  evidence: AdminVerificationEvidence;
  isLiveCurrentUser?: boolean;
}

export interface AdminUserDossier {
  userId: string;
  fullName: string;
  username: string;
  initials: string;
  province: string;
  phone: string;
  nationalCode: string;
  education: string;
  groupName: string;
  activitiesCount: number;
  submittedAt: string;
  isLiveCurrentUser?: boolean;
  items: AdminVerificationItem[];
}

export interface AdminReviewOverride {
  status: AdminVerificationStatus;
  latestNote: string;
  notesHistory: AdminAuditNote[];
  updatedAt: string;
}

export type AdminReviewStore = Record<string, AdminReviewOverride>;

export interface AdminDashboardProps {
  currentUser: UserProfile | null;
  currentUserActivity: ActivityRecord;
  initialSection?: AdminSectionKey;
  onSectionChange?: (section: AdminSectionKey) => void;
  onExitAdmin: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}
