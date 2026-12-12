// ============================================================================
// Eshragh Comprehensive Rule-Based Gamification Engine — Core Type Definitions
// Zero hardcoded business logic: all entities are data-driven & DB-persisted.
// Strictly separates: (1) Profile/Identity Info, (2) Verification/Trust,
// (3) Behavioral Progress/Participation, and (4) Official Service Entitlement.
// ============================================================================

export type GamificationEngineType =
  | 'progression'
  | 'mission'
  | 'badge'
  | 'points'
  | 'collaboration'
  | 'service_path'
  // Legacy domain tags kept compatible for filtering
  | 'identity'
  | 'skill'
  | 'presence'
  | 'social';

export type TrustTier =
  | 'self_declared'
  | 'documented'
  | 'verified'
  | 'real_verified_outcome';

export type EntityPublishStatus =
  | 'draft'
  | 'scheduled'
  | 'active'
  | 'inactive'
  | 'archived'
  | 'expired';

// 4-Level Skill Proficiency (strictly independent of global user level)
export type SkillProficiencyLevel = 1 | 2 | 3 | 4;
export type VerifiedSkillLevel = 0 | SkillProficiencyLevel;

// 7 Explicit Skill Verification Statuses (Section 3.3)
export type SkillVerificationStatus =
  | 'self_declared'
  | 'documented'
  | 'pending_evaluation'
  | 'evaluated'
  | 'verified'
  | 'rejected'
  | 'expired';

export type SkillVerificationMethod =
  | 'portfolio'
  | 'exam'
  | 'expert_review'
  | 'ai_evidence'
  | 'peer_panel';

export type ActivityIdentityMode = 'individual' | 'group' | 'organization';

export type VerificationState =
  | 'not_submitted'
  | 'submitted'
  | 'documented'
  | 'verified'
  | 'rejected';

// 3 Explicit Organizational Membership Statuses (Section 3.4)
export type OrgMembershipVerificationStatus =
  | 'self_declared'
  | 'confirmed_by_org_manager'
  | 'verified_org_role';

// Explicit Media / Environment Ownership Status (Section 3.5)
export type EnvironmentOwnershipStatus =
  | 'unverified_self_declared'
  | 'pending_verification'
  | 'verified';

// ----------------------------------------------------------------------------
// 1. Points & Ledger (Separated Currencies — Zero Reward for Raw Identity Forms)
// ----------------------------------------------------------------------------
export interface PointType {
  id: string;
  code: string; // 'progress' | 'participation' | 'social_trust' | 'collective' | custom
  title: string;
  description: string;
  unitLabel: string;
  color: string;
  icon: string;
  /** When true, only verified / real_verified_outcome events or manual admin entries can grant it */
  trustProtected: boolean;
  dailyCap: number | null;
  weeklyCap: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PointLedgerEntryType =
  | 'credit'
  | 'debit'
  | 'reversal'
  | 'manual_adjust';

export type RewardGrantStatus = 'active' | 'suspended' | 'revoked' | 'expired';

export interface PointLedgerEntry {
  id: string;
  userId: string;
  pointTypeId: string;
  amount: number;
  entryType: PointLedgerEntryType;
  status: RewardGrantStatus;
  reason: string;
  sourceType: 'rule' | 'mission' | 'badge' | 'manual' | 'campaign' | 'reversal';
  sourceId?: string;
  ruleId?: string;
  ruleVersion?: number;
  eventId?: string;
  idempotencyKey?: string;
  reversedEntryId?: string;
  createdBy: string;
  createdAt: string;
}

// ----------------------------------------------------------------------------
// 2. Rule Engine (Visual Nested AND/OR + 15 Operators + Versioning)
// ----------------------------------------------------------------------------
export type RuleOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'lt'
  | 'gte'
  | 'lte'
  | 'contains'
  | 'not_contains'
  | 'exists'
  | 'not_exists'
  | 'count_min'
  | 'count_max'
  | 'in_time_range'
  | 'is_completed'
  | 'is_verified';

export type LogicalCombinator = 'AND' | 'OR';

export interface RuleCondition {
  id: string;
  kind: 'condition';
  field: string;
  operator: RuleOperator;
  value?: string | number | boolean | string[];
  valueTo?: string | number;
  label?: string;
}

export interface RuleGroup {
  id: string;
  kind: 'group';
  combinator: LogicalCombinator;
  children: Array<RuleCondition | RuleGroup>;
}

export type RewardActionType =
  | 'award_points'
  | 'grant_badge'
  | 'promote_level'
  | 'unlock_mission'
  | 'grant_capability'
  | 'grant_title'
  | 'contribution_credit'
  | 'collective_reward'
  | 'event_invitation';

export interface RewardAction {
  id: string;
  type: RewardActionType;
  pointTypeId?: string;
  amount?: number;
  badgeId?: string;
  levelId?: string;
  missionId?: string;
  capabilityKey?: string;
  capabilityLabel?: string;
  specialTitle?: string;
  eventInvitationTitle?: string;
  collectiveTarget?: 'group' | 'organization';
  rewardDefinitionId?: string;
  targetSkillId?: string;
  note?: string;
}

export interface GamificationRule {
  id: string;
  code: string;
  title: string;
  description: string;
  engine: GamificationEngineType;
  triggerEvents: string[];
  audienceId: string | null;
  conditionTree: RuleGroup;
  actions: RewardAction[];
  priority: number;
  isOneTime: boolean;
  maxExecutionsPerUser: number | null;
  cooldownMinutes: number | null;
  dailyCap: number | null;
  requireVerifiedEvent: boolean;
  status: EntityPublishStatus;
  publishAt: string | null;
  expireAt: string | null;
  campaignId: string | null;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface GamificationRuleVersion {
  id: string;
  ruleId: string;
  version: number;
  snapshot: GamificationRule;
  changeNote: string;
  publishedBy: string;
  publishedAt: string;
}

// ----------------------------------------------------------------------------
// 3. Progression Engine (Paths, Chapters, Parallel & Branching Paths, Fast-Track)
// ----------------------------------------------------------------------------
export type ProgressionPathKind = 'general' | 'parallel' | 'branching' | 'specialized';

export interface ProgressionChapter {
  id: string;
  order: number;
  code: string;
  title: string;
  description: string;
  prerequisiteChapterIds: string[];
  missionIds: string[];
  completionBadgeId: string | null;
  /** Optional condition allowing experienced members to bypass / fast-track this chapter */
  fastTrackConditionTree: RuleGroup | null;
  /** Optional branching condition for conditional chapters */
  branchConditionTree: RuleGroup | null;
}

export interface ProgressionPath {
  id: string;
  code: string;
  title: string;
  description: string;
  kind: ProgressionPathKind;
  audienceId: string | null;
  chapters: ProgressionChapter[];
  completionBadgeId: string | null;
  allowFastTrack: boolean;
  status: EntityPublishStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UserPathProgress {
  userId: string;
  pathId: string;
  progressPercent: number;
  currentChapterId: string | null;
  completedChapterIds: string[];
  fastTrackedChapterIds: string[];
  completedMissionIds: string[];
  isCompleted: boolean;
  updatedAt: string;
}

// ----------------------------------------------------------------------------
// 4. Service Path Engine (8 Strictly Independent Lifecycle States!)
// ----------------------------------------------------------------------------
export type ServicePathLifecycleState =
  | 'gamification_not_started'
  | 'gamification_in_progress'
  | 'gamification_completed'
  | 'service_requested'
  | 'official_review_in_progress'
  | 'approved'
  | 'rejected'
  | 'service_activated';

export interface ServicePath {
  id: string;
  code: string;
  title: string;
  description: string;
  serviceCategory: string; // e.g. 'شهریه تکریمی' | 'بیمه مرکز خدمات' | 'حمایت آموزشی' | 'طرح ویژه' | 'فراخوان'
  audienceId: string | null; // target group (mandatory eligibility gate)
  startAt: string | null;
  endAt: string | null;
  missionIds: string[];
  missionWeights: Record<string, number>;
  entryConditionTree: RuleGroup | null;
  completionConditionTree: RuleGroup | null;
  requiredDocuments: string[];
  reviewStages: string[];
  finalApprovingAuthority: string;
  completionBadgeId: string | null;
  status: EntityPublishStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UserServicePathRecord {
  id: string;
  userId: string;
  servicePathId: string;
  /** Strictly separated 8-state lifecycle: gamification completion NEVER auto-approves service */
  lifecycleState: ServicePathLifecycleState;
  gamificationProgressPercent: number;
  completedMissionIds: string[];
  submittedDocuments: Array<{ title: string; urlOrNote: string; submittedAt: string }>;
  requestSubmittedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
  decisionAt?: string;
  activatedAt?: string;
  updatedAt: string;
}

// ----------------------------------------------------------------------------
// 5. Badges & Badge Chains (Strict Separation: Role vs Skill, Self-Declared vs Verified)
// ----------------------------------------------------------------------------
export type BadgeCategory =
  | 'identity'
  | 'education'
  | 'skill'
  | 'role'
  | 'activity'
  | 'media'
  | 'networking'
  | 'feedback'
  | 'collaboration'
  | 'service'
  | 'organization'
  | 'progression'
  | 'special';

export type BadgeGroupType =
  | 'identity_specialty'
  | 'participation'
  | 'progression';

export type BadgeVerificationKind =
  | 'self_declared'
  | 'evaluated'
  | 'verified'
  | 'behavioral';

export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'special';

export interface BadgeStage {
  id: string;
  stageNumber: number;
  title: string;
  description: string;
  conditionTree: RuleGroup;
  rewards: RewardAction[];
}

export interface BadgeChain {
  id: string;
  code: string;
  title: string;
  description: string;
  badgeIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GamificationBadge {
  id: string;
  code: string;
  title: string;
  description: string;
  purpose: string;
  icon: string;
  imageUrl?: string;
  color: string;
  category: BadgeCategory;
  badgeGroup?: BadgeGroupType;
  verificationKind?: BadgeVerificationKind;
  issuanceMode?: 'automatic' | 'admin_approval';
  /** Optional scope binding to a specific role or specific skill */
  scopedRoleId?: string | null;
  scopedSkillId?: string | null;
  engine: GamificationEngineType;
  tier: BadgeTier;
  tierRank: number;
  chainId: string | null;
  chainOrder: number | null;
  audienceId: string | null;
  isPermanent: boolean;
  validDays: number | null;
  visibility: 'public' | 'private';
  isSecret: boolean;
  isMultiStage: boolean;
  stages: BadgeStage[];
  prerequisiteBadgeIds: string[];
  conditionTree: RuleGroup | null;
  attachedRewards: RewardAction[];
  status: EntityPublishStatus;
  publishAt: string | null;
  campaignId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserBadgeGrant {
  id: string;
  userId: string;
  badgeId: string;
  /** For per-skill verified badges, identifies the exact single verified skill */
  targetSkillId?: string;
  targetSkillTitle?: string;
  stageNumber: number;
  status: RewardGrantStatus;
  approvalState?: 'approved' | 'pending_approval' | 'rejected';
  grantedAt: string;
  expiresAt: string | null;
  ruleId?: string;
  ruleVersion?: number;
  eventId?: string;
  idempotencyKey: string;
  reason: string;
  revokedReason?: string;
  revokedAt?: string;
  grantedBy: string;
}

// ----------------------------------------------------------------------------
// 6. Global Levels (Behavioral Progress — Independent from Skill Levels & Identity Info)
// ----------------------------------------------------------------------------
export interface GamificationLevel {
  id: string;
  rank: number;
  code: string;
  title: string;
  description: string;
  icon: string;
  imageUrl?: string;
  color: string;
  pointTypeId: string;
  minPoints: number;
  prerequisiteLevelId: string | null;
  prerequisiteBadgeIds: string[];
  extraConditionTree: RuleGroup | null;
  perks: string[];
  capabilities: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ----------------------------------------------------------------------------
// 7. Missions & Quests
// ----------------------------------------------------------------------------
export type MissionType =
  | 'profile_intro'
  | 'verification'
  | 'skill_intro'
  | 'skill_evaluation'
  | 'member_discovery'
  | 'feedback_give'
  | 'feedback_receive'
  | 'synergy_send'
  | 'synergy_accept'
  | 'collaboration'
  | 'group_participation'
  | 'call_participation'
  | 'service_delivery'
  | 'service_path'
  | 'single_step'
  | 'multi_step'
  | 'chained'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'seasonal'
  | 'individual'
  | 'group'
  | 'organization'
  | 'collaborative'
  | 'secret'
  | 'event_driven';

export interface MissionStep {
  id: string;
  order: number;
  title: string;
  description: string;
  targetEvent?: string;
  conditionTree: RuleGroup;
  targetCount: number;
  stepRewards: RewardAction[];
}

export interface GamificationMission {
  id: string;
  code: string;
  name: string;
  displayTitle: string;
  description: string;
  goal?: string;
  imageUrl?: string;
  icon: string;
  category: string;
  engine: GamificationEngineType;
  missionType: MissionType;
  isMandatory?: boolean;
  weight?: number; // contribution weight to path/chapter progress
  pathId?: string | null;
  chapterId?: string | null;
  servicePathId?: string | null;
  completingEvent?: string | null;
  requiresAdminApproval?: boolean;
  audienceId: string | null;
  startConditionTree: RuleGroup | null;
  completionConditionTree: RuleGroup | null;
  steps: MissionStep[];
  validDays: number | null;
  startAt: string | null;
  endAt: string | null;
  maxCompletions: number;
  prerequisiteMissionIds: string[];
  chainId: string | null;
  chainOrder: number | null;
  levelId: string | null;
  rewards: RewardAction[];
  status: EntityPublishStatus;
  campaignId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type UserMissionStatus =
  | 'locked'
  | 'available'
  | 'in_progress'
  | 'pending_approval'
  | 'completed'
  | 'expired';

export interface UserMissionProgress {
  id: string;
  userId: string;
  missionId: string;
  status: UserMissionStatus;
  completedStepIds: string[];
  completionCount: number;
  progressPercent: number;
  startedAt: string | null;
  completedAt: string | null;
  approvedBy?: string;
  lastUpdatedAt: string;
}

// ----------------------------------------------------------------------------
// 8. Reusable Rewards Catalog, Events, Audiences, Campaigns
// ----------------------------------------------------------------------------
export interface GamificationRewardDefinition {
  id: string;
  code: string;
  title: string;
  description: string;
  rewardType: RewardActionType;
  config: Omit<RewardAction, 'id' | 'type'>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EventDefinition {
  id: string;
  code: string;
  title: string;
  description: string;
  engine: GamificationEngineType;
  defaultTrustTier: TrustTier;
  isSystem: boolean;
  isActive: boolean;
  payloadSchemaHint: string;
  createdAt: string;
}

export interface GamificationEventLog {
  id: string;
  idempotencyKey: string;
  eventType: string;
  userId: string;
  trustTier: TrustTier;
  payload: Record<string, unknown>;
  matchedRuleIds: string[];
  grantsSummary: string[];
  anomalyFlag: boolean;
  anomalyReason?: string;
  processedAt: string;
}

export interface AudienceSegment {
  id: string;
  code: string;
  title: string;
  description: string;
  isSystem: boolean;
  conditionTree: RuleGroup;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GamificationCampaign {
  id: string;
  code: string;
  title: string;
  description: string;
  engine: GamificationEngineType | 'all';
  themeColor: string;
  audienceId: string | null;
  missionIds: string[];
  badgeIds: string[];
  ruleIds: string[];
  bonusMultiplier: number;
  startAt: string;
  endAt: string;
  goalParticipants: number;
  goalCompletions: number;
  status: EntityPublishStatus;
  createdAt: string;
  updatedAt: string;
}

// ----------------------------------------------------------------------------
// 9. User 5-Dimension Profile + Feedbacks + Media Links + 5-Stage Collabs
// ----------------------------------------------------------------------------
export interface SkillEvidenceItem {
  id: string;
  title: string;
  type: 'portfolio' | 'exam' | 'certificate' | 'expert_endorsement' | 'link';
  urlOrNote: string;
  submittedAt: string;
  reviewStatus: 'pending' | 'approved' | 'rejected';
}

export interface UserSkillRecord {
  id: string;
  roleId: string;
  roleTitle: string;
  domainId: string;
  domainTitle: string;
  specialtyId: string;
  specialtyTitle: string;
  skillId: string;
  skillTitle: string;
  declaredLevel: SkillProficiencyLevel;
  verifiedLevel: VerifiedSkillLevel;
  verificationStatus: SkillVerificationStatus;
  verificationMethod?: SkillVerificationMethod;
  /** Evaluator name or official authority (Section 3.3) */
  evaluatorOrAuthority?: string;
  lastEvaluatedAt?: string;
  evidenceItems: SkillEvidenceItem[];
  updatedAt: string;
  verifiedAt?: string;
}

export interface UserEnvironmentLinkRecord {
  id: string;
  platform: string;
  platformLabel: string;
  title: string;
  url: string;
  ownershipStatus: EnvironmentOwnershipStatus;
  verifiedAt?: string;
  /** Separated from ownership (Section 3.5): future independent media quality/impact metrics */
  contentQualityScore?: number | null;
  audienceImpactScore?: number | null;
  createdAt: string;
}

export interface UserOrganizationMembership {
  id: string;
  name: string;
  type: 'group' | 'organization';
  role: 'member' | 'manager' | 'founder';
  positionTitle?: string;
  profileCompleted: boolean;
  /** 3 explicit statuses: self_declared | confirmed_by_org_manager | verified_org_role */
  membershipStatus?: OrgMembershipVerificationStatus;
  verificationStatus: VerificationState;
  confirmedByManagerName?: string;
  joinedAt: string;
  verifiedAt?: string;
}

export interface UserFeedbackRecord {
  id: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  text: string;
  category: 'skill' | 'collaboration' | 'content' | 'general';
  isValidQuality: boolean;
  recipientConfirmed: boolean;
  reportedInappropriate: boolean;
  createdAt: string;
  confirmedAt?: string;
}

export interface UserConnectionRecord {
  id: string;
  peerUserId: string;
  peerFullName: string;
  peerRole: string;
  peerSkills: string[];
  status: 'pending' | 'accepted' | 'rejected';
  isComplementarySkill: boolean;
  introducedByUserId?: string;
  createdAt: string;
  acceptedAt?: string;
}

export interface UserReferralRecord {
  id: string;
  referredUserId: string;
  referredName: string;
  referredIdentityVerified: boolean;
  createdAt: string;
  verifiedAt?: string;
}

export type CollaborationType =
  | 'service_offered'
  | 'service_received'
  | 'joint_project'
  | 'team_collaboration'
  | 'problem_solving';

// 5-Stage Collaboration Lifecycle (Section 4.5 & 9)
export type CollaborationStageStatus =
  | 'draft'
  | 'requested'
  | 'accepted'
  | 'in_progress'
  | 'awaiting_confirmation'
  | 'mutually_verified'
  | 'disputed';

export interface UserCollaborationRecord {
  id: string;
  type: CollaborationType;
  title: string;
  description: string;
  counterpartyUserId: string;
  counterpartyName: string;
  initiatorConfirmed: boolean;
  counterpartyConfirmed: boolean;
  outcomeSummary: string;
  qualityRating: number | null;
  status: CollaborationStageStatus;
  createdAt: string;
  acceptedAt?: string;
  completedAt?: string;
  verifiedAt?: string;
}

export interface UserGamificationProfile {
  userId: string;
  fullName: string;
  username: string;
  province: string;
  isActive: boolean;
  registeredAt: string;
  lastActiveAt: string;
  /** Optional cohort/eligibility tags (e.g. 'howzeh_stipend_eligible', 'insurance_eligible') */
  cohortTags?: string[];

  // Dimension 1: Personal Identity (NO automatic points/badges; sensitive PII masked publicly)
  personalIdentityStatus: VerificationState;
  personalIdentityDocumentsCount: number;
  shahkarVerified: boolean;
  nationalCodeMasked?: string;

  // Dimension 2: Scientific & Seminary Identity (Self-declared by default, opt-in public visibility)
  educationTrack: 'seminary' | 'university' | 'both' | 'none';
  educationCenter?: string;
  educationLevel: string;
  educationField: string;
  educationStatus: VerificationState;
  educationDocumentsCount: number;
  showEducationInPublicProfile?: boolean;

  // Dimension 3: Skill Identity (4-level declared vs verified + 7 statuses)
  primaryRoleIds: string[];
  skills: UserSkillRecord[];

  // Dimension 4: Activity Environments & Media Ownership (Ownership separated from quality)
  environmentsTotal: number;
  environmentsVerified: number;
  verifiedPlatformTypes: string[];
  environmentLinks?: UserEnvironmentLinkRecord[];

  // Dimension 5: Activity & Organizational Identity
  activityIdentityMode: ActivityIdentityMode;
  activityProfileCompleted: boolean;
  organizations: UserOrganizationMembership[];

  // Discovery, Feedback, Connections, Collective Activities & Special Calls
  discoveredProfilesCount?: number;
  feedbacksGiven?: UserFeedbackRecord[];
  feedbacksReceived?: UserFeedbackRecord[];
  collectiveActivitiesCount?: number;
  specialCallsParticipatedCount?: number;
  connections: UserConnectionRecord[];
  referrals: UserReferralRecord[];
  introductionsCount: number;
  collaborations: UserCollaborationRecord[];

  // Computed / Awarded Extras
  currentLevelId: string | null;
  unlockedCapabilities: string[];
  specialTitles: string[];
  eventInvitations: string[];
  unlockedMissionIds: string[];
}

// ----------------------------------------------------------------------------
// 10. Audit Log, Fraud Alerts, Explainability, Simulation & Analytics
// ----------------------------------------------------------------------------
export interface GamificationAuditLog {
  id: string;
  actor: string;
  action:
    | 'entity_created'
    | 'entity_updated'
    | 'entity_deleted'
    | 'rule_published'
    | 'reward_granted'
    | 'reward_suspended'
    | 'reward_revoked'
    | 'reward_restored'
    | 'manual_points'
    | 'event_reverted'
    | 'fraud_flagged'
    | 'approval_decision'
    | 'service_path_decision';
  entityType: string;
  entityId: string;
  targetUserId?: string;
  summary: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface GamificationFraudAlert {
  id: string;
  userId: string;
  userFullName: string;
  severity: 'low' | 'medium' | 'high';
  category:
    | 'rapid_repetition'
    | 'unverified_referral'
    | 'unilateral_service'
    | 'cap_exceeded'
    | 'trust_violation'
    | 'self_interaction'
    | 'invalid_feedback'
    | 'reciprocal_farming';
  message: string;
  eventId?: string;
  resolved: boolean;
  createdAt: string;
}

export interface ConditionEvaluationTrace {
  nodeId: string;
  kind: 'condition' | 'group';
  passed: boolean;
  label: string;
  actualValue?: unknown;
  expectedValue?: unknown;
  operator?: RuleOperator;
  combinator?: LogicalCombinator;
  children?: ConditionEvaluationTrace[];
}

export interface RuleDryRunUserResult {
  userId: string;
  fullName: string;
  audienceMatched: boolean;
  conditionsPassed: boolean;
  alreadyExecutedCount: number;
  wouldTrigger: boolean;
  blockedReason?: string;
  trace: ConditionEvaluationTrace;
  plannedActions: RewardAction[];
}

export interface RuleDryRunReport {
  ruleId: string;
  ruleTitle: string;
  evaluatedAt: string;
  totalUsers: number;
  eligibleCount: number;
  wouldTriggerCount: number;
  userResults: RuleDryRunUserResult[];
}

/** Full Interactive Admin Simulation Report (Section 11) */
export interface AdminSimulationResult {
  mode: 'dry_run' | 'commit';
  userId: string;
  userFullName: string;
  eventType: string;
  trustTier: TrustTier;
  duplicate: boolean;
  progressBeforePercent: number;
  progressAfterPercent: number;
  pointsBefore: Record<string, number>;
  pointsAfter: Record<string, number>;
  completedMissionsDelta: Array<{ missionId: string; title: string }>;
  grantedBadgesDelta: Array<{ badgeId: string; title: string; reason: string }>;
  matchedRuleIds: string[];
  grantsSummary: string[];
  missionExplanations: Array<{
    missionId: string;
    title: string;
    status: UserMissionStatus;
    reason: string;
  }>;
  humanExplanations: string[];
  servicePathStatuses: Array<{
    servicePathId: string;
    title: string;
    lifecycleState: ServicePathLifecycleState;
    gamificationProgressPercent: number;
  }>;
}

export interface BadgeEligibilityExplanation {
  badgeId: string;
  badgeTitle: string;
  earned: boolean;
  grantStatus?: RewardGrantStatus;
  prerequisitesMet: boolean;
  missingPrerequisites: string[];
  audienceMet: boolean;
  conditionPassed: boolean;
  trace: ConditionEvaluationTrace | null;
  summary: string;
}

export interface GamificationAnalyticsSummary {
  totalUsers: number;
  activeMissionUsers: number;
  totalPointsAwarded: Record<string, number>;
  totalBadgesGranted: number;
  totalVerifiedCollaborations: number;
  totalCollaborations: number;
  totalAcceptedConnections: number;
  openFraudAlerts: number;
  averageGeneralPathProgress: number;
  identityCompletionRates: {
    personal: number;
    education: number;
    skills: number;
    environments: number;
    activityIdentity: number;
  };
  missionStats: Array<{
    missionId: string;
    title: string;
    engine: GamificationEngineType;
    inProgress: number;
    completed: number;
    completionRate: number;
  }>;
  topBadges: Array<{
    badgeId: string;
    title: string;
    category: BadgeCategory;
    holdersCount: number;
  }>;
  campaignStats: Array<{
    campaignId: string;
    title: string;
    status: EntityPublishStatus;
    participants: number;
    completions: number;
    goalCompletions: number;
    effectivenessPercent: number;
  }>;
  levelDistribution: Array<{
    levelId: string;
    title: string;
    rank: number;
    usersCount: number;
  }>;
  pathStats: Array<{
    pathId: string;
    title: string;
    avgProgressPercent: number;
    completedCount: number;
  }>;
  servicePathStats: Array<{
    servicePathId: string;
    title: string;
    inProgress: number;
    gamificationCompleted: number;
    officiallyApproved: number;
    activated: number;
  }>;
}

// ============================================================================
// 11. Generic Skill Roadmap Engine (Zero-Code Configurable Per Any Skill)
// Supports independent 3+ stage missions, weight validation (sum=100%),
// 6 mission statuses, evaluator review/revision loop, and strict separation
// between 100% roadmap progress and official skill verification.
// ============================================================================
export type SkillRoadmapMissionStatus =
  | 'not_started'
  | 'in_progress'
  | 'submitted_for_review'
  | 'needs_revision'
  | 'approved'
  | 'rejected';

export interface SkillRoadmapMission {
  id: string;
  stageNumber: number; // 1, 2, 3, ...
  code: string;
  title: string;
  description: string;
  stageEndLabel: string; // e.g. 'شواهد اولیه ارائه شده' | 'فعالیت عملی انجام شده' | 'ارزیابی انجام شده'
  weight: number; // percentage weight (active missions in a roadmap sum to 100)
  prerequisiteMissionIds: string[];
  requiredDocumentHint: string;
  evaluationCriteria: string;
  verificationMethod: 'self_or_review' | 'evaluator_review' | 'expert_authority';
  assignedEvaluator: string;
  badgeId: string | null;
  conditionTree: RuleGroup | null;
  isActive: boolean;
}

export interface SkillRoadmap {
  id: string;
  code: string;
  /** Exact 4-level hierarchy metadata (does NOT mutate official-roles.json) */
  roleId: string;
  roleTitle: string;
  domainTitle: string;
  specialtyTitle: string;
  skillTitle: string;
  skillId: string;
  /** True when source Excel has empty/'ندارد' skill column (test topic at specialty level) */
  isTopicLevelOnly: boolean;
  isExperimentalTestData: boolean;
  specialGuardrailNote?: string;
  evaluationCriteriaSummary: string;
  missions: SkillRoadmapMission[];
  /** Badge granted ONLY when evaluator explicitly approves official skill verification */
  verifiedSkillBadgeId: string | null;
  assignedUserIds: string[];
  status: EntityPublishStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SkillMissionAttachment {
  id: string;
  type: 'file' | 'link' | 'note';
  title: string;
  value: string;
  createdAt: string;
}

export interface UserSkillRoadmapSubmission {
  id: string;
  userId: string;
  roadmapId: string;
  missionId: string;
  status: SkillRoadmapMissionStatus;
  submissionNote: string;
  attachments: SkillMissionAttachment[];
  submittedAt?: string;
  evaluatorName?: string;
  evaluatorNote?: string;
  evaluatedAt?: string;
  revisionCount: number;
  /** Strictly independent from mission approval: 'verified' only when evaluator explicitly approves skill */
  skillVerificationDecision?: 'none' | 'evaluated_only' | 'verified' | 'not_verified';
  evaluatedSkillLevel?: 0 | SkillProficiencyLevel;
  lastIdempotencyKey?: string;
  updatedAt: string;
}

export interface SkillRoadmapUserReport {
  userId: string;
  userFullName: string;
  roadmapId: string;
  skillTitle: string;
  roleTitle: string;
  totalMissions: number;
  approvedMissions: number;
  pendingReviewMissions: number;
  needsRevisionOrRejectedMissions: number;
  progressPercent: number;
  declaredSkillLevel: SkillProficiencyLevel | null;
  evaluatedSkillLevel: 0 | SkillProficiencyLevel;
  skillDisplayState: 'self_declared' | 'portfolio_submitted' | 'evaluated' | 'verified';
  issuedBadges: string[];
  missionDetails: Array<{
    missionId: string;
    title: string;
    weight: number;
    status: SkillRoadmapMissionStatus;
    evaluatorNote?: string;
    incompleteReason?: string;
  }>;
}

// Multi-Role Collaborative Mission (Section 7 — 6 Independent Stages per Participant)
export type MultiRoleCollabStage =
  | 'invited'
  | 'accepted'
  | 'in_progress'
  | 'delivered'
  | 'evaluated'
  | 'outcome_confirmed';

export interface MultiRoleCollabParticipant {
  userId: string;
  fullName: string;
  roleTitle: string;
  skillTitle: string;
  assignedMissionTitle: string;
  sharePercent: number;
  stage: MultiRoleCollabStage;
  deliverableNote?: string;
  evaluatorNote?: string;
  updatedAt: string;
}

export interface MultiRoleCollaborationMission {
  id: string;
  code: string;
  title: string;
  description: string;
  participants: MultiRoleCollabParticipant[];
  successBadgeId: string;
  isExperimentalTestData: boolean;
  status: EntityPublishStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GamificationDatabaseSnapshot {
  schemaVersion: number;
  pointTypes: PointType[];
  pointLedger: PointLedgerEntry[];
  badgeChains: BadgeChain[];
  badges: GamificationBadge[];
  userBadges: UserBadgeGrant[];
  levels: GamificationLevel[];
  progressionPaths: ProgressionPath[];
  userPathProgress: UserPathProgress[];
  servicePaths: ServicePath[];
  userServicePaths: UserServicePathRecord[];
  skillRoadmaps: SkillRoadmap[];
  skillRoadmapSubmissions: UserSkillRoadmapSubmission[];
  multiRoleCollaborations: MultiRoleCollaborationMission[];
  missions: GamificationMission[];
  userMissions: UserMissionProgress[];
  rules: GamificationRule[];
  ruleVersions: GamificationRuleVersion[];
  rewards: GamificationRewardDefinition[];
  eventDefinitions: EventDefinition[];
  eventLog: GamificationEventLog[];
  audiences: AudienceSegment[];
  campaigns: GamificationCampaign[];
  userProfiles: UserGamificationProfile[];
  auditLogs: GamificationAuditLog[];
  fraudAlerts: GamificationFraudAlert[];
}
