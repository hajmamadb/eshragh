import { appendAuditLog, executeRewardActions, recalculateUserLevel } from './engine';
import {
  GamificationDatabaseSnapshot,
  MultiRoleCollabStage,
  SkillMissionAttachment,
  SkillProficiencyLevel,
  SkillRoadmap,
  SkillRoadmapMissionStatus,
  SkillRoadmapUserReport,
  UserGamificationProfile,
  UserSkillRecord,
  UserSkillRoadmapSubmission,
} from './types';

// ============================================================================
// Generic, Configurable Skill Roadmap Engine & Multi-Role Collaboration Engine
// Zero hardcoded skill logic — works identically for the 16 experimental skills
// AND any future skill roadmap created by Admin from the panel!
// ============================================================================

export const SKILL_ROADMAP_STATUS_LABELS: Record<
  SkillRoadmapMissionStatus,
  { label: string; badgeCls: string }
> = {
  not_started: { label: 'شروع‌نشده', badgeCls: 'bg-ui-gray-soft text-status-gray' },
  in_progress: { label: 'در حال انجام', badgeCls: 'bg-ui-blue-soft text-status-blue' },
  submitted_for_review: {
    label: 'ارسال‌شده برای بررسی',
    badgeCls: 'bg-ui-yellow-soft text-[#A16207]',
  },
  needs_revision: { label: 'نیازمند اصلاح', badgeCls: 'bg-ui-yellow-soft text-[#A16207]' },
  approved: { label: 'تأییدشده', badgeCls: 'bg-ui-green-soft text-status-green' },
  rejected: { label: 'ردشده (قابل اصلاح)', badgeCls: 'bg-ui-red-soft text-status-red' },
};

export const MULTI_ROLE_STAGE_LABELS: Record<
  MultiRoleCollabStage,
  { label: string; order: number; badgeCls: string }
> = {
  invited: { label: '۱. دعوت به همکاری', order: 1, badgeCls: 'bg-ui-gray-soft text-status-gray' },
  accepted: { label: '۲. پذیرش', order: 2, badgeCls: 'bg-ui-blue-soft text-status-blue' },
  in_progress: { label: '۳. شروع فعالیت', order: 3, badgeCls: 'bg-ui-tertiary-soft text-brand-primary' },
  delivered: { label: '۴. تحویل خروجی', order: 4, badgeCls: 'bg-ui-yellow-soft text-[#A16207]' },
  evaluated: { label: '۵. ارزیابی', order: 5, badgeCls: 'bg-ui-primary-soft text-brand-primary' },
  outcome_confirmed: {
    label: '۶. تأیید نتیجه (همکاری موفق)',
    order: 6,
    badgeCls: 'bg-ui-green-soft text-status-green',
  },
};

export const SKILL_DISPLAY_STATE_LABELS: Record<
  SkillRoadmapUserReport['skillDisplayState'],
  { label: string; badgeCls: string }
> = {
  self_declared: { label: 'مهارت خوداظهاری', badgeCls: 'bg-ui-gray-soft text-status-gray' },
  portfolio_submitted: {
    label: 'مهارت دارای نمونه‌کار',
    badgeCls: 'bg-ui-blue-soft text-status-blue',
  },
  evaluated: {
    label: 'مهارت ارزیابی‌شده',
    badgeCls: 'bg-ui-tertiary-soft text-brand-primary',
  },
  verified: {
    label: 'مهارت احرازشده',
    badgeCls: 'bg-ui-green-soft text-status-green',
  },
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Validate that active mission weights in a skill roadmap sum to exactly 100% */
export function validateSkillRoadmapWeights(roadmap: SkillRoadmap): {
  valid: boolean;
  totalWeight: number;
  error?: string;
} {
  const active = roadmap.missions.filter((m) => m.isActive);
  const totalWeight = active.reduce((sum, m) => sum + Number(m.weight || 0), 0);
  if (active.length === 0) {
    return { valid: false, totalWeight: 0, error: 'مسیر مهارتی باید حداقل یک مأموریت فعال داشته باشد.' };
  }
  if (totalWeight !== 100) {
    return {
      valid: false,
      totalWeight,
      error: `مجموع وزن مأموریت‌های فعال باید دقیقاً ۱۰۰ درصد باشد (مجموع فعلی: ${totalWeight} درصد).`,
    };
  }
  return { valid: true, totalWeight };
}

/** Compute independent progress & status report for one user on one skill roadmap */
export function computeSkillRoadmapReport(
  state: GamificationDatabaseSnapshot,
  userId: string,
  roadmapId: string
): SkillRoadmapUserReport | null {
  const roadmap = (state.skillRoadmaps || []).find((r) => r.id === roadmapId);
  const profile = state.userProfiles.find((u) => u.userId === userId);
  if (!roadmap || !profile) return null;

  const activeMissions = [...roadmap.missions]
    .filter((m) => m.isActive)
    .sort((a, b) => a.stageNumber - b.stageNumber);

  const subByMission = new Map<string, UserSkillRoadmapSubmission>();
  for (const s of state.skillRoadmapSubmissions || []) {
    if (s.userId === userId && s.roadmapId === roadmapId) {
      subByMission.set(s.missionId, s);
    }
  }

  let approvedWeight = 0;
  let approvedMissions = 0;
  let pendingReviewMissions = 0;
  let needsRevisionOrRejectedMissions = 0;

  const missionDetails = activeMissions.map((m) => {
    const sub = subByMission.get(m.id);
    const status: SkillRoadmapMissionStatus = sub?.status || 'not_started';

    // CRITICAL: Progress increases ONLY from approved missions (never submitted_for_review!)
    if (status === 'approved') {
      approvedMissions += 1;
      approvedWeight += m.weight;
    } else if (status === 'submitted_for_review') {
      pendingReviewMissions += 1;
    } else if (status === 'needs_revision' || status === 'rejected') {
      needsRevisionOrRejectedMissions += 1;
    }

    let incompleteReason: string | undefined;
    if (status === 'not_started') {
      const missingPrereqs = m.prerequisiteMissionIds
        .filter((pid) => subByMission.get(pid)?.status !== 'approved')
        .map((pid) => activeMissions.find((x) => x.id === pid)?.title || pid);
      incompleteReason =
        missingPrereqs.length > 0
          ? `پیش‌نیاز تأییدنشده: ${missingPrereqs.join('، ')}`
          : 'هنوز توسط کاربر ارسال نشده است.';
    } else if (status === 'in_progress') {
      incompleteReason = 'در حال انجام توسط کاربر (مستندات نهایی هنوز ارسال نشده).';
    } else if (status === 'submitted_for_review') {
      incompleteReason = `ارسال‌شده و در انتظار بررسی توسط «${m.assignedEvaluator}» (تا زمان تأیید در درصد پیشرفت محاسبه نمی‌شود).`;
    } else if (status === 'needs_revision') {
      incompleteReason = `نیازمند اصلاح: ${sub?.evaluatorNote || 'لطفاً مستندات را اصلاح و مجدداً ارسال کنید.'}`;
    } else if (status === 'rejected') {
      incompleteReason = `ردشده توسط ارزیاب: ${sub?.evaluatorNote || 'امکان اصلاح و ارسال مجدد وجود دارد.'}`;
    }

    return {
      missionId: m.id,
      title: m.title,
      weight: m.weight,
      status,
      evaluatorNote: sub?.evaluatorNote,
      incompleteReason,
    };
  });

  const skillRec = profile.skills.find(
    (s) => s.skillId === roadmap.skillId || s.skillTitle === roadmap.skillTitle
  );

  // Determine 4-state display status clearly
  let skillDisplayState: SkillRoadmapUserReport['skillDisplayState'] = 'self_declared';
  if (skillRec?.verificationStatus === 'verified') {
    skillDisplayState = 'verified';
  } else if (
    skillRec?.verificationStatus === 'evaluated' ||
    activeMissions.some((m) => m.stageNumber >= 3 && subByMission.get(m.id)?.status === 'approved')
  ) {
    skillDisplayState = 'evaluated';
  } else if (
    skillRec?.verificationStatus === 'documented' ||
    skillRec?.verificationStatus === 'pending_evaluation' ||
    activeMissions.some((m) => m.stageNumber === 1 && subByMission.get(m.id)?.status === 'approved')
  ) {
    skillDisplayState = 'portfolio_submitted';
  }

  // Collect badges specifically issued for THIS skill (strictly isolated per skillId!)
  const badgeTitleById = new Map(state.badges.map((b) => [b.id, b.title]));
  const issuedBadges = state.userBadges
    .filter(
      (ub) =>
        ub.userId === userId &&
        ub.status === 'active' &&
        ub.targetSkillId === roadmap.skillId
    )
    .map((ub) => badgeTitleById.get(ub.badgeId) || ub.badgeId);

  return {
    userId,
    userFullName: profile.fullName,
    roadmapId,
    skillTitle: roadmap.skillTitle,
    roleTitle: roadmap.roleTitle,
    totalMissions: activeMissions.length,
    approvedMissions,
    pendingReviewMissions,
    needsRevisionOrRejectedMissions,
    progressPercent: Math.min(100, approvedWeight),
    declaredSkillLevel: skillRec?.declaredLevel ?? null,
    evaluatedSkillLevel: skillRec?.verifiedLevel ?? 0,
    skillDisplayState,
    issuedBadges: Array.from(new Set(issuedBadges)),
    missionDetails,
  };
}

/** Ensure user has a skill record matching this roadmap (without marking it verified!) */
function ensureUserSkillRecord(
  profile: UserGamificationProfile,
  roadmap: SkillRoadmap
): UserSkillRecord {
  let sk = profile.skills.find(
    (s) => s.skillId === roadmap.skillId || s.skillTitle === roadmap.skillTitle
  );
  if (!sk) {
    sk = {
      id: makeId('usk'),
      roleId: roadmap.roleId,
      roleTitle: roadmap.roleTitle,
      domainId: `dom-${roadmap.id}`,
      domainTitle: roadmap.domainTitle,
      specialtyId: `spec-${roadmap.id}`,
      specialtyTitle: roadmap.specialtyTitle,
      skillId: roadmap.skillId,
      skillTitle: roadmap.skillTitle,
      declaredLevel: 2,
      verifiedLevel: 0,
      verificationStatus: 'self_declared',
      evidenceItems: [],
      updatedAt: new Date().toISOString(),
    };
    profile.skills.push(sk);
  }
  return sk;
}

/** User submits or resubmits a skill roadmap mission (idempotent; does NOT auto-approve!) */
export function submitSkillRoadmapMission(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  roadmapId: string;
  missionId: string;
  submissionNote: string;
  attachments?: Array<Omit<SkillMissionAttachment, 'id' | 'createdAt'>>;
  idempotencyKey?: string;
}): { ok: boolean; duplicate?: boolean; error?: string; submission?: UserSkillRoadmapSubmission } {
  const { state, userId, roadmapId, missionId, submissionNote, attachments = [] } = params;
  const roadmap = (state.skillRoadmaps || []).find((r) => r.id === roadmapId);
  const mission = roadmap?.missions.find((m) => m.id === missionId);
  const profile = state.userProfiles.find((u) => u.userId === userId);
  if (!roadmap || !mission || !profile) {
    return { ok: false, error: 'مسیر مهارتی، مأموریت یا کاربر یافت نشد.' };
  }
  if (!mission.isActive) {
    return { ok: false, error: 'این مأموریت در حال حاضر غیرفعال است.' };
  }

  if (!Array.isArray(state.skillRoadmapSubmissions)) state.skillRoadmapSubmissions = [];

  // Check prerequisites
  for (const prereqId of mission.prerequisiteMissionIds) {
    const prereqSub = state.skillRoadmapSubmissions.find(
      (s) => s.userId === userId && s.roadmapId === roadmapId && s.missionId === prereqId
    );
    if (!prereqSub || prereqSub.status !== 'approved') {
      const prereqTitle = roadmap.missions.find((m) => m.id === prereqId)?.title || prereqId;
      return {
        ok: false,
        error: `ابتدا باید پیش‌نیاز «${prereqTitle}» تأیید شود.`,
      };
    }
  }

  const now = new Date().toISOString();
  const existing = state.skillRoadmapSubmissions.find(
    (s) => s.userId === userId && s.roadmapId === roadmapId && s.missionId === missionId
  );

  // Strict Idempotency Guard: resubmitting already-approved mission or same idempotencyKey never duplicates!
  if (
    existing &&
    ((params.idempotencyKey && existing.lastIdempotencyKey === params.idempotencyKey) ||
      existing.status === 'approved')
  ) {
    return { ok: true, duplicate: true, submission: existing };
  }

  const builtAttachments: SkillMissionAttachment[] = attachments.map((a) => ({
    ...a,
    id: makeId('att'),
    createdAt: now,
  }));

  ensureUserSkillRecord(profile, roadmap);

  if (existing) {
    const wasRejectedOrRevision =
      existing.status === 'rejected' || existing.status === 'needs_revision';
    existing.status = 'submitted_for_review';
    existing.submissionNote = submissionNote.trim() || existing.submissionNote;
    if (builtAttachments.length > 0) {
      existing.attachments = [...existing.attachments, ...builtAttachments];
    }
    existing.submittedAt = now;
    existing.revisionCount = wasRejectedOrRevision
      ? existing.revisionCount + 1
      : existing.revisionCount;
    existing.lastIdempotencyKey = params.idempotencyKey || existing.lastIdempotencyKey;
    existing.updatedAt = now;

    appendAuditLog(state, {
      actor: profile.fullName,
      action: 'entity_updated',
      entityType: 'skill_roadmap_submission',
      entityId: existing.id,
      targetUserId: userId,
      summary: `${wasRejectedOrRevision ? 'اصلاح و ارسال مجدد' : 'ارسال برای بررسی'} مأموریت «${mission.title}» (${roadmap.skillTitle})`,
    });
    return { ok: true, duplicate: false, submission: existing };
  }

  const created: UserSkillRoadmapSubmission = {
    id: makeId('srs'),
    userId,
    roadmapId,
    missionId,
    status: 'submitted_for_review',
    submissionNote: submissionNote.trim() || 'مستندات جهت بررسی ارزیاب ارسال شد.',
    attachments: builtAttachments,
    submittedAt: now,
    revisionCount: 0,
    skillVerificationDecision: 'none',
    lastIdempotencyKey: params.idempotencyKey,
    updatedAt: now,
  };
  state.skillRoadmapSubmissions.unshift(created);

  appendAuditLog(state, {
    actor: profile.fullName,
    action: 'entity_created',
    entityType: 'skill_roadmap_submission',
    entityId: created.id,
    targetUserId: userId,
    summary: `ارسال مأموریت «${mission.title}» (${roadmap.skillTitle}) برای بررسی ارزیاب`,
  });

  return { ok: true, duplicate: false, submission: created };
}

/** Evaluator reviews a skill roadmap mission: approve / needs_revision / reject.
 *  Strictly separates 100% roadmap completion from official skill verification! */
export function reviewSkillRoadmapMission(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  roadmapId: string;
  missionId: string;
  decision: 'approved' | 'needs_revision' | 'rejected';
  evaluatorName: string;
  evaluatorNote: string;
  /** Independent skill verification decision (applicable on evaluation stage) */
  skillVerificationDecision?: 'none' | 'evaluated_only' | 'verified' | 'not_verified';
  evaluatedSkillLevel?: 0 | SkillProficiencyLevel;
  idempotencyKey?: string;
}): {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  grantsSummary: string[];
  report: SkillRoadmapUserReport | null;
} {
  const {
    state,
    userId,
    roadmapId,
    missionId,
    decision,
    evaluatorName,
    evaluatorNote,
    skillVerificationDecision = 'none',
    evaluatedSkillLevel,
  } = params;

  const roadmap = (state.skillRoadmaps || []).find((r) => r.id === roadmapId);
  const mission = roadmap?.missions.find((m) => m.id === missionId);
  const profile = state.userProfiles.find((u) => u.userId === userId);
  if (!roadmap || !mission || !profile) {
    return { ok: false, error: 'مسیر مهارتی، مأموریت یا کاربر یافت نشد.', grantsSummary: [], report: null };
  }

  if (!Array.isArray(state.skillRoadmapSubmissions)) state.skillRoadmapSubmissions = [];
  let sub = state.skillRoadmapSubmissions.find(
    (s) => s.userId === userId && s.roadmapId === roadmapId && s.missionId === missionId
  );

  const now = new Date().toISOString();
  if (!sub) {
    sub = {
      id: makeId('srs'),
      userId,
      roadmapId,
      missionId,
      status: 'submitted_for_review',
      submissionNote: 'ثبت مستقیم در پنل ارزیاب',
      attachments: [],
      submittedAt: now,
      revisionCount: 0,
      updatedAt: now,
    };
    state.skillRoadmapSubmissions.unshift(sub);
  }

  const idemKey =
    params.idempotencyKey ||
    `sr_review::${userId}::${roadmapId}::${missionId}::${decision}::${skillVerificationDecision}`;

  // Prevent duplicate reward grants if already approved with same decision
  if (
    sub.status === 'approved' &&
    decision === 'approved' &&
    sub.skillVerificationDecision === skillVerificationDecision &&
    sub.lastIdempotencyKey === idemKey
  ) {
    return {
      ok: true,
      duplicate: true,
      grantsSummary: [],
      report: computeSkillRoadmapReport(state, userId, roadmapId),
    };
  }

  sub.status = decision;
  sub.evaluatorName = evaluatorName || mission.assignedEvaluator;
  sub.evaluatorNote = evaluatorNote.trim();
  sub.evaluatedAt = now;
  sub.skillVerificationDecision = skillVerificationDecision;
  if (evaluatedSkillLevel !== undefined) {
    sub.evaluatedSkillLevel = evaluatedSkillLevel;
  }
  sub.lastIdempotencyKey = idemKey;
  sub.updatedAt = now;

  const grantsSummary: string[] = [];
  const sk = ensureUserSkillRecord(profile, roadmap);

  if (decision === 'approved') {
    // 1. Grant mission-level badge (e.g. 'نمونه کار ارائه کرده' | 'فعالیت عملی انجام داده' | 'مهارت ارزیابی شده')
    // Strictly scoped to this single skillId and idempotent!
    if (mission.badgeId) {
      const bRes = executeRewardActions({
        actions: [
          {
            id: `sr-m-bdg-${mission.id}`,
            type: 'grant_badge',
            badgeId: mission.badgeId,
            targetSkillId: roadmap.skillId,
          },
        ],
        profile,
        state,
        trustTier: 'verified',
        sourceType: 'mission',
        sourceId: mission.id,
        idempotencyPrefix: `skill_rm_badge::${userId}::${roadmap.skillId}::${mission.id}`,
        reason: `تأیید مرحله ${mission.stageNumber} («${mission.title}») در مهارت «${roadmap.skillTitle}» توسط ${sub.evaluatorName}`,
        actor: sub.evaluatorName,
        targetSkillId: roadmap.skillId,
        targetSkillTitle: roadmap.skillTitle,
      });
      grantsSummary.push(...bRes);
    }

    // 2. Award behavioral progress points (idempotent per mission!)
    const stageXp = mission.stageNumber === 1 ? 25 : mission.stageNumber === 2 ? 40 : 60;
    const pRes = executeRewardActions({
      actions: [{ id: `sr-m-xp-${mission.id}`, type: 'award_points', pointTypeId: 'point_progress', amount: stageXp }],
      profile,
      state,
      trustTier: 'verified',
      sourceType: 'mission',
      sourceId: mission.id,
      idempotencyPrefix: `skill_rm_xp::${userId}::${roadmap.skillId}::${mission.id}`,
      reason: `تکمیل و تأیید مأموریت «${mission.title}» (${roadmap.skillTitle})`,
      actor: sub.evaluatorName,
    });
    grantsSummary.push(...pRes);

    // 3. Update ONLY this single skill's status (NEVER sibling skills!)
    if (mission.stageNumber === 1 && sk.verificationStatus === 'self_declared') {
      sk.verificationStatus = 'documented';
    }
    if (mission.stageNumber >= 3) {
      sk.evaluatorOrAuthority = sub.evaluatorName;
      sk.lastEvaluatedAt = now;
      if (evaluatedSkillLevel && evaluatedSkillLevel > 0) {
        sk.verifiedLevel = evaluatedSkillLevel;
      }

      if (skillVerificationDecision === 'verified') {
        sk.verificationStatus = 'verified';
        sk.verifiedLevel = evaluatedSkillLevel && evaluatedSkillLevel > 0 ? evaluatedSkillLevel : 3;
        sk.verifiedAt = now;

        const verBadgeId = roadmap.verifiedSkillBadgeId || 'badge_skill_verified_single';
        const vRes = executeRewardActions({
          actions: [
            {
              id: `sr-ver-bdg-${roadmap.skillId}`,
              type: 'grant_badge',
              badgeId: verBadgeId,
              targetSkillId: roadmap.skillId,
            },
            {
              id: `sr-ver-trust-${roadmap.skillId}`,
              type: 'award_points',
              pointTypeId: 'point_social_trust',
              amount: 50,
            },
          ],
          profile,
          state,
          trustTier: 'verified',
          sourceType: 'badge',
          sourceId: roadmap.id,
          idempotencyPrefix: `skill_rm_verified::${userId}::${roadmap.skillId}`,
          reason: `احراز رسمی مهارت «${roadmap.skillTitle}» با تأیید ${sub.evaluatorName}`,
          actor: sub.evaluatorName,
          targetSkillId: roadmap.skillId,
          targetSkillTitle: roadmap.skillTitle,
        });
        grantsSummary.push(...vRes);
      } else {
        // CRITICAL: Roadmap may be 100% evaluated, yet verified badge is NOT issued!
        sk.verificationStatus = 'evaluated';
        grantsSummary.push(
          `ارزیابی مهارت «${roadmap.skillTitle}» ثبت شد؛ به دلیل عدم تأیید احراز رسمی، نشان «مهارت احرازشده» صادر نشد.`
        );
      }
    }
    sk.updatedAt = now;
    recalculateUserLevel(profile, state);
  }

  appendAuditLog(state, {
    actor: sub.evaluatorName,
    action: 'approval_decision',
    entityType: 'skill_roadmap_submission',
    entityId: sub.id,
    targetUserId: userId,
    summary: `نتیجه ارزیابی مأموریت «${mission.title}» (${roadmap.skillTitle}) برای ${profile.fullName}: ${
      SKILL_ROADMAP_STATUS_LABELS[decision].label
    }${skillVerificationDecision === 'verified' ? ' + احراز رسمی مهارت' : ''}`,
  });

  return {
    ok: true,
    duplicate: false,
    grantsSummary,
    report: computeSkillRoadmapReport(state, userId, roadmapId),
  };
}

/** Dry-Run or Commit Simulator for Skill Roadmaps Lab (Section 8) */
export function simulateSkillRoadmapAction(params: {
  state: GamificationDatabaseSnapshot;
  mode: 'dry_run' | 'commit';
  action: 'submit' | 'approve' | 'approve_and_verify' | 'reject' | 'needs_revision';
  userId: string;
  roadmapId: string;
  missionId: string;
  note?: string;
  evaluatorName?: string;
  evaluatedSkillLevel?: SkillProficiencyLevel;
}): {
  mode: 'dry_run' | 'commit';
  before: SkillRoadmapUserReport | null;
  after: SkillRoadmapUserReport | null;
  grantsSummary: string[];
  message: string;
} {
  const workingState =
    params.mode === 'dry_run'
      ? (JSON.parse(JSON.stringify(params.state)) as GamificationDatabaseSnapshot)
      : params.state;

  const before = computeSkillRoadmapReport(workingState, params.userId, params.roadmapId);
  let grantsSummary: string[] = [];
  let message = '';

  if (params.action === 'submit') {
    const res = submitSkillRoadmapMission({
      state: workingState,
      userId: params.userId,
      roadmapId: params.roadmapId,
      missionId: params.missionId,
      submissionNote: params.note || 'ارسال آزمایشی مستندات در شبیه‌ساز',
    });
    message = res.ok
      ? res.duplicate
        ? 'رویداد تکراری شناسایی شد؛ هیچ پاداش تکراری صادر نشد.'
        : 'مأموریت برای بررسی ارسال شد (تا پیش از تأیید ارزیاب، درصد پیشرفت تغییر نمی‌کند).'
      : res.error || 'خطا در ارسال مأموریت';
  } else {
    const decision =
      params.action === 'reject'
        ? 'rejected'
        : params.action === 'needs_revision'
        ? 'needs_revision'
        : 'approved';
    const skillVerificationDecision =
      params.action === 'approve_and_verify'
        ? 'verified'
        : params.action === 'approve'
        ? 'evaluated_only'
        : 'not_verified';

    const res = reviewSkillRoadmapMission({
      state: workingState,
      userId: params.userId,
      roadmapId: params.roadmapId,
      missionId: params.missionId,
      decision,
      evaluatorName: params.evaluatorName || 'ارزیاب آزمایشگاه',
      evaluatorNote:
        params.note ||
        (decision === 'approved'
          ? 'خروجی با معیارهای ارزیابی منطبق بود.'
          : 'خروجی نیازمند تکمیل و ارسال مجدد است.'),
      skillVerificationDecision,
      evaluatedSkillLevel: params.evaluatedSkillLevel || 3,
    });
    grantsSummary = res.grantsSummary;
    message = res.ok
      ? `عملیات «${params.action}» با موفقیت ${params.mode === 'dry_run' ? 'شبیه‌سازی (بدون ذخیره)' : 'ثبت'} شد.`
      : res.error || 'خطا در ارزیابی';
  }

  const after = computeSkillRoadmapReport(workingState, params.userId, params.roadmapId);
  return { mode: params.mode, before, after, grantsSummary, message };
}

/** Advance a single participant's stage in a Multi-Role Collaborative Mission (Section 7) */
export function advanceMultiRoleCollabParticipant(params: {
  state: GamificationDatabaseSnapshot;
  collabId: string;
  userId: string;
  nextStage: MultiRoleCollabStage;
  deliverableNote?: string;
  evaluatorNote?: string;
  actor: string;
}): { ok: boolean; grantsSummary: string[]; error?: string } {
  const { state, collabId, userId, nextStage, deliverableNote, evaluatorNote, actor } = params;
  const collab = (state.multiRoleCollaborations || []).find((c) => c.id === collabId);
  const participant = collab?.participants.find((p) => p.userId === userId);
  const profile = state.userProfiles.find((u) => u.userId === userId);
  if (!collab || !participant || !profile) {
    return { ok: false, grantsSummary: [], error: 'پروژه همکاری یا مشارکت‌کننده یافت نشد.' };
  }

  const now = new Date().toISOString();
  participant.stage = nextStage;
  if (deliverableNote !== undefined) participant.deliverableNote = deliverableNote;
  if (evaluatorNote !== undefined) participant.evaluatorNote = evaluatorNote;
  participant.updatedAt = now;
  collab.updatedAt = now;

  const grantsSummary: string[] = [];

  // CRITICAL: Successful collaboration badge is granted ONLY at stage 6 ('outcome_confirmed')!
  if (nextStage === 'outcome_confirmed') {
    const res = executeRewardActions({
      actions: [
        { id: `mrc-bdg-${collab.id}`, type: 'grant_badge', badgeId: collab.successBadgeId },
        { id: `mrc-xp-${collab.id}`, type: 'award_points', pointTypeId: 'point_participation', amount: 80 },
        { id: `mrc-col-${collab.id}`, type: 'award_points', pointTypeId: 'point_collective', amount: 70 },
      ],
      profile,
      state,
      trustTier: 'real_verified_outcome',
      sourceType: 'mission',
      sourceId: collab.id,
      idempotencyPrefix: `multi_role_collab::${collab.id}::${userId}::confirmed`,
      reason: `تأیید نتیجه همکاری چندنقشی «${collab.title}» در نقش ${participant.roleTitle}`,
      actor,
    });
    grantsSummary.push(...res);
    recalculateUserLevel(profile, state);
  }

  appendAuditLog(state, {
    actor,
    action: 'approval_decision',
    entityType: 'multi_role_collaboration',
    entityId: collab.id,
    targetUserId: userId,
    summary: `مرحله همکاری «${collab.title}» برای ${participant.fullName} (${participant.roleTitle}) به «${
      MULTI_ROLE_STAGE_LABELS[nextStage].label
    }» تغییر یافت`,
  });

  return { ok: true, grantsSummary };
}
