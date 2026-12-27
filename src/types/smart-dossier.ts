export type SmartRoleName =
  | 'آفرینشگر'
  | 'توزیعگر'
  | 'فناور'
  | 'متفکر رسانه'
  | 'مرجع پاسخگو'
  | 'تعاملگر'
  | 'سفیر'
  | 'پیشران';

export interface SmartSkillCatalogEntry {
  id: string; // e.g. SK-001
  rowIndex: number;
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  officialTitle: string;
  userLabel: string;
  simpleDefinition: string;
  userPhrases: string;
  colloquialNames: string;
  synonyms: string;
  searchKeywords: string;
  descriptivePhrases: string;
  similarPhrases: string;
  commonTypos: string;
  sampleRealActivity: string;
  sampleOutput: string;
  nearbySkills: string;
  searchAlternatives: string;
  detectionScenario: string;
  followUpQuestion: string;
  requiredPortfolio: string;
  relatedRoles: string;
  searchPriority: number;
  searchTechNotes: string;
  // Sheet 9 (بازبینی مهارت‌ها - مرداد ۱۴۰۵)
  revisionNew: number | null;
  revisionOld: number | null;
  revisionTier: number | null;
  gradeAValue: number | null;
  gradeBValue: number | null;
  gradeCValue: number | null;
  updatedAt?: string;
}

export interface RoleReportTemplate {
  role: string;
  mainReportTitle: string;
  requiredDocuments: string[];
  verificationNote: string;
  minDocuments: number;
  supportsCrawlFuture?: boolean;
}

export interface GeneralEvidenceRule {
  id: string;
  topic: string;
  rule: string;
}

export interface WeightedCriteriaWeights {
  content: number; // پیام و محتوا
  medium: number; // اقتضائات مدیوم
  quality: number; // کیفیت و مهارت
  impact: number; // اثرگذاری و قدرت انتقال پیام
}

export interface SkillWeightOverride {
  id: string;
  skillId: string;
  skillLabel: string;
  role: string;
  weights: WeightedCriteriaWeights;
  reason: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export interface WeightChangeAuditEntry {
  id: string;
  version: number;
  scope: 'base' | 'role' | 'skill';
  target: string;
  previousWeights: WeightedCriteriaWeights;
  newWeights: WeightedCriteriaWeights;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface SmartDossierLevelThresholds {
  rejectMax: number; // 0..40 احراز نشد (سطح د)
  mediumMax: number; // 41..60 متوسط (سطح ج)
  goodMax: number; // 61..80 خوب (سطح ب)
  excellentMax: number; // 81..100 عالی (سطح الف)
}

export interface SmartAiMatchingConfig {
  minConfidence: number; // default 0.72
  ambiguityMargin: number; // default 0.12
  allowAiNewSkills: boolean; // default false (never invent without expert)
  searchWeights: {
    officialTitle: number; // 100
    userLabel: number; // 90
    keyword: number; // 80
    synonym: number; // 70
    descriptive: number; // 55
    similar: number; // 40
    related: number; // 30
  };
}

export type CertaintyRuleScopeType =
  | 'role'
  | 'domain'
  | 'skill'
  | 'environment'
  | 'date_experience'
  | 'audience'
  | 'format'
  | 'participation'
  | 'topic';

export type CardPreviewComponentKey =
  | 'role_skill'
  | 'environment'
  | 'date_experience'
  | 'audience'
  | 'format'
  | 'participation'
  | 'topic'
  | 'evidence'
  | 'metrics';

export type CardParameterExtractionMode =
  | 'auto_only'
  | 'auto_then_ask'
  | 'always_confirm';

export interface CardPreviewParameterPolicy {
  key: CardPreviewComponentKey;
  label: string;
  enabled: boolean;
  requiredForPreview: boolean;
  extractionMode: CardParameterExtractionMode;
  minConfidencePercent: number;
  fallbackQuestionText: string;
  aiExtractionHint: string;
  defaultOptions: string[];
}

export interface CertaintyQuestionOptionRule {
  id: string;
  label: string;
  hint?: string;
  mapsToRole?: string;
  mapsToSkill?: string;
  mapsToFieldValue?: string;
}

export interface CertaintyQuestionRule {
  id: string;
  scopeType: CertaintyRuleScopeType;
  targetName: string;
  questionText: string;
  reasonHint: string;
  multiSelect: boolean;
  options: CertaintyQuestionOptionRule[];
  evidencePrompt: string;
  enabled: boolean;
}

export interface SmartClarificationPlaybook {
  maxQuestions: number;
  forbidRoleNameQuestions: boolean;
  forbidExperienceQuestions: boolean;
  preferLinkOverPlatformQuestion: boolean;
  autoCrawlSubmittedLinks: boolean;
  forbidFabricatedExperience?: boolean;
  stripEnglishEnumLeaks?: boolean;
  requireExplicitOwnershipDisclaimer?: boolean;
  showVerificationChecklistInPreview?: boolean;
  minChannelMembersForDistributorRole?: number;
  minWeeklyPostsForDistributorRole?: number;
  systemPromptPass1?: string;
  systemPromptPass2?: string;
  promptInitialAnalysis?: string;
  promptDocumentAnalysis?: string;
  promptInteractiveQa?: string;
  promptSpecialistSummary?: string;
  processPromptRules: string;
  defaultEvidencePrompt: string;
  cardPreviewParameters?: CardPreviewParameterPolicy[];
  rules: CertaintyQuestionRule[];
}

export interface SmartDossierGovernanceConfig {
  acceptableEvidenceTypes: EvidenceSourceType[];
  unacceptableEvidenceTypes: string[];
  minRoleSkillScore: number;
  humanReferralThreshold: number;
  contradictionRules: string[];
  antiFraudRules: string[];
  ownershipRequirements: string[];
  privacyMaskingRules: string[];
  attachmentEvaluationModel: string;
  specialistReferralRouting: Record<string, string>;
  queuePriorityOrder: SpecialistQueuePriority[];
}

export interface SmartDossierPolicyConfig {
  version: number;
  promptVersion?: number;
  updatedAt: string;
  updatedBy: string;
  changeReason?: string;
  baseWeights: WeightedCriteriaWeights;
  roleWeights: Record<string, WeightedCriteriaWeights>;
  skillWeightOverrides: SkillWeightOverride[];
  weightHistory: WeightChangeAuditEntry[];
  levelThresholds: SmartDossierLevelThresholds;
  aiMatching: SmartAiMatchingConfig;
  roleReportTemplates: RoleReportTemplate[];
  generalEvidenceRules: GeneralEvidenceRule[];
  privacyNoticeText: string;
  allowSharedMultiSkillReport: boolean;
  skipInitialVerificationOnRenewal: boolean;
  clarificationPlaybook?: SmartClarificationPlaybook;
  governance?: SmartDossierGovernanceConfig;
}

export type PublicSmartDossierPolicy = Omit<
  SmartDossierPolicyConfig,
  'clarificationPlaybook' | 'governance'
> & {
  clarificationPlaybook?: {
    maxQuestions: number;
    forbidRoleNameQuestions: boolean;
    forbidExperienceQuestions: boolean;
    preferLinkOverPlatformQuestion: boolean;
    autoCrawlSubmittedLinks: boolean;
    requireExplicitOwnershipDisclaimer?: boolean;
    showVerificationChecklistInPreview?: boolean;
    defaultEvidencePrompt: string;
  };
};

// ============================================================================
// Production-Grade Evidence, Per-Field Status & 12-State Case Lifecycle Models
// ============================================================================

export type ActivityCardFieldKey =
  | 'title'
  | 'summary'
  | 'roles'
  | 'domain'
  | 'specialty'
  | 'tendency'
  | 'skills'
  | 'content_topics'
  | 'activity_category'
  | 'audience'
  | 'geographic_scope'
  | 'participation_type'
  | 'real_outputs'
  | 'start_date'
  | 'end_date_or_ongoing'
  | 'experience_duration'
  | 'environments'
  | 'environment_platform'
  | 'environment_ownership'
  | 'members_count'
  | 'avg_views'
  | 'posting_regularity'
  | 'engagement_rate'
  | 'attachments'
  | 'screenshots'
  | 'media_samples'
  | 'sample_user_role'
  | 'document_field_mapping';

export const MANDATORY_CARD_FIELD_LABELS: Record<ActivityCardFieldKey, string> = {
  title: 'عنوان فعالیت',
  summary: 'خلاصه و شرح فعالیت',
  roles: 'نقش یا نقش‌های پیشنهادی',
  domain: 'حوزه تخصصی',
  specialty: 'تخصص',
  tendency: 'گرایش',
  skills: 'مهارت‌ها',
  content_topics: 'موضوعات محتوا',
  activity_category: 'دسته‌بندی فعالیت',
  audience: 'نوع مخاطب',
  geographic_scope: 'گستره جغرافیایی',
  participation_type: 'نوع مشارکت',
  real_outputs: 'خروجی‌های واقعی فعالیت',
  start_date: 'تاریخ شروع',
  end_date_or_ongoing: 'تاریخ پایان یا ادامه‌دار بودن',
  experience_duration: 'سابقه فعالیت',
  environments: 'محیط‌های فعالیت',
  environment_platform: 'پلتفرم یا دامنه محیط',
  environment_ownership: 'مالکیت یا سطح دسترسی به محیط',
  members_count: 'تعداد اعضا یا مخاطبان',
  avg_views: 'میانگین بازدید',
  posting_regularity: 'نظم انتشار',
  engagement_rate: 'نرخ تعامل',
  attachments: 'فایل‌ها و پیوست‌ها',
  screenshots: 'اسکرین‌شات‌ها',
  media_samples: 'نمونه آثار صوتی/تصویری/متنی/هنری',
  sample_user_role: 'نقش واقعی کاربر در هر نمونه اثر',
  document_field_mapping: 'ارتباط هر مدرک با فیلدهای کارت',
};

export type EvidenceSourceType =
  | 'user_text'
  | 'public_link'
  | 'crawler'
  | 'screenshot'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'user_confirmation'
  | 'human_review';

export type FieldEvidenceStatus =
  | 'ai_inferred'
  | 'user_declared'
  | 'supported_by_evidence'
  | 'pending_human_review'
  | 'needs_clarification'
  | 'needs_document'
  | 'needs_revision'
  | 'referred_to_specialist'
  | 'conflicting'
  | 'verified_by_human'
  | 'rejected_by_human'
  | 'closed_by_user'
  | 'not_applicable';

export type ActivityCardPublishStatus =
  | 'published_claimed'
  | 'pre_reviewed'
  | 'partially_verified'
  | 'needs_user_action'
  | 'human_review_in_progress'
  | 'verified_items_available'
  | 'closed_partial';

export type DossierCaseStatus =
  | 'draft'
  | 'ai_pre_reviewed'
  | 'needs_user_clarification'
  | 'needs_user_documents'
  | 'ready_for_human_review'
  | 'in_human_review'
  | 'needs_user_revision'
  | 'needs_more_documents'
  | 'partially_approved'
  | 'approved_with_conditions'
  | 'approved'
  | 'rejected'
  | 'referred_for_specialist_review'
  | 'closed_by_user';

export const HUMAN_ONLY_DOSSIER_STATUSES: ReadonlySet<DossierCaseStatus> = new Set([
  'approved',
  'approved_with_conditions',
  'rejected',
  'referred_for_specialist_review',
]);

export type SpecialistQueuePriority =
  | 'complete_no_conflict'
  | 'has_contradiction'
  | 'sensitive'
  | 'needs_specialist'
  | 'ownership_claim'
  | 'incomplete_samples'
  | 'borderline_score';

export type OwnershipVerificationProviderType =
  | 'website_meta_tag'
  | 'website_file'
  | 'dns_txt'
  | 'public_bio_code'
  | 'official_bot'
  | 'manual_screenshot_review';

export interface EvidenceRecord {
  evidenceId: string;
  fieldKey: ActivityCardFieldKey;
  claim: string;
  sourceType: EvidenceSourceType;
  sourceReference: string;
  extractedValue: string;
  reliabilityScore: number; // 0..100
  directnessScore: number; // 0..100
  freshnessScore: number; // 0..100
  relevanceScore: number; // 0..100
  isDirect: boolean;
  isIndependent: boolean;
  isFresh: boolean;
  relatedTargets: string[];
  contradictionStatus: 'none' | 'possible' | 'confirmed';
  privacyStatus: 'clean' | 'masked' | 'needs_redaction';
  requiresHumanReview: boolean;
  extractedBy: 'ai' | 'crawler' | 'user' | 'attachment_analyzer' | 'human_reviewer';
  createdAt: string;
}

export interface FieldAssessmentRecord {
  fieldKey: ActivityCardFieldKey;
  label: string;
  value: string;
  status: FieldEvidenceStatus;
  origin: 'ai' | 'user' | 'crawler' | 'file' | 'human';
  evidenceIds: string[];
  confidencePercent: number;
  requiredDocuments?: string[];
  contradictionStatus?: 'none' | 'possible' | 'confirmed';
  missingEvidenceNote?: string;
  contradictionNote?: string;
  humanDecision?:
    | 'verified'
    | 'rejected'
    | 'needs_document'
    | 'needs_revision'
    | 'referred_to_specialist'
    | 'closed_by_user'
    | 'unverifiable';
  reviewerId?: string;
  reviewerName?: string;
  reviewerNote?: string;
  reviewedAt?: string;
  pointsAwarded?: number;
  actionUrl?: string;
  humanNote?: string;
}

export type VerificationFieldDecision =
  | 'verified'
  | 'rejected'
  | 'needs_document'
  | 'needs_revision'
  | 'referred_to_specialist'
  | 'closed_by_user';

export interface VerificationQueueItem {
  fieldItemId: string;
  caseId: string;
  activityCardId: string;
  userId: string;
  userPhone: string;
  userFullName: string;
  activityTitle: string;
  role: string;
  skillId: string;
  fieldKey: ActivityCardFieldKey;
  label: string;
  claim: string;
  currentValue: string;
  previousValues?: string[];
  evidenceIds: string[];
  attachmentReferences: string[];
  sourceType: EvidenceSourceType;
  aiConfidence: number;
  evidenceScore: number;
  contradictions: string[];
  requiredDocuments: string[];
  queuePriority: SpecialistQueuePriority;
  status: FieldEvidenceStatus;
  specialistType?: string;
  referralReason?: string;
  reviewerId?: string;
  reviewerName?: string;
  reviewerNote?: string;
  reviewedAt?: string | null;
  pointsAwarded: number;
  actionUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export type DossierNotificationKind =
  | 'item_verified'
  | 'needs_document'
  | 'needs_revision'
  | 'referred_to_specialist'
  | 'item_rejected'
  | 'closed_by_user'
  | 'verification_points_awarded'
  | 'performance_evaluated'
  | 'amin_history_calculated';

export interface DossierNotificationRecord {
  id: string;
  userId: string;
  userPhone: string;
  cardId: string;
  caseId: string;
  fieldKey: string;
  eventKind: DossierNotificationKind;
  title: string;
  message: string;
  status: 'unread' | 'read' | 'dismissed';
  actionUrl: string;
  createdAt: string;
  readAt: string | null;
  dismissedAt: string | null;
}

export interface AminVerifiedHistoryRecord {
  calculatedFromVerifiedOnly: boolean;
  verifiedStartDate: string | null;
  verifiedMonths: number;
  verifiedYears: number;
  aminScore: number;
  aminBonusPoints: number;
  policyVersion: number;
  calculatedAt: string;
  summaryFa: string;
}

export interface DossierScoreBreakdown {
  aiConfidence: number; // 0..100 (strictly <= 89 without independent evidence)
  evidenceScore: number; // 0..100
  completenessScore: number; // 0..100
  ownershipScore: number; // 0..100
  consistencyScore: number; // 0..100
  humanReviewScore: number | null; // 0..100 only set by human specialist
  finalScore: number | null; // 0..100 computed from 4 weighted criteria by human
}

export interface HumanReviewFieldDecision {
  fieldKey: ActivityCardFieldKey;
  decision: 'verified' | 'rejected' | 'needs_document' | 'needs_revision' | 'unverifiable';
  note?: string;
}

export interface HumanReviewDecisionRecord {
  reviewerId: string;
  reviewerName: string;
  reviewedAt: string;
  decision:
    | 'approved'
    | 'approved_with_conditions'
    | 'rejected'
    | 'referred_for_specialist_review'
    | 'needs_user_revision'
    | 'needs_more_documents';
  reviewedFields: HumanReviewFieldDecision[];
  reviewerNote: string;
  evidenceReferences: string[];
  policyVersion: number;
  promptVersion: number;
  scoreSnapshot: DossierScoreBreakdown;
}

export interface SmartDossierPolicyVersionSnapshot {
  id: string;
  version: number;
  promptVersion: number;
  changeReason: string;
  changedBy: string;
  createdAt: string;
  snapshot: SmartDossierPolicyConfig;
}

export interface SmartDossierAuditLogEntry {
  id: string;
  eventType:
    | 'ai_pre_review'
    | 'user_qa_answer'
    | 'ownership_challenge_issued'
    | 'ownership_verification_checked'
    | 'case_created'
    | 'human_review_decision'
    | 'policy_updated'
    | 'policy_rollback'
    | 'catalog_updated'
    | 'card_deleted';
  actorId: string;
  actorRole: 'user' | 'ai' | 'specialist' | 'admin' | 'system';
  caseId: string;
  policyVersion: number;
  promptVersion: number;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AiSmartSkillAlternative {
  skillId: string;
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  label: string;
  confidence: number;
}

/**
 * Exact 11-field structured output defined in Sheet 7 (قالب خروجی هوش مصنوعی)
 */
export interface AiSmartSkillOutput {
  skillId: string;
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  label: string;
  confidence: number;
  evidence: string[];
  required_report: string[];
  follow_up_question: string | null;
  user_confirmation: string;
  review_status: string;
  alternatives?: AiSmartSkillAlternative[];
}

export type InitialVerificationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'referred'
  | 'needs_revision';

export interface SmartWeightedIndicatorScores {
  content: number; // 0..100
  medium: number; // 0..100
  quality: number; // 0..100
  impact: number; // 0..100
}

export interface SmartDossierEvaluationResult {
  finalScore: number; // 0..100
  levelLabel: 'عالی' | 'خوب' | 'متوسط' | 'احراز نشد';
  grade: 'A' | 'B' | 'C' | 'D';
  gradeLabel: string;
  weightsUsed: WeightedCriteriaWeights;
  weightSource: 'skill_override' | 'role' | 'base';
}

export interface SmartSkillDossierCase {
  id: string; // e.g. CASE-1001
  activityCardId: string;
  userId: string;
  userPhone: string;
  userFullName: string;
  skillId: string;
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  userLabel: string;
  aiConfidence: number;
  aiEvidence: string[];
  userConfirmed: boolean;
  userConfirmationNote: string;
  isPeriodicRenewal: boolean;
  skippedInitialVerification: boolean;
  initialVerificationStatus: InitialVerificationStatus;
  missingDocumentsNote: string;
  verifierName: string;
  verifiedAt: string | null;
  indicatorScores: SmartWeightedIndicatorScores | null;
  weightsUsed: WeightedCriteriaWeights | null;
  finalScore: number | null;
  levelLabel: string | null;
  grade: 'A' | 'B' | 'C' | 'D' | null;
  evaluatorName: string;
  evaluatorNote: string;
  evaluatedAt: string | null;
  caseStatus?: DossierCaseStatus;
  queuePriority?: SpecialistQueuePriority;
  fieldAssessments?: FieldAssessmentRecord[];
  evidenceRecords?: EvidenceRecord[];
  scoreBreakdown?: DossierScoreBreakdown | null;
  humanReview?: HumanReviewDecisionRecord | null;
  policyVersion?: number;
  promptVersion?: number;
  antiFraudFlags?: string[];
  specialistSummary?: string;
  aminHistory?: AminVerifiedHistoryRecord | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiClassificationFeedbackRecord {
  id: string;
  activityCardId: string;
  caseId: string;
  inputText: string;
  aiPredictedSkillId: string;
  aiPredictedPath: string;
  expertCorrectedSkillId: string;
  expertCorrectedPath: string;
  expertName: string;
  note: string;
  createdAt: string;
}
