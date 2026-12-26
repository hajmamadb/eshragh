import type {
  ActivityCardPublishStatus,
  AminVerifiedHistoryRecord,
  DossierCaseStatus,
  DossierScoreBreakdown,
  EvidenceRecord,
  FieldAssessmentRecord,
  SpecialistQueuePriority,
} from './smart-dossier';

export type ActivityCategoryId =
  | 'media_content'
  | 'social_media_mgmt'
  | 'religious_propagation'
  | 'teaching_training'
  | 'religious_research'
  | 'art_production'
  | 'film_documentary'
  | 'graphic_design'
  | 'programming_tech'
  | 'cultural_mgmt'
  | 'social_organizational'
  | 'executive_support'
  | 'group_activity'
  | 'other_activity';

export type ExperienceDuration =
  | 'under_1'
  | '1_to_3'
  | '3_to_5'
  | '5_to_10'
  | 'over_10';

export type ParticipationType =
  | 'individual'
  | 'group_member'
  | 'group_leader'
  | 'independent'
  | 'project_based'
  | 'volunteer';

export type ActivityEnvironment =
  | 'cyberspace'
  | 'official_media'
  | 'religious_gatherings'
  | 'educational_centers'
  | 'cultural_centers'
  | 'public_social'
  | 'other_environments';

export type TargetAudience =
  | 'children_teens'
  | 'youth'
  | 'family'
  | 'general_public'
  | 'seminary_scholars'
  | 'cultural_media_activists'
  | 'managers_officials'
  | 'other_groups';

export type SampleType = 'link' | 'file' | 'project_story';

export type SampleReviewStatus = 'not_submitted' | 'submitted' | 'ready_for_review';

export interface ActivitySample {
  id: string;
  title: string;
  type: SampleType;
  description: string;
  urlOrFileName: string;
  fileSizeLabel?: string;
  timeframe: string;
  status: SampleReviewStatus;
  createdAt: string;
}

export type PlatformChannelType =
  | 'website'
  | 'eitaa'
  | 'bale'
  | 'rubika'
  | 'soroush'
  | 'telegram'
  | 'instagram'
  | 'aparat'
  | 'youtube'
  | 'virgool'
  | 'x_twitter'
  | 'linkedin'
  | 'other';

export type VerificationStatus = 'unverified' | 'verified';

export type VerificationMethod =
  | 'bio_code'
  | 'meta_tag'
  | 'dns_or_file'
  | 'bot_message';

export interface ActivityEnvironmentItem {
  id: string;
  platform: PlatformChannelType;
  platformLabel: string;
  title: string;
  url: string;
  handleOrDomain: string;
  isPrimary?: boolean;
  metrics?: ChannelMetrics;
  verificationStatus: VerificationStatus;
  verificationCode: string;
  verificationMethod?: VerificationMethod;
  verifiedAt?: string;
}

export type ChannelActivityPulse =
  | 'very_active'
  | 'active'
  | 'moderate'
  | 'low'
  | 'unknown';

export type MetricsDetectionSource =
  | 'web_and_url'
  | 'screenshot_vision'
  | 'description'
  | 'manual'
  | 'unavailable';

export interface ChannelMetricsSnapshot {
  version: number;
  recordedAt: string;
  membersCount: number;
  avgViewsLast30Posts: number;
  avgPostsLastWeek: number;
  engagementPercent: number | null;
  source: MetricsDetectionSource;
  screenshotName?: string;
}

export interface ChannelMetrics {
  membersCount: string;
  avgViewsLast30Posts: string;
  avgPostsLastWeek: string;
  engagementRate?: string;
  activityPulse?: ChannelActivityPulse;
  detectionSource?: MetricsDetectionSource;
  confidence?: 'high' | 'medium' | 'low';
  metricsNote?: string;
  sources?: Array<{ title: string; url: string }>;
  detectedAt?: string;
  version?: number;
  screenshotName?: string;
  history?: ChannelMetricsSnapshot[];
}

export type MediaAttachmentCategory = 'image' | 'video' | 'audio' | 'document' | 'other';

export interface ActivityMediaAttachment {
  id: string;
  name: string;
  mimeType: string;
  category: MediaAttachmentCategory;
  sizeKb: number;
  durationLabel?: string;
  dimensionsLabel?: string;
  textExcerpt?: string;
}

export interface ActivityMediaAttachmentPayload extends ActivityMediaAttachment {
  inlineImage?: {
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    data: string;
  };
}

export interface LocalMediaAttachmentDraft extends ActivityMediaAttachmentPayload {
  thumbnailDataUrl?: string;
}

export interface QuickActivityDraft {
  id: string;
  description: string;
  link: string;
  attachments: LocalMediaAttachmentDraft[];
  coverImageDataUrl?: string;
  autoAnalyze?: boolean;
}

export type InitialRequirementCategory =
  | 'identity'
  | 'portfolio'
  | 'channel_activity'
  | 'skill_proof'
  | 'content_standard';

export type InitialRequirementStatus = 'met' | 'pending' | 'needs_action';

export type RequirementAiDecision =
  | 'verified_ai'
  | 'requires_docs_dashboard'
  | 'deferred_env_ownership'
  | 'not_eligible';

export interface RoleInitialRequirement {
  id: string;
  title: string;
  description: string;
  category: InitialRequirementCategory;
  status: InitialRequirementStatus;
  aiDecision?: RequirementAiDecision;
  confidencePercent?: number;
  basis: string;
}

export type RoleSkillVerdictStatus =
  | 'confirmed_ai'
  | 'user_claimed_needs_docs'
  | 'rejected_ai';

export interface RoleSkillVerdict {
  id: string;
  itemType: 'role' | 'skill';
  name: string;
  definition: string;
  confidencePercent: number;
  status: RoleSkillVerdictStatus;
  reasoning: string;
  requiredDocumentHint?: string;
  documentSubmitted?: boolean;
  submittedDocumentId?: string;
  submittedDocumentName?: string;
  submittedDocumentUrl?: string;
  submittedDocumentNote?: string;
  submittedAt?: string;
  verificationHistory?: InteractiveQaTurnMessage[];
}

export interface DemographicInsight {
  primaryAudience: string;
  ageRange: string;
  geographyScope: string;
  genderBalance?: string;
  activityPulseLabel?: string;
  extractionSource: 'crawler_and_ai' | 'ai_inferred';
  summaryNote: string;
}

export interface ClarificationOption {
  id: string;
  label: string;
  hint?: string;
  claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
}

export type ClarificationTargetField =
  | 'role'
  | 'specialty'
  | 'tendency'
  | 'skills'
  | 'experience'
  | 'participation'
  | 'audience'
  | 'dates'
  | 'format'
  | 'requirements';

export interface ClarificationQuestion {
  id: string;
  question: string;
  reason: string;
  targetField: ClarificationTargetField;
  itemType?: 'role' | 'skill' | 'general';
  itemName?: string;
  itemDefinition?: string;
  currentConfidencePercent?: number;
  catalogPath?: string;
  requiredReportTitle?: string;
  requiredDocuments?: string[];
  privacyNotice?: string;
  allowEvidenceInput?: boolean;
  multiSelect: boolean;
  options: ClarificationOption[];
}

export interface ClarificationAnswer {
  questionId: string;
  question: string;
  targetField?: ClarificationTargetField;
  itemType?: 'role' | 'skill' | 'general';
  itemName?: string;
  itemDefinition?: string;
  claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
  selectedLabels: string[];
  evidenceNote?: string;
}

export interface InteractiveQaOption {
  id: string;
  label: string;
  hint?: string;
  claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
}

export interface InteractiveQaTurnMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  targetItemType?: 'role' | 'specialty' | 'skill';
  targetItemName?: string;
  targetItemDefinition?: string;
  uncertaintyReason?: string;
  confidencePercent?: number;
  selectedOptionLabel?: string;
  claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
  extraNote?: string;
  createdAt: string;
}

export interface InteractiveQaResolution {
  detectedRoles: string[];
  detectedSpecialty: string;
  detectedTendency: string;
  detectedSkills: string[];
  verdicts: RoleSkillVerdict[];
  finalConfidencePercent: number;
  summary: string;
}

export interface InteractiveQaResponse {
  sessionStatus: 'asking' | 'resolved';
  aiMessage: string;
  currentConfidencePercent: number;
  targetItemType: 'role' | 'specialty' | 'skill';
  targetItemName: string;
  targetItemDefinition: string;
  uncertaintyReason?: string;
  nextQuestion?: {
    id: string;
    question: string;
    multiSelect: boolean;
    options: InteractiveQaOption[];
  };
  resolution?: InteractiveQaResolution;
  model: string;
}

export interface ProfileActivityCard {
  id: string;
  title: string;
  summary: string;
  roleHint: string;
  detectedRole: string;
  detectedRoles?: string[];
  detectedSpecialty?: string;
  detectedTendency?: string;
  detectedSkills: string[];
  contentTopics: string[];
  initialRequirements?: RoleInitialRequirement[];
  roleSkillVerdicts?: RoleSkillVerdict[];
  demographicInsights?: DemographicInsight;
  mediaAttachments?: ActivityMediaAttachment[];
  coverImageDataUrl?: string;
  categories: ActivityCategoryId[];
  experience: ExperienceDuration | '';
  experienceBasis: string;
  participationTypes: ParticipationType[];
  participationBasis: string;
  audiences: TargetAudience[];
  outputs: string[];
  startDate?: string;
  endDate?: string;
  channelMetrics: ChannelMetrics;
  sourceNote: string;
  environments: ActivityEnvironmentItem[];
  source: 'ai_approved' | 'ai_edited';
  aiConfidence?: 'high' | 'medium' | 'low';
  aiConfidencePercent?: number;
  aiReasoning?: string;
  dossierCaseId?: string;
  dossierSyncStatus?: 'synced' | 'sync_pending';
  cardPublishStatus?: ActivityCardPublishStatus;
  fieldAssessments?: FieldAssessmentRecord[];
  aminHistory?: AminVerifiedHistoryRecord | null;
  lifecycleStatus?: 'active' | 'expiring_soon' | 'expired' | 'stagnant_closed';
  closedAt?: string;
  lastRenewedAt?: string;
  renewalCount?: number;
  archivedAt?: string;
  continuationLogs?: Array<{
    id: string;
    note: string;
    link?: string;
    skillName?: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface LinkAnalysisPreview {
  title: string;
  summary: string;
  roleHint: string;
  detectedRole: string;
  detectedRoles?: string[];
  detectedSpecialty: string;
  detectedTendency: string;
  detectedSkills: string[];
  contentTopics: string[];
  initialRequirements: RoleInitialRequirement[];
  roleSkillVerdicts: RoleSkillVerdict[];
  demographicInsights?: DemographicInsight;
  categories: ActivityCategoryId[];
  experience: ExperienceDuration | '';
  experienceBasis: string;
  participationTypes: ParticipationType[];
  participationBasis: string;
  audiences: TargetAudience[];
  outputs: string[];
  startDate?: string;
  endDate?: string;
  channelMetrics: ChannelMetrics;
  environments: Array<{
    platform: PlatformChannelType;
    platformLabel: string;
    title: string;
    url: string;
    handleOrDomain: string;
    metrics?: ChannelMetrics;
  }>;
  needsClarification?: boolean;
  ambiguitySummary?: string;
  qaSessionId?: string;
  clarificationQuestions?: ClarificationQuestion[];
  aiConfidence: 'high' | 'medium' | 'low';
  aiConfidencePercent: number;
  caseStatus?: DossierCaseStatus;
  queuePriority?: SpecialistQueuePriority;
  fieldAssessments?: FieldAssessmentRecord[];
  evidenceRecords?: EvidenceRecord[];
  scoreBreakdown?: DossierScoreBreakdown;
  specialistSummary?: string;
  requiresHumanApproval?: boolean;
  aiReasoning: string;
  urlContextUsed: boolean;
  model: string;
}

export interface ActivityRecord {
  profileCards: ProfileActivityCard[];
  categories: ActivityCategoryId[];
  description: string;
  experience: ExperienceDuration | '';
  participationTypes: ParticipationType[];
  environments: ActivityEnvironment[];
  audiences: TargetAudience[];
  samples: ActivitySample[];
  selectedOutputs: string[];
  customOutputs: string;
  capacities: string;
  needs: string;
  updatedAt: string;
}
