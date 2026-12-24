export type DistributorEnvType = 'website' | 'messenger' | 'social' | 'software';

export type DistributorCategoryId =
  | 'vital'
  | 'very_important'
  | 'important'
  | 'medium'
  | 'low';

export interface TimeTierRow {
  tier: number; // 1..10
  gradeA: number;
  gradeB: number;
  gradeC: number;
}

export interface EvaluationPolicyConfig {
  version: number;
  updatedAt: string;
  updatedBy: string;
  gradeThresholds: {
    rejectMax: number; // 40 (<= 40 rejected / not counted)
    cMin: number; // 41
    cMax: number; // 60
    bMin: number; // 61
    bMax: number; // 80
    aMin: number; // 81
    aMax: number; // 100
  };
  timeTiers: TimeTierRow[];
  monthlyMinHours: number; // 60
  monthlyCapHours: number; // 180
  enableCarryOver: boolean; // true
  rollingMonthsWindow: number; // 3
  generalUserHoursPerActivity: number; // 1
  roleValidityDays: Record<string, number>;
  skillTimeTierMap: Record<string, number>;
}

export interface DistributorCategoryConfig {
  id: DistributorCategoryId;
  label: string;
  weightPercent: number; // e.g., 30, 25, 20, 15, 10
}

export interface DistributorParameterConfig {
  key: string;
  label: string;
  categoryId: DistributorCategoryId;
  min: number;
  max: number;
  isStatistical?: boolean; // memberCount, avgViews, avgLikes, avgComments
  isStrengthWeaknessEligible: boolean;
  enabledByEnvType: Record<DistributorEnvType, boolean>;
  labelByEnvType?: Partial<Record<DistributorEnvType, string>>;
}

export interface StatScoreTier {
  min: number;
  max: number | null; // null means Infinity
  score: number;
  label: string;
}

export interface MultiplierGroupConfig {
  id: 'low' | 'medium' | 'high';
  label: string;
  bonusPercent: number; // 20, 15, 0
  items: string[];
}

export interface DistributorEvalConfig {
  version: number;
  updatedAt: string;
  updatedBy: string;
  categories: DistributorCategoryConfig[];
  parameters: DistributorParameterConfig[];
  memberTiers: StatScoreTier[];
  viewTiers: StatScoreTier[];
  platformMultipliers: MultiplierGroupConfig[];
  topicMultipliers: MultiplierGroupConfig[];
  maxFinalScore: number; // 100
  evaluationCycleMonths: number; // 3
  aminMaxDaysPerActivity: number; // 90
  aminDaysPerReportByGrade: {
    A: number; // 5
    B: number; // 3
    C: number; // 1
  };
  levelThresholds: {
    weakMax: number; // 40
    mediumMax: number; // 60
    goodMax: number; // 80
    excellentMax: number; // 100
  };
}

export interface DistributorEvaluationInput {
  userId: string;
  userFullName: string;
  userNationalCode?: string;
  userPhone?: string;
  activityCardId?: string;
  activityTitle?: string;
  environmentId: string;
  environmentTitle: string;
  environmentUrl: string;
  environmentType: DistributorEnvType;
  isPrimaryEnvironment?: boolean;
  platformGroupId: 'low' | 'medium' | 'high';
  platformName?: string;
  topicGroupId: 'low' | 'medium' | 'high';
  topicName?: string;
  evaluatorName: string;
  // Raw statistical inputs
  memberCount: number;
  avgViews: number;
  avgLikes: number;
  avgComments: number;
  // Manual rubric parameter scores keyed by parameter.key
  parameterScores: Record<string, number>;
  // Amin distributor report count entered by evaluator (PDF p. 10)
  aminReportCount: number;
  evaluatorNote?: string;
}

export interface DistributorEvaluationComputation {
  rawWeightedScore: number; // 0..100 before multipliers
  platformBonusPercent: number;
  topicBonusPercent: number;
  totalBonusPercent: number;
  finalScore: number; // 0..100 capped at maxFinalScore
  levelKey: 'weak' | 'medium' | 'good' | 'excellent';
  levelLabel: string;
  qualityGrade: 'A' | 'B' | 'C' | 'D';
  categoryBreakdown: Array<{
    categoryId: DistributorCategoryId;
    label: string;
    weightPercent: number;
    earnedPercent: number;
    activeParamsCount: number;
  }>;
  memberTierScore: number;
  viewTierScore: number;
  likePercent: number;
  commentPercent: number;
  viewPercent: number;
  avgImpactPercent: number;
  qualitativeAudience: number;
  strengths: string[];
  weaknesses: string[];
  aminDaysAwarded: number;
}

export interface DistributorEnvironmentEvaluationRecord {
  id: string;
  userId: string;
  userFullName: string;
  userNationalCode: string;
  userPhone: string;
  activityCardId: string;
  activityTitle: string;
  environmentId: string;
  environmentTitle: string;
  environmentUrl: string;
  environmentType: DistributorEnvType;
  isPrimaryEnvironment: boolean;
  platformGroupId: 'low' | 'medium' | 'high';
  platformName: string;
  topicGroupId: 'low' | 'medium' | 'high';
  topicName: string;
  evaluatorName: string;
  evaluatedAt: string;
  status: 'latest' | 'archived';
  rawWeightedScore: number;
  platformBonusPercent: number;
  topicBonusPercent: number;
  finalScore: number;
  levelKey: 'weak' | 'medium' | 'good' | 'excellent';
  levelLabel: string;
  qualityGrade: 'A' | 'B' | 'C' | 'D';
  qualitativeAudience: number;
  strengths: string[];
  weaknesses: string[];
  aminReportCount: number;
  aminDaysAwarded: number;
  evaluatorNote: string;
  // Full details (hidden in user-facing view per PDF p. 9)
  details?: {
    memberCount: number;
    avgViews: number;
    avgLikes: number;
    avgComments: number;
    parameterScores: Record<string, number>;
    computation: DistributorEvaluationComputation;
  };
}

export interface MonthlyHourAllocation {
  monthIndex: number; // 1, 2, 3...
  monthLabel: string;
  allocatedHours: number;
  meetsMinimum: boolean;
}

export interface AminPaymentRecord {
  id: string;
  userId: string;
  roleTitle: string;
  periodLabel: string;
  standardHours: number;
  aminDays: number;
  syncStatus: 'pending' | 'sent' | 'paid' | 'rejected';
  paidAmountRials: number;
  trackingCode: string;
  note: string;
  updatedAt: string;
}

export type RenewalStatusChoice = 'completed' | 'renew' | 'unsure';

export interface ExpiryNotificationSettings {
  enabled: boolean;
  milestoneDays: number[]; // e.g. [10, 7, 3, 1, 0]
  channels: {
    inApp: boolean;
    bale: boolean;
    sms: boolean;
    internalTicket: boolean;
  };
  baseActionUrl: string;
  messageTemplate: string;
  updatedBy: string;
  updatedAt: string;
}

export interface RenewalSubmissionRecord {
  id: string;
  itemId: string;
  cardId: string;
  userId: string;
  userPhone: string;
  actorName: string;
  skillName: string;
  activityTitle: string;
  statusChoice: RenewalStatusChoice;
  note: string;
  evidenceLinks: string[];
  reviewStatus: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  newValidityDays: number;
  createdAt: string;
  reviewedAt: string;
  reviewedBy: string;
}

export type EvaluatorTierKey = 'A' | 'B' | 'C' | 'public';

export type UserEntityRole =
  | 'developer'
  | 'general_manager'
  | 'official_expert'
  | 'activist';

export interface UserEntityAssignmentRecord {
  phone: string;
  fullName: string;
  entityRole: UserEntityRole;
  note: string;
  updatedBy: string;
  updatedAt: string;
}

export type RoleMatrixKey =
  | 'developer'
  | 'general_manager'
  | 'official_expert'
  | 'activist_A'
  | 'activist_B'
  | 'activist_CD';

export interface RolePermissionSet {
  canAccessAdminPanel: boolean;
  canEditCoreSettings: boolean;
  canManageRoles: boolean;
  canVerifyStage1: boolean;
  canEvaluateOfficial: boolean;
  canEvaluateCards: boolean;
  canAuditEvaluations: boolean;
  canVetoOrRejectAnyEvaluation: boolean;
  canVetoPublicComments: boolean;
  canTagSpecialistRoles: boolean;
  canPublishAnnouncements: boolean;
  canManageUsers: boolean;
}

export interface RoleManagementMatrixConfig {
  roles: Record<RoleMatrixKey, RolePermissionSet>;
  updatedBy: string;
  updatedAt: string;
}

export interface PeerReviewMetaAuditItem {
  id: string;
  reviewId: string;
  auditorScopeKey: string;
  auditorName: string;
  auditorEntityRole: UserEntityRole;
  accuracyScore: number; // 0..100
  verdict: 'endorsed' | 'needs_revision' | 'vetoed_from_avg' | 'rejected';
  note: string;
  createdAt: string;
}

export interface PeerReviewSystemConfig {
  weights: {
    A: number; // default 3
    B: number; // default 2
    C: number; // default 1.5
    public: number; // default 1
  };
  positiveScoreThreshold: number; // default 50
  ownerPositiveBasePoints: number; // default 10 (* weight)
  ownerNegativePenaltyBasePoints: number; // default 5 (* weight)
  evaluatorReviewRewardPoints: number; // default 15
  publicCommentRewardPoints: number; // default 5
  publicCommentDailyCap: number; // default 25
  specialistBadgeThresholdCards: number; // default 5 distinct cards
  specialistRoleTagOptions: string[];
  updatedBy: string;
  updatedAt: string;
}

export interface PeerReviewCommentItem {
  id: string;
  reviewId: string;
  authorScopeKey: string;
  authorName: string;
  authorTier: EvaluatorTierKey;
  body: string;
  createdAt: string;
}

export interface UserSpecialistBadgeItem {
  roleTag: string;
  distinctCardCount: number;
  threshold: number;
  granted: boolean;
  grantedAt: string;
}

export interface UserPeerStandingSummary {
  userKey: string;
  entityRole: UserEntityRole;
  entityRoleLabel: string;
  evaluatorTier: EvaluatorTierKey;
  highestSkillGrade: 'A' | 'B' | 'C' | 'D' | 'none';
  canEvaluateInEvaluatorBox: boolean;
  canVetoPublicComments: boolean;
  canAuditAndVetoAnyEvaluation: boolean;
  evaluatedCardsCount: number;
  overallWeightedScore: number | null;
  overallLevelLabel: string;
  totalPoints: number;
  dailyCommentPointsUsed: number;
  dailyCommentPointsCap: number;
  specialistBadges: UserSpecialistBadgeItem[];
  canCreateSpecialistActivity: boolean;
}

export interface PageTextOverrideEntry {
  id: string;
  pageKey: string; // e.g. '/activity', '/dashboard', '/explore', '/my-page', '/auth', '/admin', '*'
  pageTitle: string;
  elementType: 'heading' | 'button' | 'paragraph' | 'label' | 'other';
  originalText: string;
  customText: string;
  updatedBy: string;
  updatedAt: string;
}

export interface UiContentConfig {
  brandLogoUrl: string;
  brandTitleImageUrl: string;
  authLoginTabLabel: string;
  authRegisterTabLabel: string;
  authLoginButtonLabel: string;
  authOtherMethodsTitle: string;
  authBaleButtonLabel: string;
  authOtpButtonLabel: string;
  authGovGatewayButtonLabel: string;
  authHawzahButtonLabel: string;
  authRegisterCharterTitle: string;
  authRegisterCharterText: string;
  authRegisterCharterMoreLabel: string;
  authRegisterCharterLessLabel: string;
  authRegisterCharterCheckboxLabel: string;
  authRegisterSubmitLabel: string;
  authRegisterOtherMethodsTitle: string;
  authRegisterGovButtonLabel: string;
  authRegisterHawzahButtonLabel: string;
  authShahkarFallbackNotice: string;
  authShahkarDocUploadLabel: string;
  postActivityModalTitle?: string;
  postActivityModalBody?: string;
  postActivityModalButtonLabel?: string;
  postActivityModalAutoCloseSeconds?: number;
  queueMinutesPerReview?: number;
  queueWorkHoursPerDay?: number;
  queueVerifiersCount?: number;
  pageOverrides?: PageTextOverrideEntry[];
  updatedBy: string;
  updatedAt: string;
}
