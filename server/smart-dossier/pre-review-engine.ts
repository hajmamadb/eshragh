import crypto from 'node:crypto';
import { normalizeRoleNameCanonical } from '../../src/lib/smart-dossier-engine';
import {
  ActivityCardFieldKey,
  DossierCaseStatus,
  DossierScoreBreakdown,
  EvidenceRecord,
  FieldAssessmentRecord,
  FieldEvidenceStatus,
  HUMAN_ONLY_DOSSIER_STATUSES,
  MANDATORY_CARD_FIELD_LABELS,
  PublicSmartDossierPolicy,
  SmartDossierPolicyConfig,
  SmartSkillCatalogEntry,
  SpecialistQueuePriority,
} from '../../src/types/smart-dossier';

// ============================================================================
// 1. PII Masking Before Sending User Content to AI Models
// ============================================================================

const IRAN_MOBILE_RE = /(?:\+98|0098|98|0)?9[0-9۰-۹]{9}/g;
const IRAN_LANDLINE_RE = /\b0[1-8][0-9۰-۹]{9}\b/g;
const NATIONAL_ID_RE = /\b[0-9۰-۹]{10}\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const CARD_NUMBER_RE = /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g;

export interface PiiMaskResult {
  maskedText: string;
  maskedCount: number;
  privacyStatus: 'clean' | 'masked';
}

export function maskSensitivePii(input: string): PiiMaskResult {
  if (!input) {
    return { maskedText: '', maskedCount: 0, privacyStatus: 'clean' };
  }
  let count = 0;
  let masked = input;

  const replaceCount = (re: RegExp, token: string) => {
    masked = masked.replace(re, () => {
      count += 1;
      return token;
    });
  };

  replaceCount(CARD_NUMBER_RE, '[شماره-کارت-پوشانده‌شده]');
  replaceCount(IRAN_MOBILE_RE, '[شماره-تلفن-پوشانده‌شده]');
  replaceCount(IRAN_LANDLINE_RE, '[تلفن-ثابت-پوشانده‌شده]');
  replaceCount(EMAIL_RE, '[ایمیل-پوشانده‌شده]');
  replaceCount(NATIONAL_ID_RE, '[کد-حساس-پوشانده‌شده]');

  return {
    maskedText: masked,
    maskedCount: count,
    privacyStatus: count > 0 ? 'masked' : 'clean',
  };
}

// ============================================================================
// 2. Public Policy Sanitizer (Zero Internal Prompt Leakage)
// ============================================================================

export function sanitizePolicyForPublic(
  policy: SmartDossierPolicyConfig
): PublicSmartDossierPolicy {
  const { clarificationPlaybook, governance: _gov, ...rest } = policy;
  return {
    ...rest,
    clarificationPlaybook: clarificationPlaybook
      ? {
          maxQuestions: clarificationPlaybook.maxQuestions,
          forbidRoleNameQuestions: clarificationPlaybook.forbidRoleNameQuestions,
          forbidExperienceQuestions: clarificationPlaybook.forbidExperienceQuestions,
          preferLinkOverPlatformQuestion: clarificationPlaybook.preferLinkOverPlatformQuestion,
          autoCrawlSubmittedLinks: clarificationPlaybook.autoCrawlSubmittedLinks,
          requireExplicitOwnershipDisclaimer:
            clarificationPlaybook.requireExplicitOwnershipDisclaimer,
          showVerificationChecklistInPreview:
            clarificationPlaybook.showVerificationChecklistInPreview,
          defaultEvidencePrompt: clarificationPlaybook.defaultEvidencePrompt,
        }
      : undefined,
  };
}

// ============================================================================
// 3. Official 301-Skill Catalog Constraint Enforcement
// ============================================================================

export function validateRoleInOfficialCatalog(
  roleName: string,
  catalog: SmartSkillCatalogEntry[]
): string | null {
  const canonical = normalizeRoleNameCanonical(roleName);
  if (!canonical) return null;
  const exists = catalog.some((c) => normalizeRoleNameCanonical(c.role) === canonical);
  return exists ? canonical : null;
}

export function findSkillInOfficialCatalog(
  skillNameOrId: string,
  catalog: SmartSkillCatalogEntry[]
): SmartSkillCatalogEntry | null {
  const raw = String(skillNameOrId || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return (
    catalog.find(
      (c) =>
        c.id.toLowerCase() === lower ||
        c.officialTitle.trim().toLowerCase() === lower ||
        c.userLabel.trim().toLowerCase() === lower ||
        c.tendency.trim().toLowerCase() === lower ||
        c.specialty.trim().toLowerCase() === lower
    ) || null
  );
}

export function constrainRolesAndSkillsToCatalog(
  roles: string[],
  skills: string[],
  catalog: SmartSkillCatalogEntry[]
): {
  validRoles: string[];
  validSkills: SmartSkillCatalogEntry[];
  rejectedRoles: string[];
  rejectedSkills: string[];
} {
  const validRoleSet = new Set<string>();
  const rejectedRoles: string[] = [];
  for (const r of roles) {
    const matched = validateRoleInOfficialCatalog(r, catalog);
    if (matched) validRoleSet.add(matched);
    else if (r.trim()) rejectedRoles.push(r.trim());
  }

  const validSkillMap = new Map<string, SmartSkillCatalogEntry>();
  const rejectedSkills: string[] = [];
  for (const s of skills) {
    const matched = findSkillInOfficialCatalog(s, catalog);
    if (matched) validSkillMap.set(matched.id, matched);
    else if (s.trim()) rejectedSkills.push(s.trim());
  }

  return {
    validRoles: Array.from(validRoleSet),
    validSkills: Array.from(validSkillMap.values()),
    rejectedRoles,
    rejectedSkills,
  };
}

// ============================================================================
// 4. Evidence & 28-Field Card Assessment Builder
// ============================================================================

export interface PreReviewInput {
  title: string;
  summary: string;
  userDescription: string;
  roles: string[];
  domain: string;
  specialty: string;
  tendency: string;
  skills: string[];
  contentTopics: string[];
  activityCategory: string;
  audience: string;
  geographicScope: string;
  participationType: string;
  realOutputs: string[];
  startDate: string;
  endDateOrOngoing: string;
  experienceDuration: string;
  environments: Array<{
    url: string;
    platform: string;
    title?: string;
    membersCount?: string;
    avgViews?: string;
    avgPostsLastWeek?: string;
    engagementRate?: string;
    activityPulse?: string;
    ownershipVerified?: boolean;
    crawled?: boolean;
  }>;
  attachments: Array<{
    id?: string;
    name: string;
    category: 'image' | 'video' | 'audio' | 'document' | 'other';
    mimeType?: string;
    textExcerpt?: string;
    userRoleInSample?: string;
    hasOriginalityProof?: boolean;
  }>;
  rawAiConfidencePercent: number;
  contradictions?: string[];
  antiFraudFlags?: string[];
}

function makeEvidenceId(): string {
  return `ev_${crypto.randomUUID().slice(0, 12)}`;
}

export function buildPreReviewEvidenceAndFields(input: PreReviewInput): {
  evidenceRecords: EvidenceRecord[];
  fieldAssessments: FieldAssessmentRecord[];
  scoreBreakdown: DossierScoreBreakdown;
  caseStatus: DossierCaseStatus;
  queuePriority: SpecialistQueuePriority;
  specialistSummary: string;
  hasIndependentEvidence: boolean;
} {
  const now = new Date().toISOString();
  const evidenceRecords: EvidenceRecord[] = [];
  const piiCheck = maskSensitivePii(input.userDescription || '');

  const addEvidence = (
    e: Omit<EvidenceRecord, 'evidenceId' | 'createdAt'>
  ): EvidenceRecord => {
    const rec: EvidenceRecord = {
      ...e,
      evidenceId: makeEvidenceId(),
      createdAt: now,
    };
    evidenceRecords.push(rec);
    return rec;
  };

  // User text evidence
  if (input.userDescription.trim()) {
    addEvidence({
      fieldKey: 'summary',
      claim: 'شرح فعالیت ثبت‌شده توسط کاربر',
      sourceType: 'user_text',
      sourceReference: 'form:description',
      extractedValue: piiCheck.maskedText.slice(0, 400),
      reliabilityScore: 45,
      directnessScore: 50,
      freshnessScore: 90,
      relevanceScore: 85,
      isDirect: false,
      isIndependent: false,
      isFresh: true,
      relatedTargets: [...input.roles, ...input.skills],
      contradictionStatus: (input.contradictions?.length || 0) > 0 ? 'possible' : 'none',
      privacyStatus: piiCheck.privacyStatus,
      requiresHumanReview: true,
      extractedBy: 'user',
    });
  }

  // Public link & crawler evidence
  for (const env of input.environments) {
    addEvidence({
      fieldKey: 'environments',
      claim: `معرفی محیط فعالیت ${env.platform}: ${env.url}`,
      sourceType: env.crawled ? 'crawler' : 'public_link',
      sourceReference: env.url,
      extractedValue: env.title || env.url,
      reliabilityScore: env.crawled ? 78 : 55,
      directnessScore: env.crawled ? 80 : 60,
      freshnessScore: 95,
      relevanceScore: 85,
      isDirect: Boolean(env.crawled),
      isIndependent: Boolean(env.crawled),
      isFresh: true,
      relatedTargets: [env.platform, ...input.roles],
      contradictionStatus: 'none',
      privacyStatus: 'clean',
      requiresHumanReview: !env.ownershipVerified,
      extractedBy: env.crawled ? 'crawler' : 'user',
    });

    if (env.membersCount) {
      addEvidence({
        fieldKey: 'members_count',
        claim: `تعداد اعضا/مخاطبان محیط ${env.url}`,
        sourceType: env.crawled ? 'crawler' : 'user_text',
        sourceReference: env.url,
        extractedValue: env.membersCount,
        reliabilityScore: env.crawled ? 82 : 40,
        directnessScore: env.crawled ? 85 : 40,
        freshnessScore: 95,
        relevanceScore: 80,
        isDirect: Boolean(env.crawled),
        isIndependent: Boolean(env.crawled),
        isFresh: true,
        relatedTargets: ['توزیعگر'],
        contradictionStatus: 'none',
        privacyStatus: 'clean',
        requiresHumanReview: !env.crawled,
        extractedBy: env.crawled ? 'crawler' : 'user',
      });
    }
  }

  // Attachment & sample evidence (distinguishing channel presence vs original creation)
  const screenshots = input.attachments.filter(
    (a) => a.category === 'image' && /screen|اسکرین|آمار|stat|chat|گفتگو/i.test(a.name)
  );
  const mediaSamples = input.attachments.filter(
    (a) => a.category === 'audio' || a.category === 'video' || a.category === 'document' || a.category === 'image'
  );

  for (const att of input.attachments) {
    const sourceType: EvidenceRecord['sourceType'] =
      att.category === 'video'
        ? 'video'
        : att.category === 'audio'
        ? 'audio'
        : att.mimeType === 'application/pdf' || att.name.toLowerCase().endsWith('.pdf')
        ? 'pdf'
        : att.category === 'document'
        ? 'document'
        : /screen|اسکرین/i.test(att.name)
        ? 'screenshot'
        : 'image';

    const hasOriginality = Boolean(att.hasOriginalityProof);
    addEvidence({
      fieldKey: sourceType === 'screenshot' ? 'screenshots' : 'media_samples',
      claim: `پیوست «${att.name}» (${att.userRoleInSample || 'نقش کاربر در تولید اثر نامشخص'})`,
      sourceType,
      sourceReference: att.id || att.name,
      extractedValue: att.textExcerpt ? maskSensitivePii(att.textExcerpt).maskedText.slice(0, 300) : att.name,
      reliabilityScore: hasOriginality ? 80 : 62,
      directnessScore: hasOriginality ? 85 : 55,
      freshnessScore: 85,
      relevanceScore: 80,
      isDirect: hasOriginality,
      isIndependent: true,
      isFresh: true,
      relatedTargets: [...input.skills, ...input.roles],
      contradictionStatus: 'none',
      privacyStatus: att.textExcerpt ? maskSensitivePii(att.textExcerpt).privacyStatus : 'clean',
      requiresHumanReview: true,
      extractedBy: 'attachment_analyzer',
    });
  }

  const hasIndependentEvidence = evidenceRecords.some(
    (e) => e.isIndependent && e.reliabilityScore >= 60
  );

  const evidenceIdsFor = (fk: ActivityCardFieldKey): string[] =>
    evidenceRecords.filter((e) => e.fieldKey === fk).map((e) => e.evidenceId);

  const primaryEnv = input.environments[0];
  const anyOwnershipVerified = input.environments.some((e) => Boolean(e.ownershipVerified));
  const anyCrawled = input.environments.some((e) => Boolean(e.crawled));
  const hasAttachments = input.attachments.length > 0;
  const hasOriginalityProof = input.attachments.some((a) => Boolean(a.hasOriginalityProof));
  const hasSampleRole = input.attachments.some((a) => Boolean(a.userRoleInSample?.trim()));

  // Enforce strict <= 89% AI confidence cap when no independent evidence exists
  const cappedAiConfidence = hasIndependentEvidence
    ? Math.min(89, Math.max(20, Math.round(input.rawAiConfidencePercent)))
    : Math.min(85, Math.max(15, Math.round(input.rawAiConfidencePercent)));

  const makeField = (
    fieldKey: ActivityCardFieldKey,
    value: string,
    status: FieldEvidenceStatus,
    origin: FieldAssessmentRecord['origin'],
    confidencePercent: number,
    missingEvidenceNote?: string
  ): FieldAssessmentRecord => ({
    fieldKey,
    label: MANDATORY_CARD_FIELD_LABELS[fieldKey],
    value: value.trim() || 'ثبت نشده',
    status,
    origin,
    evidenceIds: evidenceIdsFor(fieldKey),
    confidencePercent: Math.min(89, Math.max(0, Math.round(confidencePercent))),
    missingEvidenceNote,
  });

  const fieldAssessments: FieldAssessmentRecord[] = [
    makeField('title', input.title, input.title ? 'ai_inferred' : 'needs_clarification', 'ai', input.title ? 78 : 0),
    makeField('summary', input.summary, input.summary ? 'user_declared' : 'needs_clarification', 'user', input.summary ? 75 : 0),
    makeField(
      'roles',
      input.roles.join('، '),
      input.roles.length === 0
        ? 'needs_clarification'
        : hasIndependentEvidence
        ? 'supported_by_evidence'
        : 'needs_document',
      'ai',
      cappedAiConfidence,
      hasIndependentEvidence ? undefined : 'برای تأیید نقش توسط کارشناس، مدرک مستقل لازم است.'
    ),
    makeField('domain', input.domain, input.domain ? 'ai_inferred' : 'needs_clarification', 'ai', input.domain ? 74 : 0),
    makeField('specialty', input.specialty, input.specialty ? 'ai_inferred' : 'needs_clarification', 'ai', input.specialty ? 74 : 0),
    makeField('tendency', input.tendency, input.tendency ? 'ai_inferred' : 'needs_clarification', 'ai', input.tendency ? 72 : 0),
    makeField(
      'skills',
      input.skills.join('، '),
      input.skills.length === 0
        ? 'needs_clarification'
        : hasOriginalityProof
        ? 'supported_by_evidence'
        : 'needs_document',
      'ai',
      cappedAiConfidence,
      hasOriginalityProof ? undefined : 'ارائه نمونه اثر یا مدرک اصالت برای بررسی کارشناس ضروری است.'
    ),
    makeField('content_topics', input.contentTopics.join('، '), input.contentTopics.length > 0 ? 'ai_inferred' : 'needs_clarification', 'ai', input.contentTopics.length > 0 ? 70 : 0),
    makeField('activity_category', input.activityCategory, input.activityCategory ? 'ai_inferred' : 'needs_clarification', 'ai', input.activityCategory ? 72 : 0),
    makeField('audience', input.audience, input.audience ? 'ai_inferred' : 'needs_clarification', 'ai', input.audience ? 68 : 0),
    makeField('geographic_scope', input.geographicScope, input.geographicScope ? 'ai_inferred' : 'needs_clarification', 'ai', input.geographicScope ? 68 : 0),
    makeField('participation_type', input.participationType, input.participationType ? 'user_declared' : 'needs_clarification', 'user', input.participationType ? 65 : 0),
    makeField(
      'real_outputs',
      input.realOutputs.join('، '),
      input.realOutputs.length > 0 && hasAttachments ? 'supported_by_evidence' : 'needs_document',
      hasAttachments ? 'file' : 'user',
      input.realOutputs.length > 0 ? 70 : 20,
      hasAttachments ? undefined : 'خروجی واقعی فعالیت باید با فایل، لینک یا اسکرین‌شات مستند شود.'
    ),
    makeField('start_date', input.startDate, input.startDate ? 'user_declared' : 'needs_clarification', 'user', input.startDate ? 65 : 0),
    makeField('end_date_or_ongoing', input.endDateOrOngoing, input.endDateOrOngoing ? 'user_declared' : 'needs_clarification', 'user', input.endDateOrOngoing ? 65 : 0),
    makeField(
      'experience_duration',
      input.experienceDuration,
      input.experienceDuration && hasIndependentEvidence ? 'supported_by_evidence' : input.experienceDuration ? 'needs_document' : 'not_applicable',
      'user',
      input.experienceDuration ? 55 : 0,
      input.experienceDuration && !hasIndependentEvidence ? 'سابقه فعالیت بدون مدرک تاریخ‌دار صرفاً خوداظهاری است.' : undefined
    ),
    makeField(
      'environments',
      input.environments.map((e) => e.url).join('، '),
      input.environments.length === 0 ? 'not_applicable' : anyCrawled ? 'supported_by_evidence' : 'user_declared',
      anyCrawled ? 'crawler' : 'user',
      anyCrawled ? 82 : input.environments.length > 0 ? 55 : 0
    ),
    makeField(
      'environment_platform',
      input.environments.map((e) => e.platform).join('، '),
      input.environments.length === 0 ? 'not_applicable' : 'supported_by_evidence',
      anyCrawled ? 'crawler' : 'user',
      input.environments.length > 0 ? 85 : 0
    ),
    makeField(
      'environment_ownership',
      anyOwnershipVerified ? 'احراز فنی مالکیت ثبت شده' : input.environments.length > 0 ? 'در انتظار احراز مالکیت یا بررسی کارشناس' : 'موضوعیت ندارد',
      input.environments.length === 0
        ? 'not_applicable'
        : anyOwnershipVerified
        ? 'supported_by_evidence'
        : 'needs_document',
      anyOwnershipVerified ? 'crawler' : 'user',
      anyOwnershipVerified ? 88 : 20,
      input.environments.length > 0 && !anyOwnershipVerified
        ? 'لینک عمومی مالکیت یا ادمینی کاربر را ثابت نمی‌کند؛ کد احراز یا اسکرین‌شات پنل مدیریت لازم است.'
        : undefined
    ),
    makeField(
      'members_count',
      primaryEnv?.membersCount || '',
      primaryEnv?.membersCount ? (anyCrawled ? 'supported_by_evidence' : 'user_declared') : 'not_applicable',
      anyCrawled ? 'crawler' : 'user',
      primaryEnv?.membersCount ? (anyCrawled ? 82 : 45) : 0
    ),
    makeField(
      'avg_views',
      primaryEnv?.avgViews || '',
      primaryEnv?.avgViews ? (anyCrawled ? 'supported_by_evidence' : 'user_declared') : 'not_applicable',
      anyCrawled ? 'crawler' : 'user',
      primaryEnv?.avgViews ? (anyCrawled ? 80 : 45) : 0
    ),
    makeField(
      'posting_regularity',
      primaryEnv?.avgPostsLastWeek || primaryEnv?.activityPulse || '',
      primaryEnv?.avgPostsLastWeek ? (anyCrawled ? 'supported_by_evidence' : 'user_declared') : 'not_applicable',
      anyCrawled ? 'crawler' : 'user',
      primaryEnv?.avgPostsLastWeek ? (anyCrawled ? 80 : 45) : 0
    ),
    makeField(
      'engagement_rate',
      primaryEnv?.engagementRate || '',
      primaryEnv?.engagementRate ? 'supported_by_evidence' : 'not_applicable',
      anyCrawled ? 'crawler' : 'user',
      primaryEnv?.engagementRate ? 78 : 0
    ),
    makeField(
      'attachments',
      hasAttachments ? `${input.attachments.length} فایل پیوست` : '',
      hasAttachments ? 'supported_by_evidence' : 'needs_document',
      'file',
      hasAttachments ? 78 : 0,
      hasAttachments ? undefined : 'هیچ فایل یا پیوستی بارگذاری نشده است.'
    ),
    makeField(
      'screenshots',
      screenshots.length > 0 ? `${screenshots.length} اسکرین‌شات` : '',
      screenshots.length > 0 ? 'supported_by_evidence' : 'needs_document',
      'file',
      screenshots.length > 0 ? 78 : 0,
      screenshots.length > 0 ? undefined : 'اسکرین‌شات آمار، پنل مدیریت یا گفتگو جهت بررسی کارشناس توصیه می‌شود.'
    ),
    makeField(
      'media_samples',
      mediaSamples.length > 0 ? `${mediaSamples.length} نمونه اثر` : '',
      mediaSamples.length > 0 && hasOriginalityProof ? 'supported_by_evidence' : 'needs_document',
      'file',
      mediaSamples.length > 0 ? (hasOriginalityProof ? 82 : 55) : 0,
      hasOriginalityProof ? undefined : 'نمونه اثر باید با مدرک اصالت تولید توسط خود کاربر همراه باشد.'
    ),
    makeField(
      'sample_user_role',
      hasSampleRole
        ? input.attachments.map((a) => a.userRoleInSample).filter(Boolean).join('، ')
        : '',
      hasSampleRole ? 'user_declared' : hasAttachments ? 'needs_clarification' : 'not_applicable',
      'user',
      hasSampleRole ? 60 : 0,
      hasAttachments && !hasSampleRole ? 'نقش دقیق کاربر در تولید یا انتشار هر نمونه اثر مشخص نشده است.' : undefined
    ),
    makeField(
      'document_field_mapping',
      hasAttachments ? 'متصل به مهارت و خروجی‌های کارت' : '',
      hasAttachments ? 'ai_inferred' : 'needs_document',
      'ai',
      hasAttachments ? 72 : 0,
      hasAttachments ? undefined : 'ارتباط مدارک با فیلدهای کارت پس از بارگذاری پیوست ثبت می‌شود.'
    ),
  ];

  // Separated score breakdown
  const applicableFields = fieldAssessments.filter((f) => f.status !== 'not_applicable');
  const filledFields = applicableFields.filter((f) => f.value !== 'ثبت نشده');
  const completenessScore = applicableFields.length
    ? Math.round((filledFields.length / applicableFields.length) * 100)
    : 0;

  const evidenceScore = evidenceRecords.length
    ? Math.round(
        evidenceRecords.reduce(
          (sum, e) => sum + (e.reliabilityScore * 0.4 + e.directnessScore * 0.3 + e.relevanceScore * 0.3),
          0
        ) / evidenceRecords.length
      )
    : 0;

  const ownershipScore =
    input.environments.length === 0 ? 100 : anyOwnershipVerified ? 90 : anyCrawled ? 35 : 15;

  const contradictionCount = input.contradictions?.length || 0;
  const consistencyScore = Math.max(0, 100 - contradictionCount * 30);

  const scoreBreakdown: DossierScoreBreakdown = {
    aiConfidence: cappedAiConfidence,
    evidenceScore,
    completenessScore,
    ownershipScore,
    consistencyScore,
    humanReviewScore: null, // strictly human-only
    finalScore: null, // strictly human-only
  };

  // Determine case status (AI NEVER sets approved / approved_with_conditions / rejected / referred_for_specialist_review)
  const needsClarificationCount = fieldAssessments.filter(
    (f) => f.status === 'needs_clarification'
  ).length;
  const needsDocCount = fieldAssessments.filter((f) => f.status === 'needs_document').length;

  let caseStatus: DossierCaseStatus = 'ready_for_human_review';
  if (input.roles.length === 0 || input.skills.length === 0 || needsClarificationCount >= 4) {
    caseStatus = 'needs_user_clarification';
  } else if (!hasIndependentEvidence || needsDocCount >= 3) {
    caseStatus = 'needs_user_documents';
  }

  // Double guard: AI can never output a human-only status
  if (HUMAN_ONLY_DOSSIER_STATUSES.has(caseStatus)) {
    caseStatus = 'ready_for_human_review';
  }

  // Queue priority classification
  let queuePriority: SpecialistQueuePriority = 'complete_no_conflict';
  if ((input.antiFraudFlags?.length || 0) > 0 || piiCheck.maskedCount > 0) {
    queuePriority = 'sensitive';
  } else if (contradictionCount > 0) {
    queuePriority = 'has_contradiction';
  } else if (input.environments.length > 0 && !anyOwnershipVerified) {
    queuePriority = 'ownership_claim';
  } else if (!hasAttachments || !hasOriginalityProof) {
    queuePriority = 'incomplete_samples';
  } else if (cappedAiConfidence < 75) {
    queuePriority = 'borderline_score';
  }

  const specialistSummary = [
    `پیش‌بررسی هوشمند انجام شد (نیازمند تأیید نهایی کارشناس انسانی).`,
    `نقش‌های پیشنهادی کاتالوگ: ${input.roles.join('، ') || 'نامشخص'} | مهارت‌ها: ${input.skills.join('، ') || 'نامشخص'}.`,
    `شواهد ثبت‌شده: ${evidenceRecords.length} مورد (شواهد مستقل: ${hasIndependentEvidence ? 'دارد' : 'ندارد'}).`,
    `امتیاز شواهد: ${evidenceScore}/100 | تکمیل فیلدها: ${completenessScore}% | مالکیت محیط: ${ownershipScore}%.`,
    contradictionCount > 0 ? `هشدار تناقض: ${input.contradictions!.join('؛ ')}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    evidenceRecords,
    fieldAssessments,
    scoreBreakdown,
    caseStatus,
    queuePriority,
    specialistSummary,
    hasIndependentEvidence,
  };
}
