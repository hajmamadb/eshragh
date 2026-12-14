import { AdminSectionKey } from '../lib/routes';
import {
  ActivityEnvironmentItem,
  ActivityMediaAttachment,
  ActivityRecord,
  ActivitySample,
  ChannelMetricsSnapshot,
  PlatformChannelType,
  ProfileActivityCard,
  RoleSkillVerdictStatus,
} from './activity';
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
  documentId?: string;
  metricsHistory?: ChannelMetricsSnapshot[];
  roleHierarchy?: string;
  aiConfidencePercent?: number;
  aiReasoning?: string;
  documentName?: string;
  documentUrl?: string;
  activityTitle?: string;
  /** Linked full activity card for reviewer cross-checking */
  relatedCard?: ProfileActivityCard;
  /** All related real activity environments/channels attached to the activity */
  relatedEnvironments?: ActivityEnvironmentItem[];
  /** All uploaded files, portfolio samples, screenshots, and documents */
  relatedAttachments?: ActivityMediaAttachment[];
  /** Portfolio samples recorded on the user's ActivityRecord */
  relatedSamples?: ActivitySample[];
  /** Original raw description written by the user */
  userActivityDescription?: string;
  /** AI verdict classification and missing document hint (if any) */
  verdictStatus?: RoleSkillVerdictStatus;
  requiredDocumentHint?: string;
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

export type SkillEvaluationGrade = 'A' | 'B' | 'C' | 'D' | 'pending';

export type SkillEvaluationLifecycleStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'stagnant_closed'
  | 'rejected'
  | 'pending';

export interface SkillEvaluationCriteriaScores {
  quantity: number;
  quality: number;
  content: number;
  environment: number;
}

export type SkillEvaluationRubricVersion = 1 | 2;

export interface SkillEvaluationHistoryEntry {
  id: string;
  fromGrade?: SkillEvaluationGrade;
  toGrade: SkillEvaluationGrade;
  scorePercent?: number | null;
  rubricVersion?: SkillEvaluationRubricVersion;
  criteriaScores?: SkillEvaluationCriteriaScores;
  previousEvaluation?: {
    rubricVersion: SkillEvaluationRubricVersion;
    grade: SkillEvaluationGrade;
    scorePercent: number | null;
    criteriaScores: SkillEvaluationCriteriaScores;
    evaluatorNote: string;
    evaluatedBy: string;
    evaluatedAt: string;
  };
  note: string;
  evaluatedBy: string;
  createdAt: string;
}

export interface SkillEvaluationRecord {
  itemId: string;
  cardId: string;
  userId: string;
  userPhone: string;
  skillName: string;
  activityTitle: string;
  grade: SkillEvaluationGrade;
  scorePercent: number | null;
  /** Missing version means the legacy four-by-25 rubric. */
  rubricVersion?: SkillEvaluationRubricVersion;
  criteriaScores: SkillEvaluationCriteriaScores;
  evaluatorNote: string;
  evaluatedBy: string;
  validityDays: number;
  reminderDaysBefore: number;
  validUntil: string;
  reminderAt: string;
  lifecycleStatus: SkillEvaluationLifecycleStatus;
  reminderSentAt: string;
  reminderResponse: '' | 'yes' | 'no';
  renewalCount: number;
  lastRenewedAt: string;
  continuationNote: string;
  closedAt: string;
  history: SkillEvaluationHistoryEntry[];
  evaluatedAt: string;
  updatedAt: string;
}

export type SkillEvaluationStore = Record<string, SkillEvaluationRecord>;

export interface RenewalNotificationChannelLog {
  channel: 'in_app' | 'sms' | 'social_bot';
  labelFa: string;
  destination: string;
  status: 'delivered' | 'queued';
  sentAt: string;
}

export interface ActivityRenewalNotification {
  id: string;
  itemId: string;
  cardId: string;
  userId: string;
  userPhone: string;
  skillName: string;
  activityTitle: string;
  grade: SkillEvaluationGrade;
  notificationType:
    | 'initial_grant'
    | 'pre_expiry_reminder'
    | 'renewal_confirmed'
    | 'activity_closed'
    | 'role_confirmed';
  channels: RenewalNotificationChannelLog[];
  messageFa: string;
  validityDays: number;
  remainingDays: number;
  requiresAction: boolean;
  actionStatus: 'pending' | 'confirmed_yes' | 'declined_no' | 'dismissed';
  createdAt: string;
  respondedAt: string;
}

export interface AdminDashboardProps {
  currentUser: UserProfile | null;
  currentUserActivity: ActivityRecord;
  initialSection?: AdminSectionKey;
  initialRoleSkillEntryId?: string | null;
  onSectionChange?: (section: AdminSectionKey) => void;
  onRoleSkillEntryChange?: (entryId: string | null) => void;
  onExitAdmin: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}
