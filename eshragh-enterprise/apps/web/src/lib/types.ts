export type FieldVerificationStatus =
  | 'user_declared'
  | 'ai_inferred'
  | 'supported_by_evidence'
  | 'pending_human_review'
  | 'verified_by_human'
  | 'needs_document'
  | 'needs_revision'
  | 'conflicting'
  | 'referred_to_specialist'
  | 'rejected_by_human'
  | 'closed_by_user'
  | 'expired';

export interface UserProfile {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  username: string;
  province: string;
  roleLabel: string;
  bio?: string;
  coverPreset?: string;
  avatarUrl?: string;
  profileCompleted?: boolean;
  accessRole?: 'user' | 'expert' | 'reviewer' | 'admin' | 'developer';
  identityVerified: boolean;
  baleLinked: boolean;
  avatarInitials: string;
}

export interface ManagedUser {
  id: string;
  phone: string;
  fullName: string;
  username: string;
  province: string;
  roleLabel: string;
  accessRole: 'user' | 'expert' | 'reviewer' | 'admin' | 'developer';
  identityVerified: boolean;
  baleLinked: boolean;
}

export interface ActivityEnvironment {
  id: string;
  platform: 'eitaa' | 'bale' | 'instagram' | 'telegram' | 'website' | 'aparat';
  platformLabel: string;
  title: string;
  url: string;
  handle: string;
  membersCount: string;
  verified: boolean;
}

export interface FieldAssessment {
  fieldKey: string;
  label: string;
  value: string;
  origin: 'ai' | 'user' | 'crawler' | 'human';
  status: FieldVerificationStatus;
  confidencePercent: number;
  requiredDocuments?: string;
  reviewerNote?: string;
  reviewerName?: string;
  reviewedAt?: string;
  pointsAwarded?: number;
}

export interface ActivityCard {
  id: string;
  ownerId: string;
  ownerFullName: string;
  ownerUsername: string;
  title: string;
  summary: string;
  roleHint: string;
  domain: string;
  specialty: string;
  skills: string[];
  experienceLabel: string;
  environments: ActivityEnvironment[];
  fields: FieldAssessment[];
  dossierCaseId: string;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PointLedgerEntry {
  id: string;
  title: string;
  sourceLabel: string;
  sourceType: 'onboarding' | 'verification' | 'evaluation' | 'mission' | 'reversal';
  pointType: string;
  amount: number;
  status: 'active' | 'pending' | 'revoked';
  cardId?: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  category: 'announcements' | 'verification';
  sourceLabel: string;
  title: string;
  body: string;
  tone: 'info' | 'success' | 'warning';
  read: boolean;
  actionUrl?: string;
  actionLabel?: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  trackingCode: string;
  subject: string;
  description: string;
  status: 'new' | 'in_review' | 'in_progress' | 'resolved' | 'rejected';
  adminNote?: string;
  reporterName: string;
  reporterPhone: string;
  createdAt: string;
}

export interface HubServiceItem {
  id: string;
  title: string;
  category: 'فضاهای کاری' | 'هاست و میزبانی' | 'سایر خدمات';
  costBaha: number;
  capacityLabel?: string;
  summary: string;
  tags: string[];
}

export interface DirectMessage {
  id: string;
  sender: 'me' | 'peer';
  text: string;
  sentAt: string;
}

export interface DirectThread {
  id: string;
  peerName: string;
  peerUsername: string;
  peerRole: string;
  unreadCount: number;
  messages: DirectMessage[];
}

export interface CatalogSkillEntry {
  id: string;
  role: string;
  domain: string;
  specialty: string;
  skill: string;
  requiredDocs: string;
}

export interface PolicySettings {
  requireHumanFinalApproval: boolean;
  otpDigits: number;
  baleTwoStepEnabled: boolean;
  baleMagicLinkTtlSeconds: number;
  contentWeight: number;
  mediumWeight: number;
  qualityWeight: number;
  impactWeight: number;
  firstActivityPoints: number;
  profileCompletedPoints: number;
  registrationPoints: number;
}
