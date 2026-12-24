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
