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
  processPromptRules: string;
  defaultEvidencePrompt: string;
  cardPreviewParameters?: CardPreviewParameterPolicy[];
  rules: CertaintyQuestionRule[];
}

export interface SmartDossierPolicyConfig {
  version: number;
  updatedAt: string;
  updatedBy: string;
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
